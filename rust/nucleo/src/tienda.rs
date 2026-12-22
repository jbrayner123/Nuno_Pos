//! La tienda: los datos en memoria y todo lo que se puede hacer con ellos.
//! Regla: se arma la lista de cambios, se guarda en UNA transacción y solo si salió bien
//! cambia la memoria (y se le avisa a la pantalla qué cambió).
use crate::base::{self, e, R};
use crate::calculo::{avisos, plata, banos};
use crate::js::{self, cortar, num, pesos, redondear};
use crate::tipos::*;
use crate::{imagenes, legado};
use rusqlite::Connection;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::path::PathBuf;

pub const ERROR_GUARDAR: &str = "No se pudo guardar. Intenta de nuevo.";
pub const BASE_CAJA: f64 = 160000.0;
/// Unidades que la app ofrece siempre, además de las que se agreguen
const UNIDADES: [&str; 7] = ["unidad", "bolsa", "frasco", "caja", "paquete", "litro", "kg"];
const SEMILLA: &str = include_str!("semilla.json");

#[derive(Default)]
pub struct Datos {
    pub empleados: Vec<Empleado>,
    pub categorias: Vec<Categoria>,
    pub productos: Vec<Producto>,
    pub clientes: Vec<Cliente>,
    pub mascotas: Vec<Mascota>,
    pub citas: Vec<Cita>,
    pub turnos: Vec<TurnoCaja>,
    pub ventas: Vec<Venta>,
    pub devoluciones: Vec<Devolucion>,
    pub fiado: Vec<MovimientoFiado>,
    pub auditoria: Vec<AuditoriaLog>,
    pub gastos: Vec<Gasto>,
    pub pagos_proveedor: Vec<PagoProveedor>,
    pub cuadres: Vec<Cuadre>,
    pub revisiones: Vec<RevisionTransferencia>,
    pub recordatorios: Vec<Recordatorio>,
    pub cambios_precio: Vec<CambioPrecio>,
    pub unidades: Vec<String>,
    pub conf: Map<String, Value>,
}

/// Con qué se reconoce una fila
pub trait Fila {
    fn id(&self) -> &str;
}
macro_rules! filas {
    ($($t:ty),*) => { $(impl Fila for $t { fn id(&self) -> &str { &self.id } })* };
}
filas!(Empleado, Categoria, Producto, Cliente, Mascota, Cita, TurnoCaja, Venta, Devolucion, MovimientoFiado, AuditoriaLog, Gasto, PagoProveedor, Cuadre, RevisionTransferencia, Recordatorio, CambioPrecio);

pub fn buscar<'a, T: Fila>(l: &'a [T], id: &str) -> Option<&'a T> {
    l.iter().find(|x| x.id() == id)
}

/// Dónde queda una fila nueva en la lista
#[derive(PartialEq)]
enum Va {
    Adelante,
    Atras,
}

macro_rules! con_lista {
    ($d:expr, $tabla:expr, $l:ident, $va:ident => $haz:expr, $si_no:expr) => {
        match $tabla {
            "empleados" => { let ($l, $va) = (&mut $d.empleados, Va::Atras); $haz }
            "categorias" => { let ($l, $va) = (&mut $d.categorias, Va::Atras); $haz }
            "productos" => { let ($l, $va) = (&mut $d.productos, Va::Adelante); $haz }
            "clientes" => { let ($l, $va) = (&mut $d.clientes, Va::Adelante); $haz }
            "mascotas" => { let ($l, $va) = (&mut $d.mascotas, Va::Atras); $haz }
            "citas" => { let ($l, $va) = (&mut $d.citas, Va::Atras); $haz }
            "turnos_caja" => { let ($l, $va) = (&mut $d.turnos, Va::Adelante); $haz }
            "ventas" => { let ($l, $va) = (&mut $d.ventas, Va::Adelante); $haz }
            "devoluciones" => { let ($l, $va) = (&mut $d.devoluciones, Va::Adelante); $haz }
            "movimientos_fiado" => { let ($l, $va) = (&mut $d.fiado, Va::Adelante); $haz }
            "auditoria" => { let ($l, $va) = (&mut $d.auditoria, Va::Adelante); $haz }
            "gastos" => { let ($l, $va) = (&mut $d.gastos, Va::Atras); $haz }
            "pagos_proveedor" => { let ($l, $va) = (&mut $d.pagos_proveedor, Va::Atras); $haz }
            "cuadres" => { let ($l, $va) = (&mut $d.cuadres, Va::Adelante); $haz }
            "revisiones_transferencia" => { let ($l, $va) = (&mut $d.revisiones, Va::Adelante); $haz }
            "recordatorios" => { let ($l, $va) = (&mut $d.recordatorios, Va::Atras); $haz }
            "cambios_precio" => { let ($l, $va) = (&mut $d.cambios_precio, Va::Adelante); $haz }
            _ => $si_no,
        }
    };
}

fn poner<T: Fila + DeserializeOwned>(l: &mut Vec<T>, fila: &Value, va: Va) {
    let Ok(f) = serde_json::from_value::<T>(fila.clone()) else { return };
    match l.iter().position(|x| x.id() == f.id()) {
        Some(i) => l[i] = f,
        None if va == Va::Adelante => l.insert(0, f),
        None => l.push(f),
    }
}

fn de<T: DeserializeOwned>(v: Value) -> R<T> {
    serde_json::from_value(v).map_err(e)
}

impl Datos {
    fn de_base(db: &Connection) -> R<(Datos, Map<String, Value>)> {
        let mut m = base::cargar_todo(db)?;
        let mut t = |k: &str| m.remove(k).unwrap_or(Value::Null);
        let mut empleados: Vec<Empleado> = de(t("empleados"))?;
        for x in empleados.iter_mut().filter(|x| x.nombre_completo == "Doña Milena") {
            x.nombre_completo = "Milena".into();
        }
        let mut unidades: Vec<String> = UNIDADES.map(String::from).to_vec();
        for u in de::<Vec<String>>(t("unidadesMedida"))? {
            if !unidades.contains(&u) {
                unidades.push(u);
            }
        }
        let mut conf = semilla()["configuracion"].as_object().cloned().unwrap_or_default();
        if let Value::Object(c) = t("configuracion") {
            conf.extend(c);
        }
        let meta = t("meta").as_object().cloned().unwrap_or_default();
        Ok((
            Datos {
                empleados,
                unidades,
                conf,
                categorias: de(t("categorias"))?,
                productos: de(t("productos"))?,
                clientes: de(t("clientes"))?,
                mascotas: de(t("mascotas"))?,
                citas: de(t("citas"))?,
                turnos: de(t("turnos"))?,
                ventas: de(t("ventas"))?,
                devoluciones: de(t("devoluciones"))?,
                fiado: de(t("movimientosFiado"))?,
                auditoria: de(t("auditoria"))?,
                gastos: de(t("gastos"))?,
                pagos_proveedor: de(t("pagosProveedor"))?,
                cuadres: de(t("cuadres"))?,
                revisiones: de(t("revisionesTransferencia"))?,
                recordatorios: de(t("recordatorios"))?,
                cambios_precio: de(t("cambiosPrecio"))?,
            },
            meta,
        ))
    }
    pub fn a_json(&self) -> R<Value> {
        Ok(json!({
            "empleados": self.empleados, "categorias": self.categorias, "productos": self.productos, "clientes": self.clientes,
            "mascotas": self.mascotas, "citas": self.citas, "turnos": self.turnos, "ventas": self.ventas, "devoluciones": self.devoluciones,
            "movimientosFiado": self.fiado, "auditoria": self.auditoria, "gastos": self.gastos, "pagosProveedor": self.pagos_proveedor,
            "cuadres": self.cuadres, "revisionesTransferencia": self.revisiones, "recordatorios": self.recordatorios,
            "cambiosPrecio": self.cambios_precio, "unidadesMedida": self.unidades, "configuracion": self.conf,
        }))
    }
    fn aplicar(&mut self, op: &Op) {
        match op {
            Op::Ajuste(c, v) => {
                if !base::CLAVES_META.contains(&c.as_str()) {
                    self.conf.insert(c.clone(), v.clone());
                }
            }
            Op::Borrar(t, id) => con_lista!(self, *t, l, _va => l.retain(|x| x.id() != id), ()),
            Op::Poner(t, f) => {
                con_lista!(self, *t, l, va => poner(l, f, va), {
                    if *t == "unidades_medida" {
                        self.unidades.extend(f["nombre"].as_str().map(String::from));
                    }
                });
                match *t {
                    "recordatorios" => self.recordatorios.sort_by(|a, b| a.cuando.cmp(&b.cuando)),
                    "cuadres" => self.cuadres.sort_by(|a, b| b.fecha.cmp(&a.fecha)),
                    _ => {}
                }
            }
        }
    }
    pub fn turno_abierto(&self) -> Option<&TurnoCaja> {
        self.turnos.iter().find(|t| t.estado == "abierto")
    }
    pub fn texto(&self, clave: &str) -> &str {
        self.conf.get(clave).and_then(Value::as_str).unwrap_or("")
    }
    pub fn base_caja(&self) -> f64 {
        self.conf.get("base_caja").and_then(Value::as_f64).unwrap_or(BASE_CAJA)
    }
    /// El producto que tiene ese código (código de barras, SKU o id). Primero los activos.
    pub fn por_codigo(&self, code: &str) -> Option<&Producto> {
        let q = code.trim().to_lowercase();
        let es = |x: &&Producto| x.codigo_barras.as_deref().unwrap_or("").trim().to_lowercase() == q || x.sku.trim().to_lowercase() == q || x.id.to_lowercase() == q;
        self.productos.iter().filter(|p| p.activo).find(es).or_else(|| self.productos.iter().find(es))
    }
    fn categoria(&self, id: &str) -> Option<&str> {
        buscar(&self.categorias, id).map(|c| c.nombre.as_str())
    }
    pub fn para_aviso(&self, p: &Producto) -> avisos::ProductoAviso {
        avisos::ProductoAviso {
            id: p.id.clone(),
            nombre: p.nombre.clone(),
            stock_actual: p.stock_actual,
            stock_minimo: p.stock_minimo,
            activo: p.activo,
            categoria: self.categoria(&p.categoria_id).map(String::from),
            precio: Some(p.precio_venta),
            proveedor: p.proveedor.clone(),
        }
    }
}

pub fn semilla() -> Value {
    serde_json::from_str(SEMILLA).expect("semilla.json")
}

/// Lo que se quiere hacer salió bien (con lo que devuelve) o por qué no se pudo
type Hecho = R<Value>;

pub struct Tienda {
    pub d: Datos,
    pub db: Option<Connection>,
    pub carpeta: PathBuf,
    pub usuario: Option<Empleado>,
    /// Lo que ha cambiado desde la última vez que se le contó a la pantalla
    pub cambios: Vec<Value>,
    /// Resumen del cierre, para mandarlo por Telegram
    pub por_telegram: Vec<String>,
}

fn audit(accion: &str, entidad: &str, id: &str, monto: Option<f64>, detalle: String) -> AuditoriaLog {
    AuditoriaLog { accion: accion.into(), entidad: entidad.into(), entidad_id: id.into(), monto, detalle, ..Default::default() }
}
fn es_comun(id: &str) -> bool {
    id == "comun" || id.starts_with("comun-")
}
fn lleno(t: &Option<String>) -> Option<&str> {
    t.as_deref().filter(|x| !x.is_empty())
}
fn agregar(l: &mut Vec<Producto>, p: Producto) {
    match l.iter_mut().find(|x| x.id == p.id) {
        Some(x) => *x = p,
        None => l.push(p),
    }
}
fn cuantas_por_producto<'a>(l: impl Iterator<Item = (&'a str, f64)>) -> Vec<(&'a str, f64)> {
    let mut r: Vec<(&str, f64)> = Vec::new();
    for (id, c) in l {
        match r.iter_mut().find(|x| x.0 == id) {
            Some(x) => x.1 += c,
            None => r.push((id, c)),
        }
    }
    r
}

#[derive(Deserialize)]
struct NuevaVenta {
    items: Vec<VentaItem>,
    pagos: Vec<Pago>,
    cliente_id: Option<String>,
    domicilio: Option<f64>,
    descuento: Option<f64>,
}
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct VentaCelular {
    pub id: String,
    pub code: String,
    pub cantidad: f64,
    pub precio: f64,
    pub metodo: String,
    pub ts: f64,
}
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct LineaEntrada {
    pub code: String,
    pub cantidad: f64,
    pub costo: Option<f64>,
}
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct EntradaCelular {
    pub id: String,
    pub proveedor: Option<String>,
    pub items: Vec<LineaEntrada>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cerrar {
    quedo: f64,
    sacado: f64,
    banos_efectivo: Option<f64>,
    notas: Option<String>,
    conteo: Option<Map<String, Value>>,
}

impl Tienda {
    pub fn sin_datos(carpeta: PathBuf) -> Tienda {
        Tienda { d: Datos::default(), db: None, carpeta, usuario: None, cambios: Vec::new(), por_telegram: Vec::new() }
    }
    pub fn abrir(carpeta: PathBuf) -> R<Tienda> {
        let mut t = Tienda::sin_datos(carpeta);
        t.reabrir()?;
        Ok(t)
    }
    /// Abre la base, crea lo que falte la primera vez y lee todo a memoria
    pub fn reabrir(&mut self) -> R<()> {
        if self.db.is_none() {
            self.db = Some(base::abrir(&self.carpeta.join("nuno.db"))?);
        }
        let db = self.db.as_ref().unwrap();
        let (mut d, mut meta) = Datos::de_base(db)?;
        // Sin ninguna cuenta no se podría entrar: se crean las de Milena y Katherin
        if d.empleados.is_empty() {
            let mut s = semilla();
            if !d.categorias.is_empty() {
                s["categorias"] = json!([]);
            }
            let ya: i64 = db.query_row("SELECT COUNT(*) FROM configuracion", [], |f| f.get(0)).map_err(e)?;
            if ya > 0 {
                s["configuracion"] = json!({});
            }
            legado::sembrar(db, &s)?;
            (d, meta) = Datos::de_base(db)?;
        }
        // Una sola vez: Milena y Katherin pasan de contraseña a PIN de 4 dígitos
        let mut ops = Vec::new();
        if meta.get("pines_4_digitos").is_none_or(Value::is_null) {
            ops.extend(plata::pines_fijados(&d.empleados).iter().map(|x| Op::poner("empleados", x)));
            ops.push(Op::Ajuste("pines_4_digitos".into(), json!(js::ahora_iso())));
        }
        // Desde hoy se revisan las transferencias; las de antes ya se tomaban como buenas
        if d.texto("transferencias_desde").is_empty() {
            ops.push(Op::Ajuste("transferencias_desde".into(), json!(js::ahora_iso())));
        }
        // El teléfono venía con un número de ejemplo
        if d.texto("telefono_contacto").replace(' ', "") == "+573001234567" {
            ops.push(Op::Ajuste("telefono_contacto".into(), semilla()["configuracion"]["telefono_contacto"].clone()));
        }
        if !ops.is_empty() {
            base::ejecutar(db, &ops)?;
            ops.iter().for_each(|o| d.aplicar(o));
        }
        self.d = d;
        self.cambios.clear();
        Ok(())
    }
    pub fn cerrar(&mut self) {
        if let Some(db) = self.db.take() {
            let _ = db.close();
        }
    }

    fn yo(&self) -> String {
        self.usuario.as_ref().map_or("emp-anon".into(), |u| u.id.clone())
    }
    fn mi_nombre(&self, si_no: &str) -> String {
        self.usuario.as_ref().map(|u| u.nombre_completo.clone()).filter(|n| !n.is_empty()).unwrap_or(si_no.into())
    }
    fn firmar(&self, mut a: AuditoriaLog, si_no: &str) -> AuditoriaLog {
        a.id = js::nuevo_id("aud");
        a.empleado_id = self.yo();
        a.empleado_nombre = self.mi_nombre(si_no);
        a.creado_en = js::ahora_iso();
        a
    }
    fn rastro(&self, a: AuditoriaLog, si_no: &str) -> Op {
        Op::poner("auditoria", &self.firmar(a, si_no))
    }
    fn mov(&self, p: &Producto, tipo: &str, cantidad: f64, motivo: String, venta: Option<&str>) -> Op {
        Op::poner(
            "movimientos_inventario",
            &MovimientoInventario {
                id: js::nuevo_id("movinv"),
                producto_id: p.id.clone(),
                tipo: tipo.into(),
                cantidad,
                stock_resultante: p.stock_actual,
                motivo,
                empleado_id: self.yo(),
                venta_id: venta.map(String::from),
                creado_en: js::ahora_iso(),
            },
        )
    }
    /// Guarda todo junto; si algo falla no queda nada a medias
    pub fn guardar(&mut self, ops: Vec<Op>) -> R<()> {
        let db = self.db.as_ref().ok_or(ERROR_GUARDAR)?;
        base::ejecutar(db, &ops).map_err(|m| {
            eprintln!("No se pudo guardar: {m}");
            ERROR_GUARDAR.to_string()
        })?;
        for o in &ops {
            self.d.aplicar(o);
            // Los movimientos de inventario no se muestran en ninguna pantalla
            if !matches!(o, Op::Poner("movimientos_inventario", _)) {
                self.cambios.push(o.a_json());
            }
        }
        Ok(())
    }
    fn imagen(&self, sub: &str, url: Option<String>) -> R<Option<String>> {
        match url.filter(|u| !u.is_empty()) {
            Some(u) => imagenes::guardar(&self.carpeta, sub, &u).map(Some).map_err(|m| {
                eprintln!("Error guardando imagen: {m}");
                ERROR_GUARDAR.into()
            }),
            None => Ok(None),
        }
    }

    // ---------- Historial de precios: solo quedan los 2 últimos cambios de cada producto ----------
    fn fila_precio(&self, antes: Option<&Producto>, despues: &Producto, origen: &str, nota: Option<String>) -> Option<CambioPrecio> {
        let nombre = if origen == "celular" { "Celular".into() } else { self.mi_nombre("Administrador") };
        plata::cambio_precio(antes, despues, CambioPrecio { id: js::nuevo_id("precio"), fecha: js::ahora_iso(), origen: origen.into(), empleado_id: self.yo(), empleado_nombre: nombre, nota, ..Default::default() })
    }
    fn ops_precio(&self, filas: Vec<CambioPrecio>) -> Vec<Op> {
        let mut ops = Vec::new();
        let mut nuevas: Vec<CambioPrecio> = Vec::new();
        for f in filas {
            let id = f.producto_id.clone();
            ops.push(Op::poner("cambios_precio", &f));
            nuevas.insert(0, f);
            let mut l: Vec<CambioPrecio> = nuevas.iter().filter(|c| c.producto_id == id).cloned().collect();
            l.extend(self.d.cambios_precio.iter().filter(|c| c.producto_id == id).cloned());
            let sobran = plata::precios_sobrantes(&l, &id, plata::CAMBIOS_POR_PRODUCTO);
            ops.extend(sobran.into_iter().map(|x| Op::Borrar("cambios_precio", x)));
        }
        ops
    }

    // ---------- Entrar ----------
    pub fn entrar(&mut self, usuario: &str, pin: &str) -> Option<Empleado> {
        let x = plata::quien_entra(&self.d.empleados, usuario, pin).cloned()?;
        self.usuario = Some(x.clone());
        Some(x)
    }

    // ---------- Todo lo que se puede hacer ----------
    pub fn hacer(&mut self, nombre: &str, a: &Value) -> Hecho {
        let t = |k: &str| a.get(k).and_then(Value::as_str).unwrap_or("").to_string();
        let n = |k: &str| a.get(k).and_then(Value::as_f64).unwrap_or(0.0);
        let campos = || a.get("data").and_then(Value::as_object).cloned().unwrap_or_default();
        let id = t("id");
        match nombre {
            "addUnidadMedida" => {
                let u = t("nombre").trim().to_lowercase();
                if u.is_empty() || self.d.unidades.contains(&u) {
                    return Ok(Value::Null);
                }
                self.guardar(vec![Op::Poner("unidades_medida", json!({ "nombre": u }))])?;
                Ok(Value::Null)
            }
            "ajustarStock" => self.ajustar_stock(&id, n("cantidad"), &t("motivo"), &t("tipo")),
            "addProducto" => {
                let mut p: Producto = de(Value::Object(campos()))?;
                p.sku = match p.sku.trim() {
                    "" => format!("SKU-{}", 1000 + u32::from_le_bytes(js::azar::<4>()) % 9000),
                    s => s.to_uppercase(),
                };
                p.id = js::nuevo_id("prod");
                p.activo = true;
                p.creado_en = js::ahora_iso();
                p.imagen_url = self.imagen("productos", p.imagen_url.take())?;
                self.crear_producto(p.clone())?;
                Ok(json!(p))
            }
            "updateProducto" => self.editar_producto(&id, campos()),
            "toggleProductoActivo" => {
                let Some(mut p) = buscar(&self.d.productos, &id).cloned() else { return Ok(Value::Null) };
                p.activo = !p.activo;
                self.guardar(vec![Op::poner("productos", &p)])?;
                Ok(Value::Null)
            }
            "addCliente" => {
                let mut c: Cliente = de(Value::Object(campos()))?;
                if let Some(ya) = self.cliente_por_telefono(&c.telefono) {
                    return Ok(json!(ya));
                }
                (c.id, c.activo, c.creado_en) = (js::nuevo_id("cli"), true, js::ahora_iso());
                self.guardar(vec![Op::poner("clientes", &c)])?;
                Ok(json!(c))
            }
            "updateCliente" => {
                let que = [("nombre_completo", "el nombre"), ("telefono", "el teléfono"), ("activo", "si está activo")];
                let Some(c) = buscar(&self.d.clientes, &id).cloned() else { return Ok(Value::Null) };
                self.editar("clientes", &c, campos(), &que, |q| audit("edicion_cliente", "clientes", &id, None, format!("Se cambió {q} de {}", c.nombre_completo)))
            }
            "addMascota" => {
                let mut m: Mascota = de(Value::Object(campos()))?;
                m.id = js::nuevo_id("masc");
                self.guardar(vec![Op::poner("mascotas", &m)])?;
                Ok(json!(m))
            }
            "updateMascota" => {
                let Some(m) = buscar(&self.d.mascotas, &id).cloned() else { return Ok(Value::Null) };
                self.editar("mascotas", &m, campos(), &[], |_| AuditoriaLog::default())
            }
            "deleteMascota" => self.guardar(vec![Op::Borrar("mascotas", id)]).map(|_| Value::Null),
            "fusionarBanos" => {
                let lista: Vec<banos::MascotaDeBanos> = de(a["lista"].clone())?;
                let (c, m) = banos::fusionar(&self.d.clientes, &self.d.mascotas, &lista, &mut js::nuevo_id, &js::ahora_iso());
                if !c.is_empty() || !m.is_empty() {
                    self.guardar(c.iter().map(|c| Op::poner("clientes", c)).chain(m.iter().map(|m| Op::poner("mascotas", m))).collect())?;
                }
                Ok(json!({ "clientes": c.len(), "mascotas": m.len() }))
            }
            "addCita" => {
                let mut c: Cita = de(Value::Object(campos()))?;
                (c.id, c.creado_por, c.creado_en) = (js::nuevo_id("cita"), self.yo(), js::ahora_iso());
                self.guardar(vec![Op::poner("citas", &c)])?;
                Ok(json!(c))
            }
            "updateCita" => {
                let Some(c) = buscar(&self.d.citas, &id).cloned() else { return Ok(Value::Null) };
                self.editar("citas", &c, campos(), &[], |_| AuditoriaLog::default())
            }
            "registrarDeudor" => self.registrar_deudor(a),
            "registrarAbonoFiado" => self.registrar_abono(&t("cliente_id"), n("monto"), &t("nota"), &t("metodo")),
            "registrarVenta" => self.registrar_venta(de(a.clone())?),
            "anularVenta" => self.anular_venta(&id, &t("motivo")),
            "registrarDevolucion" => self.registrar_devolucion(&id, &t("motivo"), &t("metodo"), &a["items"]),
            "revisarTransferencia" => {
                let estado = t("estado");
                if estado.is_empty() {
                    return self.guardar(vec![Op::Borrar("revisiones_transferencia", id)]).map(|_| Value::Null);
                }
                let nota = cortar(t("nota").trim(), 300);
                let r = RevisionTransferencia {
                    id,
                    origen: t("origen"),
                    estado,
                    nota: Some(nota).filter(|x| !x.is_empty()),
                    empleado_id: self.yo(),
                    empleado_nombre: self.mi_nombre("Empleado"),
                    revisado_en: js::ahora_iso(),
                };
                self.guardar(vec![Op::poner("revisiones_transferencia", &r)]).map(|_| Value::Null)
            }
            "guardarRecordatorio" => {
                let r: Recordatorio = de(a["fila"].clone())?;
                self.guardar(vec![Op::poner("recordatorios", &r)]).map(|_| Value::Null)
            }
            "borrarRecordatorio" => self.guardar(vec![Op::Borrar("recordatorios", id)]).map(|_| Value::Null),
            "deshacerEntradaCelular" => self.deshacer_entrada(&id),
            "abrirTurno" => self.abrir_turno(a.get("monto").and_then(Value::as_f64), a.get("partes").filter(|p| p.is_object())),
            "cerrarTurno" => self.cerrar_turno(de(a.clone())?),
            "addEmpleado" => {
                let mut x: Empleado = de(Value::Object(campos()))?;
                let avatares: Vec<Value> = semilla()["empleados"].as_array().cloned().unwrap_or_default();
                x.id = js::nuevo_id("emp");
                x.username = lleno(&x.username).map(String::from).or_else(|| x.email.split('@').next().map(String::from));
                x.password = Some(x.password.unwrap_or_default());
                x.activo = true;
                x.creado_en = js::ahora_iso();
                x.avatar_url = avatares.get(js::azar::<1>()[0] as usize % avatares.len().max(1)).and_then(|e| e["avatar_url"].as_str()).map(String::from);
                let r = self.rastro(audit("cambio_equipo", "empleados", &x.id, None, format!("Se agregó a {} como {}", x.nombre_completo, x.rol)), "Empleado");
                self.guardar(vec![Op::poner("empleados", &x), r]).map(|_| Value::Null)
            }
            "toggleEmpleadoActivo" => {
                let Some(mut x) = buscar(&self.d.empleados, &id).cloned() else { return Ok(Value::Null) };
                x.activo = !x.activo;
                let r = self.rastro(audit("cambio_equipo", "empleados", &id, None, format!("{} a {}", if x.activo { "Se activó" } else { "Se desactivó" }, x.nombre_completo)), "Empleado");
                self.guardar(vec![Op::poner("empleados", &x), r]).map(|_| Value::Null)
            }
            "updateEmpleado" => {
                let Some(x) = buscar(&self.d.empleados, &id).cloned() else { return Ok(Value::Null) };
                let mut c = campos();
                if let Some(u) = c.get("avatar_url").and_then(Value::as_str).map(String::from) {
                    c.insert("avatar_url".into(), json!(self.imagen("avatares", Some(u))?));
                }
                // Se anota QUÉ cambió, nunca el PIN
                let que = [("password", "el PIN"), ("username", "el usuario"), ("nombre_completo", "el nombre"), ("email", "el correo"), ("rol", "el cargo"), ("activo", "si está activo")];
                let r = self.editar("empleados", &x, c, &que, |q| audit("cambio_equipo", "empleados", &id, None, format!("Se cambió {q} de {}", x.nombre_completo)))?;
                if self.usuario.as_ref().is_some_and(|u| u.id == id) {
                    self.usuario = buscar(&self.d.empleados, &id).cloned();
                }
                Ok(r)
            }
            "addCategoria" => {
                let c = self.nueva_categoria(&t("nombre"), Some(t("color")));
                self.guardar(vec![Op::poner("categorias", &c)])?;
                Ok(json!(c))
            }
            "toggleCategoria" => {
                let Some(mut c) = buscar(&self.d.categorias, &id).cloned() else { return Ok(Value::Null) };
                c.activa = !c.activa;
                self.guardar(vec![Op::poner("categorias", &c)]).map(|_| Value::Null)
            }
            "addGasto" => {
                let mut g: Gasto = de(Value::Object(campos()))?;
                g = Gasto { id: js::nuevo_id("gas"), detalle: g.detalle.trim().into(), valor: redondear(g.valor), empleado_id: self.yo(), creado_en: js::ahora_iso(), fecha: std::mem::take(&mut g.fecha) };
                self.guardar(vec![Op::poner("gastos", &g)]).map(|_| Value::Null)
            }
            "borrarGasto" => {
                let g = buscar(&self.d.gastos, &id).ok_or("Ese gasto ya no está.")?;
                let r = self.rastro(audit("borrado", "gastos", &id, Some(g.valor), format!("Se borró el gasto \"{}\" de {} (día {})", g.detalle, pesos(g.valor), g.fecha)), "Empleado");
                self.guardar(vec![Op::Borrar("gastos", id), r]).map(|_| Value::Null)
            }
            "addPagoProveedor" => {
                let mut p: PagoProveedor = de(Value::Object(campos()))?;
                (p.id, p.empleado_id, p.creado_en) = (js::nuevo_id("prov"), self.yo(), js::ahora_iso());
                (p.proveedor, p.valor) = (p.proveedor.trim().into(), redondear(p.valor));
                self.guardar(vec![Op::poner("pagos_proveedor", &p)]).map(|_| Value::Null)
            }
            "borrarPagoProveedor" => {
                let p = buscar(&self.d.pagos_proveedor, &id).ok_or("Ese pago ya no está.")?;
                let r = self.rastro(audit("borrado", "pagos_proveedor", &id, Some(p.valor), format!("Se borró el pago a {} de {} (día {})", p.proveedor, pesos(p.valor), p.fecha)), "Empleado");
                self.guardar(vec![Op::Borrar("pagos_proveedor", id), r]).map(|_| Value::Null)
            }
            // Un cuadre por día: guardar otra vez el mismo día lo actualiza
            "guardarCuadre" => {
                let mut c: Cuadre = de(Value::Object(campos()))?;
                (c.id, c.empleado_id, c.creado_en) = (c.fecha.clone(), self.yo(), js::ahora_iso());
                self.guardar(vec![Op::poner("cuadres", &c)]).map(|_| Value::Null)
            }
            "updateConfiguracion" => self.cambiar_ajustes(campos()),
            "anotar" => {
                let r = self.rastro(audit(&t("accion"), &t("entidad"), &t("entidad_id"), a.get("monto").and_then(Value::as_f64), t("detalle")), "Empleado");
                self.guardar(vec![r]).map(|_| Value::Null)
            }
            _ => Err(format!("No existe la acción {nombre}")),
        }
    }

    /// Cambia algunos campos de una fila. `que`: los que dejan rastro y cómo se llaman.
    fn editar<T: serde::Serialize>(&mut self, tabla: &'static str, fila: &T, cambios: Map<String, Value>, que: &[(&str, &str)], rastro: impl Fn(String) -> AuditoriaLog) -> Hecho {
        let mut f = serde_json::to_value(fila).map_err(e)?.as_object().cloned().unwrap_or_default();
        let cambiados: Vec<&str> = que.iter().filter(|(k, _)| cambios.get(*k).is_some_and(|v| !v.is_null() && Some(v) != f.get(*k))).map(|q| q.1).collect();
        mezclar(&mut f, &cambios);
        let mut ops = vec![Op::Poner(tabla, Value::Object(f))];
        if !cambiados.is_empty() {
            ops.push(self.rastro(rastro(cambiados.join(", ")), "Empleado"));
        }
        self.guardar(ops).map(|_| Value::Null)
    }

    // ---------- Inventario ----------
    fn ajustar_stock(&mut self, id: &str, cantidad: f64, motivo: &str, tipo: &str) -> Hecho {
        let Some(mut p) = buscar(&self.d.productos, id).cloned() else { return Ok(Value::Null) };
        p.stock_actual = (p.stock_actual + cantidad).max(0.0);
        let r = audit("ajuste_stock", "productos", id, None, format!("Ajuste de stock ({}{}) en {}. Motivo: {motivo}", if cantidad > 0.0 { "+" } else { "" }, num(cantidad), p.nombre));
        self.guardar(vec![Op::poner("productos", &p), self.mov(&p, tipo, cantidad, motivo.into(), None), self.rastro(r, "Empleado")])?;
        Ok(Value::Null)
    }
    fn crear_producto(&mut self, p: Producto) -> R<()> {
        let r = audit("ajuste_stock", "productos", &p.id, None, format!("Creación de producto nuevo: {} (Stock inicial: {})", p.nombre, num(p.stock_actual)));
        let mut ops = vec![Op::poner("productos", &p), self.rastro(r, "Administrador")];
        ops.extend(self.ops_precio(self.fila_precio(None, &p, "nuevo", p.proveedor.clone()).into_iter().collect()));
        self.guardar(ops)
    }
    fn editar_producto(&mut self, id: &str, mut c: Map<String, Value>) -> Hecho {
        let Some(antes) = buscar(&self.d.productos, id).cloned() else { return Ok(Value::Null) };
        // El costo y el precio de compra son el mismo dato
        if let Some(v) = c.get("precio_compra").filter(|v| !v.is_null()).cloned() {
            c.insert("costo".into(), v);
        } else if let Some(v) = c.get("costo").filter(|v| !v.is_null()).cloned() {
            c.insert("precio_compra".into(), v);
        }
        if let Some(u) = c.get("imagen_url").and_then(Value::as_str).map(String::from) {
            c.insert("imagen_url".into(), json!(self.imagen("productos", Some(u))?));
        }
        let mut f = json!(antes).as_object().cloned().unwrap_or_default();
        mezclar(&mut f, &c);
        let p: Producto = de(Value::Object(f))?;
        let r = audit("edicion_producto", "productos", id, None, format!("Edición de producto: {} (Venta: {}, Compra/Costo: {})", p.nombre, num(p.precio_venta), num(p.lo_que_costo().unwrap_or(0.0))));
        let mut ops = vec![Op::poner("productos", &p), self.rastro(r, "Administrador")];
        ops.extend(self.ops_precio(self.fila_precio(Some(&antes), &p, "editar", None).into_iter().collect()));
        self.guardar(ops)?;
        Ok(Value::Null)
    }
    fn nueva_categoria(&self, nombre: &str, color: Option<String>) -> Categoria {
        Categoria { id: js::nuevo_id("cat"), nombre: nombre.into(), color_etiqueta: color.filter(|c| !c.is_empty()).unwrap_or("#a6dcd4".into()), activa: true }
    }

    // ---------- Clientes y fiados ----------
    fn cliente_por_telefono(&self, tel: &str) -> Option<&Cliente> {
        let sin = |t: &str| t.split_whitespace().collect::<String>();
        let t = sin(tel);
        self.d.clientes.iter().find(|c| sin(&c.telefono) == t)
    }
    /// Cliente, mascota, cargo y auditoría en una sola transacción
    fn registrar_deudor(&mut self, a: &Value) -> Hecho {
        let t = |k: &str| a.get(k).and_then(Value::as_str).unwrap_or("").trim().to_string();
        let (nombre, tel, notas, mascota) = (t("nombre"), t("telefono"), t("notas"), t("mascota"));
        let monto = a.get("monto").and_then(Value::as_f64).unwrap_or(0.0);
        let digitos = js::solo_digitos(&tel);
        // Se busca por id, por teléfono o por el nombre exacto
        let ya = buscar(&self.d.clientes, &t("cliente_id"))
            .or_else(|| self.d.clientes.iter().find(|c| digitos.len() >= 7 && js::solo_digitos(&c.telefono) == digitos))
            .or_else(|| self.d.clientes.iter().find(|c| !nombre.is_empty() && c.nombre_completo.to_lowercase() == nombre.to_lowercase()))
            .or_else(|| (!tel.is_empty()).then(|| self.cliente_por_telefono(&tel)).flatten())
            .cloned();
        let mut ops = Vec::new();
        let nuevo = ya.is_none();
        let cliente = ya.unwrap_or_else(|| Cliente {
            id: js::nuevo_id("cli"),
            nombre_completo: nombre,
            telefono: tel,
            notas: Some(if notas.is_empty() { "Registrado desde módulo de fiados".into() } else { notas.clone() }),
            activo: true,
            creado_en: js::ahora_iso(),
            ..Default::default()
        });
        if nuevo {
            ops.push(Op::poner("clientes", &cliente));
        }
        if !mascota.is_empty() && !self.d.mascotas.iter().any(|m| m.cliente_id == cliente.id && m.nombre.to_lowercase() == mascota.to_lowercase()) {
            let especie = Some(t("especie")).filter(|x| !x.is_empty()).unwrap_or("perro".into());
            ops.push(Op::poner("mascotas", &Mascota { id: js::nuevo_id("masc"), cliente_id: cliente.id.clone(), nombre: mascota, especie, raza: "Criollo".into(), ..Default::default() }));
        }
        let antes = if nuevo { 0.0 } else { plata::saldo_de(&self.d.fiado, &cliente.id) };
        if monto > 0.0 {
            let nota = if !notas.is_empty() { notas } else if antes > 0.0 { "Cargo adicional a deuda existente".into() } else { "Saldo inicial registrado".into() };
            let m = self.fiado(&cliente.id, "cargo", monto, nota, None);
            let r = audit(
                "cargo_fiado",
                "movimientos_fiado",
                &m.id,
                Some(monto),
                format!("Fiado de {} registrado a {}. Saldo anterior: {} -> Total: {}", pesos(monto), cliente.nombre_completo, pesos(antes), pesos(antes + monto)),
            );
            ops.extend([Op::poner("movimientos_fiado", &m), self.rastro(r, "Empleado")]);
        }
        self.guardar(ops)?;
        Ok(json!({ "cliente": cliente, "saldoAnterior": antes, "saldoNuevo": antes + monto.max(0.0) }))
    }
    fn fiado(&self, cliente: &str, tipo: &str, monto: f64, nota: String, venta: Option<&str>) -> MovimientoFiado {
        MovimientoFiado { id: js::nuevo_id("fia"), cliente_id: cliente.into(), tipo: tipo.into(), monto, nota, venta_id: venta.map(String::from), empleado_id: self.yo(), creado_en: js::ahora_iso(), ..Default::default() }
    }
    fn registrar_abono(&mut self, cliente: &str, monto: f64, nota: &str, metodo: &str) -> Hecho {
        let debe = plata::saldo_de(&self.d.fiado, cliente);
        let metodo = if metodo.is_empty() { "efectivo" } else { metodo };
        if monto.is_nan() || monto <= 0.0 {
            return Err("El monto de abono debe ser mayor a 0".into());
        }
        if monto > debe {
            return Err(format!("El abono no puede superar el saldo pendiente de {}", pesos(debe)));
        }
        // El efectivo entra al cajón: si la caja está cerrada esa plata no quedaría en ningún cierre
        if metodo == "efectivo" && self.d.turno_abierto().is_none() {
            return Err("Abre la caja primero: un pago en efectivo tiene que entrar en una caja abierta.".into());
        }
        let m = MovimientoFiado { metodo: Some(metodo.into()), ..self.fiado(cliente, "abono", monto, if nota.is_empty() { "Abono a deuda".into() } else { nota.into() }, None) };
        let nombre = buscar(&self.d.clientes, cliente).map_or("Cliente", |c| &c.nombre_completo);
        let r = audit("abono_fiado", "movimientos_fiado", &m.id, Some(monto), format!("Abono de {} recibido de {nombre}", pesos(monto)));
        self.guardar(vec![Op::poner("movimientos_fiado", &m), self.rastro(r, "Empleado")])?;
        Ok(Value::Null)
    }

    // ---------- Ventas ----------
    fn registrar_venta(&mut self, v: NuevaVenta) -> Hecho {
        let turno = self.d.turno_abierto().ok_or("No se puede vender sin un turno de caja abierto.")?.id.clone();
        // Se suma por producto: el mismo puede venir en dos líneas del ticket
        let pedidas = cuantas_por_producto(v.items.iter().map(|i| (i.producto_id.as_str(), i.cantidad)));
        for i in v.items.iter().filter(|i| !es_comun(&i.producto_id)) {
            let p = buscar(&self.d.productos, &i.producto_id).ok_or_else(|| format!("Producto no encontrado: {}", i.nombre_producto))?;
            if p.stock_actual < pedidas.iter().find(|x| x.0 == p.id).map_or(0.0, |x| x.1) {
                return Err(format!("Stock insuficiente para {}. Disponible: {}", p.nombre, num(p.stock_actual)));
            }
        }
        let cliente = v.cliente_id.filter(|c| !c.is_empty());
        let fiado = v.pagos.iter().find(|p| p.metodo == "fiado" && p.monto > 0.0).map(|p| p.monto);
        if fiado.is_some() && cliente.is_none() {
            return Err("Para realizar venta a fiado es obligatorio asociar un cliente.".into());
        }
        let bruto: f64 = v.items.iter().map(|i| i.cantidad * i.precio_unitario).sum();
        let descuento = redondear(v.descuento.unwrap_or(0.0)).max(0.0).min(bruto);
        let domicilio = v.domicilio.unwrap_or(0.0);
        let total = bruto - descuento + domicilio;
        let pagado: f64 = v.pagos.iter().map(|p| p.monto).sum();
        if pagado != total {
            return Err(format!("El total de pagos ({}) no coincide con el total de la venta ({}).", pesos(pagado), pesos(total)));
        }
        let fecha = js::ahora_iso();
        let numero = plata::numero_venta(&fecha, self.d.ventas.iter().map(|x| x.numero.as_str()));
        let id = js::nuevo_id("v");
        let venta = Venta {
            id: id.clone(),
            numero: numero.clone(),
            fecha_hora: fecha.clone(),
            empleado_id: self.yo(),
            cliente_id: cliente.clone(),
            turno_id: turno,
            total,
            subtotal: Some(bruto),
            descuento: Some(descuento),
            domicilio: Some(domicilio),
            estado: "completada".into(),
            items: v
                .items
                .iter()
                .map(|i| {
                    let valor = i.cantidad * i.precio_unitario;
                    let menos = redondear(i.descuento.unwrap_or(0.0)).max(0.0).min(valor);
                    VentaItem {
                        id: js::nuevo_id("vi"),
                        venta_id: id.clone(),
                        producto_id: i.producto_id.clone(),
                        cantidad: i.cantidad,
                        precio_unitario: i.precio_unitario,
                        subtotal: Some(valor - menos),
                        nombre_producto: i.nombre_producto.clone(),
                        descuento: Some(menos).filter(|m| *m > 0.0),
                        // Lo que costaba al vender, para calcular la ganancia real
                        costo_unitario: buscar(&self.d.productos, &i.producto_id).and_then(Producto::lo_que_costo).filter(|c| *c > 0.0),
                    }
                })
                .collect(),
            pagos: v.pagos.iter().map(|p| Pago { id: js::nuevo_id("pag"), venta_id: id.clone(), ..p.clone() }).collect(),
            ..Default::default()
        };
        let mut ops = vec![Op::poner("ventas", &venta)];
        for (pid, cantidad) in pedidas.iter().filter(|p| !es_comun(p.0)) {
            let Some(mut p) = buscar(&self.d.productos, pid).cloned() else { continue };
            p.stock_actual = (p.stock_actual - cantidad).max(0.0);
            ops.extend([Op::poner("productos", &p), self.mov(&p, "venta", -cantidad, format!("Venta {numero}"), Some(&id))]);
        }
        if let (Some(monto), Some(c)) = (fiado, &cliente) {
            ops.push(Op::poner("movimientos_fiado", &MovimientoFiado { creado_en: fecha, ..self.fiado(c, "cargo", monto, format!("Cargo por venta {numero}"), Some(&id)) }));
        }
        let quien = cliente.as_deref().and_then(|c| buscar(&self.d.clientes, c)).map_or("Mostrador", |c| &c.nombre_completo);
        ops.push(self.rastro(audit("venta", "ventas", &numero, Some(total), format!("Venta {numero} a {quien} por {}", pesos(total))), "Cajero"));
        self.guardar(ops)?;
        Ok(json!(venta))
    }

    /// Ventas que se hicieron en el celular mientras la caja estaba apagada. Cada una entra con su
    /// hora real y descuenta las unidades. Si ya entró antes no se repite. Sin caja abierta, esperan.
    pub fn ventas_celular(&mut self, lista: &[VentaCelular]) -> Vec<Value> {
        let esperan = |m: &str| lista.iter().map(|v| json!({ "id": v.id, "estado": "espera", "motivo": m })).collect();
        let Some(turno) = self.d.turno_abierto().cloned() else { return esperan("Falta abrir la caja en el computador") };
        let empleado = self.usuario.as_ref().map(|u| u.id.clone()).or(Some(turno.empleado_id.clone()).filter(|x| !x.is_empty())).unwrap_or("emp-anon".into());
        let (mut res, mut ops, mut rastros, mut cambiados, mut nuevas) = (vec![], vec![], vec![], Vec::<Producto>::new(), Vec::<Venta>::new());
        for v in lista {
            let id = format!("v-cel-{}", v.id);
            if let Some(ya) = buscar(&self.d.ventas, &id).or_else(|| buscar(&nuevas, &id)) {
                res.push(json!({ "id": v.id, "estado": "registrada", "numero": ya.numero }));
                continue;
            }
            let Some(p) = self.d.por_codigo(&v.code) else {
                res.push(json!({ "id": v.id, "estado": "error", "motivo": "Ese producto ya no está en la caja" }));
                continue;
            };
            let mut p = buscar(&cambiados, &p.id).unwrap_or(p).clone();
            let cantidad = redondear(v.cantidad).max(1.0);
            let precio = redondear(v.precio).max(0.0);
            let total = cantidad * precio;
            let fecha = if v.ts > 0.0 && v.ts <= (js::ahora_ms() + 60_000) as f64 { js::iso(v.ts as i64) } else { js::ahora_iso() };
            let numero = plata::numero_venta(&fecha, nuevas.iter().chain(&self.d.ventas).map(|x| x.numero.as_str()));
            let venta = Venta {
                id: id.clone(),
                numero: numero.clone(),
                fecha_hora: fecha,
                empleado_id: empleado.clone(),
                turno_id: turno.id.clone(),
                total,
                subtotal: Some(total),
                descuento: Some(0.0),
                domicilio: Some(0.0),
                estado: "completada".into(),
                items: vec![VentaItem {
                    id: js::nuevo_id("vi"),
                    venta_id: id.clone(),
                    producto_id: p.id.clone(),
                    cantidad,
                    precio_unitario: precio,
                    subtotal: Some(total),
                    nombre_producto: p.nombre.clone(),
                    costo_unitario: p.lo_que_costo().filter(|c| *c > 0.0),
                    ..Default::default()
                }],
                pagos: vec![Pago { id: js::nuevo_id("pag"), venta_id: id.clone(), metodo: v.metodo.clone(), monto: total, ..Default::default() }],
                ..Default::default()
            };
            // Se vendió de verdad: se descuenta aunque el sistema diga que no había
            p.stock_actual = (p.stock_actual - cantidad).max(0.0);
            ops.extend([Op::poner("ventas", &venta), self.mov(&p, "venta", -cantidad, format!("Venta {numero} (celular, sin luz)"), Some(&id))]);
            let detalle = format!("Venta {numero} hecha en el celular con la caja apagada: {} × {} por {}", num(cantidad), p.nombre, pesos(total));
            rastros.push(self.rastro(audit("venta", "ventas", &numero, Some(total), detalle), "Celular"));
            res.push(json!({ "id": v.id, "estado": "registrada", "numero": numero, "nueva": true }));
            agregar(&mut cambiados, p);
            nuevas.push(venta);
        }
        if nuevas.is_empty() {
            return res;
        }
        ops.extend(cambiados.iter().map(|p| Op::poner("productos", p)).chain(rastros));
        match self.guardar(ops) {
            Ok(()) => res,
            Err(_) => esperan("La caja no pudo guardar, se intenta otra vez"),
        }
    }

    fn anular_venta(&mut self, id: &str, motivo: &str) -> Hecho {
        let v = buscar(&self.d.ventas, id);
        if let Some(m) = plata::no_anular(v, &self.d.devoluciones, self.d.turno_abierto()) {
            return Err(m.into());
        }
        let v = v.unwrap().clone();
        let anulada = Venta { estado: "anulada".into(), anulada_por: Some(self.mi_nombre("Cajero")), motivo_anulacion: Some(motivo.into()), anulada_en: Some(js::ahora_iso()), ..v.clone() };
        let mut ops = vec![Op::poner("ventas", &anulada)];
        for (pid, cantidad) in cuantas_por_producto(v.items.iter().map(|i| (i.producto_id.as_str(), i.cantidad))) {
            let Some(mut p) = buscar(&self.d.productos, pid).cloned() else { continue };
            p.stock_actual += cantidad;
            ops.extend([Op::poner("productos", &p), self.mov(&p, "devolucion", cantidad, format!("Anulación de venta {}", v.numero), Some(id))]);
        }
        if let (Some(p), Some(c)) = (v.pagos.iter().find(|p| p.metodo == "fiado"), lleno(&v.cliente_id)) {
            ops.push(Op::poner("movimientos_fiado", &self.fiado(c, "devolucion", p.monto, format!("Reversión por anulación de venta {}. Motivo: {motivo}", v.numero), Some(id))));
        }
        ops.push(self.rastro(audit("anulacion", "ventas", &v.numero, Some(-v.total), format!("Anulación de venta {}. Motivo: {motivo}", v.numero)), "Cajero"));
        self.guardar(ops)?;
        Ok(Value::Null)
    }

    fn registrar_devolucion(&mut self, id: &str, motivo: &str, metodo: &str, items: &Value) -> Hecho {
        let items: Vec<plata::ItemADevolver> = de(items.clone())?;
        let v = buscar(&self.d.ventas, id);
        let turno = self.d.turno_abierto();
        let saldo = v.and_then(|v| lleno(&v.cliente_id)).map_or(0.0, |c| plata::saldo_de(&self.d.fiado, c));
        if let Some(m) = plata::no_devolver(v, &self.d.devoluciones, turno, &items, metodo, saldo) {
            return Err(m);
        }
        let v = v.unwrap().clone();
        let total = plata::valor_a_devolver(&v, &items);
        let did = js::nuevo_id("dev");
        let dev = Devolucion {
            id: did.clone(),
            venta_id: v.id.clone(),
            turno_id: turno.map_or(v.turno_id.clone(), |t| t.id.clone()),
            empleado_id: self.yo(),
            motivo: motivo.into(),
            total,
            metodo_reembolso: metodo.into(),
            fecha_hora: js::ahora_iso(),
            items: items
                .iter()
                .map(|i| DevolucionItem {
                    id: js::nuevo_id("devi"),
                    devolucion_id: did.clone(),
                    venta_item_id: i.venta_item_id.clone(),
                    producto_id: i.producto_id.clone(),
                    nombre_producto: v.items.iter().find(|x| x.id == i.venta_item_id).map(|x| x.nombre_producto.clone()).unwrap_or_default(),
                    cantidad: i.cantidad,
                    destino: i.destino.clone(),
                })
                .collect(),
        };
        let mut ops = vec![Op::poner("devoluciones", &dev)];
        let mut cambiados: Vec<Producto> = Vec::new();
        for i in &items {
            let Some(mut p) = buscar(&cambiados, &i.producto_id).or_else(|| buscar(&self.d.productos, &i.producto_id)).cloned() else { continue };
            // Lo que "reingresa" vuelve al inventario; la merma solo queda anotada
            if i.destino == "reingresa" {
                p.stock_actual += i.cantidad;
                ops.push(self.mov(&p, "devolucion", i.cantidad, format!("Devolución en venta {}", v.numero), Some(id)));
                agregar(&mut cambiados, p);
            } else {
                ops.push(self.mov(&p, "merma", 0.0, format!("Merma por devolución en venta {}", v.numero), Some(id)));
            }
        }
        ops.extend(cambiados.iter().map(|p| Op::poner("productos", p)));
        if let (true, Some(c)) = (metodo == "descuento_fiado", lleno(&v.cliente_id)) {
            ops.push(Op::poner("movimientos_fiado", &self.fiado(c, "devolucion", total, format!("Descuento de deuda por devolución en venta {}. Motivo: {motivo}", v.numero), Some(id))));
        }
        ops.push(self.rastro(audit("devolucion", "ventas", &v.numero, Some(-total), format!("Devolución en venta {} ({metodo}). Motivo: {motivo}", v.numero)), "Cajero"));
        self.guardar(ops)?;
        Ok(json!(dev))
    }

    // ---------- Caja ----------
    fn abrir_turno(&mut self, monto: Option<f64>, partes: Option<&Value>) -> Hecho {
        let monto = monto.unwrap_or_else(|| self.d.base_caja());
        let numero = |id: &str| id.chars().skip_while(|c| !c.is_ascii_digit()).take_while(char::is_ascii_digit).collect::<String>().parse::<u64>().unwrap_or(0);
        let id = format!("turno-{:03}", self.d.turnos.iter().map(|t| numero(&t.id)).max().map_or(103, |m| m + 1));
        let parte = |k: &str| partes.and_then(|p| p[k].as_f64());
        let quien = self.usuario.as_ref().map_or("emp-1".into(), |u| u.id.clone());
        let t = TurnoCaja {
            id: id.clone(),
            empleado_id: quien.clone(),
            abierto_en: js::ahora_iso(),
            monto_inicial: monto,
            estado: "abierto".into(),
            apertura_billetes: parte("billetes"),
            apertura_monedas: parte("monedas"),
            ..Default::default()
        };
        let mut ops = vec![Op::poner("turnos_caja", &t)];
        // Cualquier turno que siguiera abierto queda cerrado
        ops.extend(self.d.turnos.iter().filter(|t| t.estado == "abierto").map(|t| Op::poner("turnos_caja", &TurnoCaja { estado: "cerrado".into(), cerrado_en: Some(js::ahora_iso()), ..t.clone() })));
        let detalle = partes.map(|_| format!(" (billetes {}, monedas {})", pesos(parte("billetes").unwrap_or(0.0)), pesos(parte("monedas").unwrap_or(0.0)))).unwrap_or_default();
        let a = self.firmar(audit("apertura_caja", "cierres_caja", &id, Some(monto), format!("Apertura de turno {id} con base de {}{detalle}", pesos(monto))), "Empleado");
        ops.push(Op::poner("auditoria", &AuditoriaLog { empleado_id: quien, ..a }));
        self.guardar(ops)?;
        Ok(json!(t))
    }

    fn cerrar_turno(&mut self, c: Cerrar) -> Hecho {
        let turno = self.d.turno_abierto().ok_or("La caja ya está cerrada.")?.clone();
        let cerrado_en = js::ahora_iso();
        // La caja siempre se cierra con la base fija (160 mil) y el resto se saca. Se compara lo que se
        // sacó MÁS lo que quedó con todo lo que debía haber: así se nota si falta plata de las ventas.
        let base = self.d.base_caja();
        let d = &self.d;
        let cuenta = plata::cuenta_cierre(
            &turno,
            base,
            c.banos_efectivo.unwrap_or(0.0),
            &cerrado_en,
            &plata::ParaCierre { ventas: &d.ventas, devoluciones: &d.devoluciones, fiado: &d.fiado, gastos: &d.gastos, pagos: &d.pagos_proveedor },
        );
        let diferencia = plata::diferencia_cierre(&cuenta, c.sacado, c.quedo);
        let cerrado = TurnoCaja {
            cerrado_en: Some(cerrado_en.clone()),
            efectivo_esperado: Some(base),
            efectivo_contado: Some(c.quedo),
            efectivo_por_sacar: Some(cuenta.por_sacar),
            efectivo_sacado: Some(c.sacado),
            banos_efectivo: Some(cuenta.banos).filter(|b| *b != 0.0),
            diferencia: Some(diferencia),
            notas_cierre: c.notas.clone(),
            conteo_cierre: c.conteo.filter(|x| !x.is_empty()).map(Value::Object),
            estado: "cerrado".into(),
            ..turno.clone()
        };
        let detalle = format!(
            "Cierre de turno {}. Había que sacar: {} | Se sacó: {} | Quedó en el cajón: {} de {} | Diferencia: {}",
            turno.id, pesos(cuenta.por_sacar), pesos(c.sacado), pesos(c.quedo), pesos(base), pesos(diferencia)
        );
        let a = self.firmar(audit("cierre_caja", "cierres_caja", &turno.id, Some(c.quedo), detalle), "Empleado");
        let quien = self.usuario.as_ref().map_or("emp-1".into(), |u| u.id.clone());
        let resumen = avisos::prendido(&self.d.conf, "cierre").then(|| self.resumen_cierre(&turno, &cerrado, &cuenta, c.notas));
        self.guardar(vec![Op::poner("turnos_caja", &cerrado), Op::poner("auditoria", &AuditoriaLog { empleado_id: quien, ..a })])?;
        self.por_telegram.extend(resumen);
        Ok(json!(cerrado))
    }

    fn resumen_cierre(&self, turno: &TurnoCaja, cerrado: &TurnoCaja, cuenta: &plata::CuentaCierre, nota: Option<String>) -> String {
        let d = &self.d;
        let ventas: Vec<&Venta> = d.ventas.iter().filter(|v| v.turno_id == turno.id && v.estado == "completada").collect();
        let de = |m: &str| ventas.iter().flat_map(|v| &v.pagos).filter(|p| p.metodo == m).map(|p| p.monto).sum();
        let mut mas: Vec<avisos::Vendido> = Vec::new();
        let mut ids: Vec<&str> = Vec::new();
        for i in ventas.iter().flat_map(|v| &v.items) {
            match ids.iter().position(|x| *x == i.producto_id) {
                Some(k) => mas[k].cantidad += i.cantidad,
                None => {
                    ids.push(&i.producto_id);
                    mas.push(avisos::Vendido { nombre: i.nombre_producto.clone(), cantidad: i.cantidad });
                }
            }
        }
        mas.sort_by(|a, b| b.cantidad.total_cmp(&a.cantidad));
        mas.truncate(3);
        let por_revisar: Vec<f64> = plata::transferencias(&d.ventas, &d.fiado, &d.revisiones, d.texto("transferencias_desde")).iter().filter(|t| t.estado == "pendiente").map(|t| t.monto).collect();
        avisos::texto_cierre(&avisos::DatosCierre {
            empleado: buscar(&d.empleados, &turno.empleado_id).map(|x| x.nombre_completo.clone()).unwrap_or_else(|| self.mi_nombre("Caja")),
            abierto_en: turno.abierto_en.clone(),
            cerrado_en: cerrado.cerrado_en.clone().unwrap_or_default(),
            ventas: ventas.len() as f64,
            por_metodo: avisos::Metodos { efectivo: de("efectivo"), transferencia: de("transferencia"), datafono: de("datafono"), fiado: de("fiado") },
            deudas_saldadas: plata::deudas_saldadas(&d.fiado, turno)["total"].as_f64().unwrap_or(0.0),
            devoluciones: d.devoluciones.iter().filter(|x| x.turno_id == turno.id).map(|x| x.total).sum(),
            base: turno.monto_inicial,
            esperado: cuenta.base,
            contado: cerrado.efectivo_contado.unwrap_or(0.0),
            diferencia: cerrado.diferencia.unwrap_or(0.0),
            por_sacar: Some(cuenta.por_sacar),
            sacado: cerrado.efectivo_sacado,
            por_revisar: Some(avisos::Cuantas { cuantas: por_revisar.len() as f64, total: por_revisar.iter().sum() }),
            mas_vendidos: mas,
            nota,
        })
    }

    // ---------- Mercancía que llegó, escaneada en el celular ----------
    fn entradas(&self) -> Vec<Value> {
        self.d.conf.get("lector_entradas").and_then(Value::as_array).cloned().unwrap_or_default()
    }
    /// Suma unidades (y cambia el costo si lo pusieron). Con el mismo id no se suma dos veces.
    pub fn entrada_celular(&mut self, x: &EntradaCelular) -> Value {
        let publicas = |filas: &[Value]| -> Vec<Value> {
            filas.iter().map(|f| Value::Object(f.as_object().into_iter().flatten().filter(|(k, _)| ["code", "llegaron", "nombre", "antes", "ahora", "error"].contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect())).collect()
        };
        let mut lista = self.entradas();
        if let Some(ya) = lista.iter().find(|y| y["id"] == x.id.as_str()) {
            return json!({ "estado": "repetida", "filas": publicas(ya["filas"].as_array().map_or(&[], Vec::as_slice)) });
        }
        let proveedor = x.proveedor.as_deref().unwrap_or("").trim();
        let con = |a: &str, sep: &str| if proveedor.is_empty() { a.to_string() } else { format!("{a}{sep}{proveedor}") };
        let (mut filas, mut ops, mut precios, mut cambiados, mut unidades) = (Vec::<Value>::new(), vec![], vec![], Vec::<Producto>::new(), 0.0);
        for it in &x.items {
            let cantidad = redondear(it.cantidad).clamp(1.0, 9999.0);
            let Some(p) = self.d.por_codigo(&it.code) else {
                filas.push(json!({ "code": it.code, "llegaron": js::valor_num(cantidad), "error": "No está en la caja" }));
                continue;
            };
            let antes = buscar(&cambiados, &p.id).unwrap_or(p).clone();
            let costo_antes = antes.lo_que_costo();
            let costo = it.costo.filter(|c| *c > 0.0).map(redondear);
            let mut p = Producto { stock_actual: antes.stock_actual + cantidad, ..antes.clone() };
            if costo.is_some() && costo != costo_antes {
                (p.precio_compra, p.costo) = (costo, costo);
            }
            ops.push(self.mov(&p, "compra", cantidad, con("Entrada desde el celular", " · "), None));
            precios.extend(self.fila_precio(Some(&antes), &p, "celular", Some(con("Llegó mercancía", " · "))));
            let mut f = json!({ "code": it.code, "producto_id": p.id, "nombre": p.nombre, "antes": js::valor_num(antes.stock_actual), "ahora": js::valor_num(p.stock_actual), "llegaron": js::valor_num(cantidad) });
            if let Some(c) = costo {
                f["costo"] = js::valor_num(c);
            }
            if let Some(c) = costo_antes {
                f["costo_antes"] = js::valor_num(c);
            }
            filas.push(f);
            unidades += cantidad;
            agregar(&mut cambiados, p);
        }
        let sumadas = filas.iter().filter(|f| f.get("error").is_none()).count();
        if sumadas == 0 {
            return json!({ "estado": "error", "motivo": "Ninguno de esos códigos está en la caja", "filas": publicas(&filas) });
        }
        let detalle = format!("Entrada desde el celular: +{} unidades en {sumadas} producto{}{}", num(unidades), if sumadas == 1 { "" } else { "s" }, if proveedor.is_empty() { String::new() } else { format!(" ({proveedor})") });
        let mut entrada = json!({ "id": x.id, "ts": js::ahora_iso(), "filas": filas });
        if !proveedor.is_empty() {
            entrada["proveedor"] = json!(proveedor);
        }
        lista.insert(0, entrada);
        lista.truncate(40);
        ops.extend(self.ops_precio(precios));
        ops.extend(cambiados.iter().map(|p| Op::poner("productos", p)));
        ops.extend([self.rastro(audit("ajuste_stock", "productos", &x.id, None, detalle), "Celular"), Op::Ajuste("lector_entradas".into(), lista.into())]);
        match self.guardar(ops) {
            Ok(()) => json!({ "estado": "sumada", "filas": publicas(&filas), "nueva": true }),
            Err(_) => json!({ "estado": "espera", "motivo": "La caja no pudo guardar, se intenta otra vez", "filas": [] }),
        }
    }
    /// Quita lo que sumó una entrada del celular (por si se escaneó algo mal)
    fn deshacer_entrada(&mut self, id: &str) -> Hecho {
        let mut lista = self.entradas();
        let x = lista.iter_mut().find(|x| x["id"] == id && x["deshecha"] != true).ok_or("Esa entrada ya no se puede deshacer.")?;
        let motivo = "Se deshizo una entrada del celular";
        let (mut ops, mut precios, mut cambiados) = (vec![], vec![], Vec::<Producto>::new());
        for f in x["filas"].as_array().into_iter().flatten().filter(|f| f.get("error").is_none()) {
            let pid = f["producto_id"].as_str().unwrap_or("");
            let Some(antes) = buscar(&cambiados, pid).or_else(|| buscar(&self.d.productos, pid)).cloned() else { continue };
            let mut p = Producto { stock_actual: (antes.stock_actual - f["llegaron"].as_f64().unwrap_or(0.0)).max(0.0), ..antes.clone() };
            // El costo vuelve al de antes solo si nadie lo cambió después (si antes no tenía costo, vuelve a 0)
            let costo = f.get("costo").and_then(Value::as_f64);
            if costo.is_some() && antes.lo_que_costo() == costo {
                let c = Some(f.get("costo_antes").and_then(Value::as_f64).unwrap_or(0.0));
                (p.precio_compra, p.costo) = (c, c);
            }
            ops.push(self.mov(&p, "ajuste", p.stock_actual - antes.stock_actual, motivo.into(), None));
            precios.extend(self.fila_precio(Some(&antes), &p, "editar", Some(motivo.into())));
            agregar(&mut cambiados, p);
        }
        x["deshecha"] = json!(true);
        ops.extend(self.ops_precio(precios));
        ops.extend(cambiados.iter().map(|p| Op::poner("productos", p)));
        ops.extend([self.rastro(audit("ajuste_stock", "productos", id, None, "Se deshizo una entrada de mercancía hecha desde el celular".into()), "Empleado"), Op::Ajuste("lector_entradas".into(), lista.into())]);
        self.guardar(ops)?;
        Ok(Value::Null)
    }

    // ---------- Ajustes ----------
    /// Los ajustes que importan dejan rastro; los que el programa cambia solo no
    fn cambiar_ajustes(&mut self, c: Map<String, Value>) -> Hecho {
        const NOMBRES: [(&str, &str); 16] = [
            ("nombre_negocio", "el nombre del negocio"),
            ("telefono_contacto", "el teléfono"),
            ("instagram", "el Instagram"),
            ("nit", "el NIT"),
            ("direccion", "la dirección"),
            ("mensaje_recibo", "el mensaje del recibo"),
            ("base_caja", "la base de la caja"),
            ("pin_fiados", "el PIN de Fiados"),
            ("telegram_avisos", "los avisos de Telegram"),
            ("copias_carpeta", "la carpeta de las copias"),
            ("copias_guardar", "cuántas copias se guardan"),
            ("cajon", "el cajón monedero"),
            ("impresora", "la impresora"),
            ("papel_mm", "el ancho del papel"),
            ("recibo_directo", "cómo se imprime el recibo"),
            ("imprimir_siempre", "si se imprime siempre"),
        ];
        let igual = |k: &str, v: &Value| self.d.conf.get(k).map_or(v.is_null(), |x| x == v || x.as_f64().is_some_and(|n| Some(n) == v.as_f64()));
        let cambiados: Vec<(&str, &str)> = c.iter().filter(|(k, v)| !igual(k, v)).filter_map(|(k, _)| NOMBRES.iter().find(|n| n.0 == k).copied()).collect();
        let mut ops: Vec<Op> = c.iter().map(|(k, v)| Op::Ajuste(k.clone(), v.clone())).collect();
        if let Some(primero) = cambiados.first() {
            let base = cambiados.iter().find(|x| x.0 == "base_caja").and_then(|_| c["base_caja"].as_f64()).map(|b| format!(" (ahora {})", pesos(b))).unwrap_or_default();
            ops.push(self.rastro(audit("cambio_ajuste", "configuracion", primero.0, None, format!("Se cambió {}{base}", cambiados.iter().map(|x| x.1).collect::<Vec<_>>().join(", "))), "Empleado"));
        }
        self.guardar(ops)?;
        Ok(Value::Null)
    }

    // ---------- Producto nuevo desde el celular ----------
    /// Crea el producto y, si hace falta, su categoría y su unidad. Queda "por revisar".
    pub fn producto_celular(&mut self, mut p: Producto, categoria: &str) -> R<Producto> {
        let mut ops = Vec::new();
        let nombre = categoria.trim();
        p.categoria_id = match self.d.categorias.iter().find(|c| js::igualar(&c.nombre) == js::igualar(nombre)) {
            Some(c) => c.id.clone(),
            None => {
                let c = self.nueva_categoria(nombre, None);
                ops.push(Op::poner("categorias", &c));
                c.id
            }
        };
        let u = p.unidad_medida.trim().to_lowercase();
        p.unidad_medida = if u.is_empty() { "unidad".into() } else { u };
        if !self.d.unidades.contains(&p.unidad_medida) {
            ops.push(Op::Poner("unidades_medida", json!({ "nombre": p.unidad_medida })));
        }
        if !ops.is_empty() {
            self.guardar(ops)?;
        }
        p.id = js::nuevo_id("prod");
        p.activo = true;
        p.por_revisar = Some("celular".into());
        p.creado_en = js::ahora_iso();
        p.imagen_url = self.imagen("productos", p.imagen_url.take())?;
        self.crear_producto(p.clone())?;
        Ok(p)
    }
    /// Los ids de los productos que hay (para comparar)
    pub fn ids_productos(&self) -> HashSet<&str> {
        self.d.productos.iter().map(|p| p.id.as_str()).collect()
    }
}
