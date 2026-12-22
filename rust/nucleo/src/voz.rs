//! Pasar a texto los audios: el reconocedor (Whisper) corre dentro de la app, sin mandar el audio a
//! ningún lado. Aquí se le entrega su modelo, que se baja de Hugging Face la primera vez y queda guardado.
use crate::red;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::Mutex;

const MODELO: &str = "onnx-community/whisper-base";

pub struct Archivo {
    pub estado: u16,
    pub rango: Option<String>,
    pub cuerpo: Vec<u8>,
}
fn solo(estado: u16) -> Archivo {
    Archivo { estado, rango: None, cuerpo: Vec::new() }
}

pub struct Voz {
    carpeta: PathBuf,
    origen: String,
    bajando: Mutex<()>,
}

/// Solo archivos del modelo de voz, sin salirse de la carpeta
fn segura(ruta: &str) -> bool {
    ruta.strip_prefix(MODELO).is_some_and(|r| r.starts_with("/resolve/main/"))
        && ruta.bytes().all(|b| b.is_ascii_alphanumeric() || b"_./-".contains(&b))
        && !ruta.split('/').any(|p| matches!(p, ".." | "." | ""))
}

impl Voz {
    pub fn nueva(carpeta: PathBuf, origen: Option<String>) -> Self {
        Voz { carpeta, origen: origen.unwrap_or("https://huggingface.co/".into()), bajando: Mutex::new(()) }
    }
    /// ¿Ya está bajado? (para decir "la primera vez tarda un poco")
    pub fn listo(&self) -> bool {
        let base = self.carpeta.join(MODELO).join("resolve/main/onnx");
        std::fs::read_dir(base).is_ok_and(|l| l.flatten().filter(|f| f.file_name().to_string_lossy().ends_with(".onnx")).count() >= 2)
    }
    /// `avance(bajado, total)` se llama mientras baja
    pub fn servir(&self, ruta: &str, rango: Option<&str>, avance: &dyn Fn(u64, u64)) -> Archivo {
        if !segura(ruta) {
            return solo(404);
        }
        let archivo = self.carpeta.join(ruta);
        let url = format!("{}{ruta}", self.origen);
        // "¿Existe y cuánto pesa?": el reconocedor pide solo el primer byte
        if rango == Some("bytes=0-0") {
            if let Ok(mut f) = std::fs::File::open(&archivo) {
                let mut uno = vec![0; 1];
                let largo = f.metadata().map_or(0, |m| m.len());
                if f.read_exact(&mut uno).is_ok() {
                    return Archivo { estado: 206, rango: Some(format!("bytes 0-0/{largo}")), cuerpo: uno };
                }
            }
            return match red::abrir("GET", &url, &[("range", "bytes=0-0")], None, 30) {
                Ok(mut r) => {
                    let mut b = Vec::new();
                    if r.estado < 300 {
                        r.cuerpo.by_ref().take(1024).read_to_end(&mut b).ok();
                    }
                    Archivo { estado: r.estado, rango: r.rango, cuerpo: b }
                }
                Err(_) => solo(503),
            };
        }
        let guardado = || std::fs::read(&archivo).ok().map(|b| Archivo { estado: 200, rango: None, cuerpo: b });
        if let Some(a) = guardado() {
            return a;
        }
        // Si otro pedido ya lo está bajando, se espera a que termine
        let _uno = self.bajando.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(a) = guardado() {
            return a;
        }
        let Ok(mut r) = red::abrir("GET", &url, &[], None, 3600) else { return solo(503) };
        if r.estado != 200 {
            return solo(if r.estado == 404 { 404 } else { 502 });
        }
        let temporal = archivo.with_extension(format!("{}.parcial", std::process::id()));
        let bajar = || -> std::io::Result<Vec<u8>> {
            std::fs::create_dir_all(archivo.parent().unwrap())?;
            let mut f = std::fs::File::create(&temporal)?;
            let (mut todo, mut trozo) = (Vec::with_capacity(r.largo.unwrap_or(0) as usize), vec![0; 256 * 1024]);
            loop {
                let n = r.cuerpo.read(&mut trozo)?;
                if n == 0 {
                    break;
                }
                f.write_all(&trozo[..n])?;
                todo.extend_from_slice(&trozo[..n]);
                avance(todo.len() as u64, r.largo.unwrap_or(0));
            }
            if r.largo.is_some_and(|l| l != todo.len() as u64) {
                return Err(std::io::ErrorKind::UnexpectedEof.into());
            }
            drop(f);
            std::fs::rename(&temporal, &archivo)?;
            Ok(todo)
        };
        let mut bajar = bajar;
        match bajar() {
            Ok(cuerpo) => Archivo { estado: 200, rango: None, cuerpo },
            Err(_) => {
                std::fs::remove_file(&temporal).ok();
                solo(503)
            }
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    #[test]
    fn solo_el_modelo() {
        let r = |x: &str| segura(&format!("{MODELO}/resolve/main/{x}"));
        assert!(r("onnx/encoder_model.onnx") && r("config.json"));
        assert!(!r("../../x") && !r("a//b") && !r("a b") && !segura("otro/modelo/resolve/main/config.json"));
    }

    #[test]
    fn baja_una_vez_y_queda_guardado() {
        let s = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let puerto = s.local_addr().unwrap().port();
        let pedidos = Arc::new(AtomicUsize::new(0));
        let p = pedidos.clone();
        std::thread::spawn(move || {
            for c in s.incoming() {
                let mut c = c.unwrap();
                let mut b = [0; 2048];
                let n = c.read(&mut b).unwrap();
                p.fetch_add(1, Ordering::SeqCst);
                let corto = String::from_utf8_lossy(&b[..n]).contains("cortado");
                let largo = if corto { 99 } else { 5 };
                c.write_all(format!("HTTP/1.1 200 OK\r\ncontent-length: {largo}\r\nconnection: close\r\n\r\nhola!").as_bytes()).unwrap();
            }
        });
        let t = std::env::temp_dir().join(format!("nuno-voz-{}", hex::encode(crate::js::azar::<6>())));
        let v = Arc::new(Voz::nueva(t.clone(), Some(format!("http://127.0.0.1:{puerto}/"))));
        let r = format!("{MODELO}/resolve/main/onnx/a.onnx");
        assert!(!v.listo());
        let hilos: Vec<_> = (0..3).map(|_| (v.clone(), r.clone())).map(|(v, r)| std::thread::spawn(move || v.servir(&r, None, &|_, _| ()).cuerpo)).collect();
        assert!(hilos.into_iter().all(|h| h.join().unwrap() == b"hola!"));
        assert_eq!(pedidos.load(Ordering::SeqCst), 1);
        assert_eq!(v.servir(&r, Some("bytes=0-0"), &|_, _| ()).rango.unwrap(), "bytes 0-0/5");
        // Una descarga a medias no queda guardada
        assert_eq!(v.servir(&r.replace("a.onnx", "cortado.onnx"), None, &|_, _| ()).estado, 503);
        assert_eq!(std::fs::read_dir(t.join(MODELO).join("resolve/main/onnx")).unwrap().count(), 1);
        std::fs::remove_dir_all(t).unwrap();
    }
}
