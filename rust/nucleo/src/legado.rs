//! Datos de la primera versión de la app (respaldo .json antiguo) y datos con los que arranca una caja nueva.
use crate::base::{self, e, R};
use crate::tipos::Op;
use crate::{esquema, imagenes, js, respaldo};
use rusqlite::Connection;
use serde_json::{json, Map, Value};
use std::path::Path;

/// (campo del respaldo .json, clave vieja, tabla)
const CLAVES: &[(&str, &str, &str)] = &[
    ("empleados", "nuno_empleados_v2", "empleados"),
    ("productos", "nuno_productos_clean", "productos"),
    ("categorias", "nuno_categorias_v2", "categorias"),
    ("clientes", "nuno_clientes_clean", "clientes"),
    ("mascotas", "nuno_mascotas_clean", "mascotas"),
    ("ventas", "nuno_ventas_prod", "ventas"),
    ("turnos", "nuno_historial_turnos_prod", "turnos_caja"),
    ("turnoActual", "nuno_turno_actual_prod", "turno_actual"),
    ("movimientosFiado", "nuno_movimientos_fiado_prod", "movimientos_fiado"),
    ("citas", "nuno_citas_prod", "citas"),
    ("auditoria", "nuno_auditoria_v2", "auditoria"),
    ("configuracion", "nuno_configuracion_v2", "configuracion"),
    ("unidadesMedida", "nuno_unidades_medida_v1", "unidades_medida"),
];

fn operaciones(valores: &mut Map<String, Value>, carpeta: &Path) -> R<(Vec<Op>, Map<String, Value>)> {
    let (mut ops, mut conteos) = (Vec::new(), Map::new());
    let mut agregar = |tabla: &'static str, filas: Vec<Value>| {
        let pk = esquema::tabla(tabla).unwrap().pk();
        let antes = ops.len();
        ops.extend(filas.into_iter().filter(|f| f.get(pk).is_some_and(|x| !x.is_null())).map(|f| Op::Poner(tabla, f)));
        conteos.insert(tabla.into(), json!(ops.len() - antes));
    };
    let lista = |v: Option<Value>| match v {
        Some(Value::Array(l)) => Some(l),
        _ => None,
    };
    for (tabla, campo, sub) in [("empleados", "avatar_url", "avatares"), ("productos", "imagen_url", "productos")] {
        if let Some(mut l) = lista(valores.remove(tabla)) {
            for f in &mut l {
                if let Some(u) = f.get(campo).and_then(Value::as_str) {
                    f[campo] = Value::String(imagenes::guardar(carpeta, sub, u)?);
                }
            }
            agregar(tabla, l);
        }
    }
    for tabla in ["categorias", "clientes", "mascotas", "ventas", "movimientos_fiado", "citas", "auditoria"] {
        if let Some(l) = lista(valores.remove(tabla)) {
            agregar(tabla, l);
        }
    }
    // Historial de turnos + turno actual, sin repetir (el turno actual manda)
    let mut turnos: Vec<Value> = Vec::new();
    let mut poner = |t: Value| {
        let Some(id) = t.get("id").and_then(Value::as_str).filter(|i| !i.is_empty()).map(String::from) else { return };
        match turnos.iter_mut().find(|x| x["id"] == id.as_str()) {
            Some(ya) => t.as_object().unwrap().iter().for_each(|(k, v)| ya[k] = v.clone()),
            None => turnos.push(t),
        }
    };
    lista(valores.remove("turnos_caja")).into_iter().flatten().for_each(&mut poner);
    valores.remove("turno_actual").into_iter().for_each(&mut poner);
    if !turnos.is_empty() {
        agregar("turnos_caja", turnos);
    }
    if let Some(l) = lista(valores.remove("unidades_medida")) {
        agregar("unidades_medida", l.into_iter().filter(|u| u.as_str().is_some_and(|s| !s.trim().is_empty())).map(|u| json!({ "nombre": u })).collect());
    }
    if let Some(Value::Object(c)) = valores.remove("configuracion") {
        ops.extend(c.into_iter().map(|(k, v)| Op::Ajuste(k, v)));
    }
    Ok((ops, conteos))
}

/// `crudo`: clave vieja → texto JSON. Con `reemplazar` se borra lo que hay.
pub fn importar(db: &Connection, carpeta: &Path, crudo: &Map<String, Value>, reemplazar: bool, respaldo_json: bool) -> Value {
    let hacer = || -> R<Value> {
        if respaldo_json {
            std::fs::create_dir_all(carpeta).map_err(e)?;
            std::fs::write(carpeta.join(format!("respaldo-migracion-{}.json", respaldo::sello())), serde_json::to_string_pretty(crudo).map_err(e)?).map_err(e)?;
        }
        let (mut valores, mut omitidas) = (Map::new(), Vec::new());
        for (_, clave, tabla) in CLAVES {
            let Some(t) = crudo.get(*clave).and_then(Value::as_str) else { continue };
            let objeto = ["configuracion", "turno_actual"].contains(tabla);
            match serde_json::from_str::<Value>(t) {
                Ok(v) if if objeto { v.is_null() || v.is_object() } else { v.is_array() } => {
                    valores.insert((*tabla).into(), v);
                }
                _ => omitidas.push((*clave, *tabla)),
            }
        }
        let nombres: Vec<&str> = omitidas.iter().map(|x| x.0).collect();
        // Al reemplazar todo, una parte dañada dejaría esa tabla vacía: mejor no tocar nada
        if reemplazar && !omitidas.is_empty() {
            let partes: Vec<&str> = omitidas.iter().map(|x| x.1).collect();
            return Ok(json!({ "ok": false, "conteos": {}, "omitidas": nombres, "error": format!("El respaldo tiene partes dañadas ({}). No se cambió nada.", partes.join(", ")) }));
        }
        let (mut ops, conteos) = operaciones(&mut valores, carpeta)?;
        ops.push(Op::Ajuste("migracion_localstorage".into(), json!(js::ahora_iso())));
        base::en_transaccion(db, |db| {
            if reemplazar {
                for t in esquema::TABLAS {
                    db.execute(&format!("DELETE FROM {}", t.nombre), []).map_err(e)?;
                }
                db.execute("DELETE FROM configuracion WHERE clave <> 'migracion_localstorage'", []).map_err(e)?;
            }
            ops.iter().try_for_each(|op| base::aplicar(db, op))
        })?;
        Ok(json!({ "ok": true, "conteos": conteos, "omitidas": nombres }))
    };
    hacer().unwrap_or_else(|m| json!({ "ok": false, "conteos": {}, "omitidas": [], "error": m }))
}

pub fn importar_respaldo(db: &Connection, carpeta: &Path, json: &Value) -> Value {
    let datos = json.get("datos").filter(|d| !d.is_null()).unwrap_or(json);
    if !datos.is_object() || (datos.get("productos").is_none_or(Value::is_null) && datos.get("empleados").is_none_or(Value::is_null)) {
        return json!({ "ok": false, "conteos": {}, "omitidas": [], "error": "El archivo no tiene el formato de copia de seguridad de NUNO Pet Shop." });
    }
    let crudo = CLAVES.iter().filter_map(|(campo, clave, _)| datos.get(*campo).map(|v| (clave.to_string(), Value::String(v.to_string())))).collect();
    importar(db, carpeta, &crudo, true, false)
}

/// Cuentas, categorías y ajustes con los que empieza una caja nueva
pub fn sembrar(db: &Connection, s: &Value) -> R<()> {
    let lista = |k: &str| s.get(k).and_then(Value::as_array).cloned().unwrap_or_default();
    let mut ops: Vec<Op> = lista("empleados").into_iter().map(|f| Op::Poner("empleados", f)).collect();
    ops.extend(lista("categorias").into_iter().map(|f| Op::Poner("categorias", f)));
    ops.extend(lista("unidadesMedida").into_iter().map(|n| Op::Poner("unidades_medida", json!({ "nombre": n }))));
    for (k, v) in s.get("configuracion").and_then(Value::as_object).into_iter().flatten() {
        ops.push(Op::Ajuste(k.clone(), v.clone()));
    }
    ops.push(Op::Ajuste("migracion_localstorage".into(), json!("sin-datos-previos")));
    base::ejecutar(db, &ops)
}
