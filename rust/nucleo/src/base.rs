//! La base de datos (SQLite): abrir, leer y guardar. Todo lo que se guarda junto va en
//! una sola transacción: o queda todo o no queda nada.
use crate::esquema::{self, tabla, Tabla};
use crate::js;
use crate::tipos::Op;
use rusqlite::types::{Value as Sql, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::path::Path;

pub type R<T> = Result<T, String>;
pub fn e<E: std::fmt::Display>(x: E) -> String {
    x.to_string()
}

/// Claves de "configuracion" que son datos internos y no ajustes del negocio
pub const CLAVES_META: [&str; 2] = ["migracion_localstorage", "pines_4_digitos"];

pub fn abrir(ruta: &Path) -> R<Connection> {
    if let Some(c) = ruta.parent() {
        std::fs::create_dir_all(c).map_err(e)?;
    }
    let db = Connection::open(ruta).map_err(e)?;
    db.busy_timeout(std::time::Duration::from_secs(5)).map_err(e)?;
    db.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16000;").map_err(e)?;
    db.set_prepared_statement_cache_capacity(64);
    esquema::aplicar_migraciones(&db, esquema::VERSION).map_err(e)?;
    Ok(db)
}

fn a_sql(v: Option<&Value>, booleana: bool) -> Sql {
    match v {
        None | Some(Value::Null) => Sql::Null,
        Some(v) if booleana => Sql::Integer(match v {
            Value::Bool(b) => *b as i64,
            Value::Number(n) => (n.as_f64() != Some(0.0)) as i64,
            Value::String(s) => !s.is_empty() as i64,
            _ => 1,
        }),
        Some(Value::Bool(b)) => Sql::Integer(*b as i64),
        Some(Value::Number(n)) => match n.as_i64() {
            Some(i) => Sql::Integer(i),
            None => {
                let f = n.as_f64().unwrap_or(0.0);
                if f.fract() == 0.0 && f.abs() < 9e15 { Sql::Integer(f as i64) } else { Sql::Real(f) }
            }
        },
        Some(Value::String(s)) => Sql::Text(s.clone()),
        Some(v) => Sql::Text(v.to_string()),
    }
}

fn insertar(db: &Connection, t: &Tabla, fila: &Map<String, Value>, ahora: &str) -> R<()> {
    let pk = t.pk();
    let cols: Vec<&str> = t.columnas.iter().copied().chain(["actualizado_en", "sincronizado"]).collect();
    let sql = format!(
        "INSERT INTO {} ({}) VALUES ({}) ON CONFLICT({pk}) DO UPDATE SET {}",
        t.nombre,
        cols.join(", "),
        vec!["?"; cols.len()].join(", "),
        cols.iter().filter(|c| **c != pk).map(|c| format!("{c} = excluded.{c}")).collect::<Vec<_>>().join(", ")
    );
    let mut valores: Vec<Sql> = t.columnas.iter().map(|c| a_sql(fila.get(*c), t.booleanas.contains(c))).collect();
    valores.push(Sql::Text(ahora.into()));
    valores.push(Sql::Integer(0));
    db.prepare_cached(&sql).and_then(|mut s| s.execute(params_from_iter(valores))).map_err(e)?;
    Ok(())
}

pub fn aplicar(db: &Connection, op: &Op) -> R<()> {
    let ahora = js::ahora_iso();
    match op {
        Op::Poner(nombre, fila) => {
            let t = tabla(nombre).filter(|t| !t.es_hijo).ok_or_else(|| format!("Tabla no permitida: {nombre}"))?;
            let fila = fila.as_object().filter(|f| f.get(t.pk()).is_some_and(|v| !v.is_null())).ok_or_else(|| format!("Fila sin clave en {nombre}"))?;
            insertar(db, t, fila, &ahora)?;
            // Las ventas y devoluciones llevan sus filas hijas: se reemplazan completas
            for (campo, hija) in t.hijos {
                let id = fila["id"].as_str().unwrap_or_default();
                db.prepare_cached(&format!("DELETE FROM {hija} WHERE {} = ?", t.clave_hijo)).and_then(|mut s| s.execute([id])).map_err(e)?;
                let th = tabla(hija).unwrap();
                for (i, h) in fila.get(*campo).and_then(Value::as_array).into_iter().flatten().enumerate() {
                    let mut h = h.as_object().cloned().unwrap_or_default();
                    if h.get("id").and_then(Value::as_str).is_none_or(str::is_empty) {
                        h.insert("id".into(), Value::String(format!("{id}-{campo}-{i}")));
                    }
                    h.insert(t.clave_hijo.into(), Value::String(id.into()));
                    insertar(db, th, &h, &ahora)?;
                }
            }
            Ok(())
        }
        Op::Borrar(nombre, id) => {
            let t = tabla(nombre).filter(|t| !t.es_hijo).ok_or_else(|| format!("Tabla no permitida: {nombre}"))?;
            db.prepare_cached(&format!("DELETE FROM {nombre} WHERE {} = ?", t.pk())).and_then(|mut s| s.execute([id])).map_err(e)?;
            Ok(())
        }
        Op::Ajuste(clave, valor) => {
            if clave.is_empty() {
                return Err("Clave de configuración inválida".into());
            }
            db.prepare_cached(
                "INSERT INTO configuracion (clave, valor, actualizado_en, sincronizado) VALUES (?, ?, ?, 0) \
                 ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado_en = excluded.actualizado_en, sincronizado = 0",
            )
            .and_then(|mut s| s.execute([clave.as_str(), &valor.to_string(), &ahora]))
            .map_err(e)?;
            Ok(())
        }
    }
}

/// Guarda todo en una transacción (todo o nada)
pub fn ejecutar(db: &Connection, ops: &[Op]) -> R<()> {
    en_transaccion(db, |db| ops.iter().try_for_each(|op| aplicar(db, op)))
}
pub fn en_transaccion<T>(db: &Connection, f: impl FnOnce(&Connection) -> R<T>) -> R<T> {
    db.execute_batch("BEGIN IMMEDIATE").map_err(e)?;
    match f(db).and_then(|v| db.execute_batch("COMMIT").map_err(e).map(|_| v)) {
        Ok(v) => Ok(v),
        Err(x) => {
            let _ = db.execute_batch("ROLLBACK");
            Err(x)
        }
    }
}

fn de_sql(v: ValueRef, t: &Tabla, col: &str) -> Option<Value> {
    Some(match v {
        ValueRef::Null => return None,
        ValueRef::Integer(i) if t.booleanas.contains(&col) => Value::Bool(i == 1),
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => js::valor_num(f),
        ValueRef::Text(s) => {
            let s = String::from_utf8_lossy(s);
            if t.booleanas.contains(&col) {
                Value::Bool(false)
            } else if t.json.contains(&col) {
                serde_json::from_str(&s).unwrap_or_else(|_| Value::String(s.into_owned()))
            } else {
                Value::String(s.into_owned())
            }
        }
        ValueRef::Blob(_) => return None,
    })
}

pub fn leer(db: &Connection, nombre: &str, orden: &str) -> R<Vec<Map<String, Value>>> {
    let t = tabla(nombre).ok_or("tabla")?;
    let mut s = db.prepare(&format!("SELECT {} FROM {nombre} ORDER BY {orden}", t.columnas.join(", "))).map_err(e)?;
    let mut filas = s.query([]).map_err(e)?;
    let mut out = Vec::new();
    while let Some(f) = filas.next().map_err(e)? {
        let mut m = Map::new();
        for (i, c) in t.columnas.iter().enumerate() {
            if let Some(v) = de_sql(f.get_ref(i).map_err(e)?, t, c) {
                m.insert((*c).into(), v);
            }
        }
        out.push(m);
    }
    Ok(out)
}

fn con_hijos(db: &Connection, nombre: &str, orden: &str) -> R<Vec<Value>> {
    let t = tabla(nombre).ok_or("tabla")?;
    let mut grupos: Vec<(&str, HashMap<String, Vec<Value>>)> = Vec::new();
    for (campo, hija) in t.hijos {
        let mut g: HashMap<String, Vec<Value>> = HashMap::new();
        for h in leer(db, hija, "rowid")? {
            g.entry(h.get(t.clave_hijo).and_then(Value::as_str).unwrap_or_default().to_string()).or_default().push(Value::Object(h));
        }
        grupos.push((campo, g));
    }
    Ok(leer(db, nombre, orden)?
        .into_iter()
        .map(|mut f| {
            let id = f.get("id").and_then(Value::as_str).unwrap_or_default().to_string();
            for (campo, g) in &mut grupos {
                f.insert((*campo).into(), Value::Array(g.remove(&id).unwrap_or_default()));
            }
            Value::Object(f)
        })
        .collect())
}

/// (nombre en la pantalla, tabla, orden)
pub const LISTAS: &[(&str, &str, &str)] = &[
    ("empleados", "empleados", "creado_en"),
    ("categorias", "categorias", "rowid"),
    ("productos", "productos", "creado_en DESC"),
    ("clientes", "clientes", "creado_en DESC"),
    ("mascotas", "mascotas", "rowid"),
    ("citas", "citas", "fecha, hora"),
    ("turnos", "turnos_caja", "abierto_en DESC"),
    ("ventas", "ventas", "fecha_hora DESC"),
    ("devoluciones", "devoluciones", "fecha_hora DESC"),
    ("movimientosFiado", "movimientos_fiado", "creado_en DESC"),
    ("auditoria", "auditoria", "creado_en DESC"),
    ("gastos", "gastos", "creado_en"),
    ("pagosProveedor", "pagos_proveedor", "creado_en"),
    ("cuadres", "cuadres", "fecha DESC"),
    ("revisionesTransferencia", "revisiones_transferencia", "revisado_en DESC"),
    ("recordatorios", "recordatorios", "cuando ASC"),
    ("cambiosPrecio", "cambios_precio", "fecha DESC"),
];

/// Todo lo que usan las pantallas. El historial de movimientos de inventario no se lee
/// (ninguna pantalla lo muestra y es de lo que más pesa).
pub fn cargar_todo(db: &Connection) -> R<Map<String, Value>> {
    let mut d = Map::new();
    for (nombre, t, orden) in LISTAS {
        let lista = if tabla(t).unwrap().hijos.is_empty() { leer(db, t, orden)?.into_iter().map(Value::Object).collect() } else { con_hijos(db, t, orden)? };
        d.insert((*nombre).into(), Value::Array(lista));
    }
    d.insert(
        "unidadesMedida".into(),
        Value::Array(leer(db, "unidades_medida", "rowid")?.into_iter().filter_map(|mut u| u.remove("nombre")).collect()),
    );
    let (mut conf, mut meta) = (Map::new(), Map::new());
    let mut s = db.prepare("SELECT clave, valor FROM configuracion").map_err(e)?;
    let mut filas = s.query([]).map_err(e)?;
    while let Some(f) = filas.next().map_err(e)? {
        let (clave, valor): (String, Option<String>) = (f.get(0).map_err(e)?, f.get(1).map_err(e)?);
        let v = match valor {
            Some(v) => serde_json::from_str(&v).map_err(e)?,
            None => Value::Null,
        };
        if CLAVES_META.contains(&clave.as_str()) { meta.insert(clave, v) } else { conf.insert(clave, v) };
    }
    d.insert("configuracion".into(), if conf.is_empty() { Value::Null } else { Value::Object(conf) });
    d.insert("meta".into(), Value::Object(meta));
    Ok(d)
}
