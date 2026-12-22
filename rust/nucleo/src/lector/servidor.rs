//! El servidor de la caja para los celulares del Wi-Fi y del cable: la página web y el WebSocket.
//! Un hilo por celular, dormido mientras no llegue nada.
use super::{Lector, Origen, SALUDO};
use crate::comun::mio;
use crate::imagenes::quitar_porcentajes;
use crate::{js, red};
use include_dir::{include_dir, Dir};
use rcgen::{CertificateParams, DnType, KeyPair, SanType};
use rustls::{ServerConfig, ServerConnection, StreamOwned};
use serde_json::json;
use std::collections::HashMap;
use std::io::{ErrorKind, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tungstenite::handshake::derive_accept_key;
use tungstenite::protocol::{Role, WebSocketConfig};
use tungstenite::{Message, WebSocket};

static WEB: Dir = include_dir!("$CARGO_MANIFEST_DIR/../../electron/lector/web");
const MAX_CELULARES: usize = 60;
/// Un producto nuevo puede traer su foto
pub const MAX_MENSAJE: usize = 160 * 1024;

type Tls = StreamOwned<ServerConnection, TcpStream>;

#[derive(Default)]
pub struct Servidor {
    abierto: Mutex<Option<SocketAddr>>,
    /// Los celulares conectados, para poder cortarlos al apagar
    conexiones: Arc<Mutex<HashMap<u64, TcpStream>>>,
    /// Cambia al apagar: el hilo que recibe se da cuenta y termina
    vez: Arc<AtomicU64>,
}

pub fn ajustes() -> WebSocketConfig {
    WebSocketConfig::default().max_message_size(Some(MAX_MENSAJE)).max_frame_size(Some(MAX_MENSAJE))
}

/// Certificado propio (el celular lo acepta sin preguntar). Se hace otro si cambian las IP o se vence.
fn certificado(l: &Lector, ips: &[String]) -> Result<Arc<ServerConfig>, String> {
    let e = |x: &dyn std::fmt::Display| format!("No se pudo preparar el certificado: {x}");
    let (a_cert, a_clave) = (l.o.carpeta.join("lector-cert.pem"), l.o.carpeta.join("lector-clave.pem"));
    let ya: Vec<String> = serde_json::from_value(l.conf("certIps")).unwrap_or_default();
    let vigente = l.conf("certVence").as_f64().is_some_and(|v| v - js::ahora_ms() as f64 > 7.0 * 864e5);
    let leer = || {
        let c = rustls_pemfile::certs(&mut std::fs::read(&a_cert).ok()?.as_slice()).collect::<Result<Vec<_>, _>>().ok()?;
        let k = rustls_pemfile::private_key(&mut std::fs::read(&a_clave).ok()?.as_slice()).ok()??;
        armar(c, k).ok()
    };
    if vigente && ips.iter().all(|ip| ya.contains(ip)) {
        if let Some(c) = leer() {
            return Ok(c);
        }
    }
    let mut todas = ya;
    todas.extend(ips.iter().filter(|ip| !todas.contains(ip)).cloned().collect::<Vec<_>>());
    let mut p = CertificateParams::new(vec!["localhost".to_string()]).map_err(|x| e(&x))?;
    p.distinguished_name.push(DnType::CommonName, "NUNO Pet Shop - Lector");
    p.subject_alt_names.push(SanType::IpAddress([127, 0, 0, 1].into()));
    p.subject_alt_names.extend(todas.iter().filter_map(|ip| ip.parse().ok()).map(SanType::IpAddress));
    let hoy = chrono::Utc::now().date_naive();
    let dia = |n: i64| {
        use chrono::Datelike;
        let d = hoy + chrono::Duration::days(n);
        rcgen::date_time_ymd(d.year(), d.month() as u8, d.day() as u8)
    };
    (p.not_before, p.not_after) = (dia(-1), dia(824));
    let clave = KeyPair::generate().map_err(|x| e(&x))?;
    let cert = p.self_signed(&clave).map_err(|x| e(&x))?;
    std::fs::write(&a_cert, cert.pem()).and_then(|_| std::fs::write(&a_clave, clave.serialize_pem())).map_err(|x| e(&x))?;
    l.guardar(|c| {
        c.insert("certIps".into(), json!(todas));
        c.insert("certVence".into(), json!(js::ahora_ms() + 820 * 86_400_000));
    });
    leer().ok_or_else(|| e(&"no quedó bien guardado"))
}
fn armar(c: Vec<rustls::pki_types::CertificateDer<'static>>, k: rustls::pki_types::PrivateKeyDer<'static>) -> Result<Arc<ServerConfig>, rustls::Error> {
    Ok(Arc::new(ServerConfig::builder_with_provider(red::proveedor()).with_safe_default_protocol_versions()?.with_no_client_auth().with_single_cert(c, k)?))
}

impl Servidor {
    /// Err("") = el puerto está ocupado
    pub fn encender(&self, l: &Arc<Lector>, ips: &[String]) -> Result<(), String> {
        let tls = certificado(l, ips)?;
        let s = TcpListener::bind(("0.0.0.0", l.o.puerto)).map_err(|e| if e.kind() == ErrorKind::AddrInUse { String::new() } else { e.to_string() })?;
        *mio(&self.abierto) = s.local_addr().ok();
        let (l, conexiones, veces) = (l.clone(), self.conexiones.clone(), self.vez.clone());
        let vez = veces.load(Ordering::SeqCst);
        std::thread::spawn(move || {
            static NUMERO: AtomicU64 = AtomicU64::new(0);
            for c in s.incoming() {
                if veces.load(Ordering::SeqCst) != vez {
                    return;
                }
                let Ok(c) = c else {
                    std::thread::sleep(Duration::from_millis(100));
                    continue;
                };
                let n = NUMERO.fetch_add(1, Ordering::SeqCst);
                let Ok(copia) = c.try_clone() else { continue };
                {
                    let mut m = mio(&conexiones);
                    if m.len() >= MAX_CELULARES {
                        continue;
                    }
                    m.insert(n, copia);
                }
                let (l, tls, conexiones) = (l.clone(), tls.clone(), conexiones.clone());
                std::thread::spawn(move || {
                    atender(&l, tls, c, n);
                    mio(&conexiones).remove(&n);
                });
            }
        });
        Ok(())
    }
    pub fn apagar(&self) {
        self.vez.fetch_add(1, Ordering::SeqCst);
        if let Some(d) = mio(&self.abierto).take() {
            TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], d.port())), Duration::from_millis(500)).ok(); // despierta al hilo que recibe
        }
        for (_, c) in mio(&self.conexiones).drain() {
            c.shutdown(Shutdown::Both).ok();
        }
    }
}

fn atender(l: &Lector, tls: Arc<ServerConfig>, c: TcpStream, n: u64) -> Option<()> {
    let ip = c.peer_addr().ok()?.ip();
    // Si el celular se va sin despedirse (se apagó, salió del Wi-Fi), la conexión se cierra sola
    let vivo = socket2::TcpKeepalive::new().with_time(Duration::from_secs(40)).with_interval(Duration::from_secs(10));
    socket2::SockRef::from(&c).set_tcp_keepalive(&vivo).ok();
    c.set_nodelay(true).ok();
    c.set_read_timeout(Some(Duration::from_secs(15))).ok();
    c.set_write_timeout(Some(Duration::from_secs(15))).ok();
    let mut s = StreamOwned::new(ServerConnection::new(tls).ok()?, c);

    // El encabezado del pedido (hasta la línea en blanco)
    let (mut b, mut trozo) = (Vec::new(), [0; 2048]);
    let fin = loop {
        let k = s.read(&mut trozo).ok().filter(|k| *k > 0)?;
        b.extend_from_slice(&trozo[..k]);
        if let Some(i) = b.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        if b.len() > 16 * 1024 {
            return None;
        }
    };
    let texto = String::from_utf8_lossy(&b[..fin]).into_owned();
    let mut lineas = texto.split("\r\n");
    let mut pide = lineas.next()?.split(' ');
    let (metodo, url) = (pide.next()?, pide.next()?);
    let cab: HashMap<String, &str> = lineas.filter_map(|x| x.split_once(':')).map(|(k, v)| (k.trim().to_lowercase(), v.trim())).collect();
    let camino = url.split(['?', '#']).next().unwrap_or("/");

    match cab.get("sec-websocket-key").filter(|_| camino == "/ws" && cab.get("upgrade").is_some_and(|u| u.eq_ignore_ascii_case("websocket"))) {
        Some(k) => {
            write!(s, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n", derive_accept_key(k.as_bytes())).ok()?;
            s.flush().ok()?;
            s.sock.set_read_timeout(None).ok();
            let origen = if ip.is_loopback() { Origen::Usb } else { Origen::Wifi };
            let clave = format!("local:{n}");
            l.llega(origen);
            conversar(l, WebSocket::from_partially_read(s, b[fin + 4..].to_vec(), Role::Server, Some(ajustes())), origen, &clave);
            l.se_va(origen, &clave);
        }
        None => archivo(l, &mut s, metodo, camino)?,
    }
    Some(())
}

fn conversar(l: &Lector, mut ws: WebSocket<Tls>, origen: Origen, clave: &str) {
    if ws.send(Message::text(SALUDO)).is_err() {
        return;
    }
    while let Ok(m) = ws.read() {
        let texto = match &m {
            Message::Text(t) => t.as_str(),
            Message::Binary(b) => std::str::from_utf8(b).unwrap_or(""),
            _ => continue,
        };
        let Ok(v) = serde_json::from_str(texto) else { continue };
        for r in l.recibir(v, origen, clave) {
            if ws.send(Message::text(r)).is_err() {
                return;
            }
        }
    }
}

fn archivo(l: &Lector, s: &mut Tls, metodo: &str, camino: &str) -> Option<()> {
    let mut r = |codigo: &str, tipo: &str, cache: &str, cuerpo: &[u8]| {
        write!(s, "HTTP/1.1 {codigo}\r\ncontent-type: {tipo}\r\ncontent-length: {}\r\ncache-control: {cache}\r\nx-content-type-options: nosniff\r\nconnection: close\r\n\r\n", cuerpo.len()).ok()?;
        if metodo != "HEAD" {
            s.write_all(cuerpo).ok()?;
        }
        s.conn.send_close_notify();
        s.flush().ok()
    };
    if camino == "/api/status" {
        let n: usize = mio(&l.e).celulares.iter().sum();
        return r("200 OK", "application/json; charset=utf-8", "no-store", json!({ "status": "online", "port": l.o.puerto, "suffix": "enter", "connected_clients": n }).to_string().as_bytes());
    }
    let ruta = quitar_porcentajes(camino).unwrap_or_default();
    let ruta = if ruta == "/" { "/index.html" } else { ruta.strip_prefix("/static").filter(|x| x.starts_with('/')).unwrap_or(&ruta) };
    let tipo = match ruta.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("png") => "image/png",
        Some("ttf") => "font/ttf",
        Some("svg") => "image/svg+xml",
        _ => "",
    };
    match WEB.get_file(ruta.trim_start_matches('/')).filter(|_| !tipo.is_empty()) {
        Some(f) => r("200 OK", tipo, "no-cache", f.contents()),
        None => r("404 Not Found", "text/plain; charset=utf-8", "no-store", "No encontrado".as_bytes()),
    }
}
