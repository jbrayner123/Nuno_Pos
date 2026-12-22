//! El corazón de NUNO sin ventana, para las pruebas.
//!   nuno-pruebas pedir calcular/cuadre   < datos.json   → {"ok": …} o {"error": "…"}
//!   nuno-pruebas servir <carpeta> <puerto> [dist]       → la app entera, para abrirla en un navegador
use nuno_nucleo::app::{Lugares, Nuno};
use nuno_nucleo::comun::{mio, Pantalla};
use nuno_nucleo::{calculo, tienda::Datos};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// En vez de una ventana: los eventos van por SSE y los archivos salen de una carpeta
struct Falsa {
    oyen: Mutex<Vec<TcpStream>>,
    carpeta: PathBuf,
}
impl Pantalla for Falsa {
    fn evento(&self, nombre: &str, dato: Value) {
        let m = format!("data: {}\n\n", json!([nombre, dato]));
        mio(&self.oyen).retain_mut(|c| c.write_all(m.as_bytes()).is_ok());
    }
    fn guardar_como(&self, _: &str, nombre: &str, _: (&str, &[&str])) -> Option<PathBuf> {
        Some(self.carpeta.join(nombre))
    }
    /// La ruta que las pruebas dejaron escrita en elegir.txt
    fn elegir_archivo(&self, _: &str, _: (&str, &[&str])) -> Option<PathBuf> {
        std::fs::read_to_string(self.carpeta.join("elegir.txt")).ok().map(|x| x.trim().into())
    }
    fn elegir_carpeta(&self, _: &str) -> Option<PathBuf> {
        self.elegir_archivo("", ("", &[]))
    }
    fn hacer(&self, que: &str, a: &Value) -> Value {
        println!("{que} {a}");
        json!({ "ok": true })
    }
}

fn atender(n: &Nuno, p: &Falsa, dist: &Path, c: TcpStream) -> Option<()> {
    c.set_nodelay(true).ok();
    let mut l = BufReader::new(c.try_clone().ok()?);
    let mut c = c;
    loop {
        let mut linea = String::new();
        if l.read_line(&mut linea).ok()? == 0 {
            return None;
        }
        let camino = linea.split(' ').nth(1)?.to_string();
        let (mut largo, mut rango) = (0, None);
        loop {
            let mut h = String::new();
            l.read_line(&mut h).ok()?;
            let Some((k, v)) = h.trim().split_once(':') else { break };
            match k.to_lowercase().as_str() {
                "content-length" => largo = v.trim().parse().ok()?,
                "range" => rango = Some(v.trim().to_string()),
                _ => {}
            }
        }
        let mut cuerpo = vec![0; largo];
        l.read_exact(&mut cuerpo).ok()?;
        if camino == "/eventos" {
            c.write_all(b"HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncache-control: no-store\r\n\r\n").ok()?;
            mio(&p.oyen).push(c);
            return None;
        }
        let r = n.servir(&camino, rango.as_deref(), &cuerpo, &|x| {
            let b = std::fs::read(dist.join(x)).ok()?;
            Some(if x == "index.html" { String::from_utf8_lossy(&b).replace("<head>", "<head><script>new EventSource('/eventos').onmessage=e=>{const[n,d]=JSON.parse(e.data);window.__nuno_evento?.(n,d)}</script>").into_bytes() } else { b })
        });
        let rango = r.rango.map(|x| format!("content-range: {x}\r\n")).unwrap_or_default();
        write!(c, "HTTP/1.1 {} X\r\ncontent-type: {}\r\ncontent-length: {}\r\n{rango}\r\n", r.estado, r.tipo, r.cuerpo.len()).ok()?;
        c.write_all(&r.cuerpo).ok()?;
    }
}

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
        ["servir", carpeta, puerto, ref resto @ ..] => {
            let base = PathBuf::from(carpeta);
            let p = Arc::new(Falsa { oyen: Mutex::default(), carpeta: base.clone() });
            let n = Nuno::abrir(Lugares::en(&base), env!("CARGO_PKG_VERSION"), p.clone()).unwrap_or_else(|e| panic!("{e}"));
            let s = TcpListener::bind(format!("127.0.0.1:{puerto}")).expect("puerto");
            println!("listo {}", s.local_addr().unwrap());
            let dist = PathBuf::from(resto.first().copied().unwrap_or("dist"));
            // Al cerrar la entrada se cierra como si cerraran la ventana
            let otro = n.clone();
            std::thread::spawn(move || {
                std::io::copy(&mut std::io::stdin(), &mut std::io::sink()).ok();
                otro.cerrar();
                std::process::exit(0);
            });
            for c in s.incoming().flatten() {
                let (n, p, dist) = (n.clone(), p.clone(), dist.clone());
                std::thread::spawn(move || atender(&n, &p, &dist, c));
            }
        }
        _ => eprintln!("nuno-pruebas pedir <ruta> | servir <carpeta> <puerto> [dist]"),
    }
}
