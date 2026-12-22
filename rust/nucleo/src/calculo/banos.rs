//! Una sola lista de clientes: los clientes y mascotas de Nuno-Baños se copian a la caja
//! (para fiados, ventas y para trabajar sin internet). Cada uno guarda su id de allá (banos_id).
use crate::js;
use crate::tipos::*;
use serde::Deserialize;
use std::collections::HashMap;

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct MascotaDeBanos {
    pet_id: Option<String>,
    client_id: Option<String>,
    pet_name: Option<String>,
    pet_photo_url: Option<String>,
    pet_observations: Option<String>,
    client_name: Option<String>,
    client_phone: Option<String>,
    pet_breed: Option<String>,
    archived: Option<bool>,
}

/// Últimos 10 dígitos: así "+57 300 123 4567" y "3001234567" son el mismo número
pub fn llave_tel(t: &str) -> Option<String> {
    Some(js::diez_digitos(t)).filter(|t| t.len() == 10)
}
fn lleno(t: &Option<String>) -> Option<String> {
    t.as_deref().map(str::trim).filter(|x| !x.is_empty()).map(String::from)
}
fn limpio(t: &Option<String>) -> Option<String> {
    lleno(t).map(|x| x.split_whitespace().collect::<Vec<_>>().join(" "))
}

/// Qué clientes y mascotas hay que crear o cambiar para quedar iguales a Nuno-Baños. No borra nada.
/// - Un cliente viejo con el mismo teléfono se enlaza (no se duplica).
/// - Si Nuno-Baños no muestra el teléfono (cajeros), se deja el que ya había.
pub fn fusionar(locales: &[Cliente], mascotas: &[Mascota], lista: &[MascotaDeBanos], nuevo_id: &mut dyn FnMut(&str) -> String, ahora: &str) -> (Vec<Cliente>, Vec<Mascota>) {
    let mut ya: HashMap<String, Cliente> = HashMap::new(); // por id de Nuno-Baños
    let mut por_tel: HashMap<String, &Cliente> = HashMap::new();
    for c in locales {
        match lleno(&c.banos_id) {
            Some(b) => {
                ya.insert(b, c.clone());
            }
            None => {
                if let Some(t) = llave_tel(&c.telefono) {
                    por_tel.insert(t, c);
                }
            }
        }
    }
    let por_banos: HashMap<&str, &Mascota> = mascotas.iter().filter_map(|m| Some((m.banos_id.as_deref().filter(|b| !b.is_empty())?, m))).collect();
    let (mut orden, mut cambiados, mut salen): (Vec<String>, HashMap<String, Cliente>, Vec<Mascota>) = Default::default();
    for m in lista {
        let (Some(cid), Some(pid)) = (lleno(&m.client_id), lleno(&m.pet_id)) else { continue };
        if m.archived == Some(true) {
            continue;
        }
        let previo = cambiados.get(&cid).or_else(|| ya.get(&cid)).cloned();
        let enlazado = previo.is_none().then(|| m.client_phone.as_deref().and_then(llave_tel).and_then(|t| por_tel.remove(&t)).cloned()).flatten();
        let antes = previo.clone().or(enlazado.clone());
        let mut c = antes.clone().unwrap_or_else(|| Cliente {
            id: nuevo_id("cli"),
            nombre_completo: limpio(&m.client_name).unwrap_or("Cliente de Nuno-Baños".into()),
            telefono: lleno(&m.client_phone).unwrap_or_default(),
            creado_en: ahora.into(),
            activo: true,
            ..Default::default()
        });
        c.nombre_completo = limpio(&m.client_name).unwrap_or(c.nombre_completo);
        c.telefono = lleno(&m.client_phone).unwrap_or(c.telefono);
        c.banos_id = Some(cid.clone());
        c.activo = true;
        let cliente_id = c.id.clone();
        if antes.as_ref() != Some(&c) {
            if !cambiados.contains_key(&cid) {
                orden.push(cid.clone());
            }
            cambiados.insert(cid, c);
        }

        // La mascota se enlaza por su id de Nuno-Baños, o por nombre dentro del mismo cliente
        let nombre = limpio(&m.pet_name);
        let busca = nombre.as_deref().unwrap_or("").to_lowercase();
        let previa = por_banos
            .get(pid.as_str())
            .copied()
            .or_else(|| mascotas.iter().find(|x| lleno(&x.banos_id).is_none() && x.cliente_id == cliente_id && x.nombre.trim().to_lowercase() == busca));
        let mut n = previa.cloned().unwrap_or_else(|| Mascota { id: nuevo_id("mas"), especie: "perro".into(), ..Default::default() });
        n.cliente_id = cliente_id;
        n.nombre = nombre.or_else(|| Some(n.nombre.clone()).filter(|x| !x.is_empty())).unwrap_or("Mascota".into());
        n.raza = lleno(&m.pet_breed).unwrap_or(n.raza);
        n.banos_id = Some(pid);
        n.foto_url = m.pet_photo_url.clone().filter(|x| !x.is_empty());
        let igual = |p: &Mascota| p.cliente_id == n.cliente_id && p.nombre == n.nombre && p.raza == n.raza && p.banos_id == n.banos_id && p.foto_url.clone().filter(|x| !x.is_empty()) == n.foto_url;
        if !previa.is_some_and(igual) {
            n.notas = n.notas.filter(|x| !x.is_empty()).or_else(|| m.pet_observations.clone().filter(|x| !x.is_empty()));
            salen.push(n);
        }
    }
    (orden.iter().filter_map(|k| cambiados.remove(k)).collect(), salen)
}
