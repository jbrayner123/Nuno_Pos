//! Ayudas para que las fechas, los redondeos y los textos salgan igual que en las pantallas.
use chrono::{DateTime, Datelike, FixedOffset, Local, NaiveDate, NaiveDateTime, SecondsFormat, TimeZone, Timelike, Utc};
use serde_json::Value;
use std::sync::atomic::{AtomicU64, Ordering};

pub fn ahora_ms() -> i64 {
    Utc::now().timestamp_millis()
}
pub fn iso(ms: i64) -> String {
    Utc.timestamp_millis_opt(ms).single().unwrap_or_default().to_rfc3339_opts(SecondsFormat::Millis, true)
}
pub fn ahora_iso() -> String {
    iso(ahora_ms())
}

/// Como `new Date(texto).getTime()`; None si la fecha no se entiende.
pub fn ms(texto: &str) -> Option<i64> {
    let t = texto.trim();
    if let Ok(d) = DateTime::parse_from_rfc3339(t) {
        return Some(d.timestamp_millis());
    }
    if let Ok(d) = NaiveDate::parse_from_str(t, "%Y-%m-%d") {
        return Some(d.and_hms_opt(0, 0, 0)?.and_utc().timestamp_millis());
    }
    for f in ["%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%d %H:%M:%S%.f", "%Y-%m-%dT%H:%M"] {
        if let Ok(d) = NaiveDateTime::parse_from_str(t, f) {
            return Local.from_local_datetime(&d).earliest().map(|x| x.timestamp_millis());
        }
    }
    DateTime::parse_from_str(t, "%Y-%m-%d %H:%M:%S%.f%#z").ok().map(|d| d.timestamp_millis())
}

pub fn local(ms: i64) -> DateTime<Local> {
    Local.timestamp_millis_opt(ms).single().unwrap_or_default()
}
pub fn bogota(ms: i64) -> DateTime<FixedOffset> {
    Utc.timestamp_millis_opt(ms).single().unwrap_or_default().with_timezone(&FixedOffset::west_opt(5 * 3600).unwrap())
}
pub fn fecha<T: TimeZone>(d: &DateTime<T>) -> String {
    format!("{}-{:02}-{:02}", d.year(), d.month(), d.day())
}
/// Día (YYYY-MM-DD) en la hora del computador. Vacío si la fecha no sirve.
pub fn fecha_local(texto: &str) -> String {
    ms(texto).map(|m| fecha(&local(m))).unwrap_or_default()
}
pub fn hoy_local() -> String {
    fecha(&Local::now())
}
pub fn dia_colombia(texto: &str) -> String {
    ms(texto).map(|m| fecha(&bogota(m))).unwrap_or_default()
}
pub fn dia_naive(f: &str) -> Option<NaiveDate> {
    let mut p = f.split('-');
    let (a, m, d): (i32, i32, i64) = (p.next()?.parse().ok()?, p.next()?.parse().ok()?, p.next()?.parse().ok()?);
    let base = NaiveDate::from_ymd_opt(a + (m - 1).div_euclid(12), (m - 1).rem_euclid(12) as u32 + 1, 1)?;
    base.checked_add_signed(chrono::Duration::days(d - 1))
}
pub fn sumar_dias(f: &str, n: i64) -> String {
    dia_naive(f).and_then(|d| d.checked_add_signed(chrono::Duration::days(n))).map(|d| d.format("%Y-%m-%d").to_string()).unwrap_or_default()
}
/// Días entre dos fechas YYYY-MM-DD
pub fn dias_entre(desde: &str, hasta: &str) -> i64 {
    match (dia_naive(desde.get(..10).unwrap_or(desde)), dia_naive(hasta.get(..10).unwrap_or(hasta))) {
        (Some(a), Some(b)) => (b - a).num_days(),
        _ => 0,
    }
}

const DIAS: [&str; 7] = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES: [&str; 12] = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/// "martes, 22 de diciembre"
pub fn dia_largo<D: Datelike>(d: &D) -> String {
    format!("{}, {}", DIAS[d.weekday().num_days_from_sunday() as usize], dia_mes(d))
}
/// "22 de diciembre"
pub fn dia_mes<D: Datelike>(d: &D) -> String {
    format!("{} de {}", d.day(), MESES[d.month0() as usize])
}
/// "3:05 p. m."
pub fn hora12<T: Timelike>(d: &T) -> String {
    let (pm, h) = d.hour12();
    format!("{}:{:02} {}", h, d.minute(), if pm { "p. m." } else { "a. m." })
}

pub fn redondear(x: f64) -> f64 {
    let r = (x + 0.5).floor();
    if r.is_finite() { r + 0.0 } else { 0.0 }
}

/// Miles con punto, como `toLocaleString('es-CO')`.
pub fn miles(n: f64) -> String {
    let n = n + 0.0; // sin "-0"
    let milesimas = redondear(n.abs() * 1000.0) as i128;
    let (entero, mut frac) = ((milesimas / 1000).to_string(), format!("{:03}", milesimas % 1000));
    while frac.ends_with('0') {
        frac.pop();
    }
    let mut s = String::with_capacity(entero.len() + 6);
    if n < 0.0 && milesimas > 0 {
        s.push('-');
    }
    for (i, c) in entero.chars().enumerate() {
        if i > 0 && (entero.len() - i) % 3 == 0 {
            s.push('.');
        }
        s.push(c);
    }
    if !frac.is_empty() {
        s.push(',');
        s.push_str(&frac);
    }
    s
}
/// "$1.500" (y "$-1.500")
pub fn pesos(n: f64) -> String {
    format!("${}", miles(n))
}
/// "$1.500" redondeado (y "-$1.500")
pub fn plata(n: f64) -> String {
    format!("{}${}", if n < 0.0 { "-" } else { "" }, miles(redondear(n.abs())))
}
/// Un número escrito como lo escribe JavaScript (5, no 5.0)
pub fn num(n: f64) -> String {
    let n = n + 0.0;
    if n.fract() == 0.0 && n.abs() < 9e15 { format!("{}", n as i64) } else { format!("{n}") }
}
/// Para guardar números sin ".0"
pub fn valor_num(n: f64) -> Value {
    if n.fract() == 0.0 && n.abs() < 9e15 { Value::from(n as i64) } else { serde_json::Number::from_f64(n).map(Value::Number).unwrap_or(Value::Null) }
}

/// Para comparar nombres sin importar mayúsculas, tildes ni espacios de más
pub fn igualar(t: &str) -> String {
    let sin = |c: char| match c {
        'á' | 'à' | 'â' | 'ä' | 'ã' => 'a',
        'é' | 'è' | 'ê' | 'ë' => 'e',
        'í' | 'ì' | 'î' | 'ï' => 'i',
        'ó' | 'ò' | 'ô' | 'ö' | 'õ' => 'o',
        'ú' | 'ù' | 'û' | 'ü' => 'u',
        'ñ' => 'n',
        'ç' => 'c',
        c => c,
    };
    t.to_lowercase().chars().filter(|c| !('\u{300}'..='\u{36f}').contains(c)).map(sin).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}
pub fn cortar(t: &str, max: usize) -> String {
    t.chars().take(max).collect()
}
pub fn mayuscula(t: &str) -> String {
    let mut c = t.chars();
    c.next().map(|p| p.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}
pub fn solo_digitos(t: &str) -> String {
    t.chars().filter(|c| c.is_ascii_digit()).collect()
}
/// Los últimos 10 dígitos de un teléfono
pub fn diez_digitos(t: &str) -> String {
    let d = solo_digitos(t);
    d[d.len().saturating_sub(10)..].to_string()
}
pub fn primer_nombre(n: &str) -> &str {
    n.split_whitespace().next().unwrap_or(n)
}
pub fn esc(t: &str) -> String {
    t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}
pub fn para_url(t: &str) -> String {
    let mut s = String::new();
    for b in t.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            s.push(b as char);
        } else {
            s.push_str(&format!("%{b:02X}"));
        }
    }
    s
}

pub fn azar<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("sin números al azar");
    b
}

/// Ids únicos aunque se creen varios en el mismo milisegundo.
pub fn nuevo_id(prefijo: &str) -> String {
    static CONTADOR: AtomicU64 = AtomicU64::new(u64::MAX);
    const ESPACIO: u64 = 36 * 36 * 36 * 36;
    if CONTADOR.load(Ordering::Relaxed) == u64::MAX {
        let _ = CONTADOR.compare_exchange(u64::MAX, u32::from_le_bytes(azar::<4>()) as u64 % ESPACIO, Ordering::Relaxed, Ordering::Relaxed);
    }
    let mut n = CONTADOR.fetch_add(1, Ordering::Relaxed) % ESPACIO;
    let mut s = [b'0'; 4];
    for i in (0..4).rev() {
        s[i] = b"0123456789abcdefghijklmnopqrstuvwxyz"[(n % 36) as usize];
        n /= 36;
    }
    format!("{prefijo}-{}-{}", ahora_ms(), std::str::from_utf8(&s).unwrap())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn plata_y_miles() {
        assert_eq!(miles(1000.0), "1.000");
        assert_eq!(miles(1234567.5), "1.234.567,5");
        assert_eq!(pesos(-1500.0), "$-1.500");
        assert_eq!(plata(-1500.4), "-$1.500");
        assert_eq!(miles(0.0), "0");
    }
    #[test]
    fn fechas() {
        assert_eq!(iso(ms("2026-12-22T20:05:00Z").unwrap()), "2026-12-22T20:05:00.000Z");
        assert_eq!(dia_colombia("2026-12-23T02:00:00Z"), "2026-12-22");
        assert_eq!(sumar_dias("2026-12-31", 1), "2027-01-01");
        assert_eq!(dias_entre("2026-12-01", "2026-12-31"), 30);
        assert_eq!(hora12(&bogota(ms("2026-12-22T05:05:00Z").unwrap())), "12:05 a. m.");
        assert_eq!(dia_largo(&bogota(ms("2026-12-22T20:05:00Z").unwrap())), "martes, 22 de diciembre");
    }
    #[test]
    fn ids_distintos() {
        let v: std::collections::HashSet<_> = (0..5000).map(|_| nuevo_id("x")).collect();
        assert_eq!(v.len(), 5000);
    }
}
