//! La impresora térmica y el cajón monedero.
pub mod escpos;
pub mod salida;
use base64::Engine;
use salida::Destino;
use serde_json::{json, Value};

/// Lo que llega de la pantalla se revisa: solo impresoras de Windows o de red.
/// Escribir a un archivo solo se permite en las pruebas.
fn destino(d: &Value) -> Option<Destino> {
    match d["tipo"].as_str() {
        Some("red") => {
            let host = d["host"].as_str().unwrap_or("").trim();
            let sirve = (1..=253).contains(&host.len()) && host.bytes().all(|b| b.is_ascii_alphanumeric() || b".-:".contains(&b));
            let puerto = d["puerto"].as_f64().filter(|p| *p != 0.0).unwrap_or(9100.0);
            (sirve && (1.0..=65535.0).contains(&puerto)).then(|| Destino::Red { host: host.into(), puerto: Some(puerto as u16) })
        }
        Some("archivo") if std::env::var("NUNO_HW_PERMITIR_ARCHIVO").as_deref() == Ok("1") => Some(Destino::Archivo { ruta: d["ruta"].as_str()?.into() }),
        _ => Some(Destino::Windows { nombre: d["nombre"].as_str().filter(|n| !n.is_empty()).map(|n| crate::js::cortar(n, 200)) }),
    }
}
fn mandar(o: &Value, bytes: &[u8], nombre: &str) -> Value {
    let r = destino(&o["destino"]).ok_or("La dirección de la impresora no es válida.".to_string()).and_then(|d| salida::enviar(&d, bytes, nombre));
    r.map_or_else(|m| json!({ "ok": false, "error": m }), |_| json!({ "ok": true }))
}
fn pin(o: &Value) -> u8 {
    (o["pin"].as_f64() == Some(1.0)) as u8
}
pub fn cajon(o: &Value) -> Value {
    mandar(o, &escpos::Ticket::nuevo().cajon(pin(o)).bytes(), "Abrir cajón")
}
pub fn prueba(o: &Value) -> Value {
    let ancho = if o["ancho"].as_f64() == Some(58.0) { 58 } else { 80 };
    let pie = o["pie"].as_str().map(|p| crate::js::cortar(p, 100));
    let mut b = escpos::hoja_de_prueba(ancho, pie.as_deref());
    if o["abrirCajon"] == true {
        b.extend(escpos::pulso_cajon(pin(o)));
    }
    mandar(o, &b, "Prueba de impresora")
}
pub fn recibo(o: &Value) -> Value {
    let png = o["imagen"].as_str().and_then(|x| x.strip_prefix("data:image/png;base64,")).and_then(|x| base64::engine::general_purpose::STANDARD.decode(x).ok());
    match png.and_then(|p| escpos::recibo(&p, if o["ancho"].as_f64() == Some(58.0) { 58 } else { 80 })) {
        Some(b) => mandar(o, &b, "Recibo NUNO"),
        None => json!({ "ok": false, "error": "No se pudo armar el recibo." }),
    }
}
pub fn impresoras() -> Value {
    salida::impresoras().map_or_else(|m| json!({ "ok": false, "error": m }), |l| json!({ "ok": true, "impresoras": l }))
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn solo_destinos_de_verdad() {
        let r = |v: Value| destino(&v);
        assert_eq!(r(json!({ "tipo": "red", "host": "192.168.1.50" })), Some(Destino::Red { host: "192.168.1.50".into(), puerto: Some(9100) }));
        assert_eq!(r(json!({ "tipo": "red", "host": "a b" })), None);
        assert_eq!(r(json!({ "tipo": "red", "host": "x", "puerto": 70000 })), None);
        assert_eq!(r(json!({ "tipo": "archivo", "ruta": "/tmp/x" })), Some(Destino::Windows { nombre: None }));
        assert_eq!(r(json!(null)), Some(Destino::Windows { nombre: None }));
    }
}
