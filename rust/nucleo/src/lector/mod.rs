//! Lector de códigos desde el celular. El celular lee el código con la cámara y lo manda:
//!  - Wi-Fi:    wss://<ip del PC>:8443/ws
//!  - Cable:    wss://localhost:8443/ws (con "adb reverse")
//!  - Internet: por el relay de Cloudflare (wss://<relay>/pc/<sala>), sin abrir puertos
//! La caja contesta con el nombre y el precio, recibe ventas hechas sin luz, productos nuevos y mercancía.
mod acceso;
mod limpiar;
mod relay;
mod servidor;
mod trozos;
mod usb;

use crate::calculo::plata;
use crate::comun::{mio, Comun};
use crate::js::{self, cortar};
use crate::tipos::Producto;
use acceso::{Acceso, Persona, SESION_WEB};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use trozos::Trozos;

pub const PUERTO: u16 = 8443; // la app del celular solo vincula este puerto
const RELAY: &str = "https://nuno-relay.nuno-pos.workers.dev";
const POR_PARTE: usize = 400;
const MAX_DISPOSITIVOS: usize = 30;
const SIN_CONTESTAR: &str = "La caja no contestó. Revisa que esté abierta.";
/// Le dice al celular cómo quedó conectado
const SALUDO: &str = r#"{"type":"CONFIG_SYNC","suffix":"enter"}"#;

#[derive(Clone, Copy, PartialEq)]
pub enum Origen {
    Wifi,
    Usb,
    Internet,
}
impl Origen {
    fn nombre(self) -> &'static str {
        ["wifi", "usb", "internet"][self as usize]
    }
}

pub struct Opciones {
    pub carpeta: PathBuf,
    /// Donde guardaba su secreto el viejo NUNO Lector .exe
    pub carpeta_vieja: Option<PathBuf>,
    pub puerto: u16,
    pub relay: Option<String>,
    pub pagina_web: Option<String>,
}

struct Estado {
    conf: Map<String, Value>,
    encendido: bool,
    servidor: &'static str, // apagado | encendiendo | listo | ocupado | error
    error: String,
    ips: Vec<String>,
    ip: String,
    relay: &'static str, // apagado | conectando | conectado | sin-conexion
    celulares: [usize; 3],
    ultimos: Vec<Value>,
    usb: String,
    /// Última vez que un celular sin llave (app vieja) quiso mandar algo
    sin_llave: i64,
}

pub struct Lector {
    o: Opciones,
    comun: Arc<Comun>,
    e: Mutex<Estado>,
    acceso: Mutex<Acceso>,
    trozos: Mutex<Trozos>,
    servidor: servidor::Servidor,
    relay: relay::Relay,
    /// Prender y apagar, de a uno
    turno: Mutex<()>,
}

fn huella(t: &str) -> String {
    hex::encode(Sha256::digest(t))
}
fn hex_de(v: &Value, largo: usize) -> Option<&str> {
    v.as_str().filter(|s| s.len() == largo && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
}
/// Las IP de este PC en la red
fn ips_locales() -> Vec<String> {
    let mut l: Vec<String> = Vec::new();
    for i in if_addrs::get_if_addrs().unwrap_or_default() {
        if let std::net::IpAddr::V4(ip) = i.ip() {
            if !ip.is_loopback() && !ip.is_link_local() && !l.contains(&ip.to_string()) {
                l.push(ip.to_string());
            }
        }
    }
    l
}
/// La que más probablemente es la del Wi-Fi de la tienda
fn ip_principal(ips: &[String]) -> String {
    ["192.168.", "10.", "172.", ""].iter().find_map(|p| ips.iter().find(|ip| ip.starts_with(p))).cloned().unwrap_or("127.0.0.1".into())
}
fn https(url: &str) -> Option<String> {
    let resto = url.strip_prefix("https://").or_else(|| url.strip_prefix("HTTPS://"))?;
    let (host, camino) = resto.split_once('/').unwrap_or((resto, ""));
    let sirve = !host.is_empty() && host.bytes().all(|b| b.is_ascii_alphanumeric() || b".-:".contains(&b)) && !camino.contains(|c: char| c == '#' || c == '?' || c.is_whitespace() || c == '\\');
    sirve.then(|| format!("https://{}/{camino}", host.to_lowercase()).trim_end_matches('/').to_string())
}

impl Lector {
    pub fn nuevo(o: Opciones, comun: Arc<Comun>) -> Arc<Lector> {
        std::fs::create_dir_all(&o.carpeta).ok();
        let conf: Map<String, Value> = std::fs::read(o.carpeta.join("lector.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let e = Estado {
            encendido: conf.get("encendido") != Some(&json!(false)),
            conf,
            servidor: "apagado",
            error: String::new(),
            ips: vec![],
            ip: String::new(),
            relay: "apagado",
            celulares: [0; 3],
            ultimos: vec![],
            usb: String::new(),
            sin_llave: 0,
        };
        let l = Arc::new(Lector { o, comun, e: Mutex::new(e), acceso: Mutex::default(), trozos: Mutex::default(), servidor: Default::default(), relay: Default::default(), turno: Mutex::new(()) });
        l.secreto();
        l
    }

    // ---------------- Configuración ----------------
    fn conf(&self, k: &str) -> Value {
        mio(&self.e).conf.get(k).cloned().unwrap_or(Value::Null)
    }
    fn guardar(&self, f: impl FnOnce(&mut Map<String, Value>)) {
        let mut e = mio(&self.e);
        f(&mut e.conf);
        let (ruta, tmp) = (self.o.carpeta.join("lector.json"), self.o.carpeta.join("lector.json.tmp"));
        std::fs::write(&tmp, serde_json::to_string_pretty(&e.conf).unwrap_or_default()).and_then(|_| std::fs::rename(&tmp, &ruta)).ok();
    }
    fn poner(&self, k: &str, v: Value) {
        self.guardar(|c| {
            c.insert(k.into(), v);
        });
    }
    /// Secreto de la sala del relay. Si en este PC estaba el NUNO Lector .exe se usa el mismo:
    /// los celulares que ya estaban vinculados siguen funcionando.
    fn secreto(&self) -> String {
        if let Some(s) = self.conf("secreto").as_str().filter(|s| !s.is_empty()) {
            return s.into();
        }
        let viejo = || {
            let v: Value = serde_json::from_slice(&std::fs::read(self.o.carpeta_vieja.as_ref()?.join("relay.json")).ok()?).ok()?;
            hex_de(&v["pc_secret"], 64).map(String::from)
        };
        let viejo = viejo();
        let del_exe = viejo.is_some();
        let s = viejo.unwrap_or_else(|| hex::encode(js::azar::<32>()));
        self.guardar(|c| {
            c.insert("secreto".into(), json!(s));
            c.insert("secretoDelExe".into(), json!(del_exe));
        });
        s
    }
    pub fn sala(&self) -> String {
        huella(&self.secreto())[..32].into()
    }
    fn url_relay(&self) -> String {
        let r = self.o.relay.clone().or(self.conf("relay").as_str().map(String::from)).unwrap_or(RELAY.into());
        r.trim().trim_end_matches('/').into()
    }
    /// Donde está publicada la página web del lector (para iPhone por Internet)
    fn pagina(&self) -> String {
        let p = self.o.pagina_web.clone().or(self.conf("paginaWeb").as_str().map(String::from)).unwrap_or_default();
        p.trim().trim_end_matches('/').into()
    }
    fn dispositivos(&self) -> Vec<Value> {
        self.conf("dispositivos").as_array().cloned().unwrap_or_default()
    }

    // ---------------- Lo que ve la pantalla "Lector celular" ----------------
    pub fn estado(&self) -> Value {
        let pagina = self.pagina();
        let e = mio(&self.e);
        let c = |k: &str| e.conf.get(k).cloned().unwrap_or(Value::Null);
        let disp: Vec<Value> = c("dispositivos").as_array().into_iter().flatten().map(|d| json!({ "id": d["id"], "equipo": d["equipo"], "nombre": d["nombre"], "creado": d["creado"], "visto": d["visto"] })).collect();
        json!({
            "encendido": e.encendido, "servidor": e.servidor, "error": e.error, "puerto": self.o.puerto, "ips": e.ips, "ip": e.ip, "relay": e.relay,
            "celulares": { "wifi": e.celulares[0], "usb": e.celulares[1], "internet": e.celulares[2] },
            "ultimos": e.ultimos, "adb": c("adb").as_str().unwrap_or(""), "usb": e.usb, "sinLlave": e.sin_llave,
            "secretoDelExe": c("secretoDelExe") == true, "paginaWeb": pagina, "dispositivos": disp,
        })
    }
    fn avisar(&self) {
        self.comun.pantalla.evento("lector:estado", self.estado());
    }
    fn cambia(&self, f: impl FnOnce(&mut Estado)) {
        f(&mut mio(&self.e));
        self.avisar();
    }
    fn llega(&self, o: Origen) {
        self.cambia(|e| e.celulares[o as usize] += 1);
    }
    fn se_va(&self, o: Origen, clave: &str) {
        mio(&self.acceso).sale(clave);
        self.cambia(|e| e.celulares[o as usize] = e.celulares[o as usize].saturating_sub(1));
    }

    // ---------------- Botones de la pantalla ----------------
    pub fn encender(self: &Arc<Self>) -> Value {
        let _t = mio(&self.turno);
        self.prender();
        self.estado()
    }
    fn prender(self: &Arc<Self>) {
        if mio(&self.e).servidor == "listo" {
            return;
        }
        let ips = ips_locales();
        self.cambia(|e| {
            e.servidor = "encendiendo";
            e.error.clear();
            e.ip = ip_principal(&ips);
            e.ips = ips.clone();
        });
        match self.servidor.encender(self, &ips) {
            Ok(()) => {
                self.cambia(|e| e.servidor = "listo");
                // Si otro programa tiene el puerto no se conecta al relay: los dos se quitarían la sala
                self.relay.encender(self);
                let yo = self.clone();
                std::thread::spawn(move || usb::conectar_callado(&yo.conf("adb"), yo.o.puerto));
            }
            Err(m) => self.cambia(|e| {
                e.servidor = if m.is_empty() { "ocupado" } else { "error" };
                e.error = if m.is_empty() { format!("El puerto {} lo está usando otro programa (¿el NUNO Lector .exe sigue abierto?).", self.o.puerto) } else { m };
            }),
        }
    }
    pub fn apagar(&self) {
        let _t = mio(&self.turno);
        self.quitar();
    }
    fn quitar(&self) {
        self.relay.apagar();
        self.servidor.apagar();
        self.cambia(|e| {
            e.celulares = [0; 3];
            e.servidor = "apagado";
            e.relay = "apagado";
        });
    }
    pub fn cambiar_encendido(self: &Arc<Self>, si: bool) -> Value {
        mio(&self.e).encendido = si;
        self.poner("encendido", json!(si));
        let _t = mio(&self.turno);
        if si { self.prender() } else { self.quitar() }
        self.estado()
    }
    pub fn prendido(&self) -> bool {
        mio(&self.e).encendido
    }
    pub fn reintentar(self: &Arc<Self>) -> Value {
        let _t = mio(&self.turno);
        self.quitar();
        if self.prendido() {
            self.prender();
        }
        self.estado()
    }
    /// Un QR nuevo para Internet: los celulares vinculados antes dejan de poder mandar nada
    pub fn nueva_vinculacion(self: &Arc<Self>) -> Value {
        let _t = mio(&self.turno);
        self.guardar(|c| {
            c.insert("secreto".into(), json!(hex::encode(js::azar::<32>())));
            c.insert("secretoDelExe".into(), json!(false));
            c.insert("dispositivos".into(), json!([]));
        });
        mio(&self.acceso).vaciar();
        if self.relay.apagar() {
            self.relay.encender(self);
        }
        self.avisar();
        self.estado()
    }
    /// Guarda dónde quedó publicada la página web (solo https). Vacío = quitarla.
    pub fn cambiar_pagina(&self, url: &str) -> Value {
        let u = url.trim().trim_end_matches('/');
        let limpia = if u.is_empty() {
            Some(String::new())
        } else if u.contains("://") {
            https(u)
        } else {
            https(&format!("https://{u}"))
        };
        let Some(limpia) = limpia else { return json!({ "ok": false, "mensaje": "La dirección no es válida. Debe empezar por https://", "estado": self.estado() }) };
        self.poner("paginaWeb", json!(limpia));
        self.avisar();
        json!({ "ok": true, "mensaje": if limpia.is_empty() { "Página quitada." } else { "Página guardada." }, "estado": self.estado() })
    }
    pub fn quitar_dispositivo(&self, id: &str) -> Value {
        let l: Vec<Value> = self.dispositivos().into_iter().filter(|d| d["id"] != id).collect();
        self.poner("dispositivos", json!(l));
        mio(&self.acceso).quitar_dispositivo(id);
        self.avisar();
        self.estado()
    }
    pub fn conectar_usb(&self) -> Value {
        let r = usb::conectar(&self.conf("adb"), self.o.puerto);
        self.cambia(|e| e.usb = r["mensaje"].as_str().unwrap_or("").into());
        r
    }
    pub fn elegir_adb(&self, ruta: &std::path::Path) -> Value {
        if ruta.is_file() {
            self.poner("adb", json!(ruta.to_string_lossy()));
            self.avisar();
        }
        self.estado()
    }
    pub fn qr(&self, modo: &str, ip: Option<&str>) -> Value {
        let (relay, puerto) = (self.url_relay(), self.o.puerto);
        let texto = match modo {
            "internet" if !relay.is_empty() => format!("{relay}/phone/{}?pair=nuno", self.sala()),
            // Sin la app: abre la página web ya apuntando al relay de esta caja
            "iphone" if !relay.is_empty() && !self.pagina().is_empty() => format!("{}/#{}/phone/{}", self.pagina(), relay.split_once("://").map_or(relay.as_str(), |x| x.1), self.sala()),
            "internet" | "iphone" => return json!({ "texto": "", "imagen": "" }),
            "usb" => format!("https://localhost:{puerto}?pair=nuno"),
            _ => {
                let e = mio(&self.e);
                let ip = ip.filter(|x| e.ips.iter().any(|y| y == x)).map(String::from).or(Some(e.ip.clone()).filter(|x| !x.is_empty())).unwrap_or_else(|| ip_principal(&ips_locales()));
                format!("https://{ip}:{puerto}?pair=nuno")
            }
        };
        json!({ "imagen": imagen_qr(&texto).unwrap_or_default(), "texto": texto })
    }

    // ---------------- Mensajes del celular ----------------
    /// Atiende un mensaje y devuelve lo que hay que contestarle (ya partido en trozos)
    fn recibir(&self, crudo: Value, origen: Origen, clave: &str) -> Vec<String> {
        let mut sale = Vec::new();
        self.atender(crudo, origen, clave, &mut |m: Value| sale.extend(trozos::partir(&m)));
        sale
    }
    fn atender(&self, data: Value, origen: Origen, clave: &str, contestar: &mut dyn FnMut(Value)) {
        let Some(tipo) = data["type"].as_str() else { return };
        let id = data["id"].as_str().map(|x| cortar(x, 40));
        let con_id = |mut v: Value| {
            if let Some(id) = &id {
                v["id"] = json!(id);
            }
            v
        };
        match tipo {
            "LOGIN" => return contestar(con_id(self.entrar(&data, origen, clave))),
            "LLAVE" => return contestar(self.con_llave(&data, clave)),
            "PING" => return contestar(json!({ "type": "PONG", "client_time": data["client_time"].as_f64().map_or(json!(0), js::valor_num), "server_time": js::ahora_ms() })),
            _ => {}
        }
        let Some(quien) = mio(&self.acceso).quien(clave, js::ahora_ms()) else {
            contestar(con_id(json!({ "type": "AUTH_REQUIRED" })));
            // Una app vieja no sabe pedir el PIN: la caja avisa que hay que actualizarla
            if data["web"] != true && ["SCAN", "VENTAS", "CATALOG_REQUEST", "TROZO"].contains(&tipo) {
                let antes = std::mem::replace(&mut mio(&self.e).sin_llave, js::ahora_ms());
                if js::ahora_ms() - antes > 5000 {
                    self.avisar();
                }
            }
            return;
        };
        match tipo {
            "TROZO" => {
                let junto = mio(&self.trozos).juntar(&data);
                if let Some(v) = junto {
                    self.atender(v, origen, clave, contestar);
                }
            }
            "SCAN" | "LOOKUP" => {
                let codigo = limpiar::codigo(&data["code"]);
                if codigo.is_empty() {
                    return;
                }
                let mut r = con_id(json!({ "type": "LOOKUP_RESULT", "code": codigo }));
                if tipo == "SCAN" {
                    let formato = Some(cortar(&limpiar::codigo(&data["format"]), 24)).filter(|f| !f.is_empty()).unwrap_or("CODE".into());
                    let lectura = json!({ "codigo": codigo, "formato": formato, "origen": origen.nombre() });
                    self.comun.pantalla.evento("lector:codigo", lectura.clone());
                    self.cambia(|e| {
                        let mut l = lectura;
                        l["hora"] = json!(js::ahora_ms());
                        e.ultimos.insert(0, l);
                        e.ultimos.truncate(12);
                    });
                    r["type"] = json!("SCAN_ACK");
                    r["status"] = json!("OK");
                }
                // El nombre y el precio, para que el celular los muestre. Lo que costó, solo a una administradora
                if let Some(p) = self.buscar(&codigo, quien.admin) {
                    r["producto"] = p;
                }
                contestar(r);
            }
            "VENTAS" => contestar(json!({ "type": "VENTAS_ACK", "resultados": self.ventas(&data["ventas"]) })),
            "PRODUCTOS_NUEVOS" => contestar(json!({ "type": "PRODUCTOS_ACK", "resultados": self.productos(&data["productos"]) })),
            "ENTRADA" => {
                if let Some(r) = self.entrada(&data["entrada"]) {
                    contestar(json!({ "type": "ENTRADA_ACK", "resultado": r }));
                }
            }
            "FORM_REQUEST" => {
                let f = self.comun.con(|t| t.db.as_ref().map(|_| (t.d.categorias.iter().filter(|c| c.activa).map(|c| c.nombre.clone()).collect::<Vec<_>>(), t.d.unidades.clone())));
                if let Some((c, u)) = f {
                    let lista = |l: Vec<String>, max| {
                        let mut vistos = HashSet::new();
                        l.into_iter().map(|x| limpiar::texto(&json!(x), max)).filter(|x| !x.is_empty() && vistos.insert(x.clone())).take(40).collect::<Vec<_>>()
                    };
                    // trozos: esta caja junta mensajes grandes (el celular puede mandarle productos con foto)
                    contestar(json!({ "type": "FORM_DATA", "categorias": lista(c, 40), "unidades": lista(u, 30), "trozos": true, "entradas": true }));
                }
            }
            "CATALOG_REQUEST" => self.catalogo(data["version"].as_str().unwrap_or(""), contestar),
            // La app no "teclea": el código siempre llega completo
            "SET_SUFFIX" => contestar(json!({ "type": "CONFIG_SYNC", "suffix": "enter" })),
            _ => {}
        }
    }

    fn entrar(&self, data: &Value, origen: Origen, clave: &str) -> Value {
        let mal = |m: &str| json!({ "type": "LOGIN_FAIL", "motivo": m });
        let (ahora, internet) = (js::ahora_ms(), origen == Origen::Internet);
        if let Err(falta) = mio(&self.acceso).intento(internet, clave, ahora) {
            return mal(&acceso::texto_espera(falta));
        }
        let (usuario, pin) = (limpiar::texto(&data["usuario"], 60), data["pin"].as_str().unwrap_or(""));
        let quien = self.comun.con(|t| t.db.as_ref().map(|_| plata::quien_entra(&t.d.empleados, &usuario, pin).map(|q| (limpiar::texto(&json!(q.nombre_completo), 60), q.rol == "administrador"))));
        let Some(quien) = quien else {
            let mut a = mio(&self.acceso);
            a.no_cuenta(internet);
            a.sale(clave);
            return mal(SIN_CONTESTAR);
        };
        let Some((nombre, admin)) = quien else {
            mio(&self.acceso).sale(clave);
            return mal("Usuario o PIN incorrecto.");
        };
        let mut r = json!({ "type": "LOGIN_OK", "nombre": nombre });
        let mut p = Persona { admin, dispositivo: None, vence: Some(ahora + SESION_WEB) };
        if data["recordar"] == true && data["web"] != true {
            let (llave, id) = (hex::encode(js::azar::<32>()), hex::encode(js::azar::<8>()));
            let equipo = Some(limpiar::texto(&data["equipo"], 40)).filter(|x| !x.is_empty()).unwrap_or("Celular".into());
            // En el computador no queda la llave, solo su huella
            let mut l = vec![json!({ "id": id, "equipo": equipo, "nombre": nombre, "admin": admin, "huella": huella(&llave), "creado": ahora, "visto": ahora })];
            l.extend(self.dispositivos());
            l.truncate(MAX_DISPOSITIVOS);
            self.poner("dispositivos", json!(l));
            r["llave"] = json!(llave);
            (p.dispositivo, p.vence) = (Some(id), None);
        }
        let mut a = mio(&self.acceso);
        a.acerto(internet, clave);
        a.entra(clave, p);
        drop(a);
        self.cambia(|e| e.sin_llave = 0);
        r
    }
    /// La app se presenta con la llave que le dio la caja
    fn con_llave(&self, data: &Value, clave: &str) -> Value {
        let h = hex_de(&data["llave"], 64).map(huella);
        let mut l = self.dispositivos();
        let Some(d) = h.and_then(|h| l.iter_mut().find(|d| d["huella"] == h.as_str())) else {
            mio(&self.acceso).sale(clave);
            return json!({ "type": "AUTH_REQUIRED", "llaveQuitada": true });
        };
        let nombre = d["nombre"].as_str().unwrap_or("").to_string();
        mio(&self.acceso).entra(clave, Persona { admin: d["admin"] == true, dispositivo: d["id"].as_str().map(String::from), vence: None });
        if js::ahora_ms() - d["visto"].as_i64().unwrap_or(0) > 60_000 {
            d["visto"] = json!(js::ahora_ms());
            self.poner("dispositivos", json!(l));
            self.avisar();
        }
        json!({ "type": "LOGIN_OK", "nombre": nombre, "conLlave": true })
    }

    // ---------------- Lo que contesta la caja ----------------
    /// None: no se sabe (la base está cerrada). null: no existe.
    fn buscar(&self, codigo: &str, admin: bool) -> Option<Value> {
        self.comun.con(|t| {
            t.db.as_ref()?;
            Some(t.d.por_codigo(codigo).filter(|p| p.activo).map_or(Value::Null, |p| {
                let mut v = json!({ "nombre": cortar(&p.nombre, 80), "precio": js::valor_num(p.precio_venta), "stock": js::valor_num(p.stock_actual) });
                if let Some(c) = p.lo_que_costo().filter(|c| admin && *c > 0.0) {
                    v["costo"] = js::valor_num(c);
                }
                v
            }))
        })
    }
    /// La lista de precios que el celular guarda para usarla con la caja apagada: [códigos, nombre, precio].
    /// La versión es una huella del contenido: si el celular ya la tiene, no se vuelve a mandar.
    fn catalogo(&self, version_celular: &str, contestar: &mut dyn FnMut(Value)) {
        let l: Vec<Value> = self.comun.con(|t| {
            let codigos = |p: &Producto| {
                let mut l: Vec<String> = Vec::new();
                for c in [p.codigo_barras.as_deref().unwrap_or(""), &p.sku, &p.id] {
                    let c = limpiar::codigo(&json!(c)).to_lowercase();
                    if !c.is_empty() && !l.contains(&c) {
                        l.push(c);
                    }
                }
                l
            };
            t.d.productos.iter().filter(|p| p.activo).map(|p| json!([codigos(p), cortar(&p.nombre, 80), js::valor_num(p.precio_venta)])).collect()
        });
        if l.is_empty() {
            return; // la caja no sabe todavía: el celular se queda con su copia
        }
        let version = hex::encode(sha1::Sha1::digest(json!(l).to_string()))[..16].to_string();
        if version == version_celular {
            return contestar(json!({ "type": "CATALOG_OK", "version": version, "total": l.len() }));
        }
        let partes = l.len().div_ceil(POR_PARTE);
        for (i, p) in l.chunks(POR_PARTE).enumerate() {
            contestar(json!({ "type": "CATALOG", "version": version, "parte": i, "partes": partes, "total": l.len(), "productos": p }));
        }
    }
    fn ventas(&self, crudas: &Value) -> Vec<Value> {
        let l = limpiar::ventas(crudas);
        let mut r = self.comun.con(|t| t.ventas_celular(&l));
        let nuevas: HashSet<String> = r.iter().filter(|x| x["nueva"] == true).filter_map(|x| x["id"].as_str().map(String::from)).collect();
        if !nuevas.is_empty() {
            let total: f64 = l.iter().filter(|v| nuevas.contains(&v.id)).map(|v| v.cantidad * v.precio).sum();
            self.comun.pantalla.evento("lector:ventas", json!({ "cuantas": nuevas.len(), "total": js::valor_num(total) }));
        }
        for x in &mut r {
            x.as_object_mut().map(|m| m.remove("nueva"));
        }
        r
    }
    fn productos(&self, crudos: &Value) -> Vec<Value> {
        let (l, malos) = limpiar::productos(crudos);
        let mut r = Vec::new();
        for n in l {
            let uno = self.comun.con(|t| {
                if t.db.is_none() {
                    return json!({ "estado": "espera", "motivo": "La caja no contestó" });
                }
                let q = n.code.to_lowercase();
                if let Some(ya) = t.d.productos.iter().find(|p| p.codigo_barras.as_deref().unwrap_or("").trim().to_lowercase() == q || p.sku.trim().to_lowercase() == q) {
                    let mut v = json!({ "estado": "existe", "nombre": cortar(&ya.nombre, 80) });
                    if !ya.activo {
                        v["motivo"] = json!("Ese código es de un producto desactivado");
                    }
                    return v;
                }
                let si = |t: String| Some(t).filter(|x| !x.is_empty());
                let costo = Some(n.costo).filter(|c| *c > 0.0);
                let p = Producto {
                    nombre: n.nombre,
                    unidad_medida: n.unidad,
                    precio_venta: n.precio,
                    precio_compra: costo,
                    costo,
                    stock_actual: n.unidades,
                    stock_minimo: n.minimo,
                    proveedor: si(n.proveedor),
                    descripcion: si(n.notas),
                    codigo_barras: Some(n.code),
                    imagen_url: n.foto,
                    ..Default::default()
                };
                match t.producto_celular(p, &n.categoria) {
                    Ok(p) => {
                        self.comun.pantalla.evento("lector:producto", json!({ "id": p.id, "nombre": p.nombre, "unidades": js::valor_num(p.stock_actual), "precio": js::valor_num(p.precio_venta) }));
                        json!({ "estado": "creado", "nombre": p.nombre })
                    }
                    Err(m) => json!({ "estado": "error", "motivo": cortar(&m, 100) }),
                }
            });
            let mut v = json!({ "id": n.id });
            v.as_object_mut().unwrap().extend(uno.as_object().cloned().unwrap_or_default());
            r.push(v);
        }
        r.extend(malos.into_iter().map(|id| json!({ "id": id, "estado": "error", "motivo": "Faltan datos: código, nombre o precio" })));
        r
    }
    fn entrada(&self, cruda: &Value) -> Option<Value> {
        let Some(x) = limpiar::entrada(cruda) else {
            return limpiar::id(&cruda["id"]).map(|id| json!({ "id": id, "estado": "error", "motivo": "El pedido llegó vacío", "filas": [] }));
        };
        let mut r = self.comun.con(|t| if t.db.is_some() { t.entrada_celular(&x) } else { json!({ "estado": "espera", "motivo": "La caja no contestó" }) });
        if r["nueva"] == true {
            self.comun.pantalla.evento("lector:entrada", json!(x.id));
        }
        r["id"] = json!(x.id);
        r.as_object_mut()?.remove("nueva");
        Some(r)
    }
}

/// El QR como imagen PNG de unos 520 píxeles
fn imagen_qr(texto: &str) -> Option<String> {
    let q = qrcode::QrCode::with_error_correction_level(texto, qrcode::EcLevel::M).ok()?;
    let n = q.width() + 2; // un cuadro blanco alrededor
    let c = (520 / n).max(1);
    let lado = n * c;
    let color = q.to_colors();
    let mut px = Vec::with_capacity(lado * lado);
    for y in 0..lado {
        for x in 0..lado {
            let (i, j) = (x / c, y / c);
            let negro = i > 0 && j > 0 && i < n - 1 && j < n - 1 && color[(j - 1) * (n - 2) + i - 1] == qrcode::Color::Dark;
            px.push(negro as u8);
        }
    }
    let mut b = Vec::new();
    let mut e = png::Encoder::new(&mut b, lado as u32, lado as u32);
    e.set_color(png::ColorType::Indexed);
    e.set_depth(png::BitDepth::Eight);
    e.set_palette(vec![0xff, 0xff, 0xff, 0x1c, 0x1c, 0x1e]);
    let mut w = e.write_header().ok()?;
    w.write_image_data(&px).ok()?;
    w.finish().ok()?;
    Some(format!("data:image/png;base64,{}", B64.encode(b)))
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn direcciones() {
        let l = |x: &[&str]| ip_principal(&x.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        assert_eq!(l(&["172.17.0.1", "192.168.1.40"]), "192.168.1.40");
        assert_eq!(l(&[]), "127.0.0.1");
        assert_eq!(https("https://Nuno-lector.pages.dev/x/").as_deref(), Some("https://nuno-lector.pages.dev/x"));
        assert!(https("http://inseguro.com").is_none() && https("https://a.com/?x=1").is_none() && https("https://").is_none());
        assert!(imagen_qr("https://192.168.1.40:8443?pair=nuno").unwrap().len() > 500);
    }
}
