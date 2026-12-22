//! Conexión con Nuno-Baños (su base está en Supabase). La caja entra con una cuenta de
//! trabajadora y usa las MISMAS funciones que esa app: así la Agenda de la caja y la de
//! Nuno-Baños son una sola. Solo se permiten las funciones de PERMITIDAS.
//! La contraseña queda cifrada en datos/banos-cuenta.json (no entra en las copias).
use crate::cifrado::Cifrado;
use crate::js;
use crate::red;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

// Datos públicos del proyecto (los mismos que trae esa app). La clave "publishable" está hecha para
// ir dentro de las apps: la seguridad la ponen las reglas de su base.
const URL: &str = "https://nbqnfmannjxbigwmmwij.supabase.co";
const CLAVE: &str = "sb_publishable_6cpqx0IA26Mxlk6j_X3NrQ_fXu4Ly42";
const DOMINIO_CORREO: &str = "nunopetshop.app";
const MAX_FOTO: usize = 5 * 1024 * 1024;

const CAJA_ADMIN: &str = "Esa es una cuenta de administradora de Nuno-Baños. Para la caja (la que usan los cajeros) pon una cuenta normal; la de administradora va en \"Cuenta de administradora\".";
const CAJERO_ADMIN: &str = "La cuenta de Nuno-Baños de esta caja es de administradora y los cajeros solo pueden usar una cuenta normal. Pide a una administradora que la cambie en Administración.";

const PERMITIDAS: [&str; 16] = [
    "get_appointments", "search_pets", "client_pets", "find_client_by_phone", "create_client_with_pet", "add_pet_to_client",
    "create_appointment", "update_appointment", "set_appointment_status", "breed_minutes",
    // Ficha completa de la cita (igual que en Nuno-Baños)
    "set_pet_breed", "set_bath_note", "set_appointment_extras", "bath_log", "team_pets", "confirm_web_request",
];

/// "caja": la de los cajeros, siempre una cuenta NORMAL. "admin": opcional, la usan las administradoras.
#[derive(Clone, Copy, PartialEq)]
enum Cual {
    Caja,
    Admin,
}
impl Cual {
    fn de(t: &str) -> Cual {
        if t == "admin" { Cual::Admin } else { Cual::Caja }
    }
    fn nombre(self) -> &'static str {
        if self == Cual::Admin { "admin" } else { "caja" }
    }
}

#[derive(Clone)]
struct Sesion {
    token: String,
    vence: i64,
    admin: bool,
}
#[derive(Default)]
struct Falla {
    mensaje: String,
    sin_red: bool,
    vencida: bool,
    cruce: Value,
}
impl From<&str> for Falla {
    fn from(m: &str) -> Self {
        Falla { mensaje: m.into(), ..Default::default() }
    }
}
type F<T> = Result<T, Falla>;

fn mal(m: impl Into<String>) -> Value {
    json!({ "ok": false, "error": m.into() })
}
/// Nuno-Baños avisa un cruce de horario así: 'cruce:Luna|inicio|fin'
fn leer_cruce(m: &str) -> Option<Value> {
    let p: Vec<&str> = m.trim().strip_prefix("cruce:")?.rsplitn(3, '|').collect();
    let [fin, inicio, mascota] = p[..] else { return None };
    let f = |x: &str| x.parse::<i64>().ok().filter(|_| x.bytes().all(|b| b.is_ascii_digit())).map(|s| js::iso(s * 1000));
    Some(json!({ "mascota": mascota, "inicio": f(inicio)?, "fin": f(fin)? }))
}
fn mensaje_error(estado: u16, v: &Value, funcion: bool) -> String {
    if let Some(m) = v["message"].as_str().filter(|_| funcion) {
        if leer_cruce(m).is_some() {
            return "Ese horario se cruza con otra cita.".into();
        }
        // P0001 = mensajes propios de Nuno-Baños, ya escritos en español claro
        if v["code"] == "P0001" {
            return m.into();
        }
    }
    let t = v.to_string().to_lowercase();
    if estado == 400 && t.contains("invalid") {
        "Usuario o contraseña de Nuno-Baños incorrectos.".into()
    } else if t.contains("not confirmed") {
        "La cuenta de Nuno-Baños no está confirmada.".into()
    } else if estado == 401 || estado == 403 || t.contains("permiso") || t.contains("staff") {
        "Esa cuenta no tiene permiso en Nuno-Baños. Revisa que sea una trabajadora activa.".into()
    } else {
        format!("Nuno-Baños respondió con un error ({estado}).")
    }
}
fn correo_de(usuario: &str) -> String {
    let u = usuario.trim().to_lowercase();
    if u.contains('@') { u } else { format!("{u}@{DOMINIO_CORREO}") }
}
fn id_seguro(id: &str) -> bool {
    (8..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}
/// Archivos que manda la página web: carpeta/archivo sin ".."
fn ruta_segura(p: &str) -> bool {
    let es = |s: &str, punto: bool| !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-' || (punto && b == b'.'));
    let mut partes = p.split('/');
    !p.contains("..") && p.contains('/') && es(partes.next().unwrap_or(""), false) && partes.all(|s| es(s, true))
}

#[derive(Clone, Copy)]
enum Cuerpo<'a> {
    Nada,
    Json(&'a Value),
    Foto(&'a [u8]),
}

#[derive(Default)]
struct Memoria {
    sesiones: [Option<Sesion>; 2],
    /// Quién usa la caja ahora (por defecto, el más limitado)
    admin: bool,
}

pub struct Banos {
    carpeta: PathBuf,
    url: String,
    cifrado: Cifrado,
    m: Mutex<Memoria>,
    entrando: Mutex<()>,
}

impl Banos {
    pub fn nuevo(carpeta: &Path, url: Option<String>) -> Self {
        Banos { carpeta: carpeta.into(), url: url.unwrap_or(URL.into()), cifrado: Cifrado::nuevo(carpeta), m: Mutex::default(), entrando: Mutex::new(()) }
    }
    fn m(&self) -> std::sync::MutexGuard<'_, Memoria> {
        self.m.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn ruta(&self, c: Cual) -> PathBuf {
        self.carpeta.join(if c == Cual::Admin { "banos-cuenta-admin.json" } else { "banos-cuenta.json" })
    }
    fn cuenta(&self, c: Cual) -> Option<(String, String)> {
        let v: Value = serde_json::from_slice(&std::fs::read(self.ruta(c)).ok()?).ok()?;
        Some((v["usuario"].as_str().filter(|u| !u.is_empty())?.into(), self.cifrado.abrir(&v["clave"])?))
    }
    fn pedir(&self, metodo: &str, camino: &str, token: Option<&str>, cuerpo: Cuerpo) -> F<Value> {
        let bearer = token.map(|t| format!("Bearer {t}"));
        let mut c = vec![("apikey", CLAVE), ("content-type", if matches!(cuerpo, Cuerpo::Foto(_)) { "image/jpeg" } else { "application/json" })];
        if let Some(b) = &bearer {
            c.push(("authorization", b));
        }
        let texto;
        let (bytes, espera) = match cuerpo {
            Cuerpo::Nada => (None, 15),
            Cuerpo::Json(v) => {
                texto = v.to_string();
                (Some(texto.as_bytes()), 15)
            }
            Cuerpo::Foto(b) => {
                c.extend([("x-upsert", "true"), ("cache-control", "3600")]);
                (Some(b), 60)
            }
        };
        let (estado, b) = red::pedir(metodo, &format!("{}{camino}", self.url), &c, bytes, espera)
            .map_err(|_| Falla { sin_red: true, ..Falla::from("No hay conexión con Nuno-Baños. Revisa el internet.") })?;
        let v: Value = serde_json::from_slice(&b).unwrap_or_default();
        if (200..300).contains(&estado) {
            return Ok(v);
        }
        let funcion = camino.starts_with("/rest/");
        Err(Falla {
            mensaje: mensaje_error(estado, &v, funcion),
            sin_red: false,
            vencida: estado == 401 || v.to_string().to_lowercase().contains("jwt"),
            cruce: v["message"].as_str().filter(|_| funcion).and_then(leer_cruce).unwrap_or(Value::Null),
        })
    }
    fn entrar(&self, usuario: &str, clave: &str) -> F<Sesion> {
        let v = self.pedir("POST", "/auth/v1/token?grant_type=password", None, Cuerpo::Json(&json!({ "email": correo_de(usuario), "password": clave })))?;
        let token = v["access_token"].as_str().ok_or("Nuno-Baños no devolvió una sesión.")?.to_string();
        // ¿Es de administradora? (los cajeros no pueden usar una así)
        let admin = self.pedir("POST", "/rest/v1/rpc/is_admin", Some(&token), Cuerpo::Json(&json!({})))? == true;
        let dura = v["expires_in"].as_i64().filter(|x| *x > 0).unwrap_or(3600);
        Ok(Sesion { token, vence: js::ahora_ms() + (dura - 60).max(60) * 1000, admin })
    }
    /// La cuenta que toca según quién usa la caja
    fn activa(&self) -> Cual {
        if self.m().admin && self.cuenta(Cual::Admin).is_some() { Cual::Admin } else { Cual::Caja }
    }
    fn token(&self) -> F<String> {
        let _uno = self.entrando.lock().unwrap_or_else(|e| e.into_inner());
        let c = self.activa();
        let ya = self.m().sesiones[c as usize].clone().filter(|s| s.vence > js::ahora_ms());
        let s = match ya {
            Some(s) => s,
            None => {
                let (u, clave) = self.cuenta(c).ok_or("Falta conectar la cuenta de Nuno-Baños de la caja (en Administración).")?;
                let s = self.entrar(&u, &clave)?;
                self.m().sesiones[c as usize] = Some(s.clone());
                s
            }
        };
        if c == Cual::Caja && s.admin && !self.m().admin {
            return Err(CAJERO_ADMIN.into());
        }
        Ok(s.token)
    }
    /// Hace el pedido; si la sesión venció, entra de nuevo y lo repite UNA vez
    /// (solo en ese caso, para no crear citas dobles)
    fn con(&self, metodo: &str, camino: &str, cuerpo: Cuerpo) -> F<Value> {
        match self.pedir(metodo, camino, Some(&self.token()?), cuerpo) {
            Err(f) if f.vencida => {
                let c = self.activa();
                self.m().sesiones[c as usize] = None;
                self.pedir(metodo, camino, Some(&self.token()?), cuerpo)
            }
            r => r,
        }
    }

    pub fn estado(&self) -> Value {
        let (caja, admin) = (self.cuenta(Cual::Caja).map(|c| c.0), self.cuenta(Cual::Admin).map(|c| c.0));
        let activa = if self.m().admin && admin.is_some() { &admin } else { &caja };
        json!({ "configurado": activa.is_some(), "usuario": activa, "caja": caja, "admin": admin })
    }
    pub fn perfil(&self, admin: bool) {
        self.m().admin = admin;
    }
    /// Prueba la cuenta y, si entra, la guarda. Con "auto" se decide sola: una de administradora
    /// queda como "admin" y una normal como la de la caja (que nunca puede ser de administradora).
    pub fn guardar_cuenta(&self, usuario: &str, clave: &str, cual: &str) -> Value {
        let u = usuario.trim();
        if u.is_empty() || clave.is_empty() {
            return mal("Escribe el usuario y la contraseña.");
        }
        let s = match self.entrar(u, clave) {
            Ok(s) => s,
            Err(f) => return mal(f.mensaje),
        };
        let c = if cual.is_empty() || cual == "auto" { if s.admin { Cual::Admin } else { Cual::Caja } } else { Cual::de(cual) };
        if c == Cual::Caja && s.admin {
            return json!({ "ok": false, "error": CAJA_ADMIN, "esAdmin": true });
        }
        if let Err(e) = std::fs::write(self.ruta(c), json!({ "usuario": u, "clave": self.cifrado.cerrar(clave) }).to_string()) {
            return mal(format!("No se pudo guardar la cuenta: {e}"));
        }
        self.m().sesiones[c as usize] = Some(s);
        json!({ "ok": true, "cual": c.nombre() })
    }
    pub fn olvidar_cuenta(&self, cual: &str) -> Value {
        let c = Cual::de(cual);
        self.m().sesiones[c as usize] = None;
        std::fs::remove_file(self.ruta(c)).ok();
        json!({ "ok": true })
    }
    pub fn rpc(&self, nombre: &str, params: &Value) -> Value {
        if !PERMITIDAS.contains(&nombre) {
            return mal("Esa acción no está permitida desde el POS.");
        }
        let vacio = json!({});
        let p = if params.is_object() { params } else { &vacio };
        match self.con("POST", &format!("/rest/v1/rpc/{nombre}"), Cuerpo::Json(p)) {
            Ok(datos) => json!({ "ok": true, "datos": datos }),
            Err(f) => json!({ "ok": false, "error": f.mensaje, "cruce": f.cruce, "sinRed": f.sin_red }),
        }
    }
    /// Citas entre dos instantes (ISO)
    pub fn citas(&self, desde: &str, hasta: &str) -> Value {
        let mut r = self.rpc("get_appointments", &json!({ "p_from": desde, "p_to": hasta }));
        if r["ok"] != true {
            return mal(r["error"].as_str().unwrap_or(""));
        }
        let d = r["datos"].take();
        json!({ "ok": true, "citas": if d.is_array() { d } else { json!([]) } })
    }
    pub fn razas(&self) -> Value {
        match self.con("GET", "/rest/v1/breeds?select=id,name,minutes&active=eq.true&order=sort,name", Cuerpo::Nada) {
            Ok(v) => json!({ "ok": true, "razas": v.as_array().into_iter().flatten().map(|r| json!({
                "id": r["id"].as_str().map(String::from).unwrap_or(r["id"].to_string()), "nombre": r["name"],
                "minutos": r["minutes"].as_f64().filter(|m| *m > 0.0).map_or(json!(60), js::valor_num),
            })).collect::<Vec<_>>() }),
            Err(f) => mal(f.mensaje),
        }
    }
    /// Los servicios ("Baño", "Baño y corte"…) que usa Nuno-Baños al agendar
    pub fn servicios(&self) -> Value {
        match self.con("GET", "/rest/v1/service_types?select=id,name&order=created_at", Cuerpo::Nada) {
            Ok(v) => json!({ "ok": true, "servicios": v.as_array().into_iter().flatten().map(|r| r["name"].clone()).collect::<Vec<_>>() }),
            Err(f) => mal(f.mensaje),
        }
    }
    /// La foto se sube al mismo lugar que usa Nuno-Baños: así se ve también en el celular
    pub fn subir_foto(&self, mascota: &str, foto: &[u8]) -> Value {
        if !id_seguro(mascota) {
            return mal("Mascota no válida.");
        }
        if foto.len() < 100 {
            return mal("La foto está vacía.");
        }
        if foto.len() > MAX_FOTO {
            return mal("La foto es muy pesada (máximo 5 MB).");
        }
        let hecho = || {
            self.con("POST", &format!("/storage/v1/object/pets/{mascota}.jpg"), Cuerpo::Foto(foto))?;
            let url = format!("{}/storage/v1/object/public/pets/{mascota}.jpg?v={}", self.url, js::ahora_ms());
            let c = json!({ "p_pet_id": mascota, "p_url": url });
            self.con("POST", "/rest/v1/rpc/set_pet_photo", Cuerpo::Json(&c))?;
            Ok::<_, Falla>(url)
        };
        hecho().map_or_else(|f| mal(f.mensaje), |url| json!({ "ok": true, "url": url }))
    }
    /// Enlace temporal (1 hora) para la foto o el audio que mandó la página web
    pub fn enlace_web(&self, ruta: &str) -> Value {
        if !ruta_segura(ruta) {
            return mal("Archivo no válido.");
        }
        let c = json!({ "expiresIn": 3600 });
        match self.con("POST", &format!("/storage/v1/object/sign/web_uploads/{ruta}"), Cuerpo::Json(&c)) {
            Ok(v) => match v["signedURL"].as_str().or(v["signedUrl"].as_str()) {
                Some(u) if u.starts_with("http") => json!({ "ok": true, "url": u }),
                Some(u) => json!({ "ok": true, "url": format!("{}/storage/v1{u}", self.url) }),
                None => mal("Nuno-Baños no devolvió el archivo."),
            },
            Err(f) => mal(f.mensaje),
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn cruces_y_rutas() {
        assert_eq!(leer_cruce("cruce:Luna|1800000000|1800003600").unwrap()["mascota"], "Luna");
        assert!(leer_cruce("otra cosa").is_none() && leer_cruce("cruce:a|x|1").is_none());
        assert!(ruta_segura("web_1/foto-2.jpg") && !ruta_segura("a/../b") && !ruta_segura("foto.jpg") && !ruta_segura("a//b"));
        assert_eq!(correo_de(" CajaPos "), "cajapos@nunopetshop.app");
        assert_eq!(mensaje_error(400, &json!({ "code": "P0001", "message": "Falta la raza" }), true), "Falta la raza");
    }
}
