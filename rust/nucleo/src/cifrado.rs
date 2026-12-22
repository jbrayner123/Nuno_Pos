//! Guardar el token de Telegram y las claves de Nuno-Baños cifrados con la protección de Windows.
//! Se usa el mismo formato de las versiones 1.x: así lo que ya estaba conectado sigue conectado.
//!   valor = "v10" + 12 bytes + AES-256-GCM. La llave está en "Local State", cifrada por Windows (DPAPI).
use crate::js;
use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

const MARCA: &[u8] = b"v10";

#[cfg(windows)]
fn windows(datos: &[u8], cerrar: bool) -> Option<Vec<u8>> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPT_INTEGER_BLOB};
    let entra = CRYPT_INTEGER_BLOB { cbData: datos.len() as u32, pbData: datos.as_ptr() as *mut u8 };
    let mut sale = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
    // SAFETY: los punteros viven durante la llamada; "sale" lo reserva Windows y se copia antes de soltarlo
    unsafe {
        let ok = if cerrar {
            CryptProtectData(&entra, std::ptr::null(), std::ptr::null(), std::ptr::null(), std::ptr::null(), 0, &mut sale)
        } else {
            CryptUnprotectData(&entra, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), 0, &mut sale)
        };
        if ok == 0 || sale.pbData.is_null() {
            return None;
        }
        let r = std::slice::from_raw_parts(sale.pbData, sale.cbData as usize).to_vec();
        LocalFree(sale.pbData as _);
        Some(r)
    }
}
/// Fuera de Windows (solo las pruebas) no hay DPAPI
#[cfg(not(windows))]
fn windows(datos: &[u8], _cerrar: bool) -> Option<Vec<u8>> {
    Some(datos.to_vec())
}

pub struct Cifrado {
    estado: PathBuf,
}

impl Cifrado {
    /// `carpeta`: la de los datos ("…/nuno-pet-shop/datos"); "Local State" está al lado
    pub fn nuevo(carpeta: &Path) -> Self {
        Cifrado { estado: carpeta.parent().unwrap_or(carpeta).join("Local State") }
    }
    fn llave(&self) -> Option<Vec<u8>> {
        let v: Value = serde_json::from_slice(&std::fs::read(&self.estado).ok()?).ok()?;
        let b = B64.decode(v["os_crypt"]["encrypted_key"].as_str()?).ok()?;
        windows(b.strip_prefix(b"DPAPI")?, false).filter(|k| k.len() == 32)
    }
    fn llave_o_nueva(&self) -> Option<Vec<u8>> {
        if let Some(k) = self.llave() {
            return Some(k);
        }
        let k = js::azar::<32>().to_vec();
        let mut v: Value = std::fs::read(&self.estado).ok().and_then(|b| serde_json::from_slice(&b).ok()).filter(Value::is_object).unwrap_or(json!({}));
        v["os_crypt"]["encrypted_key"] = json!(B64.encode([b"DPAPI".as_slice(), &windows(&k, true)?].concat()));
        std::fs::write(&self.estado, v.to_string()).ok()?;
        Some(k)
    }
    pub fn cerrar(&self, texto: &str) -> Value {
        let hecho = || {
            let nonce = js::azar::<12>();
            let c = Aes256Gcm::new_from_slice(&self.llave_o_nueva()?).ok()?.encrypt(&nonce.into(), texto.as_bytes()).ok()?;
            Some(json!({ "cifrada": true, "valor": B64.encode([MARCA, &nonce, &c].concat()) }))
        };
        hecho().unwrap_or_else(|| json!({ "cifrada": false, "valor": B64.encode(texto) }))
    }
    pub fn abrir(&self, v: &Value) -> Option<String> {
        let b = B64.decode(v["valor"].as_str()?).ok()?;
        if v["cifrada"] != true {
            return String::from_utf8(b).ok();
        }
        let claro = match b.strip_prefix(MARCA) {
            Some(r) if r.len() > 12 => {
                let nonce: [u8; 12] = r[..12].try_into().ok()?;
                Aes256Gcm::new_from_slice(&self.llave()?).ok()?.decrypt(&nonce.into(), &r[12..]).ok()?
            }
            _ => windows(&b, false)?,
        };
        String::from_utf8(claro).ok()
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn lo_que_se_cierra_se_abre_y_en_el_archivo_no_se_lee() {
        let t = std::env::temp_dir().join(format!("nuno-cif-{}", hex::encode(js::azar::<6>())));
        std::fs::create_dir_all(t.join("datos")).unwrap();
        let c = Cifrado::nuevo(&t.join("datos"));
        let v = c.cerrar("123:secreto ñ");
        assert_eq!(v["cifrada"], true);
        assert!(!v.to_string().contains("secreto") && !B64.decode(v["valor"].as_str().unwrap()).unwrap().windows(7).any(|w| w == b"secreto"));
        assert_eq!(c.abrir(&v).unwrap(), "123:secreto ñ");
        assert_eq!(Cifrado::nuevo(&t.join("datos")).abrir(&v).unwrap(), "123:secreto ñ");
        assert_eq!(c.abrir(&json!({ "cifrada": false, "valor": B64.encode("viejo") })).unwrap(), "viejo");
        std::fs::remove_dir_all(t).unwrap();
    }
}
