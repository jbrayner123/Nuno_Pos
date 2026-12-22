//! Copias de seguridad en .zip: nuno.db + carpeta imagenes/.
use crate::base::{e, R};
use crate::{esquema, imagenes, js, legado};
use chrono::Local;
use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};
use std::fs::{self, File};
use std::io::{BufReader, BufWriter};
use std::path::{Path, PathBuf};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

const ARCHIVO_DB: &str = "nuno.db";
pub const PREFIJO_AUTO: &str = "nuno-copia-auto-";
pub fn sello() -> String {
    js::ahora_iso()[..19].replace([':', '.', 'T'], "-")
}

/// Carpeta de trabajo que se borra sola
struct Temporal(PathBuf);
impl Temporal {
    fn nueva() -> R<Self> {
        let p = std::env::temp_dir().join(format!("nuno-{}", hex::encode(js::azar::<8>())));
        fs::create_dir_all(&p).map_err(e)?;
        Ok(Temporal(p))
    }
}
impl Drop for Temporal {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn archivos(base: &Path, rel: &str, out: &mut Vec<String>) {
    for f in fs::read_dir(base.join(rel)).into_iter().flatten().flatten() {
        let r = format!("{rel}/{}", f.file_name().to_string_lossy());
        if f.path().is_dir() { archivos(base, &r, out) } else { out.push(r) }
    }
}

pub fn exportar(db: &Connection, carpeta: &Path, destino: &Path) -> R<()> {
    let tmp = Temporal::nueva()?;
    let copia = tmp.0.join(ARCHIVO_DB);
    // Copia completa aunque la base esté abierta
    db.execute("VACUUM INTO ?", [copia.to_string_lossy()]).map_err(e)?;
    let mut z = ZipWriter::new(BufWriter::new(File::create(destino).map_err(e)?));
    let op = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated).large_file(true);
    let mut meter = |nombre: &str, ruta: &Path, op| -> R<()> {
        z.start_file(nombre, op).map_err(e)?;
        std::io::copy(&mut File::open(ruta).map_err(e)?, &mut z).map_err(e)?;
        Ok(())
    };
    meter(ARCHIVO_DB, &copia, op)?;
    let mut fotos = Vec::new();
    archivos(carpeta, "imagenes", &mut fotos);
    for f in fotos {
        // Las fotos ya vienen comprimidas
        meter(&f, &carpeta.join(&f), op.compression_method(CompressionMethod::Stored))?;
    }
    use std::io::Write;
    let mut w = z.finish().map_err(e)?;
    w.flush().map_err(e)?;
    w.get_ref().sync_all().map_err(e)
}

fn abrir_zip(p: &Path) -> R<ZipArchive<BufReader<File>>> {
    ZipArchive::new(BufReader::new(File::open(p).map_err(e)?)).map_err(e)
}

pub fn validar(origen: &Path) -> R<()> {
    let revisar = || -> R<R<()>> {
        let mut z = abrir_zip(origen)?;
        let Ok(mut entrada) = z.by_name(ARCHIVO_DB) else { return Ok(Err("El respaldo no contiene nuno.db.".into())) };
        let tmp = Temporal::nueva()?;
        let ruta = tmp.0.join(ARCHIVO_DB);
        std::io::copy(&mut entrada, &mut File::create(&ruta).map_err(e)?).map_err(e)?;
        let db = Connection::open_with_flags(&ruta, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(e)?;
        let v: i64 = db.query_row("PRAGMA user_version", [], |f| f.get(0)).map_err(e)?;
        if v < 1 || v > esquema::VERSION as i64 {
            return Ok(Err("El respaldo es de una versión de la app no compatible con esta.".into()));
        }
        let sana: String = db.query_row("PRAGMA quick_check(1)", [], |f| f.get(0)).map_err(e)?;
        Ok(if sana == "ok" { Ok(()) } else { Err("El respaldo está dañado.".into()) })
    };
    revisar().map_err(|m| format!("El archivo no es un respaldo válido: {m}"))?
}

fn extraer(origen: &Path, destino: &Path) -> R<()> {
    let mut z = abrir_zip(origen)?;
    for i in 0..z.len() {
        let mut f = z.by_index(i).map_err(e)?;
        let nombre = f.name().replace('\\', "/");
        if f.is_dir() || (nombre != ARCHIVO_DB && !nombre.starts_with("imagenes/")) || nombre.contains('%') {
            continue;
        }
        let Some(ruta) = imagenes::dentro_de(destino, &nombre) else { continue };
        fs::create_dir_all(ruta.parent().unwrap()).map_err(e)?;
        std::io::copy(&mut f, &mut File::create(ruta).map_err(e)?).map_err(e)?;
    }
    Ok(())
}

/// Reemplaza los datos por los del zip. La base tiene que estar cerrada. Primero se extrae
/// aparte; si algo falla al cambiar las carpetas, todo vuelve a como estaba.
pub fn importar(origen: &Path, carpeta: &Path) -> R<()> {
    validar(origen)?;
    let s = sello();
    let temporal = carpeta.join(format!(".importando-{s}"));
    let copia = carpeta.join(format!("antes-de-importar-{s}"));
    if let Err(m) = fs::create_dir_all(&temporal).map_err(e).and_then(|_| extraer(origen, &temporal)) {
        let _ = fs::remove_dir_all(&temporal);
        return Err(format!("No se pudo leer el respaldo. Tus datos no cambiaron. ({m})"));
    }
    let (mut movidos, mut puestos) = (Vec::new(), Vec::new());
    let mut cambiar = || -> R<()> {
        fs::create_dir_all(&copia).map_err(e)?;
        for n in [ARCHIVO_DB, "nuno.db-wal", "nuno.db-shm", "imagenes"] {
            if carpeta.join(n).exists() {
                fs::rename(carpeta.join(n), copia.join(n)).map_err(e)?;
                movidos.push(n);
            }
        }
        for n in [ARCHIVO_DB, "imagenes"] {
            if temporal.join(n).exists() {
                fs::rename(temporal.join(n), carpeta.join(n)).map_err(e)?;
                puestos.push(n);
            }
        }
        Ok(())
    };
    let r = cambiar();
    let _ = fs::remove_dir_all(&temporal);
    let Err(m) = r else { return Ok(()) };
    let deshacer = || -> std::io::Result<()> {
        for n in &puestos {
            let p = carpeta.join(n);
            if p.is_dir() { fs::remove_dir_all(p)? } else { fs::remove_file(p)? }
        }
        for n in &movidos {
            fs::rename(copia.join(n), carpeta.join(n))?;
        }
        fs::remove_dir_all(&copia)
    };
    Err(match deshacer() {
        Ok(()) => format!("No se pudo recuperar la copia. Tus datos no cambiaron. ({m})"),
        Err(_) => format!("No se pudo recuperar la copia y tus datos quedaron guardados en {}. Cierra la aplicación y pide ayuda. ({m})", copia.display()),
    })
}

fn copiar_carpeta(de: &Path, a: &Path) -> std::io::Result<()> {
    fs::create_dir_all(a)?;
    for f in fs::read_dir(de)? {
        let f = f?;
        if f.path().is_dir() { copiar_carpeta(&f.path(), &a.join(f.file_name()))? } else { fs::copy(f.path(), a.join(f.file_name())).map(|_| ())? }
    }
    Ok(())
}

/// Copia de seguridad vieja (.json): antes de reemplazar se guarda una copia de lo que hay.
pub fn importar_json(db: &Connection, carpeta: &Path, json: &Value) -> Value {
    let guardar = || -> R<()> {
        let copia = carpeta.join(format!("antes-de-importar-{}", sello()));
        fs::create_dir_all(&copia).map_err(e)?;
        db.execute("VACUUM INTO ?", [copia.join(ARCHIVO_DB).to_string_lossy()]).map_err(e)?;
        let fotos = carpeta.join("imagenes");
        if fotos.exists() { copiar_carpeta(&fotos, &copia.join("imagenes")).map_err(e) } else { Ok(()) }
    };
    match guardar() {
        Err(m) => json!({ "ok": false, "error": format!("No se pudo guardar la copia de los datos actuales; no se importó nada. ({m})") }),
        Ok(()) => legado::importar_respaldo(db, carpeta, json),
    }
}

/// Guarda un .zip en la carpeta elegida y deja solo las más nuevas. Solo borra copias automáticas.
pub fn automatica(db: &Connection, datos: &Path, carpeta: &str, guardar: usize) -> Value {
    let c = Path::new(carpeta);
    if carpeta.is_empty() || !c.is_dir() {
        return json!({ "ok": false, "error": "No se encuentra la carpeta para las copias. Elígela de nuevo en Administración." });
    }
    let destino = c.join(format!("{PREFIJO_AUTO}{}.zip", Local::now().format("%Y-%m-%d_%H-%M-%S")));
    // Se escribe con otro nombre y luego se renombra: si se corta a la mitad no queda una copia rota
    let parcial = PathBuf::from(format!("{}.parcial", destino.display()));
    if let Err(m) = exportar(db, datos, &parcial).and_then(|_| fs::rename(&parcial, &destino).map_err(e)) {
        let _ = fs::remove_file(&parcial);
        return json!({ "ok": false, "error": m });
    }
    let mut copias: Vec<String> = fs::read_dir(c)
        .into_iter()
        .flatten()
        .flatten()
        .map(|f| f.file_name().to_string_lossy().into_owned())
        .filter(|f| f.starts_with(PREFIJO_AUTO) && f.ends_with(".zip"))
        .collect();
    copias.sort(); // el nombre lleva la fecha
    let borradas: Vec<&String> = copias.iter().take(copias.len().saturating_sub(guardar)).filter(|v| fs::remove_file(c.join(v)).is_ok()).collect();
    json!({ "ok": true, "ruta": destino.to_string_lossy(), "bytes": fs::metadata(&destino).map(|m| m.len()).unwrap_or(0), "borradas": borradas, "quedan": copias.len() - borradas.len() })
}
