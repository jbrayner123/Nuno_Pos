//! La sesión sigue abierta 20 minutos después de cerrar la app. Si la app no se cerró bien
//! (se apagó el PC, se colgó) no hay hora de cierre y se pide entrar de nuevo.
use crate::js;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub const MINUTOS: i64 = 20;

pub struct Sesion {
    archivo: PathBuf,
    quien: Option<String>,
}

impl Sesion {
    pub fn nueva(carpeta: &Path) -> Self {
        Sesion { archivo: carpeta.join("sesion.json"), quien: None }
    }
    fn escribir(&self, v: Value) {
        std::fs::write(&self.archivo, v.to_string()).ok(); // sin permiso: simplemente no se recuerda
    }
    /// Al abrir: la persona que puede entrar sin PIN
    pub fn recuperar(&self, ahora: i64) -> Option<String> {
        let v: Value = std::fs::read(&self.archivo).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        self.escribir(json!({ "empleadoId": null }));
        let pasaron = ahora - js::ms(v["cerradaEn"].as_str()?)?;
        v["empleadoId"].as_str().filter(|x| !x.is_empty() && (0..=MINUTOS * 60_000).contains(&pasaron)).map(String::from)
    }
    /// Al entrar o salir (None)
    pub fn guardar(&mut self, id: Option<&str>) {
        self.quien = id.filter(|x| !x.is_empty()).map(String::from);
        self.escribir(json!({ "empleadoId": self.quien }));
    }
    /// Al cerrar la ventana: desde aquí corren los 20 minutos
    pub fn al_cerrar(&self, ahora: i64) {
        if let Some(id) = &self.quien {
            self.escribir(json!({ "empleadoId": id, "cerradaEn": js::iso(ahora) }));
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn veinte_minutos_y_no_mas() {
        let t = std::env::temp_dir().join(format!("nuno-ses-{}", hex::encode(js::azar::<6>())));
        std::fs::create_dir_all(&t).unwrap();
        let ya = 1_800_000_000_000;
        let min = 60_000;
        let cerrar = || {
            let mut s = Sesion::nueva(&t);
            s.guardar(Some("emp-1"));
            s.al_cerrar(ya);
            Sesion::nueva(&t)
        };
        assert_eq!(cerrar().recuperar(ya + 20 * min).as_deref(), Some("emp-1"));
        assert_eq!(cerrar().recuperar(ya + 20 * min + 1), None);
        assert_eq!(cerrar().recuperar(ya - 1), None); // reloj atrasado
        let s = cerrar();
        s.recuperar(ya);
        assert_eq!(s.recuperar(ya), None); // sirve una sola vez
        // Se fue la luz: no se alcanzó a cerrar
        let mut s = Sesion::nueva(&t);
        s.guardar(Some("emp-1"));
        assert_eq!(Sesion::nueva(&t).recuperar(ya), None);
        // Salió antes de cerrar
        s.guardar(None);
        s.al_cerrar(ya);
        assert_eq!(Sesion::nueva(&t).recuperar(ya), None);
        std::fs::remove_dir_all(t).unwrap();
    }
}
