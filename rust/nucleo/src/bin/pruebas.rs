//! El corazón de NUNO sin ventana, para las pruebas.
//!   nuno-pruebas pedir calcular/cuadre   < datos.json   → {"ok": …} o {"error": "…"}
use nuno_nucleo::{calculo, tienda::Datos};
use serde_json::{json, Value};
use std::io::Read;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["pedir", ruta] => {
            let mut t = String::new();
            std::io::stdin().read_to_string(&mut t).expect("stdin");
            let a: Value = serde_json::from_str(&t).expect("JSON");
            let r = calculo::calcular(ruta.trim_start_matches("calcular/"), &a, &Datos::default());
            println!("{}", r.map_or_else(|e| json!({ "error": e }), |v| json!({ "ok": v })));
        }
        _ => eprintln!("nuno-pruebas pedir <ruta>"),
    }
}
