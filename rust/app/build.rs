//! Mete las pantallas (dist/, lo que arma `npm run build`) y el ícono dentro del .exe
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;

fn guardar(z: &mut zip::ZipWriter<File>, base: &Path, carpeta: &Path) {
    let mut l: Vec<_> = fs::read_dir(carpeta).into_iter().flatten().flatten().map(|x| x.path()).collect();
    l.sort();
    for p in l {
        if p.is_dir() {
            guardar(z, base, &p);
            continue;
        }
        // Las imágenes ya vienen comprimidas
        let ya = p.extension().is_some_and(|x| ["png", "jpg", "webp", "woff2"].iter().any(|y| x == *y));
        let o = zip::write::SimpleFileOptions::default().compression_method(if ya { zip::CompressionMethod::Stored } else { zip::CompressionMethod::Deflated });
        z.start_file(p.strip_prefix(base).unwrap().to_string_lossy().replace('\\', "/"), o).unwrap();
        z.write_all(&fs::read(&p).unwrap()).unwrap();
    }
}

fn main() {
    println!("cargo:rerun-if-changed=../../dist");
    println!("cargo:rerun-if-changed=nuno.manifest");
    println!("cargo:rerun-if-changed=nuno.ico");
    if std::env::var("CARGO_CFG_WINDOWS").is_err() {
        return;
    }
    let dist = Path::new("../../dist");
    if !dist.join("index.html").exists() {
        println!("cargo:warning=Falta dist/: corre primero `npm run build`");
    }
    let mut z = zip::ZipWriter::new(File::create(Path::new(&std::env::var("OUT_DIR").unwrap()).join("web.zip")).unwrap());
    guardar(&mut z, dist, dist);
    z.finish().unwrap();
    winresource::WindowsResource::new()
        .set_icon("nuno.ico")
        .set_manifest_file("nuno.manifest")
        .set("ProductName", "NUNO Pet Shop")
        .set("FileDescription", "NUNO Pet Shop")
        .set_language(0x240A)
        .compile()
        .unwrap();
}
