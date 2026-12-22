//! Fotos de productos y avatares: archivos dentro de datos/imagenes/.
use crate::base::{e, R};
use crate::js;
use base64::Engine;
use std::path::{Component, Path, PathBuf};

pub const PREFIJO: &str = "nuno-img://";

/// Guarda una foto (data:image/…) como archivo y devuelve su dirección nuno-img://.
/// Cualquier otra cosa (una dirección de internet, por ejemplo) se devuelve igual.
pub fn guardar(carpeta: &Path, sub: &str, url: &str) -> R<String> {
    if !url.starts_with("data:image/") {
        return Ok(url.into());
    }
    if !["productos", "avatares"].contains(&sub) {
        return Err(format!("Carpeta de imágenes no válida: {sub}"));
    }
    let (tipo, datos) = url["data:image/".len()..].split_once(";base64,").ok_or("Imagen con formato no válido")?;
    let ext = match tipo.to_ascii_lowercase().as_str() {
        "jpeg" | "jpg" => "jpg",
        "webp" => "webp",
        "gif" => "gif",
        _ => "png",
    };
    let bytes = base64::engine::general_purpose::STANDARD.decode(datos.trim()).map_err(|_| "Imagen con formato no válido")?;
    let nombre = format!("{}-{}.{ext}", js::ahora_ms(), hex::encode(js::azar::<3>()));
    let destino = carpeta.join("imagenes").join(sub);
    std::fs::create_dir_all(&destino).map_err(e)?;
    std::fs::write(destino.join(&nombre), bytes).map_err(e)?;
    Ok(format!("{PREFIJO}{sub}/{nombre}"))
}

pub fn quitar_porcentajes(t: &str) -> Option<String> {
    let b = t.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            out.push(u8::from_str_radix(t.get(i + 1..i + 3)?, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Une una ruta pedida desde la pantalla a una carpeta, sin dejar salir de ella.
pub fn dentro_de(base: &Path, relativa: &str) -> Option<PathBuf> {
    let r = quitar_porcentajes(relativa.split(['?', '#']).next()?)?;
    let r = r.replace('\\', "/");
    let p = Path::new(r.trim_start_matches('/'));
    if r.contains(':') || r.contains('\0') || !p.components().all(|c| matches!(c, Component::Normal(_))) || p.as_os_str().is_empty() {
        return None;
    }
    Some(base.join(p))
}

pub fn ruta(carpeta: &Path, url: &str) -> Option<PathBuf> {
    dentro_de(&carpeta.join("imagenes"), url.strip_prefix(PREFIJO)?)
}
