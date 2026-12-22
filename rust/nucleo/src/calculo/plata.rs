//! Cuentas de plata: ganancia, transferencias, cierre de caja, devoluciones, fiados y precios.
use super::cuadre::{es_abono, metodo_de, sale_del_cajon};
use crate::js::{self, pesos, redondear};
use crate::tipos::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeSet, HashMap, HashSet};

// ---------------- Ganancia: lo cobrado menos lo que costó ----------------

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Ganancia {
    ganancia: f64,
    vendido_con_costo: f64,
    costo: f64,
    /// Lo cobrado por productos sin costo (no entra en la ganancia)
    sin_costo: f64,
    nombres_sin_costo: BTreeSet<String>,
}

/// Lo que se pagó de verdad por la venta: parte del valor de las líneas después del descuento a todo el ticket
fn factor_ticket(v: &Venta) -> f64 {
    let neto: f64 = v.items.iter().map(VentaItem::neto).sum();
    let por_linea: f64 = v.items.iter().map(|i| i.descuento.unwrap_or(0.0)).sum();
    let al_ticket = (v.descuento.unwrap_or(0.0) - por_linea).max(0.0);
    if neto > 0.0 { (neto - al_ticket) / neto } else { 1.0 }
}

/// `pendiente`: plata de cada venta que llegó por transferencia sin confirmar; esa parte no cuenta.
pub fn ganancia<'a>(ventas: impl Iterator<Item = &'a Venta>, productos: &[Producto], desde: &str, hasta: &str, devoluciones: &[Devolucion], pendiente: &HashMap<String, f64>) -> Ganancia {
    let mut r = Ganancia::default();
    let costos: HashMap<&str, f64> = productos.iter().map(|p| (p.id.as_str(), p.lo_que_costo().unwrap_or(0.0))).collect();
    let mut devueltas: HashMap<(&str, &str), f64> = HashMap::new();
    for d in devoluciones {
        d.items.iter().for_each(|i| *devueltas.entry((&d.venta_id, &i.venta_item_id)).or_default() += i.cantidad);
    }
    for v in ventas.filter(|v| v.estado == "completada") {
        let dia = js::fecha_local(&v.fecha_hora);
        if dia.as_str() < desde || dia.as_str() > hasta {
            continue;
        }
        let sin_confirmar = pendiente.get(&v.id).copied().unwrap_or(0.0);
        let seguro = if v.total > 0.0 { ((v.total - sin_confirmar) / v.total).clamp(0.0, 1.0) } else { 1.0 };
        if seguro == 0.0 {
            continue;
        }
        let factor = factor_ticket(v) * seguro;
        for i in &v.items {
            let cant = (i.cantidad - devueltas.get(&(v.id.as_str(), i.id.as_str())).copied().unwrap_or(0.0)).max(0.0);
            if cant == 0.0 {
                continue;
            }
            let cobrado = i.neto() / i.cantidad * cant * factor;
            // Las ventas viejas (antes de guardar el costo) usan el costo que tiene hoy el producto
            let costo = i.costo_unitario.filter(|c| *c > 0.0).unwrap_or_else(|| costos.get(i.producto_id.as_str()).copied().unwrap_or(0.0));
            if costo > 0.0 {
                r.vendido_con_costo += cobrado;
                r.costo += costo * cant * seguro;
            } else {
                r.sin_costo += cobrado;
                r.nombres_sin_costo.insert(i.nombre_producto.clone());
            }
        }
    }
    r.ganancia = redondear(r.vendido_con_costo - r.costo);
    r.vendido_con_costo = redondear(r.vendido_con_costo);
    r.costo = redondear(r.costo);
    r.sin_costo = redondear(r.sin_costo);
    r
}

// ---------------- Transferencias por revisar ----------------

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Transferencia {
    pub id: String,
    pub origen: String,
    pub fecha: String,
    pub dia: String,
    pub monto: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cliente_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub venta_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub venta_numero: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub referencia: Option<String>,
    pub detalle: String,
    pub estado: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub revision: Option<RevisionTransferencia>,
}

fn resumen_venta(v: &Venta) -> String {
    let n: Vec<String> = v.items.iter().map(|i| if i.cantidad > 1.0 { format!("{} × {}", js::num(i.cantidad), i.nombre_producto) } else { i.nombre_producto.clone() }).collect();
    if n.len() <= 2 { n.join(", ") } else { format!("{} y {} más", n[..2].join(", "), n.len() - 2) }
}

/// Cada pago por transferencia queda "pendiente" hasta que alguien mira el comprobante.
/// Lo de antes de `desde` cuenta como confirmado y no sale en la lista.
pub fn transferencias(ventas: &[Venta], fiado: &[MovimientoFiado], revisiones: &[RevisionTransferencia], desde: &str) -> Vec<Transferencia> {
    let mapa: HashMap<&str, &RevisionTransferencia> = revisiones.iter().map(|r| (r.id.as_str(), r)).collect();
    let inicio = js::ms(desde).unwrap_or(0);
    let mut l: Vec<Transferencia> = Vec::new();
    let mut poner = |mut t: Transferencia| {
        if js::ms(&t.fecha).is_some_and(|m| m < inicio) {
            return;
        }
        t.revision = mapa.get(t.id.as_str()).map(|r| (*r).clone());
        t.estado = t.revision.as_ref().map_or("pendiente".into(), |r| r.estado.clone());
        t.dia = js::fecha_local(&t.fecha);
        l.push(t);
    };
    for v in ventas.iter().filter(|v| v.estado == "completada") {
        for p in v.pagos.iter().filter(|p| p.metodo == "transferencia" && p.monto > 0.0) {
            poner(Transferencia {
                id: p.id.clone(),
                origen: "venta".into(),
                fecha: v.fecha_hora.clone(),
                monto: p.monto,
                cliente_id: v.cliente_id.clone(),
                venta_id: Some(v.id.clone()),
                venta_numero: Some(v.numero.clone()),
                referencia: p.referencia.clone().filter(|r| !r.is_empty()),
                detalle: resumen_venta(v),
                ..Default::default()
            });
        }
    }
    for m in fiado.iter().filter(|m| es_abono(m) && m.metodo.as_deref() == Some("transferencia") && m.monto > 0.0) {
        poner(Transferencia {
            id: m.id.clone(),
            origen: "abono".into(),
            fecha: m.creado_en.clone(),
            monto: m.monto,
            cliente_id: Some(m.cliente_id.clone()),
            detalle: "Pago de deuda (fiado)".into(),
            ..Default::default()
        });
    }
    l.sort_by(|a, b| b.fecha.cmp(&a.fecha));
    l
}
fn sin_confirmar(l: &[Transferencia], llave: impl Fn(&Transferencia) -> Option<String>) -> HashMap<String, f64> {
    let mut r = HashMap::new();
    for t in l.iter().filter(|t| t.origen == "venta" && t.estado != "confirmada") {
        if let Some(k) = llave(t) {
            *r.entry(k).or_default() += t.monto;
        }
    }
    r
}
pub fn sin_confirmar_por_dia(l: &[Transferencia]) -> HashMap<String, f64> {
    sin_confirmar(l, |t| Some(t.dia.clone()))
}
pub fn sin_confirmar_por_venta(l: &[Transferencia]) -> HashMap<String, f64> {
    sin_confirmar(l, |t| t.venta_id.clone().filter(|v| !v.is_empty()))
}
pub fn resumen_transferencias(l: &[Transferencia]) -> Value {
    let de = |e: &str| {
        let x: Vec<f64> = l.iter().filter(|t| t.estado == e).map(|t| t.monto).collect();
        json!({ "cuantas": x.len(), "total": x.iter().sum::<f64>() })
    };
    json!({ "pendientes": de("pendiente"), "noLlegaron": de("no_llego"), "confirmadas": de("confirmada") })
}

// ---------------- Deudas saldadas y cierre de caja ----------------

/// Fiados de otros días pagados mientras la caja estuvo abierta. No es venta nueva, pero la plata sí entra.
pub fn deudas_saldadas(fiado: &[MovimientoFiado], turno: &TurnoCaja) -> Value {
    let desde = js::ms(&turno.abierto_en).unwrap_or(i64::MAX);
    let hasta = turno.cerrado_en.as_deref().filter(|x| !x.is_empty()).map_or(Some(i64::MAX), js::ms).unwrap_or(i64::MIN);
    let l: Vec<&MovimientoFiado> = fiado.iter().filter(|m| es_abono(m) && js::ms(&m.creado_en).is_some_and(|t| t >= desde && t <= hasta)).collect();
    let de = |x: &str| l.iter().filter(|m| metodo_de(m) == x).map(|m| m.monto).sum::<f64>();
    json!({ "lista": l, "total": l.iter().map(|m| m.monto).sum::<f64>(), "efectivo": de("efectivo"), "transferencia": de("transferencia"), "datafono": de("datafono") })
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CuentaCierre {
    pub inicial: f64,
    pub base: f64,
    pub ventas: f64,
    pub deudas: f64,
    pub banos: f64,
    pub devoluciones: f64,
    pub gastos: f64,
    /// Todo el efectivo que debe haber antes de sacar nada
    pub total: f64,
    /// Lo que hay que sacar para que quede la base (negativo: falta plata para completarla)
    pub por_sacar: f64,
}

pub struct ParaCierre<'a> {
    pub ventas: &'a [Venta],
    pub devoluciones: &'a [Devolucion],
    pub fiado: &'a [MovimientoFiado],
    pub gastos: &'a [Gasto],
    pub pagos: &'a [PagoProveedor],
}

/// En el cajón siempre queda la base (160.000); todo lo demás se saca. Aquí sale cuánto.
pub fn cuenta_cierre(turno: &TurnoCaja, base: f64, banos: f64, ahora: &str, f: &ParaCierre) -> CuentaCierre {
    let hasta = turno.cerrado_en.as_deref().filter(|x| !x.is_empty()).unwrap_or(ahora);
    let desde_dia = js::fecha_local(&turno.abierto_en);
    // Un gasto cuenta en la caja que estaba abierta cuando se anotó, si es de esos días
    // (anotar hoy un gasto de la semana pasada no saca plata del cajón de hoy)
    let en_turno = |creado: &str, fecha: &str| creado >= turno.abierto_en.as_str() && creado <= hasta && fecha >= desde_dia.as_str();
    let anuladas: HashSet<&str> = f.ventas.iter().filter(|v| v.estado == "anulada").map(|v| v.id.as_str()).collect();
    let ventas: f64 = f.ventas.iter().filter(|v| v.turno_id == turno.id && v.estado == "completada").flat_map(|v| &v.pagos).filter(|p| p.metodo == "efectivo").map(|p| p.monto).sum();
    let devoluciones: f64 = f
        .devoluciones
        .iter()
        .filter(|d| d.turno_id == turno.id && d.metodo_reembolso == "efectivo" && !anuladas.contains(d.venta_id.as_str()))
        .map(|d| d.total)
        .sum();
    let deudas = deudas_saldadas(f.fiado, turno)["efectivo"].as_f64().unwrap_or(0.0);
    let gastos = f.gastos.iter().filter(|g| en_turno(&g.creado_en, &g.fecha)).map(|g| g.valor).sum::<f64>()
        + f.pagos.iter().filter(|p| sale_del_cajon(p) && en_turno(&p.creado_en, &p.fecha)).map(|p| p.valor).sum::<f64>();
    let banos = redondear(banos).max(0.0);
    let inicial = turno.monto_inicial;
    let total = inicial + ventas + deudas + banos - devoluciones - gastos;
    CuentaCierre { inicial, base, ventas, deudas, banos, devoluciones, gastos, total, por_sacar: total - base }
}
/// Cuánto sobró (+) o faltó (−)
pub fn diferencia_cierre(c: &CuentaCierre, sacado: f64, quedo: f64) -> f64 {
    sacado + quedo - c.total
}

// ---------------- Anular y devolver ----------------

#[derive(Deserialize, Clone, Default)]
#[serde(default)]
pub struct ItemADevolver {
    pub venta_item_id: String,
    pub producto_id: String,
    pub cantidad: f64,
    pub destino: String,
}

pub fn unidades_devueltas(devoluciones: &[Devolucion], venta: &str, item: &str) -> f64 {
    devoluciones.iter().filter(|d| d.venta_id == venta).flat_map(|d| &d.items).filter(|i| i.venta_item_id == item).map(|i| i.cantidad).sum()
}
/// Lo que se devuelve por esas unidades: lo que de verdad se pagó, con los descuentos repartidos
pub fn valor_a_devolver(v: &Venta, items: &[ItemADevolver]) -> f64 {
    let factor = factor_ticket(v);
    items.iter().filter_map(|x| v.items.iter().find(|i| i.id == x.venta_item_id).map(|i| redondear(i.neto() / i.cantidad * factor * x.cantidad))).sum()
}
/// Por qué no se puede anular, o None si sí se puede
pub fn no_anular(v: Option<&Venta>, devoluciones: &[Devolucion], turno: Option<&TurnoCaja>) -> Option<&'static str> {
    let Some(v) = v else { return Some("Venta no encontrada.") };
    if v.estado == "anulada" {
        return Some("La venta ya se encuentra anulada.");
    }
    // Anular después de devolver contaría dos veces las unidades, la plata y el fiado
    if devoluciones.iter().any(|d| d.venta_id == v.id) {
        return Some("Esta venta ya tiene una devolución. Usa \"Devolver\" para devolver lo que falta.");
    }
    // Una caja cerrada ya se contó: la plata sale de la caja de ahora, y eso es una devolución
    if turno.is_none_or(|t| t.estado != "abierto" || v.turno_id != t.id) {
        return Some("Esta venta es de una caja que ya se cerró. Usa \"Devolver\": así la plata sale de la caja de ahora.");
    }
    None
}
pub fn no_devolver(v: Option<&Venta>, devoluciones: &[Devolucion], turno: Option<&TurnoCaja>, items: &[ItemADevolver], metodo: &str, saldo: f64) -> Option<String> {
    let Some(v) = v else { return Some("Venta no encontrada.".into()) };
    if v.estado == "anulada" {
        return Some("Esta venta está anulada: ya no se puede devolver nada de ella.".into());
    }
    if turno.is_none_or(|t| t.estado != "abierto") {
        return Some("Abre la caja primero: la devolución tiene que quedar en una caja abierta.".into());
    }
    if items.is_empty() {
        return Some("Marca al menos una unidad para devolver.".into());
    }
    let mut pedidas: Vec<(&str, f64)> = Vec::new();
    for i in items {
        if i.cantidad.fract() != 0.0 || i.cantidad <= 0.0 {
            return Some("La cantidad a devolver no es válida.".into());
        }
        match pedidas.iter_mut().find(|p| p.0 == i.venta_item_id) {
            Some(p) => p.1 += i.cantidad,
            None => pedidas.push((&i.venta_item_id, i.cantidad)),
        }
    }
    for (id, cantidad) in pedidas {
        let Some(linea) = v.items.iter().find(|i| i.id == id) else { return Some("Ese producto no es de esta venta.".into()) };
        let quedan = linea.cantidad - unidades_devueltas(devoluciones, &v.id, id);
        if cantidad > quedan {
            return Some(if quedan > 0.0 { format!("De {} solo se pueden devolver {}.", linea.nombre_producto, js::num(quedan)) } else { format!("{} ya se devolvió todo.", linea.nombre_producto) });
        }
    }
    // Si la venta fue fiada, primero se baja la deuda: no se entrega plata que el cliente no ha pagado
    let fiado: f64 = v.pagos.iter().filter(|p| p.metodo == "fiado").map(|p| p.monto).sum();
    let previas: Vec<&Devolucion> = devoluciones.iter().filter(|d| d.venta_id == v.id).collect();
    let ya_bajado: f64 = previas.iter().filter(|d| d.metodo_reembolso == "descuento_fiado").map(|d| d.total).sum();
    let debe = (fiado - ya_bajado).min(saldo).max(0.0);
    let pagado = (v.total - previas.iter().map(|d| d.total).sum::<f64>() - debe).max(0.0);
    let valor = valor_a_devolver(v, items);
    if metodo == "descuento_fiado" {
        if fiado == 0.0 || v.cliente_id.as_deref().is_none_or(str::is_empty) {
            return Some("Esta venta no fue fiada: no hay deuda para restar.".into());
        }
        if valor > debe && valor <= pagado {
            return Some(if debe > 0.0 { format!("De esta venta solo debe {}. Devuélvele la plata.", pesos(redondear(debe))) } else { "El cliente ya pagó esta venta. Devuélvele la plata.".into() });
        }
    } else if valor > pagado && valor <= debe {
        return Some(format!("El cliente todavía debe {} de esta venta. Elige \"Se resta del fiado\".", pesos(redondear(debe))));
    }
    None
}

// ---------------- Fiados ----------------

/// Cuánto debe cada cliente
pub fn saldos(fiado: &[MovimientoFiado]) -> HashMap<&str, f64> {
    let mut r: HashMap<&str, f64> = HashMap::new();
    for m in fiado {
        *r.entry(&m.cliente_id).or_default() += match m.tipo.as_str() {
            "cargo" => m.monto,
            "abono" | "devolucion" => -m.monto,
            _ => 0.0,
        };
    }
    r.values_mut().for_each(|v| *v = v.max(0.0));
    r
}
pub fn saldo_de(fiado: &[MovimientoFiado], cliente: &str) -> f64 {
    let s: f64 = fiado.iter().filter(|m| m.cliente_id == cliente).map(|m| if m.tipo == "cargo" { m.monto } else if m.tipo == "abono" || m.tipo == "devolucion" { -m.monto } else { 0.0 }).sum();
    s.max(0.0)
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Deuda {
    pub debe: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub desde: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ultimo_abono: Option<String>,
}
/// Cuánto debe y desde cuándo. Los abonos y devoluciones pagan primero lo más viejo.
pub fn deuda_de(movs: &[&MovimientoFiado]) -> Deuda {
    let mut orden = movs.to_vec();
    orden.sort_by(|a, b| a.creado_en.cmp(&b.creado_en));
    let (mut cargos, mut pagado, mut ultimo): (Vec<(String, f64)>, f64, Option<String>) = (vec![], 0.0, None);
    for m in orden {
        if m.tipo == "cargo" {
            cargos.push((js::dia_colombia(&m.creado_en), m.monto));
        } else {
            pagado += m.monto;
            if m.tipo == "abono" {
                ultimo = Some(js::dia_colombia(&m.creado_en));
            }
        }
    }
    for c in &mut cargos {
        let usa = c.1.min(pagado);
        c.1 -= usa;
        pagado -= usa;
    }
    cargos.retain(|c| c.1 > 0.0);
    Deuda { debe: cargos.iter().map(|c| c.1).sum(), desde: cargos.first().map(|c| c.0.clone()), ultimo_abono: ultimo }
}

// ---------------- Precios, tickets y PIN ----------------

/// Fila del historial de precios, o None si ni el costo ni el precio de venta cambiaron.
/// Al crear un producto (`antes` = None) se guardan los dos precios iniciales.
pub fn cambio_precio(antes: Option<&Producto>, despues: &Producto, mut fila: CambioPrecio) -> Option<CambioPrecio> {
    fila.producto_id = despues.id.clone();
    fila.nota = fila.nota.filter(|n| !n.is_empty());
    let compra = despues.lo_que_costo();
    let Some(antes) = antes else {
        fila.compra = compra.filter(|c| *c > 0.0);
        fila.venta = Some(despues.precio_venta).filter(|v| *v > 0.0);
        return (fila.compra.is_some() || fila.venta.is_some()).then_some(fila);
    };
    let compra_antes = antes.lo_que_costo();
    if compra.is_some() && compra != compra_antes && !(compra == Some(0.0) && compra_antes.unwrap_or(0.0) == 0.0) {
        fila.compra = compra;
        fila.compra_antes = compra_antes;
    }
    if despues.precio_venta != antes.precio_venta {
        fila.venta = Some(despues.precio_venta);
        fila.venta_antes = Some(antes.precio_venta);
    }
    (fila.compra.is_some() || fila.venta.is_some()).then_some(fila)
}
/// Se guardan solo los últimos cambios de cada producto (para que no crezca)
pub const CAMBIOS_POR_PRODUCTO: usize = 2;
pub fn historial_precios<'a>(l: &'a [CambioPrecio], producto: &str) -> Vec<&'a CambioPrecio> {
    let mut h: Vec<_> = l.iter().filter(|c| c.producto_id == producto).collect();
    h.sort_by(|a, b| b.fecha.cmp(&a.fecha));
    h
}
pub fn precios_sobrantes(l: &[CambioPrecio], producto: &str, guardar: usize) -> Vec<String> {
    historial_precios(l, producto).into_iter().skip(guardar).map(|c| c.id.clone()).collect()
}

/// Número del ticket: 211226-003 = 21 de diciembre de 2026, tercera venta del día.
/// Se toma el más alto que ya exista ese día (no se cuentan), así nunca se repite.
pub fn numero_venta<'a>(fecha: &str, numeros: impl Iterator<Item = &'a str>) -> String {
    let prefijo = js::ms(fecha).map(|m| js::local(m).format("%d%m%y").to_string()).unwrap_or_default();
    let mayor = numeros
        .filter_map(|n| n.strip_prefix(&prefijo)?.strip_prefix('-'))
        .filter(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
        .filter_map(|n| n.parse::<u64>().ok())
        .max()
        .unwrap_or(0);
    format!("{prefijo}-{:03}", mayor + 1)
}

pub fn pin_valido(p: &str) -> bool {
    p.len() == 4 && p.bytes().all(|b| b.is_ascii_digit())
}
/// Sin PIN guardado (o con una contraseña antigua que no es PIN) no se puede entrar
pub fn pin_correcto(guardado: Option<&str>, escrito: &str) -> bool {
    guardado.is_some_and(|g| pin_valido(g) && g == escrito)
}
/// La persona que entra con ese usuario (o correo o nombre) y PIN
pub fn quien_entra<'a>(empleados: &'a [Empleado], usuario: &str, pin: &str) -> Option<&'a Empleado> {
    let u = usuario.trim().to_lowercase();
    let es = |x: &str| !x.is_empty() && x.to_lowercase() == u;
    if u.is_empty() {
        return None;
    }
    empleados.iter().find(|e| e.activo && (es(e.username.as_deref().unwrap_or("")) || es(&e.email) || es(&e.nombre_completo)) && pin_correcto(e.password.as_deref(), pin.trim()))
}
/// PIN con el que empiezan las cuentas de las administradoras (se ponen una sola vez)
pub const PINES: [(&str, &str, &str); 2] = [("emp-milena", "mileadmin", "0112"), ("emp-katherin", "katheadmin", "1112")];
pub fn pines_fijados(empleados: &[Empleado]) -> Vec<Empleado> {
    empleados
        .iter()
        .filter_map(|e| {
            let usuario = e.username.as_deref().unwrap_or("").to_lowercase();
            let fijo = PINES.iter().find(|p| p.0 == e.id).or_else(|| PINES.iter().find(|p| p.1 == usuario))?;
            (e.password.as_deref() != Some(fijo.2)).then(|| Empleado { password: Some(fijo.2.into()), ..e.clone() })
        })
        .collect()
}

/// ¿Están saliendo bien las copias de seguridad automáticas?
pub fn problema_copias(c: &Map<String, Value>, hoy: i64) -> Option<String> {
    let t = |k: &str| c.get(k).and_then(Value::as_str).filter(|s| !s.is_empty());
    let dias = |k: &str| Some((hoy - js::ms(t(k)?)?).div_euclid(86_400_000));
    let (carpeta, drive) = (t("copias_carpeta").is_some(), t("drive_correo").is_some());
    if !carpeta && !drive {
        return Some("No se están haciendo copias de seguridad: falta elegir la carpeta o conectar Google Drive. Si este computador se daña, se pierde todo.".into());
    }
    if let Some(m) = t("drive_error").filter(|_| drive) {
        return Some(format!("Las copias no están subiendo a Google Drive: {m}"));
    }
    if let Some(d) = dias("drive_ultima").or_else(|| dias("drive_desde")).filter(|d| drive && *d >= 3) {
        return Some(format!("Hace {d} días no sube una copia a Google Drive. Revisa el internet de este computador."));
    }
    if let Some(m) = t("copias_error").filter(|_| carpeta) {
        return Some(format!("La última copia de seguridad falló: {m}"));
    }
    let dias = dias("copias_ultima").filter(|_| carpeta)?; // recién elegida: la primera sale sola
    (dias >= 3).then(|| format!("Hace {dias} días no se hace una copia de seguridad."))
}
