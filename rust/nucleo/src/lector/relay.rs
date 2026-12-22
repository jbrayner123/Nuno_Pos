//! Celulares por Internet: la caja se conecta al relay de Cloudflare y él le pasa los mensajes.
//! Si se cae el Internet, vuelve a intentar solo (cada vez un poco más espaciado, hasta 1 minuto).
use super::servidor::ajustes;
use super::{Lector, Origen, SALUDO};
use crate::comun::mio;
use crate::red;
use rustls::{ClientConfig, ClientConnection, RootCertStore, StreamOwned};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{ErrorKind, Read, Write};
use std::net::{Shutdown, TcpStream, ToSocketAddrs};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tungstenite::client::IntoClientRequest;
use tungstenite::{Error, Message, WebSocket};

const LATIDO: Duration = Duration::from_secs(25);
const MUERTO: Duration = Duration::from_secs(70);

trait Cable: Read + Write + Send {}
impl<T: Read + Write + Send> Cable for T {}

#[derive(Default)]
struct Dentro {
    prendido: bool,
    /// Cambia cada vez que se prende o se apaga: el hilo viejo se da cuenta y termina
    vez: u64,
    cable: Option<TcpStream>,
}
#[derive(Default)]
pub struct Relay {
    d: Mutex<Dentro>,
    despertar: Condvar,
}

fn configuracion() -> Result<Arc<ClientConfig>, String> {
    let mut r = RootCertStore::empty();
    r.add_parsable_certificates(red::raices().iter().cloned());
    Ok(Arc::new(ClientConfig::builder_with_provider(red::proveedor()).with_safe_default_protocol_versions().map_err(|e| e.to_string())?.with_root_certificates(r).with_no_client_auth()))
}

impl Relay {
    pub fn encender(&self, l: &Arc<Lector>) {
        let mut d = mio(&self.d);
        if d.prendido || l.url_relay().is_empty() {
            return;
        }
        d.prendido = true;
        d.vez += 1;
        let (vez, l) = (d.vez, l.clone());
        std::thread::spawn(move || {
            let mut pausa = Duration::from_secs(2);
            loop {
                let inicio = Instant::now();
                l.cambia(|e| e.relay = "conectando");
                l.relay.una_vez(&l, vez).ok();
                if !l.relay.sigue(vez) {
                    return;
                }
                l.cambia(|e| {
                    e.relay = "sin-conexion";
                    e.celulares[Origen::Internet as usize] = 0;
                });
                if inicio.elapsed() > Duration::from_secs(60) {
                    pausa = Duration::from_secs(2);
                }
                let d = mio(&l.relay.d);
                let (d, _) = l.relay.despertar.wait_timeout_while(d, pausa, |d| d.vez == vez).unwrap_or_else(|e| e.into_inner());
                if d.vez != vez {
                    return;
                }
                pausa = (pausa * 2).min(Duration::from_secs(60));
            }
        });
    }
    fn sigue(&self, vez: u64) -> bool {
        mio(&self.d).vez == vez
    }
    /// Devuelve si estaba prendido
    pub fn apagar(&self) -> bool {
        let mut d = mio(&self.d);
        d.vez += 1;
        if let Some(c) = d.cable.take() {
            c.shutdown(Shutdown::Both).ok();
        }
        self.despertar.notify_all();
        std::mem::replace(&mut d.prendido, false)
    }

    fn una_vez(&self, l: &Lector, vez: u64) -> Result<(), String> {
        let e = |x: &dyn std::fmt::Display| x.to_string();
        let url = format!("{}/pc/{}", l.url_relay().replacen("http", "ws", 1), l.sala());
        let mut pide = url.into_client_request().map_err(|x| e(&x))?;
        pide.headers_mut().insert("X-Nuno-Secret", l.secreto().parse().map_err(|_| "secreto")?);
        let host = pide.uri().host().ok_or("sin dirección")?.to_string();
        let seguro = pide.uri().scheme_str() == Some("wss");
        let puerto = pide.uri().port_u16().unwrap_or(if seguro { 443 } else { 80 });
        let espera = Duration::from_secs(15);
        let mut c = Err("No se encontró el relay".to_string());
        for d in (host.as_str(), puerto).to_socket_addrs().map_err(|x| e(&x))? {
            c = TcpStream::connect_timeout(&d, espera).map_err(|x| e(&x));
            if c.is_ok() {
                break;
            }
        }
        let c = c?;
        c.set_nodelay(true).ok();
        c.set_read_timeout(Some(espera)).ok();
        c.set_write_timeout(Some(espera)).ok();
        {
            let mut d = mio(&self.d);
            if d.vez != vez {
                return Ok(());
            }
            d.cable = c.try_clone().ok();
        }
        let reloj = c.try_clone().map_err(|x| e(&x))?;
        let cable: Box<dyn Cable> = if seguro {
            let con = ClientConnection::new(configuracion()?, host.try_into().map_err(|x| e(&x))?).map_err(|x| e(&x))?;
            Box::new(StreamOwned::new(con, c))
        } else {
            Box::new(c)
        };
        let (mut ws, _) = tungstenite::client::client_with_config(pide, cable, Some(ajustes())).map_err(|x| e(&x))?;
        l.cambia(|e| {
            e.relay = "conectado";
            e.celulares[Origen::Internet as usize] = 0;
        });

        let mut celulares = HashSet::new();
        let (mut ultimo, mut latido) = (Instant::now(), Instant::now());
        loop {
            // Se duerme hasta que llegue algo o toque el siguiente latido
            reloj.set_read_timeout(Some(LATIDO.saturating_sub(latido.elapsed()).max(Duration::from_millis(50)))).ok();
            match ws.read() {
                Ok(Message::Text(t)) => {
                    ultimo = Instant::now();
                    if t.as_str() != "pong" {
                        if let Ok(v) = serde_json::from_str(t.as_str()) {
                            mensaje(l, v, &mut celulares, &mut ws).map_err(|x| e(&x))?;
                        }
                    }
                }
                Ok(Message::Close(_)) => return Ok(()),
                Ok(_) => ultimo = Instant::now(),
                Err(Error::Io(x)) if matches!(x.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => {}
                Err(x) => return Err(e(&x)),
            }
            if ultimo.elapsed() > MUERTO {
                return Err("el relay no contesta".into());
            }
            if latido.elapsed() >= LATIDO {
                ws.send(Message::text("ping")).map_err(|x| e(&x))?;
                latido = Instant::now();
            }
        }
    }
}

fn mensaje(l: &Lector, mut v: Value, celulares: &mut HashSet<String>, ws: &mut WebSocket<Box<dyn Cable>>) -> Result<(), Error> {
    let Some(tel) = v["from"].as_str().map(String::from) else { return Ok(()) };
    let clave = format!("relay:{tel}");
    // El sobre se arma a mano: el mensaje ya viene escrito
    let sobre = |m: &str| Message::text(format!("{{\"to\":{},\"data\":{m}}}", json!(tel)));
    match v["event"].as_str() {
        Some("join") => {
            mio(&l.acceso).sale(&clave);
            celulares.insert(tel.clone());
            ws.send(sobre(SALUDO))?;
        }
        Some("leave") => {
            celulares.remove(&tel);
            mio(&l.acceso).sale(&clave);
        }
        Some("msg") => {
            celulares.insert(tel.clone());
            for r in l.recibir(v["data"].take(), Origen::Internet, &clave) {
                ws.send(sobre(&r))?;
            }
        }
        _ => {}
    }
    if mio(&l.e).celulares[Origen::Internet as usize] != celulares.len() {
        l.cambia(|e| e.celulares[Origen::Internet as usize] = celulares.len());
    }
    Ok(())
}
