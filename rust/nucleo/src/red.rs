//! Hablar con Internet: pedidos HTTP y los certificados en los que se confía.
use rustls::pki_types::CertificateDer;
use std::io::Read;
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use ureq::tls::{Certificate, RootCerts, TlsConfig};

/// Sin internet, o el servidor no contestó
#[derive(Debug)]
pub struct SinRed;

pub fn proveedor() -> Arc<rustls::crypto::CryptoProvider> {
    static P: OnceLock<Arc<rustls::crypto::CryptoProvider>> = OnceLock::new();
    #[allow(deprecated)]
    P.get_or_init(|| Arc::new(rustls::crypto::ring::default_provider())).clone()
}

/// Los certificados de siempre más los de este computador (algunos antivirus usan uno propio)
pub fn raices() -> &'static [CertificateDer<'static>] {
    static R: OnceLock<Vec<CertificateDer<'static>>> = OnceLock::new();
    R.get_or_init(|| {
        let mut l = webpki_root_certs::TLS_SERVER_ROOT_CERTS.to_vec();
        l.extend(rustls_native_certs::load_native_certs().certs);
        l
    })
}

fn agente() -> &'static ureq::Agent {
    static A: OnceLock<ureq::Agent> = OnceLock::new();
    A.get_or_init(|| {
        let tls = TlsConfig::builder()
            .unversioned_rustls_crypto_provider(proveedor())
            .root_certs(RootCerts::from(raices().iter().map(|c| Certificate::from_der(c).to_owned()).collect::<Vec<_>>()))
            .build();
        ureq::Agent::new_with_config(ureq::Agent::config_builder().http_status_as_error(false).tls_config(tls).build())
    })
}

pub struct Respuesta {
    pub estado: u16,
    pub largo: Option<u64>,
    pub rango: Option<String>,
    /// "location" y "range": dónde se sube un archivo y hasta dónde llegó
    pub lugar: Option<String>,
    pub recibido: Option<String>,
    pub cuerpo: Box<dyn Read + Send>,
}

/// Abre el pedido y deja el cuerpo listo para leer poco a poco
pub fn abrir(metodo: &str, url: &str, cabeceras: &[(&str, &str)], cuerpo: Option<&[u8]>, espera: u64) -> Result<Respuesta, SinRed> {
    let mut p = ureq::http::Request::builder().method(metodo).uri(url);
    for (k, v) in cabeceras {
        p = p.header(*k, *v);
    }
    let espera = Some(Duration::from_secs(espera));
    let listo = |r: Result<ureq::http::Response<ureq::Body>, ureq::Error>| {
        let r = r.map_err(|_| SinRed)?;
        let c = |k: &str| r.headers().get(k).and_then(|v| v.to_str().ok()).map(String::from);
        let (largo, rango) = (c("content-length").and_then(|x| x.parse().ok()), c("content-range"));
        Ok(Respuesta { estado: r.status().as_u16(), largo, rango, lugar: c("location"), recibido: c("range"), cuerpo: Box::new(r.into_body().into_reader()) })
    };
    match cuerpo {
        Some(c) => {
            let p = p.body(c).map_err(|_| SinRed)?;
            // Lo que se manda no se manda a otra parte (y Drive contesta 308 para decir "sigue")
            listo(agente().run(agente().configure_request(p).timeout_global(espera).max_redirects(0).max_redirects_will_error(false).build()))
        }
        None => {
            let p = p.body(()).map_err(|_| SinRed)?;
            listo(agente().run(agente().configure_request(p).timeout_global(espera).build()))
        }
    }
}

/// El pedido completo: (código, lo que contestó)
pub fn pedir(metodo: &str, url: &str, cabeceras: &[(&str, &str)], cuerpo: Option<&[u8]>, espera: u64) -> Result<(u16, Vec<u8>), SinRed> {
    let mut r = abrir(metodo, url, cabeceras, cuerpo, espera)?;
    let mut b = Vec::new();
    r.cuerpo.read_to_end(&mut b).map_err(|_| SinRed)?;
    Ok((r.estado, b))
}
