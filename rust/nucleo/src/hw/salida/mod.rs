//! A dónde van los bytes: una impresora instalada en Windows (modo RAW),
//! una impresora de red (puerto 9100) o un archivo (para pruebas).

use serde::Deserialize;
use std::io::Write;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

#[cfg(windows)]
mod spooler;

#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Destino {
    /// Impresora instalada en Windows. Sin nombre: la predeterminada.
    Windows { nombre: Option<String> },
    /// Impresora de red (Ethernet/Wi-Fi), casi siempre puerto 9100.
    Red { host: String, puerto: Option<u16> },
    /// Escribe los bytes en un archivo (solo para pruebas).
    Archivo { ruta: String },
}

pub fn enviar(destino: &Destino, bytes: &[u8], documento: &str) -> Result<(), String> {
    match destino {
        Destino::Archivo { ruta } => std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(ruta)
            .and_then(|mut f| f.write_all(bytes))
            .map_err(|e| format!("No se pudo escribir el archivo: {e}")),
        Destino::Red { host, puerto } => enviar_red(host, puerto.unwrap_or(9100), bytes),
        Destino::Windows { nombre } => enviar_windows(nombre.as_deref(), bytes, documento),
    }
}

fn enviar_red(host: &str, puerto: u16, bytes: &[u8]) -> Result<(), String> {
    let direccion = (host, puerto)
        .to_socket_addrs()
        .map_err(|_| format!("No se encontró la impresora {host}."))?
        .next()
        .ok_or_else(|| format!("No se encontró la impresora {host}."))?;
    let mut s = TcpStream::connect_timeout(&direccion, Duration::from_secs(3))
        .map_err(|_| format!("La impresora {host} no contesta. Revisa que esté prendida y en la misma red."))?;
    s.set_write_timeout(Some(Duration::from_secs(5))).ok();
    s.write_all(bytes)
        .and_then(|_| s.flush())
        .map_err(|e| format!("Se cortó la conexión con la impresora: {e}"))
}

#[cfg(windows)]
fn enviar_windows(nombre: Option<&str>, bytes: &[u8], documento: &str) -> Result<(), String> {
    let nombre = match nombre {
        Some(n) if !n.trim().is_empty() => n.to_string(),
        _ => spooler::predeterminada().ok_or("No hay impresora predeterminada en Windows. Elige una.")?,
    };
    spooler::enviar_raw(&nombre, bytes, documento)
}

#[cfg(not(windows))]
fn enviar_windows(_nombre: Option<&str>, _bytes: &[u8], _documento: &str) -> Result<(), String> {
    Err("Las impresoras de Windows solo se pueden usar en Windows.".into())
}

#[derive(Debug, serde::Serialize)]
pub struct Impresora {
    pub nombre: String,
    pub predeterminada: bool,
}

#[cfg(windows)]
pub fn impresoras() -> Result<Vec<Impresora>, String> {
    let defecto = spooler::predeterminada();
    Ok(spooler::listar()?
        .into_iter()
        .map(|n| Impresora { predeterminada: defecto.as_deref() == Some(n.as_str()), nombre: n })
        .collect())
}

#[cfg(not(windows))]
pub fn impresoras() -> Result<Vec<Impresora>, String> {
    Ok(Vec::new())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn archivo_recibe_los_bytes_tal_cual() {
        let ruta = std::env::temp_dir().join(format!("nuno-hw-{}.bin", std::process::id()));
        let _ = std::fs::remove_file(&ruta);
        let d = Destino::Archivo { ruta: ruta.to_string_lossy().into() };
        enviar(&d, &[0x1B, 0x70, 0, 25, 250], "x").unwrap();
        assert_eq!(std::fs::read(&ruta).unwrap(), vec![0x1B, 0x70, 0, 25, 250]);
        std::fs::remove_file(&ruta).ok();
    }

    #[test]
    fn red_manda_los_bytes_al_puerto() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let puerto = l.local_addr().unwrap().port();
        let h = std::thread::spawn(move || {
            let (mut c, _) = l.accept().unwrap();
            let mut v = Vec::new();
            std::io::Read::read_to_end(&mut c, &mut v).unwrap();
            v
        });
        enviar(&Destino::Red { host: "127.0.0.1".into(), puerto: Some(puerto) }, b"hola", "x").unwrap();
        assert_eq!(h.join().unwrap(), b"hola");
    }

    #[test]
    fn red_apagada_da_un_error_claro() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let puerto = l.local_addr().unwrap().port();
        drop(l);
        let e = enviar(&Destino::Red { host: "127.0.0.1".into(), puerto: Some(puerto) }, b"x", "x").unwrap_err();
        assert!(e.contains("no contesta"), "{e}");
    }
}
