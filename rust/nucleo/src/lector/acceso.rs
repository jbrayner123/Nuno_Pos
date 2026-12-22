//! Quién puede hablar con la caja. Nadie puede mandar ni leer nada hasta identificarse,
//! venga por Wi-Fi, cable o Internet:
//!  - La app entra UNA vez con usuario y PIN y la caja le da su propia llave. Después se presenta
//!    con ella. Cada llave se puede quitar en la caja.
//!  - La página web (iPhone) no guarda llave: usuario y PIN cada vez que se conecta.
use std::collections::HashMap;

pub const SESION_WEB: i64 = 10 * 3_600_000;
const DIA: i64 = 24 * 3_600_000;

#[derive(Clone)]
pub struct Persona {
    pub admin: bool,
    pub dispositivo: Option<String>,
    pub vence: Option<i64>,
}

#[derive(Default)]
pub struct Acceso {
    conexiones: HashMap<String, Persona>,
    /// Fallos de PIN: [Wi-Fi y cable, Internet]. Se cuentan aparte para que alguien de afuera
    /// no pueda dejar bloqueada a la tienda.
    fallos: [Vec<(i64, String)>; 2],
}

impl Acceso {
    pub fn quien(&mut self, clave: &str, ahora: i64) -> Option<Persona> {
        let p = self.conexiones.get(clave)?;
        if p.vence.is_some_and(|v| v <= ahora) {
            self.conexiones.remove(clave);
            return None;
        }
        Some(p.clone())
    }
    pub fn entra(&mut self, clave: &str, p: Persona) {
        self.conexiones.insert(clave.into(), p);
    }
    pub fn sale(&mut self, clave: &str) {
        self.conexiones.remove(clave);
    }
    pub fn quitar_dispositivo(&mut self, id: &str) {
        self.conexiones.retain(|_, p| p.dispositivo.as_deref() != Some(id));
    }
    pub fn vaciar(&mut self) {
        self.conexiones.clear();
    }

    /// Un PIN tiene solo 4 números: hay que frenar a quien los pruebe todos. La espera crece con los
    /// fallos de las últimas 24 horas. El intento queda contado ANTES de revisar el PIN: así no sirve
    /// mandar muchos a la vez. Err(cuánto falta en ms) si toca esperar.
    pub fn intento(&mut self, internet: bool, clave: &str, ahora: i64) -> Result<(), i64> {
        let f = &mut self.fallos[internet as usize];
        f.retain(|x| ahora - x.0 <= DIA);
        let pausa = match f.len() {
            0..8 => 0,
            8..12 => 5 * 60_000,
            12..16 => 30 * 60_000,
            _ => 2 * 3_600_000,
        };
        let falta = f.last().map_or(0, |x| x.0 + pausa - ahora);
        if pausa > 0 && falta > 0 {
            return Err(falta);
        }
        f.push((ahora, clave.into()));
        Ok(())
    }
    /// La caja no pudo revisar: ese intento no era un PIN malo
    pub fn no_cuenta(&mut self, internet: bool) {
        self.fallos[internet as usize].pop();
    }
    pub fn acerto(&mut self, internet: bool, clave: &str) {
        self.fallos[internet as usize].retain(|x| x.1 != clave);
    }
}

pub fn texto_espera(falta: i64) -> String {
    let min = (falta + 59_999) / 60_000;
    format!("Demasiados intentos. Espera {}.", if min >= 60 { format!("{} h", (min + 59) / 60) } else { format!("{min} min") })
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn la_espera_crece() {
        let mut a = Acceso::default();
        let min = 60_000;
        let mut t = 0;
        assert!((0..8).all(|_| a.intento(true, "x", t).is_ok()));
        assert_eq!(a.intento(true, "x", t), Err(5 * min));
        assert!(a.intento(false, "x", t).is_ok()); // la tienda sigue entrando
        for _ in 0..4 {
            t += 5 * min;
            assert!(a.intento(true, "x", t).is_ok());
        }
        assert_eq!(a.intento(true, "x", t + 5 * min), Err(25 * min));
        assert_eq!(texto_espera(25 * min), "Demasiados intentos. Espera 25 min.");
        assert_eq!(texto_espera(119 * min + 1), "Demasiados intentos. Espera 2 h.");
        a.acerto(true, "x");
        assert!(a.intento(true, "x", t).is_ok());
    }
}
