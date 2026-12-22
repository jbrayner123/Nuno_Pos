//! Tablas de la base de datos local. Es el mismo archivo nuno.db de la versión 1.x:
//! aquí no se cambia el formato, para que los datos sirvan en las dos.
use rusqlite::Connection;

pub struct Tabla {
    pub nombre: &'static str,
    pub columnas: &'static [&'static str],
    pub booleanas: &'static [&'static str],
    pub json: &'static [&'static str],
    /// (campo de la fila, tabla hija)
    pub hijos: &'static [(&'static str, &'static str)],
    pub clave_hijo: &'static str,
    pub es_hijo: bool,
}
impl Tabla {
    pub fn pk(&self) -> &'static str {
        if self.nombre == "unidades_medida" { "nombre" } else { "id" }
    }
}

const fn t(nombre: &'static str, columnas: &'static [&'static str]) -> Tabla {
    Tabla { nombre, columnas, booleanas: &[], json: &[], hijos: &[], clave_hijo: "", es_hijo: false }
}

pub static TABLAS: &[Tabla] = &[
    Tabla { booleanas: &["activo"], ..t("empleados", &["id", "nombre_completo", "email", "username", "password", "rol", "activo", "creado_en", "avatar_url"]) },
    Tabla { booleanas: &["activa"], ..t("categorias", &["id", "nombre", "color_etiqueta", "activa"]) },
    t("unidades_medida", &["nombre"]),
    Tabla {
        booleanas: &["activo"],
        ..t("productos", &[
            "id", "sku", "nombre", "categoria_id", "unidad_medida", "precio_venta", "precio_compra", "costo", "color_etiqueta", "stock_actual",
            "stock_minimo", "proveedor", "descripcion", "codigo_barras", "imagen_url", "activo", "creado_en", "por_revisar",
        ])
    },
    Tabla { booleanas: &["activo"], ..t("clientes", &["id", "nombre_completo", "telefono", "email", "notas", "activo", "creado_en", "banos_id"]) },
    t("mascotas", &["id", "cliente_id", "nombre", "especie", "raza", "fecha_nacimiento", "notas", "banos_id", "foto_url"]),
    Tabla {
        booleanas: &["urgente"],
        ..t("citas", &[
            "id", "cliente_id", "mascota_id", "tipo_servicio", "servicio", "fecha", "hora", "duracion_min", "estado", "urgente", "color_etiqueta",
            "notas", "creado_por", "creado_en",
        ])
    },
    Tabla {
        json: &["conteo_apertura", "conteo_cierre"],
        ..t("turnos_caja", &[
            "id", "empleado_id", "abierto_en", "cerrado_en", "monto_inicial", "efectivo_esperado", "efectivo_contado", "diferencia", "notas_cierre",
            "estado", "conteo_apertura", "apertura_billetes", "apertura_monedas", "conteo_cierre", "efectivo_por_sacar", "efectivo_sacado", "banos_efectivo",
        ])
    },
    Tabla {
        hijos: &[("items", "venta_items"), ("pagos", "venta_pagos")],
        clave_hijo: "venta_id",
        ..t("ventas", &[
            "id", "numero", "fecha_hora", "empleado_id", "cliente_id", "turno_id", "total", "subtotal", "descuento", "domicilio", "estado",
            "anulada_por", "motivo_anulacion", "anulada_en",
        ])
    },
    Tabla {
        es_hijo: true,
        ..t("venta_items", &["id", "venta_id", "producto_id", "cantidad", "precio_unitario", "subtotal", "nombre_producto", "descuento", "costo_unitario"])
    },
    Tabla { es_hijo: true, ..t("venta_pagos", &["id", "venta_id", "metodo", "monto", "referencia"]) },
    Tabla {
        hijos: &[("items", "devolucion_items")],
        clave_hijo: "devolucion_id",
        ..t("devoluciones", &["id", "venta_id", "turno_id", "empleado_id", "motivo", "total", "metodo_reembolso", "fecha_hora"])
    },
    Tabla { es_hijo: true, ..t("devolucion_items", &["id", "devolucion_id", "venta_item_id", "producto_id", "nombre_producto", "cantidad", "destino"]) },
    t("movimientos_fiado", &["id", "cliente_id", "venta_id", "devolucion_id", "tipo", "monto", "nota", "empleado_id", "creado_en", "metodo"]),
    t("movimientos_inventario", &["id", "producto_id", "tipo", "cantidad", "stock_resultante", "motivo", "empleado_id", "venta_id", "creado_en"]),
    t("auditoria", &["id", "empleado_id", "empleado_nombre", "accion", "entidad", "entidad_id", "monto", "detalle", "creado_en"]),
    t("gastos", &["id", "fecha", "detalle", "valor", "empleado_id", "creado_en"]),
    t("pagos_proveedor", &["id", "fecha", "proveedor", "caja", "metodo", "valor", "empleado_id", "creado_en"]),
    Tabla {
        json: &["banos_detalle", "resumen"],
        ..t("cuadres", &[
            "id", "fecha", "total_banos", "banos_origen", "banos_detalle", "transferencias", "datafono", "resumen", "notas", "empleado_id",
            "creado_en", "banos_efectivo",
        ])
    },
    t("revisiones_transferencia", &["id", "origen", "estado", "nota", "empleado_id", "empleado_nombre", "revisado_en"]),
    t("recordatorios", &["id", "texto", "cuando", "origen", "chat_id", "creado_por", "creado_en", "estado", "avisado_en", "dicho"]),
    t("cambios_precio", &["id", "producto_id", "fecha", "origen", "compra_antes", "compra", "venta_antes", "venta", "empleado_id", "empleado_nombre", "nota"]),
];

pub fn tabla(nombre: &str) -> Option<&'static Tabla> {
    TABLAS.iter().find(|t| t.nombre == nombre)
}

const SYNC: &str = "actualizado_en TEXT, sincronizado INTEGER NOT NULL DEFAULT 0";
/// Versión en la que apareció cada tabla (las que no están son de la 1)
const NACIO: &[(&str, usize)] = &[("gastos", 2), ("pagos_proveedor", 2), ("cuadres", 2), ("revisiones_transferencia", 4), ("recordatorios", 8), ("cambios_precio", 9)];
/// Columnas que se agregaron después: (versión, tabla, columnas)
const AGREGADAS: &[(usize, &str, &[&str])] = &[
    (2, "turnos_caja", &["conteo_apertura"]),
    (2, "movimientos_fiado", &["metodo"]),
    (3, "venta_items", &["costo_unitario"]),
    (3, "clientes", &["banos_id"]),
    (3, "mascotas", &["banos_id", "foto_url"]),
    (5, "turnos_caja", &["apertura_billetes", "apertura_monedas", "conteo_cierre"]),
    (6, "productos", &["por_revisar"]),
    (7, "cuadres", &["banos_efectivo"]),
    (10, "turnos_caja", &["efectivo_por_sacar", "efectivo_sacado", "banos_efectivo"]),
];
const INDICES: &[(usize, &str)] = &[
    (1, "CREATE INDEX idx_ventas_turno ON ventas(turno_id)"),
    (1, "CREATE INDEX idx_ventas_fecha ON ventas(fecha_hora)"),
    (1, "CREATE INDEX idx_fiado_cliente ON movimientos_fiado(cliente_id)"),
    (1, "CREATE INDEX idx_venta_items_venta ON venta_items(venta_id)"),
    (1, "CREATE INDEX idx_venta_pagos_venta ON venta_pagos(venta_id)"),
    (1, "CREATE INDEX idx_mascotas_cliente ON mascotas(cliente_id)"),
    (1, "CREATE INDEX idx_devolucion_items_dev ON devolucion_items(devolucion_id)"),
    (2, "CREATE INDEX idx_gastos_fecha ON gastos(fecha)"),
    (2, "CREATE INDEX idx_pagos_proveedor_fecha ON pagos_proveedor(fecha)"),
    (3, "CREATE INDEX idx_clientes_banos ON clientes(banos_id)"),
    (8, "CREATE INDEX idx_recordatorios_cuando ON recordatorios(cuando)"),
    (9, "CREATE INDEX idx_cambios_precio_producto ON cambios_precio(producto_id, fecha)"),
];
pub const VERSION: usize = 10;

fn crear(t: &Tabla) -> String {
    let nacio = NACIO.iter().find(|(n, _)| *n == t.nombre).map_or(1, |x| x.1);
    let despues = |c: &str| AGREGADAS.iter().any(|(v, tabla, cols)| *v > nacio && *tabla == t.nombre && cols.contains(&c));
    let cols: Vec<String> = t
        .columnas
        .iter()
        .filter(|c| !despues(c))
        .map(|c| if *c == t.pk() { format!("{c} TEXT PRIMARY KEY") } else { c.to_string() })
        .collect();
    let fk = match t.nombre {
        "venta_items" | "venta_pagos" => ", FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE",
        "devolucion_items" => ", FOREIGN KEY (devolucion_id) REFERENCES devoluciones(id) ON DELETE CASCADE",
        _ => "",
    };
    format!("CREATE TABLE {} ({}, {SYNC}{fk})", t.nombre, cols.join(", "))
}

/// Las órdenes SQL de cada versión del esquema
pub fn migracion(version: usize) -> String {
    let mut sql: Vec<String> = TABLAS.iter().filter(|t| NACIO.iter().find(|(n, _)| *n == t.nombre).map_or(1, |x| x.1) == version).map(crear).collect();
    if version == 1 {
        sql.push(format!("CREATE TABLE configuracion (clave TEXT PRIMARY KEY, valor TEXT, {SYNC})"));
    }
    for (v, tabla, cols) in AGREGADAS {
        if *v == version {
            sql.extend(cols.iter().map(|c| format!("ALTER TABLE {tabla} ADD COLUMN {c}")));
        }
    }
    sql.extend(INDICES.iter().filter(|(v, _)| *v == version).map(|(_, s)| s.to_string()));
    sql.join(";\n") + ";"
}

pub fn aplicar_migraciones(db: &Connection, hasta: usize) -> rusqlite::Result<()> {
    let actual: i64 = db.query_row("PRAGMA user_version", [], |f| f.get(0))?;
    for v in (actual.max(0) as usize)..hasta {
        let r = db.execute_batch(&format!("BEGIN;\n{}\nPRAGMA user_version = {};\nCOMMIT;", migracion(v + 1), v + 1));
        if r.is_err() {
            let _ = db.execute_batch("ROLLBACK");
            return r;
        }
    }
    Ok(())
}
