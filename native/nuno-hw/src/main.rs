//! nuno-hw: habla con la impresora térmica y el cajón monedero de la caja.
//!
//! La app de la caja (Electron) lo abre como proceso hijo y conversa por
//! stdin/stdout: una línea JSON por pedido y una por respuesta (ver protocolo.rs).
//! No abre puertos. Si se cierra la entrada (se cerró la caja), termina.
//!
//! Para probar a mano:  nuno-hw --una '{"cmd":"impresoras"}'

mod escpos;
mod protocolo;
mod salida;

use std::io::{BufRead, Write};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--version") {
        println!("nuno-hw {}", protocolo::VERSION);
        return;
    }
    if let Some(i) = args.iter().position(|a| a == "--una") {
        let pedido = args.get(i + 1).map(String::as_str).unwrap_or("");
        println!("{}", protocolo::atender(pedido));
        return;
    }

    let entrada = std::io::stdin();
    let mut salida = std::io::stdout().lock();
    for linea in entrada.lock().lines() {
        let Ok(linea) = linea else { break };
        if linea.trim().is_empty() {
            continue;
        }
        let respuesta = protocolo::atender(&linea);
        if writeln!(salida, "{respuesta}").and_then(|_| salida.flush()).is_err() {
            break; // la caja ya no escucha
        }
    }
}
