//! Pedidos y respuestas. Una línea JSON por pedido (stdin) y una por respuesta (stdout).
//!
//! Pedido:   {"id":"7","cmd":"cajon","destino":{"tipo":"windows","nombre":"POS-80"}}
//! Respuesta:{"id":"7","ok":true}
//! Error:    {"id":"7","ok":false,"error":"No se encontró la impresora \"POS-80\" en Windows."}

use crate::escpos;
use crate::salida::{self, Destino};
use serde::Deserialize;
use serde_json::{json, Value};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "lowercase")]
pub enum Pedido {
    Version,
    Impresoras,
    /// Abre el cajón conectado a la impresora.
    Cajon { destino: Destino, pin: Option<u8> },
    /// Imprime la hoja de prueba (y abre el cajón si se pide).
    Prueba { destino: Destino, ancho: Option<u32>, pie: Option<String>, abrir_cajon: Option<bool>, pin: Option<u8> },
}

/// Atiende una línea y devuelve la respuesta (nunca falla: los errores van en la respuesta).
pub fn atender(linea: &str) -> Value {
    let crudo: Value = match serde_json::from_str(linea) {
        Ok(v) => v,
        Err(_) => return json!({ "id": null, "ok": false, "error": "Pedido no válido (no es JSON)." }),
    };
    let id = crudo.get("id").cloned().unwrap_or(Value::Null);
    let pedido: Pedido = match serde_json::from_value(crudo) {
        Ok(p) => p,
        Err(e) => return json!({ "id": id, "ok": false, "error": format!("Pedido no válido: {e}") }),
    };
    let resultado = std::panic::catch_unwind(|| ejecutar(pedido)).unwrap_or_else(|_| Err("Error interno de nuno-hw.".into()));
    match resultado {
        Ok(mut extra) => {
            extra["id"] = id;
            extra["ok"] = json!(true);
            extra
        }
        Err(error) => json!({ "id": id, "ok": false, "error": error }),
    }
}

fn ejecutar(p: Pedido) -> Result<Value, String> {
    match p {
        Pedido::Version => Ok(json!({ "version": VERSION })),
        Pedido::Impresoras => Ok(json!({ "impresoras": salida::impresoras()? })),
        Pedido::Cajon { destino, pin } => {
            let mut t = escpos::Ticket::nuevo();
            t.cajon(pin.unwrap_or(0));
            salida::enviar(&destino, &t.bytes(), "NUNO - abrir cajón")?;
            Ok(json!({}))
        }
        Pedido::Prueba { destino, ancho, pie, abrir_cajon, pin } => {
            let mut bytes = escpos::hoja_de_prueba(ancho.unwrap_or(80), pie.as_deref());
            if abrir_cajon.unwrap_or(false) {
                bytes.extend_from_slice(&escpos::pulso_cajon(pin.unwrap_or(0)));
            }
            salida::enviar(&destino, &bytes, "NUNO - prueba")?;
            Ok(json!({ "bytes": bytes.len() }))
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn archivo() -> (String, std::path::PathBuf) {
        use std::sync::atomic::{AtomicUsize, Ordering};
        static N: AtomicUsize = AtomicUsize::new(0);
        let ruta = std::env::temp_dir().join(format!("nuno-hw-p-{}-{}.bin", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
        let _ = std::fs::remove_file(&ruta);
        (ruta.to_string_lossy().replace('\\', "\\\\"), ruta)
    }

    #[test]
    fn version_y_errores_de_formato() {
        assert_eq!(atender(r#"{"id":1,"cmd":"version"}"#), json!({ "id": 1, "ok": true, "version": VERSION }));
        assert_eq!(atender("hola")["ok"], json!(false));
        let r = atender(r#"{"id":"a","cmd":"volar"}"#);
        assert_eq!((r["id"].clone(), r["ok"].clone()), (json!("a"), json!(false)));
        let r = atender(r#"{"id":"b","cmd":"cajon"}"#);
        assert!(r["error"].as_str().unwrap().contains("destino"), "{r}");
    }

    #[test]
    fn cajon_manda_reinicio_y_pulso() {
        let (r, ruta) = archivo();
        let resp = atender(&format!(r#"{{"id":"c","cmd":"cajon","destino":{{"tipo":"archivo","ruta":"{r}"}}}}"#));
        assert_eq!(resp, json!({ "id": "c", "ok": true }));
        assert_eq!(std::fs::read(&ruta).unwrap(), vec![0x1B, 0x40, 0x1B, 0x74, 2, 0x1B, 0x70, 0x00, 0x19, 0xFA]);
        std::fs::remove_file(ruta).ok();
    }

    #[test]
    fn prueba_puede_abrir_el_cajon_al_final() {
        let (r, ruta) = archivo();
        let resp = atender(&format!(
            r#"{{"id":"p","cmd":"prueba","ancho":58,"abrir_cajon":true,"pin":1,"destino":{{"tipo":"archivo","ruta":"{r}"}}}}"#
        ));
        assert_eq!(resp["ok"], json!(true), "{resp}");
        let b = std::fs::read(&ruta).unwrap();
        assert_eq!(&b[b.len() - 5..], &[0x1B, 0x70, 0x01, 0x19, 0xFA]);
        assert_eq!(resp["bytes"], json!(b.len()));
        std::fs::remove_file(ruta).ok();
    }

    #[cfg(not(windows))]
    #[test]
    fn impresora_de_windows_fuera_de_windows_da_error_claro() {
        let r = atender(r#"{"id":"w","cmd":"cajon","destino":{"tipo":"windows","nombre":"POS-80"}}"#);
        assert_eq!(r["ok"], json!(false));
        assert!(r["error"].as_str().unwrap().contains("solo"));
    }
}
