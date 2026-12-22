//! Celular por cable: "adb reverse" hace que localhost:8443 del celular sea este PC.
use serde_json::{json, Value};
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

fn candidatos(elegido: &Value) -> Vec<String> {
    let mut l: Vec<String> = elegido.as_str().filter(|x| !x.is_empty()).map(String::from).into_iter().collect();
    if cfg!(windows) {
        l.extend([r"C:\NUNO Lector\adb\adb.exe", r"C:\NUNO Lector\NUNO_Lector_POS_Cliente\adb\adb.exe", r"C:\adb\adb.exe", r"C:\platform-tools\adb.exe"].map(String::from));
        l.extend(std::env::var("LOCALAPPDATA").map(|x| format!(r"{x}\Android\Sdk\platform-tools\adb.exe")));
    }
    l.retain(|r| Path::new(r).exists());
    l.push("adb".into());
    l
}
/// (salió bien, lo que dijo, el error)
fn correr(programa: &str, args: &[&str]) -> Option<(bool, String, String)> {
    let mut c = Command::new(programa);
    c.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000); // sin ventana negra
    let mut h = c.spawn().ok()?;
    let inicio = Instant::now();
    let bien = loop {
        match h.try_wait() {
            Ok(Some(s)) => break s.success(),
            Ok(None) if inicio.elapsed() < Duration::from_secs(8) => std::thread::sleep(Duration::from_millis(40)),
            _ => {
                h.kill().ok();
                h.wait().ok();
                return Some((false, String::new(), "adb no contestó".into()));
            }
        }
    };
    let (mut sale, mut error) = (String::new(), String::new());
    // adb deja un proceso propio con la misma salida abierta: se lee solo lo que ya escribió
    h.stdout.take()?.take(64 * 1024).read_to_string(&mut sale).ok();
    h.stderr.take()?.take(64 * 1024).read_to_string(&mut error).ok();
    Some((bien, sale, error))
}
fn al_reves(adb: &str, puerto: u16) -> Option<(bool, String, String)> {
    let p = format!("tcp:{puerto}");
    correr(adb, &["reverse", &p, &p])
}
pub fn conectar_callado(elegido: &Value, puerto: u16) {
    al_reves(&candidatos(elegido)[0], puerto);
}
pub fn conectar(elegido: &Value, puerto: u16) -> Value {
    for adb in candidatos(elegido) {
        let Some((true, lista, _)) = correr(&adb, &["devices"]) else { continue };
        if !lista.lines().skip(1).any(|l| l.split_whitespace().nth(1) == Some("device")) {
            return json!({ "ok": false, "mensaje": "No se ve ningún celular por cable. Revisa el cable y que la \"Depuración USB\" esté activada." });
        }
        return match al_reves(&adb, puerto) {
            Some((true, ..)) => json!({ "ok": true, "mensaje": "Celular conectado por cable. Ya puedes escanear." }),
            r => json!({ "ok": false, "mensaje": format!("No se pudo conectar por cable: {}", r.map(|x| x.2).unwrap_or_default().trim()) }),
        };
    }
    json!({ "ok": false, "sinAdb": true, "mensaje": "No se encontró \"adb\" en este computador. Usa el botón \"Buscar adb.exe\" y elige el archivo (viene en la carpeta del NUNO Lector, dentro de \"adb\")." })
}
