//! Entender un recordatorio dicho o escrito en español:
//!   "Recuérdame mañana a las 3 llamar a Agroventa"
//!   "el viernes a las 10 de la mañana pagar el arriendo"
//!   "en media hora sacar la ropa de los baños"
//! Todo en la hora del computador de la tienda.
use crate::js::{self, esc};
use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, TimeZone, Timelike};
use fancy_regex::Regex;
use serde_json::{json, Value};
use std::sync::LazyLock;

const NUMEROS: [(&str, u32); 20] = [
    ("un", 1), ("una", 1), ("uno", 1), ("dos", 2), ("tres", 3), ("cuatro", 4), ("cinco", 5), ("seis", 6), ("siete", 7), ("ocho", 8), ("nueve", 9), ("diez", 10),
    ("once", 11), ("doce", 12), ("trece", 13), ("catorce", 14), ("quince", 15), ("veinte", 20), ("treinta", 30), ("cuarenta", 40),
];
const NUM: &str = r"(\d{1,2}|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|treinta|cuarenta|cincuenta)";
const DIAS: &str = "domingo|lunes|martes|miercoles|jueves|viernes|sabado";
const MESES: &str = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre";

fn num(t: &str) -> Option<u32> {
    t.parse().ok().or_else(|| if t == "cincuenta" { Some(50) } else { NUMEROS.iter().find(|n| n.0 == t).map(|n| n.1) })
}
fn puesto(lista: &str, cual: &str) -> i64 {
    lista.split('|').position(|x| x == cual).unwrap_or(0) as i64
}

/// Sin tildes y en minúscula, con una letra por cada letra del original (para poder recortarlo)
fn plano(t: &str) -> String {
    t.chars()
        .map(|c| match c.to_lowercase().next().unwrap_or(c) {
            'á' | 'à' => 'a',
            'é' | 'è' => 'e',
            'í' | 'ì' => 'i',
            'ó' | 'ò' => 'o',
            'ú' | 'ù' | 'ü' => 'u',
            'ñ' => 'n',
            c if c.is_ascii() => c,
            _ => '\u{1}',
        })
        .collect()
}

macro_rules! re {
    ($n:ident, $($p:expr),+) => {
        static $n: LazyLock<Regex> = LazyLock::new(|| Regex::new(&[$($p),+].concat()).expect("expresión"));
    };
}
// "a las 3 y media de la tarde", "a la 1:30 pm", "10 de la mañana", "3 p. m."
re!(HORA, r"\b(?:a\s+las?\s+|las?\s+)?", NUM, r"(?:\s*(?::|\.|h)\s*(\d{2}))?(?:\s+y\s+(media|cuarto|", NUM, r"))?(?:\s+menos\s+cuarto)?",
    r"\s*(de\s+la\s+manana|de\s+la\s+tarde|de\s+la\s+noche|del\s+mediodia|a\.?\s?m\.?|p\.?\s?m\.?)?(?=\s|$|[,.;!?])");
re!(CON_A, r"^(a\s+las?\s+|las?\s+)");
re!(NO_ES_HORA, r"^\s*(minutos?|horas?|dias?|de\s+(", MESES, "))");
re!(MENOS_CUARTO, r"menos\s+cuarto");
re!(MANANA_PARTE, r"manana|a\.?\s?m");
re!(MEDIODIA, r"\b(?:al|a\s+el|a)\s+mediodia\b");
re!(POR_MANANA, r"\b(?:por\s+la|en\s+la)\s+manana\b");
re!(POR_TARDE, r"\b(?:por\s+la|en\s+la|esta)\s+tarde\b");
re!(POR_NOCHE, r"\b(?:por\s+la|en\s+la|esta)\s+noche\b");
re!(RELATIVO, r"\b(?:dentro\s+de|en)\s+(media\s+hora|un\s+cuarto\s+de\s+hora|", NUM, r"\s+(minutos?|min|horas?|dias?))\b");
re!(PASADO, r"\bpasado\s+manana\b");
re!(HOY, r"\bhoy\b");
re!(MANANA, r"\bmanana\b");
re!(FECHA, r"\b(?:el\s+)?(\d{1,2})\s*/\s*(\d{1,2})(?:\s*/\s*(\d{2,4}))?\b");
re!(DIA_DE_MES, r"\b(?:el\s+)?(?:(?:", DIAS, r")\s+)?(\d{1,2})\s+de\s+(", MESES, r")\b");
re!(DIA_SEMANA, r"\b(?:el\s+|este\s+|el\s+proximo\s+|el\s+otro\s+|proximo\s+)?(", DIAS, r")(?:\s+que\s+viene)?\b");
re!(DIA_SOLO, r"\b(?:el\s+(?:dia\s+)?)(\d{1,2})\b(?!\s*(?::|minutos?|horas?|dias?))");
re!(SALUDO, r"(?i)^(?:(?:oye|nuno|hola|por\s+favor|porfa)[\s,]+)*");
// "Recuérdame", y también como lo escribe a veces el audio: "Recuerda mi", "Recuerda me"
re!(RECUERDAME, r"(?i)^(?:recu[ée]rd[aá]?(?:me|nos|le|\s+me|\s+mi|\s+nos)?|recordar(?:me|nos)?|av[ií]sa(?:me|nos|\s+me|\s+mi)|avisar(?:me|nos)?|no\s+olvidar|no\s+olvides)\b[\s,]*");
re!(QUE, r"(?i)^(?:que\s+(?:tengo\s+que\s+|hay\s+que\s+|debo\s+)?|de\s+|para\s+|a\s+(?=\S))");
re!(PORFA, r"(?i)\s+(?:por\s+favor|porfa)$");
re!(START, r"^/?start\b");
re!(CODIGO, r"^(?:hola\s+)?\d{6}$");
re!(AYUDA, r"^/?(ayuda|help|como\s+funciona|que\s+haces)\b");
re!(BUENAS, r"^(hola|buenas|buenos\s+dias|buenas\s+tardes)$");
re!(LISTA, r"^/?(lista|recordatorios|pendientes|mis\s+recordatorios|que\s+tengo)\b");
re!(BORRAR, r"^/?(?:borrar|borra|quitar|quita|eliminar|cancelar)\s+(?:el\s+)?(?:numero\s+)?(\d{1,2}|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)$");

fn hay(r: &Regex, t: &str) -> bool {
    r.is_match(t).unwrap_or(false)
}

struct Texto {
    t: String, // solo letras sencillas: un byte por letra
    usado: Vec<bool>,
}
impl Texto {
    fn marcar(&mut self, de: usize, a: usize) {
        self.usado[de..a].fill(true);
        self.t.replace_range(de..a, &" ".repeat(a - de));
    }
    /// Busca, marca lo encontrado como usado y devuelve sus partes
    fn tomar(&mut self, r: &Regex) -> Option<Vec<String>> {
        let c = r.captures(&self.t).ok()??;
        let m = c.get(0)?;
        let partes = (0..c.len()).map(|i| c.get(i).map(|x| x.as_str().to_string()).unwrap_or_default()).collect();
        let (de, a) = (m.start(), m.end());
        self.marcar(de, a);
        Some(partes)
    }
}

fn fecha(a: i32, mes0: i64, d: i64) -> Option<NaiveDate> {
    let base = NaiveDate::from_ymd_opt(a + mes0.div_euclid(12) as i32, mes0.rem_euclid(12) as u32 + 1, 1)?;
    base.checked_add_signed(Duration::days(d - 1))
}

pub fn entender(texto: &str, ahora: DateTime<Local>) -> Option<(DateTime<Local>, String)> {
    let original = texto.split_whitespace().collect::<Vec<_>>().join(" ");
    if original.is_empty() {
        return None;
    }
    let t = plano(&original);
    let mut w = Texto { usado: vec![false; t.len()], t };
    let (mut hora, mut minuto, mut parte): (Option<u32>, u32, Option<bool>) = (None, 0, None); // parte: true = p. m.

    // ---- La hora ---- (solo cuenta si dice "a las"/"la" antes, o ":" o am/pm/de la tarde después)
    let mut desde = 0;
    while let Ok(Some(c)) = HORA.captures_from_pos(&w.t, desde) {
        let m = c.get(0).unwrap();
        desde = m.end().max(desde + 1);
        let g = |i: usize| c.get(i).map(|x| x.as_str());
        if !(hay(&CON_A, m.as_str()) || g(2).is_some() || g(5).is_some()) {
            if desde > w.t.len() { break } else { continue }
        }
        // "en 2 horas" o "el 24 de diciembre" no son horas
        let despues = &w.t[m.end()..(m.end() + 14).min(w.t.len())];
        let h = g(1).and_then(num);
        if hay(&NO_ES_HORA, despues) || h.is_none_or(|h| h > 23) {
            continue;
        }
        hora = h;
        if let Some(x) = g(2) {
            minuto = x.parse().unwrap_or(0);
        }
        if let Some(x) = g(3) {
            minuto = match x {
                "media" => 30,
                "cuarto" => 15,
                x => num(x).unwrap_or(0),
            };
        }
        if hay(&MENOS_CUARTO, m.as_str()) {
            hora = h.map(|h| (h + 23) % 24);
            minuto = 45;
        }
        parte = g(5).map(|p| !hay(&MANANA_PARTE, p));
        let (de, a) = (m.start(), m.end());
        w.marcar(de, a);
        break;
    }
    if hora.is_none() {
        if w.tomar(&MEDIODIA).is_some() {
            (hora, parte) = (Some(12), Some(true));
        } else if w.tomar(&POR_MANANA).is_some() {
            hora = Some(9);
        } else if w.tomar(&POR_TARDE).is_some() {
            hora = Some(15);
        } else if w.tomar(&POR_NOCHE).is_some() {
            hora = Some(19);
        }
    }

    // ---- El día ----
    let hoy = ahora.date_naive();
    let anio = hoy.year();
    let mut dia: Option<NaiveDate> = None;
    let relativo = w.tomar(&RELATIVO).map(|r| {
        if r[1].starts_with("media") {
            30
        } else if r[1].contains("cuarto de") || r[1].starts_with("un cuarto") {
            15
        } else {
            let n = num(&r[2]).unwrap_or(0) as i64;
            if r[3].starts_with("min") { n } else if r[3].starts_with("hora") { n * 60 } else { n * 24 * 60 }
        }
    });
    if relativo.is_none() {
        if w.tomar(&PASADO).is_some() {
            dia = Some(hoy + Duration::days(2));
        } else if w.tomar(&HOY).is_some() {
            dia = Some(hoy);
        } else if w.tomar(&MANANA).is_some() {
            dia = Some(hoy + Duration::days(1));
        }
        if dia.is_none() {
            if let Some(f) = w.tomar(&FECHA) {
                let (d, mes) = (f[1].parse().ok()?, f[2].parse::<i64>().ok()? - 1);
                let a: i32 = if f[3].is_empty() { anio } else { f[3].parse().ok()? };
                let a = if a < 100 { a + 2000 } else { a };
                dia = fecha(a, mes, d);
                if f[3].is_empty() && dia.is_some_and(|x| x < hoy) {
                    dia = fecha(a + 1, mes, d);
                }
            }
        }
        if dia.is_none() {
            if let Some(f) = w.tomar(&DIA_DE_MES) {
                let (d, mes) = (f[1].parse().ok()?, puesto(MESES, &f[2]));
                dia = fecha(anio, mes, d);
                if dia.is_some_and(|x| x < hoy) {
                    dia = fecha(anio + 1, mes, d);
                }
            }
        }
        if dia.is_none() {
            if let Some(f) = w.tomar(&DIA_SEMANA) {
                let faltan = (puesto(DIAS, &f[1]) - hoy.weekday().num_days_from_sunday() as i64 + 7) % 7;
                dia = Some(hoy + Duration::days(if faltan == 0 { 7 } else { faltan }));
            }
        }
        if dia.is_none() {
            if let Some(d) = w.tomar(&DIA_SOLO).and_then(|f| f[1].parse::<i64>().ok()).filter(|d| (1..=31).contains(d)) {
                dia = fecha(anio, hoy.month0() as i64, d);
                if dia.is_some_and(|x| x < hoy) {
                    dia = fecha(anio, hoy.month0() as i64 + 1, d);
                }
            }
        }
    }

    // ---- Armar la fecha ----
    let cuando = if let Some(min) = relativo {
        (ahora + Duration::minutes(min)).with_second(0)?.with_nanosecond(0)?
    } else {
        if dia.is_none() && hora.is_none() {
            return None;
        }
        let mut h = hora.unwrap_or(9); // "mañana" sin hora: a las 9 a. m.
        if hora.is_some() {
            match parte {
                Some(true) if h < 12 => h += 12,
                Some(false) if h == 12 => h = 0,
                // Sin decir mañana o tarde: de 1 a 6 es por la tarde (horario de la tienda)
                None if (1..=6).contains(&h) => h += 12,
                _ => {}
            }
        }
        let armar = |d: NaiveDate| Local.from_local_datetime(&(d.and_hms_opt(h, 0, 0)? + Duration::minutes(minuto as i64))).earliest();
        let c = armar(dia.unwrap_or(hoy))?;
        // Solo la hora y ya pasó hoy: es mañana
        if dia.is_none() && c <= ahora { armar(hoy + Duration::days(1))? } else { c }
    };
    if cuando <= ahora {
        return None;
    }

    // ---- Qué recordar: lo que quedó sin usar ----
    let que: String = original.chars().zip(&w.usado).map(|(c, u)| if *u { ' ' } else { c }).collect();
    let que = que.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut que = que.trim_matches(|c: char| c.is_whitespace() || ",.;:¡!¿?-".contains(c)).to_string();
    for r in [&SALUDO, &RECUERDAME, &QUE, &PORFA] {
        que = r.replace(&que, "").into_owned();
    }
    let que = que.trim_matches(|c: char| c.is_whitespace() || ",.;:-".contains(c));
    (!que.is_empty()).then(|| (cuando, js::mayuscula(que)))
}

/// "hoy a las 3:00 p. m.", "mañana a las 9:00 a. m.", "viernes, 26 de diciembre a las 10:00 a. m."
pub fn texto_cuando(cuando: DateTime<Local>, ahora: DateTime<Local>) -> String {
    let dia = match (cuando.date_naive() - ahora.date_naive()).num_days() {
        0 => "hoy".into(),
        1 => "mañana".into(),
        _ => js::dia_largo(&cuando),
    };
    format!("{dia} {} {}", if cuando.hour() % 12 == 1 { "a la" } else { "a las" }, js::hora12(&cuando))
}

pub const AYUDA_BOT: &str = "🐾 <b>Recordatorios de NUNO</b>\n\nMándame un <b>audio</b> o escríbeme, por ejemplo:\n• <i>Recuérdame mañana a las 3 llamar a Agroventa</i>\n• <i>El viernes a las 10 de la mañana pagar el arriendo</i>\n• <i>En media hora sacar la ropa de los baños</i>\n\nTe aviso aquí y en el computador de la caja.\n📋 <b>lista</b>: ver los que faltan\n🗑️ <b>borrar 2</b>: quitar el número 2 de la lista";

/// Qué hacer con un mensaje que le llegó al bot. `pendientes`: los recordatorios de esa persona.
pub fn accion_bot(mensaje: &str, ahora: DateTime<Local>, pendientes: &[Value], escuchado: bool) -> Value {
    let t = plano(mensaje.trim());
    let t = t.trim_end_matches(['\u{1}', '!', '?', '.']).trim();
    let responder = |r: String| json!({ "tipo": "responder", "respuesta": r });
    // El código para conectarse o /start no son recordatorios
    if t.is_empty() || hay(&START, t) || hay(&CODIGO, t) {
        return json!({ "tipo": "nada" });
    }
    if hay(&AYUDA, t) || hay(&BUENAS, t) {
        return responder(AYUDA_BOT.into());
    }
    let txt = |r: &Value, k: &str| r.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    let mut orden: Vec<&Value> = pendientes.iter().filter(|r| r["estado"] == "pendiente").collect();
    orden.sort_by_key(|r| txt(r, "cuando"));
    if hay(&LISTA, t) {
        if orden.is_empty() {
            return responder("📋 No tienes recordatorios pendientes.".into());
        }
        let filas: Vec<String> = orden
            .iter()
            .enumerate()
            .map(|(i, r)| format!("<b>{}.</b> {}\n     ⏰ {}", i + 1, esc(&txt(r, "texto")), js::ms(&txt(r, "cuando")).map(|m| texto_cuando(js::local(m), ahora)).unwrap_or_default()))
            .collect();
        return responder(format!("📋 <b>Tus recordatorios</b>\n\n{}\n\nPara quitar uno escribe <b>borrar</b> y el número.", filas.join("\n")));
    }
    if let Ok(Some(c)) = BORRAR.captures(t) {
        let n = num(c.get(1).map_or("", |x| x.as_str())).unwrap_or(0) as usize;
        return match n.checked_sub(1).and_then(|i| orden.get(i)) {
            None => responder(format!("No encontré el número {n}. Escribe <b>lista</b> para ver tus recordatorios.")),
            Some(r) => json!({ "tipo": "borrar", "id": r["id"], "respuesta": format!("🗑️ Listo, quité: <b>{}</b>", esc(&txt(r, "texto"))) }),
        };
    }
    let oido = if escuchado { format!("🎙️ Escuché: <i>«{}»</i>\n\n", esc(mensaje.trim())) } else { String::new() };
    match entender(mensaje, ahora) {
        None => responder(format!("{oido}🤔 No entendí {}cuándo o qué te recuerdo.\nDime por ejemplo: <i>«Recuérdame mañana a las 3 llamar a Agroventa»</i>.", if escuchado { "bien " } else { "" })),
        Some((c, que)) => json!({ "tipo": "crear", "texto": que, "cuando": js::iso(c.timestamp_millis()), "respuesta": format!("{oido}✅ <b>Listo</b>, te aviso {}:\n📝 <b>{}</b>", texto_cuando(c, ahora), esc(&que)) }),
    }
}

/// Mensaje de Telegram cuando suena el recordatorio
pub fn al_sonar(texto: &str, cuando: DateTime<Local>, ahora: DateTime<Local>) -> String {
    let tarde = if ahora - cuando > Duration::minutes(15) { format!("\n\n<i>Era para {} (el computador estaba apagado).</i>", texto_cuando(cuando, ahora)) } else { String::new() };
    format!("⏰ <b>Recordatorio</b>\n\n{}{tarde}", esc(texto))
}
