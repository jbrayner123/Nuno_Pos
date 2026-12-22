//! Avisos por Telegram. Una administradora crea un bot con @BotFather y pega su token.
//! Cada persona que quiera avisos le escribe al bot el código que muestra la caja: así
//! nadie más puede conectarse aunque encuentre el bot.
//! El token queda cifrado en datos/telegram.json (no entra en las copias de seguridad).
use crate::cifrado::Cifrado;
use crate::js::{self, cortar};
use crate::red;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

const MAX_TEXTO: usize = 3500; // Telegram acepta 4096; se deja margen
const MAX_PENDIENTES: usize = 30;
const MAX_AUDIO: usize = 3 * 1024 * 1024;
const VIDA_CODIGO: i64 = 15 * 60_000;
const SIN_RED: &str = "No hay conexión con Telegram. Revisa el internet.";
const BIENVENIDA: &str = "🐾 <b>¡Listo, ya estás conectada!</b>\n\nDesde ahora te llegan aquí los avisos de <b>NUNO Pet Shop</b>:\n📦 productos que se agotan o quedan pocos\n🧾 el resumen cuando se cierra la caja\n💌 clientes habituales que hace rato no vienen\n\n⏰ <b>Recordatorios:</b> mándame un audio o escríbeme, por ejemplo <i>«Recuérdame mañana a las 3 llamar a Agroventa»</i>, y te aviso aquí y en la caja. Escribe <b>ayuda</b> para ver más.";

pub fn token_valido(t: &str) -> bool {
    let Some((n, s)) = t.trim().split_once(':') else { return false };
    (5..=15).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit()) && (30..=60).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

enum Falla {
    Red,
    Bloqueado,
    Otra(String),
}
impl Falla {
    fn texto(&self) -> String {
        match self {
            Falla::Red => SIN_RED.into(),
            Falla::Bloqueado => "Esa persona bloqueó el bot o borró el chat.".into(),
            Falla::Otra(m) => m.clone(),
        }
    }
}

fn mal(m: impl Into<String>) -> Value {
    json!({ "ok": false, "error": m.into() })
}
fn entero(v: &Value) -> i64 {
    v.as_i64().or_else(|| v.as_str()?.trim().parse().ok()).unwrap_or(0)
}

#[derive(Default, Clone)]
struct Guardado {
    token: Option<String>,
    bot: Option<String>,
    chats: Vec<Map<String, Value>>,
    offset: i64,
}
#[derive(Clone)]
struct Pendiente {
    texto: String,
    botones: Vec<Value>,
}
#[derive(Default)]
struct Memoria {
    /// Mensajes que no salieron (sin internet): se reintentan solos
    pendientes: Vec<Pendiente>,
    codigo: Option<(String, i64)>,
    /// Lo que escribieron las personas conectadas, esperando a que la caja lo lea
    entrantes: Vec<Value>,
}

pub struct Telegram {
    ruta: PathBuf,
    api: String,
    cifrado: Cifrado,
    m: Mutex<Memoria>,
    archivo: Mutex<()>,
    leyendo: Mutex<()>,
    mandando: Mutex<()>,
}

impl Telegram {
    pub fn nuevo(carpeta: &Path, api: Option<String>) -> Self {
        Telegram {
            ruta: carpeta.join("telegram.json"),
            api: api.unwrap_or("https://api.telegram.org".into()),
            cifrado: Cifrado::nuevo(carpeta),
            m: Mutex::default(),
            archivo: Mutex::new(()),
            leyendo: Mutex::new(()),
            mandando: Mutex::new(()),
        }
    }
    fn m(&self) -> MutexGuard<'_, Memoria> {
        self.m.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn leer(&self) -> Guardado {
        let v: Value = std::fs::read(&self.ruta).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let Some(token) = self.cifrado.abrir(&v["token"]) else { return Guardado::default() };
        Guardado {
            token: Some(token),
            bot: v["bot"].as_str().map(String::from),
            chats: v["chats"].as_array().into_iter().flatten().filter(|c| entero(&c["id"]) != 0).filter_map(|c| c.as_object().cloned()).collect(),
            offset: entero(&v["offset"]),
        }
    }
    fn guardar(&self, g: &Guardado) -> Result<(), String> {
        let v = json!({ "token": g.token.as_deref().map(|t| self.cifrado.cerrar(t)), "bot": g.bot, "chats": g.chats, "offset": g.offset });
        let tmp = self.ruta.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(&v).unwrap_or_default()).and_then(|_| std::fs::rename(&tmp, &self.ruta)).map_err(|e| format!("No se pudo guardar la cuenta de Telegram: {e}"))
    }
    /// Lee, cambia y guarda sin que otro hilo se meta en la mitad
    fn cambiar(&self, f: impl FnOnce(&mut Guardado)) -> Result<(), String> {
        let _a = self.archivo.lock().unwrap_or_else(|e| e.into_inner());
        let mut g = self.leer();
        if g.token.is_none() {
            return Ok(()); // la quitaron mientras tanto
        }
        f(&mut g);
        self.guardar(&g)
    }

    fn llamar(&self, token: &str, metodo: &str, cuerpo: Value) -> Result<Value, Falla> {
        let (estado, b) = red::pedir("POST", &format!("{}/bot{token}/{metodo}", self.api), &[("content-type", "application/json")], Some(cuerpo.to_string().as_bytes()), 15).map_err(|_| Falla::Red)?;
        let mut v: Value = serde_json::from_slice(&b).unwrap_or_default();
        if estado == 200 && v["ok"] == true {
            return Ok(v["result"].take());
        }
        Err(match estado {
            500.. => Falla::Red, // Telegram está caído: se guarda y se reintenta
            401 | 404 => Falla::Otra("Telegram no reconoce ese token. Cópialo otra vez de @BotFather.".into()),
            403 => Falla::Bloqueado,
            409 => Falla::Otra("Este bot está conectado a otro programa (webhook). Usa un bot solo para la caja.".into()),
            n => Falla::Otra(format!("Telegram respondió con un error ({n}).")),
        })
    }
    fn mensaje(&self, token: &str, chat: i64, texto: &str, botones: &[Value]) -> Result<Value, Falla> {
        let mut c = json!({ "chat_id": chat, "text": texto, "parse_mode": "HTML", "link_preview_options": { "is_disabled": true } });
        if !botones.is_empty() {
            c["reply_markup"] = json!({ "inline_keyboard": botones.iter().map(|b| [b]).collect::<Vec<_>>() });
        }
        self.llamar(token, "sendMessage", c)
    }

    pub fn configurado(&self) -> bool {
        self.ruta.exists()
    }
    pub fn estado(&self) -> Value {
        let g = self.leer();
        let m = self.m();
        json!({
            "configurado": g.token.is_some(),
            "bot": g.bot,
            "chats": g.chats.iter().map(|c| json!({ "id": entero(&c["id"]).to_string(), "nombre": c.get("nombre"), "desde": c.get("desde") })).collect::<Vec<_>>(),
            "pendientes": m.pendientes.len(),
            "codigo": m.codigo.as_ref().filter(|c| c.1 > js::ahora_ms()).map(|c| &c.0),
        })
    }
    pub fn guardar_token(&self, crudo: &str) -> Value {
        let token = crudo.trim();
        if !token_valido(token) {
            return mal("Ese no parece un token de bot. Es algo como 123456789:AAH… y lo da @BotFather.");
        }
        let yo = match self.llamar(token, "getMe", json!({})) {
            Ok(v) => v,
            Err(e) => return mal(e.texto()),
        };
        let bot = yo["username"].as_str().map(String::from);
        let _a = self.archivo.lock().unwrap_or_else(|e| e.into_inner());
        // Mismo bot: se conservan las personas conectadas. Bot nuevo: se empieza de cero.
        let g = Some(self.leer()).filter(|g| g.bot.is_some() && g.bot == bot).unwrap_or_default();
        if let Err(m) = self.guardar(&Guardado { token: Some(token.into()), bot: bot.clone(), ..g }) {
            return mal(m);
        }
        self.m().pendientes.clear();
        json!({ "ok": true, "bot": bot })
    }
    pub fn olvidar(&self) -> Value {
        let _a = self.archivo.lock().unwrap_or_else(|e| e.into_inner());
        std::fs::remove_file(&self.ruta).ok();
        let mut m = self.m();
        m.pendientes.clear();
        m.codigo = None;
        json!({ "ok": true })
    }
    pub fn nuevo_codigo(&self) -> Value {
        let n = 100_000 + u64::from_le_bytes(js::azar::<8>()) % 900_000;
        self.m().codigo = Some((n.to_string(), js::ahora_ms() + VIDA_CODIGO));
        json!({ "ok": true, "codigo": n.to_string(), "bot": self.leer().bot })
    }

    /// Lee los mensajes nuevos del bot: conecta a quien mandó el código vigente y guarda lo que
    /// escribieron las personas ya conectadas. Nadie más puede hacer nada con el bot.
    pub fn buscar_personas(&self) -> Value {
        let _uno = self.leyendo.lock().unwrap_or_else(|e| e.into_inner());
        let g = self.leer();
        let Some(token) = g.token.clone() else { return mal("Primero pega el token del bot.") };
        let mut pide = json!({ "timeout": 0, "allowed_updates": ["message"] });
        if g.offset > 0 {
            pide["offset"] = json!(g.offset);
        }
        let ups = match self.llamar(&token, "getUpdates", pide) {
            Ok(v) => v,
            Err(e) => return mal(e.texto()),
        };
        let vigente = self.m().codigo.clone().filter(|c| c.1 > js::ahora_ms()).map(|c| c.0);
        let (mut nuevas, mut offset, mut llegaron) = (Vec::<(i64, String)>::new(), g.offset, vec![]);
        for u in ups.as_array().into_iter().flatten() {
            offset = offset.max(entero(&u["update_id"]) + 1);
            let m = &u["message"];
            if m["chat"]["type"] != "private" {
                continue;
            }
            let texto = m["text"].as_str().or(m["caption"].as_str()).unwrap_or("");
            let id = entero(&m["chat"]["id"]);
            if let Some(c) = g.chats.iter().find(|c| entero(&c["id"]) == id) {
                let audio = if m["voice"].is_object() { &m["voice"] } else { &m["audio"] };
                if texto.trim().is_empty() && !audio.is_object() {
                    continue;
                }
                let fecha = Some(entero(&m["date"])).filter(|x| *x > 0).map_or(js::ahora_ms(), |x| x * 1000);
                llegaron.push(json!({
                    "chatId": id.to_string(),
                    "nombre": c.get("nombre"),
                    "texto": cortar(texto, 1000),
                    "audio": audio.is_object().then(|| json!({ "fileId": audio["file_id"], "duracion": entero(&audio["duration"]), "tamano": entero(&audio["file_size"]) })),
                    "fecha": js::iso(fecha),
                }));
            } else if vigente.as_deref().is_some_and(|c| texto.contains(c)) && !nuevas.iter().any(|x| x.0 == id) {
                let t = |k: &str| m["chat"][k].as_str().unwrap_or("").trim().to_string();
                let nombre = cortar(format!("{} {}", t("first_name"), t("last_name")).trim(), 60);
                let nombre = [nombre, t("username"), "Sin nombre".into()].into_iter().find(|x| !x.is_empty()).unwrap();
                nuevas.push((id, nombre));
            }
        }
        if !llegaron.is_empty() {
            let mut m = self.m();
            m.entrantes.extend(llegaron);
            let sobran = m.entrantes.len().saturating_sub(50);
            m.entrantes.drain(..sobran);
        }
        let mut cuantas = g.chats.len();
        if offset != g.offset || !nuevas.is_empty() {
            let r = self.cambiar(|g| {
                for (id, nombre) in &nuevas {
                    let fila = json!({ "id": id, "nombre": nombre, "desde": js::ahora_iso() });
                    g.chats.push(fila.as_object().unwrap().clone());
                }
                g.offset = offset;
                cuantas = g.chats.len();
            });
            if let Err(m) = r {
                return mal(m);
            }
        }
        for (id, _) in &nuevas {
            self.mensaje(&token, *id, BIENVENIDA, &[]).ok(); // no importa si falla: ya quedó conectada
        }
        if !nuevas.is_empty() {
            self.m().codigo = None;
        }
        json!({ "ok": true, "nuevas": nuevas.iter().map(|(id, n)| json!({ "id": id.to_string(), "nombre": n })).collect::<Vec<_>>(), "chats": cuantas })
    }
    /// Lo que escribieron o grabaron las personas conectadas desde la última vez
    pub fn mensajes(&self) -> Value {
        let r = self.buscar_personas();
        let l = std::mem::take(&mut self.m().entrantes);
        if r["ok"] != true && l.is_empty() {
            return json!({ "ok": false, "error": r["error"], "mensajes": [] });
        }
        json!({ "ok": true, "mensajes": l })
    }
    /// Baja una nota de voz que mandaron al bot (máximo 3 MB)
    pub fn bajar_audio(&self, archivo: &str) -> Value {
        const LARGO: &str = "El audio es muy largo.";
        let Some(token) = self.leer().token else { return mal("Telegram no está configurado.") };
        let info = match self.llamar(&token, "getFile", json!({ "file_id": archivo })) {
            Ok(v) => v,
            Err(e) => return mal(e.texto()),
        };
        let Some(ruta) = info["file_path"].as_str().filter(|x| !x.is_empty()) else { return mal("Telegram no entregó el audio.") };
        if entero(&info["file_size"]) as usize > MAX_AUDIO {
            return mal(LARGO);
        }
        match red::pedir("GET", &format!("{}/file/bot{token}/{ruta}", self.api), &[], None, 30) {
            Err(_) => mal(SIN_RED),
            Ok((n, _)) if n != 200 => mal(format!("Telegram respondió con un error ({n}).")),
            Ok((_, b)) if b.len() > MAX_AUDIO => mal(LARGO),
            Ok((_, b)) => json!({ "ok": true, "base64": B64.encode(b), "tipo": if ruta.to_lowercase().ends_with(".mp3") { "audio/mpeg" } else { "audio/ogg" } }),
        }
    }
    /// Responde a una sola persona conectada (nunca a un chat desconocido)
    pub fn responder(&self, chat: &str, texto: &str) -> Value {
        let g = self.leer();
        let texto = cortar(texto.trim(), MAX_TEXTO);
        let Some(token) = g.token.filter(|_| !texto.is_empty()) else { return mal("Nada que mandar.") };
        let Some(c) = g.chats.iter().map(|c| entero(&c["id"])).find(|c| c.to_string() == chat) else { return mal("Esa persona no está conectada al bot.") };
        match self.mensaje(&token, c, &texto, &[]) {
            Ok(_) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e.texto(), "sinRed": matches!(e, Falla::Red) }),
        }
    }
    pub fn quitar_persona(&self, id: &str) -> Value {
        match self.cambiar(|g| g.chats.retain(|c| entero(&c["id"]).to_string() != id)) {
            Ok(()) => json!({ "ok": true }),
            Err(m) => mal(m),
        }
    }

    fn mandar(&self, g: &Guardado, p: &Pendiente) -> (usize, Option<Falla>, bool, Vec<Value>) {
        let (mut enviados, mut error, mut sin_red, mut bloqueados) = (0, None, false, vec![]);
        for c in &g.chats {
            match self.mensaje(g.token.as_deref().unwrap_or(""), entero(&c["id"]), &p.texto, &p.botones) {
                Ok(_) => enviados += 1,
                Err(f) => {
                    match f {
                        Falla::Bloqueado => bloqueados.extend(c.get("nombre").cloned()),
                        Falla::Red => sin_red = true,
                        _ => {}
                    }
                    error = Some(f);
                }
            }
        }
        (enviados, error, sin_red, bloqueados)
    }
    /// Manda un texto a todas las personas conectadas. Sin internet queda guardado y se reintenta.
    /// Los botones abren un enlace (por ejemplo WhatsApp); solo https.
    pub fn enviar(&self, texto: &str, botones: &Value) -> Value {
        let texto = cortar(texto.trim(), MAX_TEXTO);
        if texto.is_empty() {
            return mal("Mensaje vacío.");
        }
        let botones = botones
            .as_array()
            .into_iter()
            .flatten()
            .map(|b| (cortar(b["texto"].as_str().unwrap_or("").trim(), 60), b["url"].as_str().unwrap_or("").trim()))
            .filter(|(t, u)| !t.is_empty() && u.starts_with("https://") && (12..=2008).contains(&u.len()) && !u.contains(char::is_whitespace))
            .take(10)
            .map(|(t, u)| json!({ "text": t, "url": u }))
            .collect();
        let g = self.leer();
        if g.token.is_none() {
            return mal("Telegram no está configurado.");
        }
        if g.chats.is_empty() {
            return mal("Nadie está conectado al bot todavía.");
        }
        self.reintentar(); // primero lo que quedó atrás, en orden
        let p = Pendiente { texto, botones };
        let (enviados, error, sin_red, bloqueados) = self.mandar(&g, &p);
        let error = error.map(|e| e.texto());
        if sin_red {
            let mut m = self.m();
            m.pendientes.push(p);
            let sobran = m.pendientes.len().saturating_sub(MAX_PENDIENTES);
            m.pendientes.drain(..sobran);
            return json!({ "ok": false, "guardado": true, "error": error });
        }
        if enviados > 0 {
            json!({ "ok": true, "enviados": enviados, "bloqueados": bloqueados })
        } else {
            json!({ "ok": false, "error": error, "bloqueados": bloqueados })
        }
    }
    pub fn reintentar(&self) {
        if self.m().pendientes.is_empty() {
            return;
        }
        let Ok(_uno) = self.mandando.try_lock() else { return };
        let g = self.leer();
        if g.token.is_none() || g.chats.is_empty() {
            self.m().pendientes.clear();
            return;
        }
        loop {
            let Some(p) = self.m().pendientes.first().cloned() else { return };
            if self.mandar(&g, &p).2 {
                return;
            }
            let mut m = self.m();
            if !m.pendientes.is_empty() {
                m.pendientes.remove(0);
            }
        }
    }
}
