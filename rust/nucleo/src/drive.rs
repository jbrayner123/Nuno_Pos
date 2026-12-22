//! Copias de seguridad en Google Drive, sin instalar nada: la persona da permiso en su navegador
//! y NUNO nunca ve su contraseña. Se pide el permiso más pequeño (drive.file): solo se ven los
//! archivos que creó NUNO. El permiso queda cifrado en datos/drive-cuenta.json (no entra en las copias).
use crate::cifrado::Cifrado;
use crate::comun::mio;
use crate::js::{self, para_url};
use crate::red;
use crate::respaldo::PREFIJO_AUTO;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const PERMISO: &str = "https://www.googleapis.com/auth/drive.file";
const CARPETA: &str = "NUNO Copias";
/// Se sube por partes: si se corta el internet, sigue donde iba. Google pide múltiplos de 256 KB
const PARTE: usize = 4 * 1024 * 1024;
const ESPERA_PERMISO: Duration = Duration::from_secs(300);
const SIN_RED: &str = "No hay conexión con Google. Revisa el internet.";
const RECONECTAR: &str = "Google pide que vuelvas a dar el permiso: toca \"Conectar con Google Drive\".";

#[derive(Debug)]
pub struct Falla {
    pub mensaje: String,
    /// Se arregla solo (no hay internet, Google está ocupado): se vuelve a intentar más tarde
    pub pasajera: bool,
}
impl From<&str> for Falla {
    fn from(m: &str) -> Self {
        Falla { mensaje: m.into(), pasajera: false }
    }
}
impl From<red::SinRed> for Falla {
    fn from(_: red::SinRed) -> Self {
        Falla { mensaje: SIN_RED.into(), pasajera: true }
    }
}
impl From<std::io::Error> for Falla {
    fn from(e: std::io::Error) -> Self {
        Falla { mensaje: format!("No se pudo leer o guardar la copia en este computador: {e}"), pasajera: false }
    }
}
type F<T> = Result<T, Falla>;

fn falla_de(estado: u16, v: &Value) -> Falla {
    let t = v.to_string();
    let tiene = |x: &str| t.contains(x);
    let m = if tiene("storageQuotaExceeded") {
        "Tu Google Drive está lleno. Libera espacio o conecta otra cuenta.".into()
    } else if tiene("accessNotConfigured") || tiene("SERVICE_DISABLED") {
        "Falta activar \"Google Drive API\" en el proyecto de Google (paso 2 de la guía).".into()
    } else if tiene("invalid_client") || tiene("unauthorized_client") {
        "El ID o el secreto de Google no son correctos. Revísalos en la guía.".into()
    } else if tiene("invalid_grant") || tiene("insufficientPermissions") || tiene("ACCESS_TOKEN_SCOPE_INSUFFICIENT") || estado == 401 {
        RECONECTAR.into()
    } else {
        format!("Google respondió con un error ({estado}).")
    };
    Falla { mensaje: m, pasajera: estado == 429 || estado >= 500 || tiene("ateLimitExceeded") }
}
fn json_de(r: &mut red::Respuesta) -> F<Value> {
    let mut b = Vec::new();
    r.cuerpo.by_ref().take(4 << 20).read_to_end(&mut b).map_err(|_| red::SinRed)?;
    Ok(serde_json::from_slice(&b).unwrap_or_default())
}
fn huella(p: &Path) -> F<String> {
    let (mut f, mut h) = (File::open(p)?, Sha256::new());
    std::io::copy(&mut f, &mut h)?;
    Ok(hex::encode(h.finalize()))
}
fn igual_huella(v: &Value, h: &str) -> bool {
    v["sha256Checksum"].as_str().is_none_or(|x| x.eq_ignore_ascii_case(h))
}
/// Deshace %20 y + de una dirección
fn de_url(t: &str) -> String {
    let (b, mut r, mut i) = (t.as_bytes(), Vec::new(), 0);
    while i < b.len() {
        match (b[i], b.get(i + 1..i + 3).and_then(|x| hex::decode(x).ok())) {
            (b'%', Some(x)) => {
                r.push(x[0]);
                i += 2;
            }
            (b'+', _) => r.push(b' '),
            (c, _) => r.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&r).into_owned()
}
fn formulario(l: &[(&str, &str)]) -> String {
    l.iter().map(|(k, v)| format!("{k}={}", para_url(v))).collect::<Vec<_>>().join("&")
}

struct Google {
    permiso: String,
    token: String,
    api: String,
    subir: String,
}

#[derive(Default)]
struct Memoria {
    token: Option<(String, i64)>,
    /// Cambia al empezar o cancelar una conexión: la anterior deja de esperar
    intento: u64,
    esperando: Option<String>,
    /// Cómo terminó la última conexión
    aviso: Value,
    avance: Option<(u64, u64)>,
}

/// La página de NUNO a la que Google devuelve a la persona, en este mismo computador
pub struct Espera {
    puerta: TcpListener,
    vuelta: String,
    estado: String,
    secreto: String,
    intento: u64,
}

pub struct Drive {
    archivo: PathBuf,
    cola: PathBuf,
    google: Google,
    cifrado: Cifrado,
    m: Mutex<Memoria>,
    /// Una sola subida a la vez
    turno: Mutex<()>,
}

impl Drive {
    pub fn nuevo(datos: &Path, url: Option<String>) -> Self {
        let g = |real: &str, camino: &str| format!("{}{camino}", url.as_deref().unwrap_or(real));
        let cola = datos.join("para-drive");
        // Lo que quedó a medias al cerrarse el programa
        for f in fs::read_dir(&cola).into_iter().flatten().flatten().filter(|f| f.path().extension().is_some_and(|x| x == "parcial")) {
            fs::remove_file(f.path()).ok();
        }
        Drive {
            archivo: datos.join("drive-cuenta.json"),
            cola,
            google: Google {
                permiso: g("https://accounts.google.com", "/o/oauth2/v2/auth"),
                token: g("https://oauth2.googleapis.com", "/token"),
                api: g("https://www.googleapis.com", "/drive/v3"),
                subir: g("https://www.googleapis.com", "/upload/drive/v3"),
            },
            cifrado: Cifrado::nuevo(datos),
            m: Mutex::default(),
            turno: Mutex::new(()),
        }
    }

    // ---------------- Lo que queda guardado ----------------
    fn leer(&self) -> Value {
        fs::read(&self.archivo).ok().and_then(|b| serde_json::from_slice(&b).ok()).filter(Value::is_object).unwrap_or(json!({}))
    }
    fn guardar(&self, v: &Value) -> F<()> {
        let t = self.archivo.with_extension("parcial");
        fs::write(&t, v.to_string())?;
        Ok(fs::rename(t, &self.archivo)?)
    }
    fn acceso(&self) -> Option<(String, String)> {
        let v = self.leer();
        Some((v["id"].as_str()?.into(), self.cifrado.abrir(&v["secreto"])?))
    }
    /// La cuenta conectada
    pub fn correo(&self) -> Option<String> {
        let v = self.leer();
        v["refresco"].is_object().then(|| v["correo"].as_str().unwrap_or("Google Drive").into())
    }
    pub fn estado(&self) -> Value {
        let m = mio(&self.m);
        json!({
            "configurado": self.leer()["id"].is_string(), "correo": self.correo(), "esperando": m.esperando, "aviso": m.aviso,
            "avance": m.avance.map(|(va, total)| json!({ "va": va, "total": total })), "pendiente": self.pendiente().is_some(),
        })
    }
    /// Los dos datos que da la página de Google al registrar el programa
    pub fn guardar_acceso(&self, id: &str, secreto: &str) -> F<()> {
        let (id, secreto) = (id.trim(), secreto.trim());
        if !id.ends_with(".apps.googleusercontent.com") || id.contains(char::is_whitespace) {
            return Err("Ese no es el ID de cliente: termina en \".apps.googleusercontent.com\".".into());
        }
        if secreto.len() < 10 || secreto.contains(char::is_whitespace) || secreto.contains(".apps.googleusercontent.com") {
            return Err("Ese no es el secreto del cliente: casi siempre empieza por \"GOCSPX-\".".into());
        }
        let mut v = self.leer();
        if v["id"] != id {
            v["refresco"] = Value::Null; // el permiso era para el otro
        }
        v["id"] = json!(id);
        v["secreto"] = self.cifrado.cerrar(secreto);
        self.guardar(&v)?;
        mio(&self.m).token = None;
        Ok(())
    }
    pub fn desconectar(&self) -> F<()> {
        self.cancelar();
        let mut v = self.leer();
        v["refresco"] = Value::Null;
        v["correo"] = Value::Null;
        self.guardar(&v)?;
        let mut m = mio(&self.m);
        (m.token, m.aviso) = (None, Value::Null);
        fs::remove_dir_all(&self.cola).ok();
        Ok(())
    }

    // ---------------- Dar permiso en el navegador ----------------
    /// Prepara todo y devuelve la dirección que se abre en el navegador
    pub fn empezar(&self) -> F<(Espera, String)> {
        let (id, _) = self.acceso().ok_or("Primero pega el ID y el secreto de Google (están en la guía).")?;
        let puerta = TcpListener::bind("127.0.0.1:0")?;
        puerta.set_nonblocking(true)?;
        let vuelta = format!("http://127.0.0.1:{}", puerta.local_addr()?.port());
        let (estado, secreto) = (hex::encode(js::azar::<16>()), URL_SAFE_NO_PAD.encode(js::azar::<48>()));
        let url = format!("{}?{}", self.google.permiso, formulario(&[
            ("client_id", &id), ("redirect_uri", &vuelta), ("response_type", "code"), ("scope", PERMISO), ("state", &estado),
            ("code_challenge", &URL_SAFE_NO_PAD.encode(Sha256::digest(&secreto))), ("code_challenge_method", "S256"),
            ("access_type", "offline"), ("prompt", "consent"),
        ]));
        let mut m = mio(&self.m);
        m.intento += 1;
        (m.esperando, m.aviso) = (Some(url.clone()), Value::Null);
        Ok((Espera { puerta, vuelta, estado, secreto, intento: m.intento }, url))
    }
    pub fn cancelar(&self) {
        let mut m = mio(&self.m);
        m.intento += 1;
        m.esperando = None;
    }
    /// Espera a que la persona toque "Permitir". None = se canceló desde NUNO.
    pub fn esperar(&self, e: Espera) -> Option<bool> {
        let r = self.esperar_permiso(&e);
        let mut m = mio(&self.m);
        if m.intento != e.intento {
            return None;
        }
        m.esperando = None;
        m.aviso = match &r {
            Ok(c) => json!({ "ok": true, "texto": format!("Conectado con {c}.") }),
            Err(f) => json!({ "ok": false, "texto": f.mensaje }),
        };
        Some(r.is_ok())
    }
    fn esperar_permiso(&self, e: &Espera) -> F<String> {
        let fin = Instant::now() + ESPERA_PERMISO;
        while Instant::now() < fin {
            if mio(&self.m).intento != e.intento {
                return Err("Cancelado.".into());
            }
            let Ok((c, _)) = e.puerta.accept() else {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            };
            c.set_nonblocking(false).ok();
            c.set_read_timeout(Some(Duration::from_secs(1))).ok();
            let mut linea = String::new();
            let mut l = BufReader::new(&c).take(8192);
            // Los navegadores a veces abren una conexión y no piden nada
            if l.read_line(&mut linea).is_err() || linea.is_empty() {
                continue;
            }
            while { let mut h = String::new(); l.read_line(&mut h).is_ok_and(|n| n > 2) } {}
            let camino = linea.split(' ').nth(1).unwrap_or("");
            let dato = |k: &str| camino.split_once('?')?.1.split('&').find_map(|x| x.strip_prefix(k)?.strip_prefix('=')).map(de_url);
            // Solo se acepta lo que viene de la página que abrió NUNO
            if dato("state").as_deref() != Some(&e.estado) {
                contestar(&c, 404, "Esta página ya no sirve", "Vuelve a NUNO e intenta de nuevo.");
                continue;
            }
            let r = match dato("code") {
                Some(codigo) => self.canjear(&codigo, e),
                None if dato("error").as_deref() == Some("access_denied") => Err("No se dio el permiso en Google. Si quieres conectarlo, intenta de nuevo y toca \"Permitir\".".into()),
                None => Err("Google no dio el permiso. Intenta de nuevo.".into()),
            };
            match &r {
                Ok(correo) => contestar(&c, 200, "¡Listo!", &format!("NUNO ya puede guardar las copias en el Google Drive de {}. Puedes cerrar esta página y volver al programa.", js::esc(correo))),
                Err(f) => contestar(&c, 200, "No se pudo conectar", &js::esc(&f.mensaje)),
            }
            return r;
        }
        Err("Pasaron 5 minutos sin dar el permiso. Si Google mostró un error, revisa el ID y el secreto en la guía.".into())
    }
    fn canjear(&self, codigo: &str, e: &Espera) -> F<String> {
        let (id, secreto) = self.acceso().ok_or(RECONECTAR)?;
        let v = self.pedir_token(&[("client_id", &id), ("client_secret", &secreto), ("code", codigo), ("code_verifier", &e.secreto), ("grant_type", "authorization_code"), ("redirect_uri", &e.vuelta)])?;
        if !v["scope"].as_str().unwrap_or(PERMISO).split(' ').any(|x| x == PERMISO) {
            return Err("Faltó marcar el permiso de Google Drive. Intenta de nuevo y déjalo marcado.".into());
        }
        let refresco = v["refresh_token"].as_str().ok_or("Google no dio un permiso que dure. Intenta de nuevo.")?;
        let quien = json_de(&mut self.api("GET", &format!("{}/about?fields=user(emailAddress)", self.google.api), &[], None, 30)?)?;
        if mio(&self.m).intento != e.intento {
            return Err("Cancelado.".into());
        }
        let correo = quien["user"]["emailAddress"].as_str().unwrap_or("Google Drive").to_string();
        let mut c = self.leer();
        c["refresco"] = self.cifrado.cerrar(refresco);
        c["correo"] = json!(correo);
        // Para no borrar nunca las copias que subió otro computador
        if !c["equipo"].is_string() {
            c["equipo"] = json!(hex::encode(js::azar::<8>()));
        }
        self.guardar(&c)?;
        Ok(correo)
    }
    fn pedir_token(&self, l: &[(&str, &str)]) -> F<Value> {
        let (estado, b) = red::pedir("POST", &self.google.token, &[("content-type", "application/x-www-form-urlencoded")], Some(formulario(l).as_bytes()), 30)?;
        let v: Value = serde_json::from_slice(&b).unwrap_or_default();
        let token = v["access_token"].as_str().filter(|_| estado == 200).ok_or_else(|| falla_de(estado, &v))?;
        mio(&self.m).token = Some((token.into(), js::ahora_ms() + (v["expires_in"].as_i64().unwrap_or(3600) - 60).max(30) * 1000));
        Ok(v)
    }
    fn token(&self) -> F<String> {
        if let Some((t, vence)) = mio(&self.m).token.clone() {
            if vence > js::ahora_ms() {
                return Ok(t);
            }
        }
        let refresco = self.cifrado.abrir(&self.leer()["refresco"]).ok_or(RECONECTAR)?;
        let (id, secreto) = self.acceso().ok_or(RECONECTAR)?;
        self.pedir_token(&[("client_id", &id), ("client_secret", &secreto), ("refresh_token", &refresco), ("grant_type", "refresh_token")])?;
        mio(&self.m).token.clone().map(|t| t.0).ok_or(RECONECTAR.into())
    }

    // ---------------- Los archivos ----------------
    /// Un pedido a Drive. Si el permiso de la hora venció, saca otro y repite una vez.
    fn api(&self, metodo: &str, url: &str, cabeceras: &[(&str, &str)], cuerpo: Option<&[u8]>, espera: u64) -> F<red::Respuesta> {
        for vez in 0.. {
            let t = format!("Bearer {}", self.token()?);
            let mut r = red::abrir(metodo, url, &[cabeceras, &[("authorization", &t)]].concat(), cuerpo, espera)?;
            match r.estado {
                200..=299 | 308 => return Ok(r),
                401 if vez == 0 => mio(&self.m).token = None,
                e => return Err(falla_de(e, &json_de(&mut r).unwrap_or_default())),
            }
        }
        unreachable!()
    }
    fn buscar(&self, q: &str) -> F<Vec<Value>> {
        let url = format!("{}/files?q={}&orderBy=createdTime%20desc&pageSize=200&fields=files(id,name,size,createdTime,sha256Checksum,appProperties)", self.google.api, para_url(q));
        Ok(json_de(&mut self.api("GET", &url, &[], None, 30)?)?["files"].as_array().cloned().unwrap_or_default())
    }
    /// Las copias que hay en Drive, la más nueva primero
    fn copias(&self) -> F<Vec<Value>> {
        let mut l = self.buscar("mimeType='application/zip' and trashed=false")?;
        l.retain(|f| f["name"].as_str().is_some_and(|n| n.starts_with(PREFIJO_AUTO)));
        l.sort_by(|a, b| b["name"].as_str().cmp(&a["name"].as_str())); // el nombre lleva la fecha
        Ok(l)
    }
    pub fn lista(&self) -> F<Value> {
        let yo = self.leer()["equipo"].clone();
        Ok(self.copias()?.iter().map(|f| {
            let p = &f["appProperties"];
            json!({ "id": f["id"], "nombre": f["name"], "bytes": f["size"].as_str().and_then(|n| n.parse::<u64>().ok()), "fecha": f["createdTime"], "aqui": p["equipo"] == yo, "equipo": p["nombre"] })
        }).collect())
    }
    fn carpeta(&self) -> F<Value> {
        let tipo = "application/vnd.google-apps.folder";
        if let Some(c) = self.buscar(&format!("name='{CARPETA}' and mimeType='{tipo}' and trashed=false"))?.first() {
            return Ok(c["id"].clone());
        }
        let c = json!({ "name": CARPETA, "mimeType": tipo }).to_string();
        Ok(json_de(&mut self.api("POST", &format!("{}/files?fields=id", self.google.api), &[("content-type", "application/json")], Some(c.as_bytes()), 30)?)?["id"].take())
    }

    /// La copia que está esperando para subir
    pub fn pendiente(&self) -> Option<PathBuf> {
        let mut l: Vec<PathBuf> = fs::read_dir(&self.cola).ok()?.flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|x| x == "zip")).collect();
        l.sort();
        l.pop()
    }
    /// Deja una copia lista para subir (`hacer` la escribe). Solo espera la más nueva.
    pub fn preparar(&self, hacer: impl FnOnce(&Path) -> Result<(), String>) -> F<()> {
        fs::create_dir_all(&self.cola)?;
        let nombre = format!("{PREFIJO_AUTO}{}.zip", chrono::Local::now().format("%Y-%m-%d_%H-%M-%S"));
        let parcial = self.cola.join(format!("{}.parcial", hex::encode(js::azar::<6>())));
        hacer(&parcial).map_err(|m| Falla { mensaje: m, pasajera: false })?;
        let lista = self.cola.join(nombre);
        fs::rename(parcial, &lista)?;
        for p in fs::read_dir(&self.cola)?.flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|x| x == "zip") && *p < lista) {
            fs::remove_file(p).ok();
        }
        Ok(())
    }
    /// Nadie está subiendo ahora
    pub fn libre(&self) -> bool {
        !matches!(self.turno.try_lock(), Err(std::sync::TryLockError::WouldBlock))
    }
    /// Sube la copia que espera, revisa que llegó igual y borra las viejas de este computador.
    /// Devuelve cuándo se hizo esa copia (None = no había nada esperando).
    pub fn subir(&self, dejar: usize, avance: &dyn Fn(u64, u64)) -> F<Option<Value>> {
        let _uno = mio(&self.turno);
        let Some(p) = self.pendiente() else { return Ok(None) };
        let hecha = fs::metadata(&p)?.modified()?.duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
        let r = self.subir_archivo(&p, &|va, total| {
            mio(&self.m).avance = Some((va, total));
            avance(va, total);
        });
        mio(&self.m).avance = None;
        let bytes = r?;
        fs::remove_file(&p).ok();
        // Que no se pueda borrar una vieja no daña la nueva
        let (yo, mut quedan) = (self.leer()["equipo"].clone(), 0);
        for f in self.copias().unwrap_or_default().iter().filter(|f| f["appProperties"]["equipo"] == yo) {
            let id = f["id"].as_str().unwrap_or("");
            if quedan < dejar || !id_seguro(id) || self.api("DELETE", &format!("{}/files/{id}", self.google.api), &[], None, 30).is_err() {
                quedan += 1;
            }
        }
        Ok(Some(json!({ "fecha": js::iso(hecha), "bytes": bytes, "quedan": quedan })))
    }
    fn subir_archivo(&self, p: &Path, avance: &dyn Fn(u64, u64)) -> F<u64> {
        let (mut f, h) = (File::open(p)?, huella(p)?);
        let total = f.metadata()?.len();
        let yo = self.leer()["equipo"].clone();
        let nombre = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "este computador".into());
        let datos = json!({ "name": p.file_name().unwrap_or_default().to_string_lossy(), "parents": [self.carpeta()?], "appProperties": { "equipo": yo, "nombre": js::cortar(&nombre, 60) } }).to_string();
        let largo = total.to_string();
        let abre = self.api("POST", &format!("{}/files?uploadType=resumable&fields=id,size,sha256Checksum", self.google.subir),
            &[("content-type", "application/json; charset=UTF-8"), ("x-upload-content-type", "application/zip"), ("x-upload-content-length", &largo)], Some(datos.as_bytes()), 30)?;
        let sitio = abre.lugar.filter(|l| l.starts_with(&self.google.subir)).ok_or("Google no aceptó la copia. Intenta de nuevo.")?;
        let (mut va, mut fallos, mut preguntar, mut parte) = (0u64, 0u64, false, vec![0; PARTE]);
        let final_ = loop {
            avance(va, total);
            let n = (total - va).min(PARTE as u64) as usize;
            let (rango, cuerpo) = if preguntar {
                (format!("bytes */{total}"), &[][..])
            } else {
                f.seek(SeekFrom::Start(va))?;
                f.read_exact(&mut parte[..n])?;
                (format!("bytes {va}-{}/{total}", va + n as u64 - 1), &parte[..n])
            };
            match self.api("PUT", &sitio, &[("content-range", &rango)], Some(cuerpo), 300) {
                Ok(mut r) if r.estado != 308 => break json_de(&mut r)?,
                Ok(r) => {
                    let llego = r.recibido.as_deref().and_then(|x| x.rsplit('-').next()?.parse::<u64>().ok()).map_or(0, |x| x + 1).min(total);
                    if llego > va { fallos = 0 } else if !preguntar { fallos += 1 }
                    (va, preguntar) = (llego, false);
                }
                // Se cortó: se pregunta hasta dónde llegó y se sigue desde ahí
                Err(x) if x.pasajera && fallos < 5 => {
                    fallos += 1;
                    preguntar = true;
                    std::thread::sleep(Duration::from_millis(fallos * fallos * 500));
                }
                Err(x) => return Err(x),
            }
            if fallos > 5 {
                return Err(red::SinRed.into());
            }
        };
        let tamano = final_["size"].as_str().and_then(|x| x.parse::<u64>().ok());
        if tamano.is_some_and(|x| x != total) || !igual_huella(&final_, &h) {
            if let Some(id) = final_["id"].as_str().filter(|x| id_seguro(x)) {
                self.api("DELETE", &format!("{}/files/{id}", self.google.api), &[], None, 30).ok();
            }
            return Err(Falla { mensaje: "La copia no llegó completa a Google Drive. Se vuelve a intentar.".into(), pasajera: true });
        }
        Ok(total)
    }
    /// Baja una copia y revisa que llegó completa. Devuelve dónde quedó.
    pub fn bajar(&self, id: &str, avance: &dyn Fn(u64, u64)) -> F<PathBuf> {
        if !id_seguro(id) {
            return Err("Copia no válida.".into());
        }
        let url = format!("{}/files/{id}", self.google.api);
        let v = json_de(&mut self.api("GET", &format!("{url}?fields=size,sha256Checksum"), &[], None, 30)?)?;
        let total = v["size"].as_str().and_then(|x| x.parse().ok()).unwrap_or(0);
        let mut r = self.api("GET", &format!("{url}?alt=media"), &[], None, 3600)?;
        fs::create_dir_all(&self.cola)?;
        let destino = self.cola.join("bajada.parcial");
        let (mut f, mut b, mut va) = (File::create(&destino)?, vec![0; 256 * 1024], 0u64);
        loop {
            let n = r.cuerpo.read(&mut b).map_err(|_| red::SinRed)?;
            if n == 0 {
                break;
            }
            f.write_all(&b[..n])?;
            va += n as u64;
            avance(va, total);
        }
        f.sync_all()?;
        if (total > 0 && va != total) || !igual_huella(&v, &huella(&destino)?) {
            fs::remove_file(&destino).ok();
            return Err("La copia no se bajó completa. Tus datos no cambiaron: intenta de nuevo.".into());
        }
        Ok(destino)
    }
}

fn id_seguro(id: &str) -> bool {
    (5..=128).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
fn contestar(mut c: &std::net::TcpStream, estado: u16, titulo: &str, texto: &str) {
    let h = format!("<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><title>NUNO Pet Shop</title><body style=\"font-family:system-ui,sans-serif;background:#f5f6fa;color:#1c1c1e;display:grid;place-items:center;min-height:90vh\"><main style=\"background:#fff;border-radius:28px;padding:40px;max-width:420px;text-align:center\"><h1>{titulo}</h1><p>{texto}</p></main></body></html>");
    write!(c, "HTTP/1.1 {estado} X\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: {}\r\ncache-control: no-store\r\nreferrer-policy: no-referrer\r\nconnection: close\r\n\r\n{h}", h.len()).ok();
}
