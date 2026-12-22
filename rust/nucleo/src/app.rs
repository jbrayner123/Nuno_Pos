//! NUNO completo, sin la ventana: junta todas las partes y contesta lo que piden las pantallas.
use crate::banos::Banos;
use crate::calculo::{self, avisos};
use crate::comun::{mio, Comun, Pantalla, Tarea};
use crate::drive::{Drive, Falla};
use crate::lector::{Lector, Opciones, PUERTO};
use crate::sesion::Sesion;
use crate::telegram::Telegram;
use crate::tienda::{buscar, Tienda};
use crate::tipos::Empleado;
use crate::voz::Voz;
use crate::{hw, imagenes, js, respaldo, xlsx};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

type R<T> = Result<T, String>;

const ZIP: (&str, &[&str]) = ("Copia de seguridad", &["zip"]);
/// Se juntan los cambios de unos segundos en un solo aviso
const ESPERA_STOCK: Duration = Duration::from_secs(4);
/// Documentos\NUNO Copias (en las pruebas, la que digan)
fn carpeta_local() -> Option<PathBuf> {
    if let Some(c) = std::env::var_os("NUNO_COPIAS_DIR") {
        return Some(c.into());
    }
    let casa = std::env::var_os("USERPROFILE").filter(|_| cfg!(windows) && std::env::var_os("NUNO_DATOS_DIR").is_none())?;
    Some(Path::new(&casa).join("Documents").join("NUNO Copias"))
}

/// Si de un golpe cambian muchísimos (al cargar una copia de seguridad) no es una venta: no se avisa
const MAX_DE_UN_GOLPE: usize = 10;

/// Dónde está cada cosa. Las variables de entorno son para las pruebas.
pub struct Lugares {
    pub datos: PathBuf,
    pub lector: PathBuf,
    pub voz: PathBuf,
}
impl Lugares {
    pub fn en(base: &Path) -> Lugares {
        let o = |v: &str, d: &str| std::env::var_os(v).map_or_else(|| base.join(d), PathBuf::from);
        Lugares { datos: o("NUNO_DATOS_DIR", "datos"), lector: o("NUNO_LECTOR_DIR", "lector"), voz: o("NUNO_VOZ_DIR", "voz") }
    }
}

pub struct Respuesta {
    pub estado: u16,
    pub tipo: &'static str,
    pub rango: Option<String>,
    /// Lo que nunca cambia (las fotos y los archivos de la app) se puede guardar
    pub guardar: bool,
    pub cuerpo: Vec<u8>,
}

pub struct Nuno {
    comun: Arc<Comun>,
    lector: Arc<Lector>,
    telegram: Telegram,
    banos: Banos,
    drive: Arc<Drive>,
    sesion: Mutex<Sesion>,
    voz: Voz,
    datos: PathBuf,
    version: String,
}

fn error(m: impl std::fmt::Display) -> Value {
    json!({ "ok": false, "error": m.to_string() })
}

fn cambiar(b: &[u8], de: &[u8], a: &[u8]) -> Vec<u8> {
    let (mut r, mut i) = (Vec::with_capacity(b.len() + 16), 0);
    while i < b.len() {
        if b[i] == de[0] && b[i..].starts_with(de) {
            r.extend_from_slice(a);
            i += de.len();
        } else {
            r.push(b[i]);
            i += 1;
        }
    }
    r
}

impl Nuno {
    pub fn abrir(l: Lugares, version: &str, pantalla: Arc<dyn Pantalla>) -> R<Arc<Nuno>> {
        let var = |v: &str| std::env::var(v).ok().filter(|x| !x.is_empty());
        std::fs::create_dir_all(&l.datos).map_err(|e| e.to_string())?;
        let (comun, tareas) = Comun::nuevo(Tienda::abrir(l.datos.clone())?, pantalla);
        let lector = Lector::nuevo(
            Opciones {
                carpeta: l.lector,
                carpeta_vieja: std::env::var_os("APPDATA").map(|a| Path::new(&a).join("NUNO-Lector")),
                puerto: var("NUNO_LECTOR_PUERTO").and_then(|p| p.parse().ok()).unwrap_or(PUERTO),
                relay: var("NUNO_RELAY_URL"),
                pagina_web: var("NUNO_PAGINA_WEB"),
            },
            comun.clone(),
        );
        let n = Arc::new(Nuno {
            telegram: Telegram::nuevo(&l.datos, var("NUNO_TELEGRAM_API")),
            banos: Banos::nuevo(&l.datos, var("NUNO_BANOS_URL")),
            drive: Arc::new(Drive::nuevo(&l.datos, var("NUNO_GOOGLE_URL"))),
            sesion: Mutex::new(Sesion::nueva(&l.datos)),
            voz: Voz::nueva(l.voz, var("NUNO_VOZ_ORIGEN")),
            datos: l.datos,
            version: version.into(),
            comun,
            lector,
        });
        let yo = n.clone();
        std::thread::spawn(move || yo.por_detras(tareas));
        if n.lector.prendido() {
            let yo = n.clone();
            std::thread::spawn(move || yo.lector.encender());
        }
        Ok(n)
    }
    /// Al cerrar la ventana
    pub fn cerrar(&self) {
        mio(&self.sesion).al_cerrar(js::ahora_ms());
        self.lector.apagar();
        self.comun.con(|t| t.cerrar());
    }

    // ---------------- Lo que se hace solo ----------------
    fn por_detras(self: Arc<Self>, tareas: Receiver<Tarea>) {
        let foto = || self.comun.con(|t| t.d.productos.iter().map(|p| (p.id.clone(), p.stock_actual)).collect::<HashMap<_, _>>());
        let mut antes = foto();
        self.cuadrar_drive();
        self.carpeta_de_siempre();
        let mut drive = Instant::now() + Duration::from_secs(20);
        let (mut stock, mut telegram, mut copia) = (None::<Instant>, Instant::now() + Duration::from_secs(60), Instant::now() + Duration::from_secs(20));
        loop {
            let toca = stock.unwrap_or(telegram).min(telegram).min(copia);
            match tareas.recv_timeout(toca.saturating_duration_since(Instant::now())) {
                Ok(Tarea::Telegram(m)) => {
                    self.telegram.enviar(&m, &Value::Null);
                }
                Ok(Tarea::RevisarStock) => stock = stock.or(Some(Instant::now() + ESPERA_STOCK)),
                Ok(Tarea::StockNuevo) => (antes, stock) = (foto(), None),
                // Se cerró la caja: se le cuenta a quien la cerró cómo quedó la copia
                Ok(Tarea::Copia) => {
                    let r = self.copia_automatica();
                    if r["ok"] != Value::Null {
                        self.comun.pantalla.evento("copia", r);
                    }
                }
                Ok(Tarea::Drive(bien)) => {
                    self.cuadrar_drive();
                    self.comun.pantalla.evento("drive", Value::Null);
                    if bien {
                        self.a_drive(None);
                    }
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            let ahora = Instant::now();
            if stock.is_some_and(|s| ahora >= s) {
                stock = None;
                if let Some(m) = self.aviso_stock(&antes) {
                    self.telegram.enviar(&m, &Value::Null);
                }
                antes = foto();
            }
            // Lo que no salió por falta de Internet se vuelve a intentar
            if ahora >= telegram {
                self.telegram.reintentar();
                telegram = Instant::now() + Duration::from_secs(60);
            }
            // Una copia de seguridad al día
            if ahora >= copia {
                let hoy = js::hoy_local();
                let (carpeta, nube) = self.comun.con(|t| (js::fecha_local(t.d.texto("copias_ultima")) != hoy && !t.d.texto("copias_carpeta").is_empty(), js::fecha_local(t.d.texto("drive_ultima")) != hoy));
                let espera = self.drive.pendiente().is_some_and(|p| p.to_string_lossy().contains(&format!("{}{hoy}", respaldo::PREFIJO_AUTO)));
                if carpeta {
                    self.copia_automatica();
                } else if nube && !espera {
                    self.a_drive(None);
                }
                copia = Instant::now() + Duration::from_secs(3600);
            }
            // La copia que no alcanzó a subir (sin internet, o se cerró el programa)
            if ahora >= drive {
                if self.drive.pendiente().is_some() && self.drive.correo().is_some() && self.drive.libre() {
                    let yo = self.clone();
                    std::thread::spawn(move || yo.subir_drive());
                }
                drive = Instant::now() + Duration::from_secs(300);
            }
        }
    }
    /// Los productos que bajaron de su mínimo o se agotaron desde la última vez
    fn aviso_stock(&self, antes: &HashMap<String, f64>) -> Option<String> {
        self.comun.con(|t| {
            let (mut pocos, mut agotados) = (vec![], vec![]);
            for p in t.d.productos.iter().filter(|p| p.activo) {
                match antes.get(&p.id).and_then(|a| avisos::cruce_stock(*a, p.stock_actual, p.stock_minimo)) {
                    Some(avisos::Cruce::Pocos) => pocos.push(t.d.para_aviso(p)),
                    Some(avisos::Cruce::Agotado) => agotados.push(t.d.para_aviso(p)),
                    None => {}
                }
            }
            if pocos.len() + agotados.len() > MAX_DE_UN_GOLPE {
                return None;
            }
            avisos::texto_stock(&pocos, &agotados, &avisos::prendidos(t.d.conf.get("telegram_avisos")), Some(&js::ahora_iso()))
        })
    }
    fn copia_automatica(self: &Arc<Self>) -> Value {
        let (carpeta, cuantas) = self.comun.con(|t| (t.d.texto("copias_carpeta").to_string(), t.d.conf.get("copias_guardar").and_then(Value::as_f64)));
        let mut r = if carpeta.is_empty() { json!({}) } else { self.copiar(&carpeta, cuantas) };
        // La USB no está puesta: al menos queda una en este computador
        if let Some(aqui) = carpeta_local().filter(|c| r["ok"] == false && *c != Path::new(&carpeta)) {
            let otra = self.en_carpeta(&aqui.to_string_lossy(), cuantas);
            if otra["ok"] == true {
                let falla = r["error"].take();
                r = otra;
                r["falla"] = falla;
            }
        }
        if self.drive.correo().is_some() {
            r["drive"] = json!(true);
            if r["ok"].is_null() {
                r["ok"] = json!(true);
            }
        }
        self.a_drive(r["ruta"].as_str().map(PathBuf::from));
        r
    }
    /// Si nunca se ha elegido carpeta, las copias van a Documentos\NUNO Copias.
    /// Vacía es distinto: alguien pidió no hacerlas.
    fn carpeta_de_siempre(&self) {
        if let Some(c) = carpeta_local() {
            self.comun.con(|t| {
                if t.d.conf.get("copias_carpeta").is_none_or(Value::is_null) {
                    t.hacer("updateConfiguracion", &json!({ "data": { "copias_carpeta": c.to_string_lossy() } })).ok();
                }
            });
        }
    }

    // ---------------- Google Drive ----------------
    /// Los ajustes dicen lo que de verdad pasa en este computador (la conexión no viaja en las copias)
    fn cuadrar_drive(&self) {
        let correo = self.drive.correo().unwrap_or_default();
        self.comun.con(|t| {
            if t.d.texto("drive_correo") != correo {
                t.hacer("updateConfiguracion", &json!({ "data": { "drive_correo": correo, "drive_desde": js::ahora_iso(), "drive_ultima": "", "drive_error": "" } })).ok();
            } else if !t.d.texto("drive_error").is_empty() && self.drive.estado()["aviso"]["ok"] == true {
                t.hacer("updateConfiguracion", &json!({ "data": { "drive_error": "" } })).ok();
            }
        });
    }
    /// Hace una copia para Drive (o usa la que se acaba de guardar en la carpeta) y la sube, sin que nadie espere
    fn a_drive(self: &Arc<Self>, ya: Option<PathBuf>) {
        if self.drive.correo().is_some() {
            let yo = self.clone();
            std::thread::spawn(move || match yo.preparar_drive(ya) {
                Ok(()) => yo.subir_drive(),
                Err(f) => yo.fallo_drive(&f),
            });
        }
    }
    fn preparar_drive(&self, ya: Option<PathBuf>) -> Result<(), Falla> {
        self.drive.preparar(|destino| match &ya {
            Some(r) => std::fs::copy(r, destino).map(|_| ()).map_err(|e| e.to_string()),
            None => self.comun.con(|t| respaldo::exportar(t.db.as_ref().ok_or("La base de datos está cerrada")?, &self.datos, destino)),
        })
    }
    fn subir_drive(&self) -> Value {
        let dejar = self.comun.con(|t| t.d.conf.get("copias_guardar").and_then(Value::as_f64)).filter(|n| *n >= 1.0).unwrap_or(5.0).min(30.0) as usize;
        let r = self.drive.subir(dejar, &self.avance_drive());
        let v = match r {
            Ok(Some(v)) => {
                self.comun.con(|t| t.hacer("updateConfiguracion", &json!({ "data": { "drive_ultima": v["fecha"], "drive_error": "" } })).ok());
                json!({ "ok": true, "bytes": v["bytes"], "quedan": v["quedan"] })
            }
            Ok(None) => json!({ "ok": true }),
            Err(f) => self.fallo_drive(&f),
        };
        self.comun.pantalla.evento("drive", Value::Null);
        v
    }
    fn fallo_drive(&self, f: &Falla) -> Value {
        // Sin internet no es un problema todavía: la copia espera y sube sola
        if !f.pasajera {
            self.comun.con(|t| {
                if t.d.texto("drive_error") != f.mensaje {
                    t.hacer("updateConfiguracion", &json!({ "data": { "drive_error": f.mensaje } })).ok();
                }
            });
        }
        json!({ "ok": false, "error": f.mensaje, "espera": f.pasajera })
    }
    fn avance_drive(&self) -> impl Fn(u64, u64) + '_ {
        let ultimo = std::cell::Cell::new(None::<Instant>);
        move |va, total| {
            if va == total || ultimo.get().is_none_or(|u| u.elapsed() > Duration::from_millis(200)) {
                ultimo.set(Some(Instant::now()));
                self.comun.pantalla.evento("drive:avance", json!({ "va": va, "total": total }));
            }
        }
    }
    fn pedir_drive(&self, que: &str, a: &Value) -> R<Value> {
        let t = |i: usize| a[i].as_str().unwrap_or("");
        let d = &self.drive;
        if que == "estado" {
            return Ok(d.estado());
        }
        if !self.comun.con(|t| t.usuario.as_ref().is_some_and(|u| u.rol == "administrador")) {
            return Err("Solo una administradora puede cambiar las copias en Google Drive.".into());
        }
        let anotar = |detalle: String| self.comun.con(|t| t.hacer("anotar", &json!({ "accion": "copia_seguridad", "entidad": "sistema", "entidad_id": "drive", "detalle": detalle })).ok());
        let r = match que {
            "guardarAcceso" => d.guardar_acceso(t(0), t(1)).map(|_| {
                self.cuadrar_drive();
                json!({ "ok": true })
            }),
            "conectar" => d.empezar().map(|(espera, url)| {
                self.comun.pantalla.hacer("abrirEnlace", &json!([url]));
                let (d, c) = (d.clone(), self.comun.clone());
                std::thread::spawn(move || {
                    if let Some(bien) = d.esperar(espera) {
                        if bien {
                            let detalle = format!("Google Drive conectado para las copias ({})", d.correo().unwrap_or_default());
                            c.con(|t| t.hacer("anotar", &json!({ "accion": "copia_seguridad", "entidad": "sistema", "entidad_id": "drive", "detalle": detalle })).ok());
                        }
                        c.encargar(Tarea::Drive(bien));
                    }
                });
                json!({ "ok": true })
            }),
            "cancelar" => {
                d.cancelar();
                Ok(json!({ "ok": true }))
            }
            "desconectar" => d.desconectar().map(|_| {
                self.cuadrar_drive();
                anotar("Google Drive desconectado de las copias".into());
                json!({ "ok": true })
            }),
            "copiar" => self.preparar_drive(None).map(|_| self.subir_drive()),
            "lista" => d.lista().map(|l| json!({ "ok": true, "copias": l })),
            "recuperar" => d.bajar(t(0), &self.avance_drive()).map(|p| {
                let r = self.importar_de(&p);
                std::fs::remove_file(p).ok();
                r
            }),
            _ => return Err(format!("No existe drive/{que}")),
        };
        Ok(r.unwrap_or_else(|f| error(f.mensaje)))
    }
    /// Hace una copia y anota cómo salió
    fn copiar(&self, carpeta: &str, cuantas: Option<f64>) -> Value {
        let r = self.en_carpeta(carpeta, cuantas);
        self.comun.con(|t| {
            let data = if r["ok"] == true { json!({ "copias_ultima": js::ahora_iso(), "copias_error": "" }) } else { json!({ "copias_error": r["error"] }) };
            t.hacer("updateConfiguracion", &json!({ "data": data })).ok();
        });
        r
    }
    fn en_carpeta(&self, carpeta: &str, cuantas: Option<f64>) -> Value {
        if carpeta_local().is_some_and(|c| c == Path::new(carpeta)) {
            std::fs::create_dir_all(carpeta).ok();
        }
        self.comun.con(|t| match &t.db {
            Some(db) => respaldo::automatica(db, &self.datos, carpeta, cuantas.filter(|n| *n >= 1.0).unwrap_or(5.0).min(30.0) as usize),
            None => error("La base de datos está cerrada"),
        })
    }

    // ---------------- Quién está usando la caja ----------------
    fn entra(&self, t: &mut Tienda, x: Option<Empleado>) -> Value {
        // Antes que cualquier pantalla pida baños: así usan la cuenta que le toca
        self.banos.perfil(x.as_ref().is_some_and(|x| x.rol == "administrador"));
        mio(&self.sesion).guardar(x.as_ref().map(|x| x.id.as_str()));
        t.usuario = x.clone();
        json!(x)
    }

    // ---------------- Lo que piden las pantallas ----------------
    /// `/api/<ruta>` con un JSON. Contesta {"ok": …} o {"error": "…"}
    pub fn atender(&self, ruta: &str, cuerpo: &[u8]) -> Vec<u8> {
        // La foto de una mascota llega tal cual, no como JSON
        if let Some(id) = ruta.strip_prefix("banos/subirFoto/") {
            return json!({ "ok": self.banos.subir_foto(id, cuerpo) }).to_string().into_bytes();
        }
        // Para la ventana las fotos guardadas están en /fotos/
        let cuerpo = &cambiar(cuerpo, b"\"/fotos/", b"\"nuno-img://")[..];
        let r = match if cuerpo.is_empty() { Ok(Value::Null) } else { serde_json::from_slice(cuerpo) } {
            Ok(a) => self.contestar(ruta, &a),
            Err(e) => Err(e.to_string()),
        };
        let r = r.map_or_else(|e| json!({ "error": e }), |v| json!({ "ok": v })).to_string();
        cambiar(r.as_bytes(), b"\"nuno-img://", b"\"/fotos/")
    }
    fn contestar(&self, ruta: &str, a: &Value) -> R<Value> {
        let t = |i: usize| a[i].as_str().unwrap_or("");
        let (grupo, que) = ruta.split_once('/').unwrap_or((ruta, ""));
        let l = &self.lector;
        let g = &self.telegram;
        Ok(match (grupo, que) {
            ("calcular", _) => return self.comun.con(|t| calculo::calcular(que, a, &t.d)),
            ("hacer", _) => {
                let (r, cambios) = self.comun.con_cambios(|t| t.hacer(que, a));
                json!({ "r": r?, "cambios": cambios })
            }
            // Lo que cambió desde el celular (o solo), en el orden en que pasó
            ("cambios", _) => json!(self.comun.con_cambios(|_| ()).1),
            ("todo", _) => self.comun.con_cambios(|t| t.d.a_json()).0?,
            ("entrar", _) => self.comun.con(|t| match t.entrar(a["usuario"].as_str().unwrap_or(""), a["pin"].as_str().unwrap_or("")) {
                Some(x) => self.entra(t, Some(x)),
                None => Value::Null,
            }),
            ("salir", _) => self.comun.con(|t| self.entra(t, None)),
            // Si se cerró hace menos de 20 minutos, entra la misma persona sin pedir PIN
            ("recuperar", _) => {
                let id = mio(&self.sesion).recuperar(js::ahora_ms());
                self.comun.con(|t| match id.and_then(|id| buscar(&t.d.empleados, &id).filter(|x| x.activo).cloned()) {
                    Some(x) => self.entra(t, Some(x)),
                    None => Value::Null,
                })
            }
            ("version", _) => json!(self.version),
            ("db", "exportarRespaldo") => self.exportar(),
            ("db", "importarRespaldo") => self.importar(),
            ("db", "elegirCarpetaCopias") => match self.comun.pantalla.elegir_carpeta("Elegir la carpeta para las copias de seguridad") {
                Some(r) => json!({ "ok": true, "ruta": r }),
                None => json!({ "ok": false, "cancelado": true }),
            },
            ("db", "copiaAutomatica") => self.copiar(t(0), a[1].as_f64()),
            ("drive", _) => return self.pedir_drive(que, a),
            ("banos", "estado") => self.banos.estado(),
            ("banos", "guardarCuenta") => self.banos.guardar_cuenta(t(0), t(1), t(2)),
            ("banos", "olvidarCuenta") => self.banos.olvidar_cuenta(t(0)),
            ("banos", "citas") => self.banos.citas(t(0), t(1)),
            ("banos", "rpc") => self.banos.rpc(t(0), &a[1]),
            ("banos", "servicios") => self.banos.servicios(),
            ("banos", "razas") => self.banos.razas(),
            ("banos", "enlaceWeb") => self.banos.enlace_web(t(0)),
            // Trae los clientes y mascotas de Nuno-Baños y los junta con los de la caja
            ("banos", "traerClientes") => {
                if self.banos.estado()["configurado"] != true {
                    return Ok(json!({ "ok": false }));
                }
                let r = self.banos.rpc("team_pets", &json!({}));
                if r["ok"] == true && r["datos"].is_array() {
                    self.comun.con(|t| t.hacer("fusionarBanos", &json!({ "lista": r["datos"] })))?;
                }
                json!({ "ok": r["ok"] })
            }
            ("telegram", "estado") => g.estado(),
            ("telegram", "guardarToken") => g.guardar_token(t(0)),
            ("telegram", "olvidar") => g.olvidar(),
            ("telegram", "nuevoCodigo") => g.nuevo_codigo(),
            ("telegram", "buscarPersonas") => g.buscar_personas(),
            ("telegram", "quitarPersona") => g.quitar_persona(t(0)),
            ("telegram", "enviar") => g.enviar(t(0), &a[1]),
            ("telegram", "mensajes") => g.mensajes(),
            ("telegram", "bajarAudio") => g.bajar_audio(t(0)),
            ("telegram", "responder") => g.responder(t(0), t(1)),
            ("lector", "estado") => l.estado(),
            ("lector", "encendido") => l.cambiar_encendido(a[0] == true),
            ("lector", "qr") => l.qr(t(0), a[1].as_str()),
            ("lector", "nuevaVinculacion") => l.nueva_vinculacion(),
            ("lector", "paginaWeb") => l.cambiar_pagina(t(0)),
            ("lector", "quitarDispositivo") => l.quitar_dispositivo(t(0)),
            ("lector", "usb") => l.conectar_usb(),
            ("lector", "reintentar") => l.reintentar(),
            ("lector", "buscarAdb") => match self.comun.pantalla.elegir_archivo("Busca el archivo adb.exe", ("adb", if cfg!(windows) { &["exe"] } else { &["*"] })) {
                Some(r) => l.elegir_adb(&r),
                None => l.estado(),
            },
            ("hw", "estado") => json!({ "ok": true, "version": self.version }),
            ("hw", "impresoras") => hw::impresoras(),
            ("hw", "cajon") => hw::cajon(&a[0]),
            ("hw", "prueba") => hw::prueba(&a[0]),
            ("hw", "recibo") => hw::recibo(&a[0]),
            ("impresora", "lista") => json!(hw::impresoras()["impresoras"].as_array().into_iter().flatten().map(|p| json!({ "nombre": p["nombre"], "visible": p["nombre"], "porDefecto": p["predeterminada"] })).collect::<Vec<_>>()),
            ("voz", "estado") => json!({ "modeloListo": self.voz.listo() }),
            ("excel", "exportarCuadres") => self.excel(&a[0]).unwrap_or_else(error),
            ("impresora" | "ventana", _) => self.comun.pantalla.hacer(que, a),
            _ => return Err(format!("No existe {ruta}")),
        })
    }

    fn exportar(&self) -> Value {
        let Some(ruta) = self.comun.pantalla.guardar_como("Guardar copia de seguridad", &format!("nuno-respaldo-{}.zip", js::hoy_local()), ZIP) else { return json!({ "ok": false, "cancelado": true }) };
        self.comun.con(|t| {
            let Some(db) = &t.db else { return error("La base de datos está cerrada") };
            if let Err(m) = respaldo::exportar(db, &self.datos, &ruta) {
                return error(m);
            }
            let detalle = format!("Copia de seguridad exportada en {}", ruta.display());
            t.hacer("anotar", &json!({ "accion": "copia_seguridad", "entidad": "sistema", "entidad_id": "respaldo", "detalle": detalle })).ok();
            json!({ "ok": true, "ruta": ruta })
        })
    }
    /// Reemplaza los datos por los de la copia. La pantalla recarga todo, salga bien o mal.
    fn importar(&self) -> Value {
        let Some(ruta) = self.comun.pantalla.elegir_archivo("Elegir copia de seguridad", ("Copia de seguridad", &["zip", "json"])) else { return json!({ "ok": false, "cancelado": true }) };
        self.importar_de(&ruta)
    }
    fn importar_de(&self, ruta: &Path) -> Value {
        let mut r = self.comun.con(|t| {
            let r = if ruta.extension().is_some_and(|x| x.eq_ignore_ascii_case("json")) {
                let leer = || -> R<Value> { serde_json::from_slice(&std::fs::read(ruta).map_err(|e| e.to_string())?).map_err(|e| e.to_string()) };
                match (leer(), &t.db) {
                    (Ok(v), Some(db)) => respaldo::importar_json(db, &self.datos, &v),
                    (Err(m), _) => error(m),
                    _ => error("La base de datos está cerrada"),
                }
            } else {
                t.cerrar(); // para poder cambiar el archivo
                respaldo::importar(ruta, &self.datos).map_or_else(error, |_| json!({ "ok": true }))
            };
            t.usuario = None;
            match t.reabrir() {
                Ok(()) => r,
                Err(m) => error(m),
            }
        });
        r["recargar"] = json!(true);
        self.cuadrar_drive();
        self.comun.encargar(Tarea::StockNuevo);
        r
    }
    fn excel(&self, libro: &Value) -> R<Value> {
        let bytes = xlsx::crear(&serde_json::from_value(libro.clone()).map_err(|e| e.to_string())?)?;
        let nombre = libro["nombreArchivo"].as_str().filter(|n| !n.is_empty()).unwrap_or("cuadres.xlsx");
        let Some(ruta) = self.comun.pantalla.guardar_como("Guardar Excel de cuadres", nombre, ("Excel", &["xlsx"])) else { return Ok(json!({ "ok": false, "cancelado": true })) };
        std::fs::write(&ruta, bytes).map_err(|e| e.to_string())?;
        Ok(json!({ "ok": true, "ruta": ruta }))
    }

    /// Cualquier dirección que abra la ventana. `web` da los archivos de las pantallas.
    pub fn servir(&self, camino: &str, rango: Option<&str>, cuerpo: &[u8], web: &dyn Fn(&str) -> Option<Vec<u8>>) -> Respuesta {
        let r = |estado, tipo, cuerpo| Respuesta { estado, tipo, rango: None, guardar: false, cuerpo };
        let camino = camino.split(['?', '#']).next().unwrap_or("/");
        if let Some(ruta) = camino.strip_prefix("/api/") {
            return r(200, "application/json; charset=utf-8", self.atender(ruta, cuerpo));
        }
        if let Some(x) = camino.strip_prefix("/fotos/") {
            return match imagenes::ruta(&self.datos, &format!("nuno-img://{x}")).and_then(|p| Some((tipo_de(p.to_str()?), std::fs::read(&p).ok()?))) {
                Some((t, b)) => Respuesta { guardar: true, ..r(200, t, b) },
                None => r(404, "text/plain; charset=utf-8", "No encontrado".into()),
            };
        }
        if let Some(x) = camino.strip_prefix("/voz/modelos/") {
            let ultimo = std::cell::Cell::new(Instant::now());
            let a = self.voz.servir(x, rango, &|va, total| {
                if ultimo.get().elapsed() > Duration::from_millis(200) || va == total {
                    ultimo.set(Instant::now());
                    self.comun.pantalla.evento("voz:avance", json!({ "archivo": x, "va": va, "total": total }));
                }
            });
            return Respuesta { rango: a.rango, ..r(a.estado, tipo_de(x), a.cuerpo) };
        }
        let x = if camino == "/" { "index.html" } else { camino.trim_start_matches('/') };
        match web(x) {
            Some(b) => Respuesta { guardar: x.starts_with("assets/"), ..r(200, tipo_de(x), b) },
            None => r(404, "text/plain; charset=utf-8", "No encontrado".into()),
        }
    }
}

fn tipo_de(ruta: &str) -> &'static str {
    match ruta.rsplit('.').next().unwrap_or("").to_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "wasm" => "application/wasm",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        _ => "application/octet-stream",
    }
}
