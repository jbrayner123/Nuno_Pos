//! El relay de Internet bota todo mensaje de más de 8 KB (un producto con foto pesa más):
//! los grandes van en partes {type: "TROZO", id, i, n, d} y se vuelven a juntar al llegar.
use crate::js;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::{Duration, Instant};

const PARTE: usize = 6000;
const TOPE: usize = 7000;

pub fn partir(msg: &Value) -> Vec<String> {
    let t = msg.to_string();
    if t.len() <= TOPE {
        return vec![t];
    }
    let mut partes = Vec::new();
    let mut resto = t.as_str();
    while !resto.is_empty() {
        let mut largo = PARTE.min(resto.len());
        loop {
            while !resto.is_char_boundary(largo) {
                largo -= 1;
            }
            // Las comillas ocupan más al ir dentro de otro JSON: se achica la parte si hace falta
            if largo <= 500 || Value::from(&resto[..largo]).to_string().len() <= TOPE {
                break;
            }
            largo /= 2;
        }
        partes.push(&resto[..largo]);
        resto = &resto[largo..];
    }
    let (id, n) = (hex::encode(js::azar::<8>()), partes.len());
    partes.iter().enumerate().map(|(i, d)| json!({ "type": "TROZO", "id": id, "i": i, "n": n, "d": d }).to_string()).collect()
}

struct Juntando {
    partes: Vec<Option<String>>,
    largo: usize,
    hora: Instant,
}
#[derive(Default)]
pub struct Trozos(HashMap<String, Juntando>);

impl Trozos {
    /// El mensaje completo, cuando llega la última parte que faltaba
    pub fn juntar(&mut self, v: &Value) -> Option<Value> {
        let id = js::cortar(v["id"].as_str()?, 40);
        let (n, i, d) = (v["n"].as_u64()? as usize, v["i"].as_u64()? as usize, v["d"].as_str()?);
        if id.is_empty() || !(1..=60).contains(&n) || i >= n || d.encode_utf16().count() > 8000 {
            return None;
        }
        self.0.retain(|_, t| t.hora.elapsed() < Duration::from_secs(60));
        if !self.0.contains_key(&id) && self.0.len() >= 20 {
            return None;
        }
        let t = self.0.entry(id.clone()).or_insert_with(|| Juntando { partes: vec![None; n], largo: 0, hora: Instant::now() });
        if t.partes.len() != n || t.partes[i].is_some() {
            return None;
        }
        t.partes[i] = Some(d.into());
        t.largo += d.len();
        t.hora = Instant::now();
        if t.largo > 200 * 1024 {
            self.0.remove(&id);
            return None;
        }
        if t.partes.iter().any(Option::is_none) {
            return None;
        }
        let todo: String = self.0.remove(&id)?.partes.into_iter().flatten().collect();
        serde_json::from_str::<Value>(&todo).ok().filter(|v| v.is_object() && v["type"] != "TROZO")
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn va_y_vuelve_en_desorden() {
        let m = json!({ "type": "X", "t": "ñ\"🐾 ".repeat(5000) });
        let mut p: Vec<Value> = partir(&m).iter().map(|t| { assert!(t.len() <= 7100); serde_json::from_str(t).unwrap() }).collect();
        assert!(p.len() > 5);
        p.reverse();
        p.insert(1, p[0].clone()); // una repetida
        let mut t = Trozos::default();
        let r: Vec<Value> = p.iter().filter_map(|x| t.juntar(x)).collect();
        assert_eq!(r, [m]);
        assert!(t.juntar(&json!({ "id": "x", "i": 5, "n": 2, "d": "a" })).is_none());
        assert!(t.juntar(&json!({ "id": "y", "i": 0, "n": 1, "d": "{no es json" })).is_none());
        assert_eq!(partir(&json!({ "a": 1 })), [r#"{"a":1}"#]);
    }
}
