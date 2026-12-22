//! Cálculo del cuadre del día, igual que el Excel "cuadres" de la tienda:
//!   Restante   = corte de caja + baños - gastos
//!   Total      = efectivo del día + transferencias + datáfono + lo que quedó debiendo (fiado)
//!   Diferencia = Total - Restante   (debe dar 0)
//! Reglas acordadas con la tienda:
//!   - La base de la caja (160.000) no es venta: se resta del efectivo contado.
//!   - Lo fiado hoy cuenta como venta de hoy ("Deben").
//!   - Los abonos de deudas viejas NO son venta de hoy: si fueron en efectivo, esa plata está en
//!     el cajón, así que se resta del efectivo contado y se muestra aparte.
//!   - Los pagos a proveedores de caja menor en efectivo salen del cajón (son gastos).
//!     Los de caja mayor, o a crédito o por transferencia, solo se anotan.
//!   - Los baños (Nuno-Baños) suman como un solo total, sin importar cómo se pagaron.
use crate::js::{self, redondear};
use crate::tipos::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

pub struct Fuentes<'a> {
    pub ventas: &'a [Venta],
    pub devoluciones: &'a [Devolucion],
    pub turnos: &'a [TurnoCaja],
    pub fiado: &'a [MovimientoFiado],
    pub productos: &'a [Producto],
    pub categorias: &'a [Categoria],
    pub gastos: &'a [Gasto],
    pub pagos: &'a [PagoProveedor],
}

/// Un abono de verdad (no el que deja una devolución)
pub fn es_abono(m: &MovimientoFiado) -> bool {
    m.tipo == "abono" && m.devolucion_id.as_deref().is_none_or(str::is_empty)
}
pub fn metodo_de(m: &MovimientoFiado) -> &str {
    m.metodo.as_deref().filter(|x| !x.is_empty()).unwrap_or("efectivo")
}

#[derive(Default)]
struct Dia<'a> {
    ventas: Vec<&'a Venta>,
    devoluciones: Vec<&'a Devolucion>,
    turnos: Vec<&'a TurnoCaja>,
    abonos: Vec<&'a MovimientoFiado>,
    gastos: Vec<&'a Gasto>,
    pagos: Vec<&'a PagoProveedor>,
}

/// Todo separado por día y por turno: se arma una vez y sirve para muchos días
pub struct Indice<'a> {
    dias: HashMap<String, Dia<'a>>,
    ventas_turno: HashMap<&'a str, Vec<&'a Venta>>,
    dev_turno: HashMap<&'a str, Vec<&'a Devolucion>>,
    abonos: Vec<&'a MovimientoFiado>,
    categoria: HashMap<&'a str, &'a str>,
    producto: HashMap<&'a str, &'a str>,
}
impl<'a> Indice<'a> {
    pub fn nuevo(f: &Fuentes<'a>) -> Self {
        let mut i = Indice { dias: HashMap::new(), ventas_turno: HashMap::new(), dev_turno: HashMap::new(), abonos: Vec::new(), categoria: HashMap::new(), producto: HashMap::new() };
        // Lo devuelto de una venta que después se anuló no cuenta: la venta entera ya salió del día
        let anuladas: HashSet<&str> = f.ventas.iter().filter(|v| v.estado == "anulada").map(|v| v.id.as_str()).collect();
        for v in f.ventas.iter().filter(|v| v.estado == "completada") {
            i.dias.entry(js::fecha_local(&v.fecha_hora)).or_default().ventas.push(v);
            i.ventas_turno.entry(&v.turno_id).or_default().push(v);
        }
        for d in f.devoluciones.iter().filter(|d| !anuladas.contains(d.venta_id.as_str())) {
            i.dias.entry(js::fecha_local(&d.fecha_hora)).or_default().devoluciones.push(d);
            i.dev_turno.entry(&d.turno_id).or_default().push(d);
        }
        for t in f.turnos {
            i.dias.entry(js::fecha_local(&t.abierto_en)).or_default().turnos.push(t);
        }
        for m in f.fiado.iter().filter(|m| es_abono(m)) {
            i.dias.entry(js::fecha_local(&m.creado_en)).or_default().abonos.push(m);
            i.abonos.push(m);
        }
        f.gastos.iter().for_each(|g| i.dias.entry(g.fecha.clone()).or_default().gastos.push(g));
        f.pagos.iter().for_each(|p| i.dias.entry(p.fecha.clone()).or_default().pagos.push(p));
        i.categoria = f.categorias.iter().map(|c| (c.id.as_str(), c.nombre.as_str())).collect();
        i.producto = f.productos.iter().map(|p| (p.id.as_str(), p.categoria_id.as_str())).collect();
        i
    }
}

#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Ajustes {
    pub fecha: String,
    pub total_banos: Option<f64>,
    pub transferencias_manual: Option<f64>,
    pub datafono_manual: Option<f64>,
    pub banos_efectivo: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Metodo {
    pub valor: f64,
    pub operaciones: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sistema: Option<f64>,
}
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Efectivo {
    pub valor: f64,
    pub operaciones: usize,
    pub calculado: bool,
    pub base_fija: bool,
}
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Abonos {
    pub valor: f64,
    pub efectivo: f64,
    pub otros: f64,
    pub operaciones: usize,
}
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Departamento {
    pub nombre: String,
    pub valor: f64,
    pub unidades: f64,
}
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Resultado {
    pub fecha: String,
    pub numero_ventas: usize,
    pub corte: f64,
    pub total_banos: f64,
    pub gastos_del_dia: f64,
    pub proveedores_caja_menor_efectivo: f64,
    pub proveedores_otros: f64,
    pub total_gastos: f64,
    pub restante: f64,
    pub base: f64,
    pub efectivo_contado: Option<f64>,
    pub efectivo_sacado: Option<f64>,
    pub banos_del_cierre: f64,
    pub caja_abierta: bool,
    pub hay_turnos: bool,
    pub abonos: Abonos,
    pub efectivo: Efectivo,
    pub efectivo_ventas: f64,
    pub banos_efectivo: f64,
    pub transferencias: Metodo,
    pub datafono: Metodo,
    pub deben: Metodo,
    pub total: f64,
    pub diferencia: Option<f64>,
    pub departamentos: Vec<Departamento>,
    pub domicilios: f64,
}

fn pagado(ventas: &[&Venta], metodo: &str) -> Metodo {
    let mut valor = 0.0;
    let mut cuales = HashSet::new();
    for p in ventas.iter().flat_map(|v| &v.pagos).filter(|p| p.metodo == metodo) {
        valor += p.monto;
        cuales.insert(p.venta_id.as_str());
    }
    Metodo { valor, operaciones: cuales.len(), sistema: None }
}
fn devuelto(d: &[&Devolucion], metodo: &str) -> f64 {
    d.iter().filter(|d| d.metodo_reembolso == metodo).map(|d| d.total).sum()
}
pub fn sale_del_cajon(p: &PagoProveedor) -> bool {
    p.caja == "menor" && p.metodo == "efectivo"
}

struct DelTurno {
    ef: f64,
    dev: f64,
    ab: f64,
}

pub fn calcular(i: &Indice, a: &Ajustes) -> Resultado {
    let nada = Dia::default();
    let d = i.dias.get(&a.fecha).unwrap_or(&nada);

    let (ef, tr, da, fi) = (pagado(&d.ventas, "efectivo"), pagado(&d.ventas, "transferencia"), pagado(&d.ventas, "datafono"), pagado(&d.ventas, "fiado"));
    let corte = d.ventas.iter().map(|v| v.total).sum::<f64>() - d.devoluciones.iter().map(|x| x.total).sum::<f64>();

    let gastos_del_dia: f64 = d.gastos.iter().map(|g| g.valor).sum();
    let menor: f64 = d.pagos.iter().filter(|p| sale_del_cajon(p)).map(|p| p.valor).sum();
    let otros: f64 = d.pagos.iter().filter(|p| !sale_del_cajon(p)).map(|p| p.valor).sum();
    let total_gastos = gastos_del_dia + menor;

    let banos_dichos = redondear(a.total_banos.unwrap_or(0.0));
    let total_banos = banos_dichos.max(0.0);
    let restante = corte + total_banos - total_gastos;

    // Caja: base y efectivo contado de los turnos abiertos ese día
    let turnos = &d.turnos;
    let caja_abierta = turnos.iter().any(|t| t.estado == "abierto");
    let base: f64 = turnos.iter().map(|t| t.monto_inicial).sum();
    let contado = (!turnos.is_empty() && !caja_abierta && turnos.iter().all(|t| t.efectivo_contado.is_some()))
        .then(|| turnos.iter().map(|t| t.efectivo_contado.unwrap_or(0.0) + t.efectivo_sacado.unwrap_or(0.0)).sum::<f64>());

    // Abonos de deudas viejas: no son venta del día
    let ab_ef: f64 = d.abonos.iter().filter(|m| metodo_de(m) == "efectivo").map(|m| m.monto).sum();
    let ab_total: f64 = d.abonos.iter().map(|m| m.monto).sum();
    let efectivo_ventas = ef.valor - devuelto(&d.devoluciones, "efectivo");

    // Hay tres formas de cerrar la caja:
    //  - Antes: se contaba TODO el cajón. Efectivo del día = contado − base − deudas saldadas en efectivo
    //    (los gastos ya salieron del cajón, así que el conteo ya los descuenta).
    //  - Con base fija: se saca el efectivo del día y se cuenta solo lo que se queda (160.000).
    //    Efectivo del día = ventas en efectivo − gastos del cajón + lo que sobró o faltó al contar.
    //  - Desde la 1.1: además se dice cuánto se SACÓ. Sacado + lo que quedó es todo el cajón, así que
    //    vuelve a servir la cuenta de "antes" (y los baños en efectivo ya vienen adentro).
    let de_turno = |t: &TurnoCaja| {
        let ventas = i.ventas_turno.get(t.id.as_str());
        let hasta = t.cerrado_en.as_deref().filter(|x| !x.is_empty()).unwrap_or("9999");
        DelTurno {
            ef: ventas.into_iter().flatten().flat_map(|v| &v.pagos).filter(|p| p.metodo == "efectivo").map(|p| p.monto).sum(),
            dev: i.dev_turno.get(t.id.as_str()).map_or(0.0, |l| devuelto(l, "efectivo")),
            ab: i.abonos.iter().filter(|m| metodo_de(m) == "efectivo" && *m.creado_en >= *t.abierto_en && *m.creado_en <= *hasta).map(|m| m.monto).sum(),
        }
    };
    let es_base_fija = |t: &TurnoCaja| match (t.efectivo_sacado, t.efectivo_esperado) {
        (None, Some(esperado)) => {
            let x = de_turno(t);
            let antes = t.monto_inicial + x.ef - x.dev;
            // Con el cierre de antes, lo esperado era base + efectivo del turno (con o sin las deudas saldadas)
            esperado != antes && esperado != antes + x.ab
        }
        _ => false,
    };
    let base_fija = contado.is_some() && turnos.iter().any(|t| es_base_fija(t));
    // Los baños en efectivo: con el conteo de todo el cajón ya venían adentro; con la base fija
    // (o con la caja aún abierta) hay que sumarlos aparte
    let banos_del_cierre: f64 = turnos.iter().map(|t| t.banos_efectivo.unwrap_or(0.0)).sum();
    let banos_ef = redondear(a.banos_efectivo.unwrap_or(0.0).max(banos_del_cierre)).min(banos_dichos).max(0.0);
    let suma_banos = if contado.is_none() || base_fija { banos_ef } else { 0.0 };
    let efectivo = suma_banos
        + match contado {
            None => efectivo_ventas,
            Some(_) if base_fija => {
                efectivo_ventas - total_gastos
                    + turnos
                        .iter()
                        .map(|t| {
                            let contado = t.efectivo_contado.unwrap_or(0.0);
                            if es_base_fija(t) {
                                contado - t.efectivo_esperado.unwrap_or(0.0)
                            } else if t.efectivo_sacado.is_some() {
                                t.diferencia.unwrap_or(0.0)
                            } else {
                                // Un cierre de antes el mismo día: solo cuenta lo que sobró o faltó en su conteo
                                let x = de_turno(t);
                                contado - (t.monto_inicial + x.ef - x.dev + x.ab)
                            }
                        })
                        .sum::<f64>()
            }
            Some(c) => c - base - ab_ef,
        };

    let tr_sistema = tr.valor - devuelto(&d.devoluciones, "transferencia");
    let transferencias = a.transferencias_manual.unwrap_or(tr_sistema);
    let datafono = a.datafono_manual.unwrap_or(da.valor);
    let deben = fi.valor - devuelto(&d.devoluciones, "descuento_fiado");
    let total = efectivo + transferencias + datafono + deben;

    // Ventas por departamento (categoría de cada producto)
    let mut deptos: Vec<Departamento> = Vec::new();
    for it in d.ventas.iter().flat_map(|v| &v.items) {
        let nombre = if it.producto_id.starts_with("comun-") {
            "Producto común"
        } else {
            match i.producto.get(it.producto_id.as_str()) {
                Some(&"comun") => "Producto común",
                Some(c) => i.categoria.get(c).filter(|n| !n.is_empty()).unwrap_or(&"Sin categoría"),
                None => "Sin categoría",
            }
        };
        sumar(&mut deptos, nombre, it.neto(), it.cantidad);
    }
    deptos.sort_by(|a, b| b.valor.total_cmp(&a.valor));

    Resultado {
        fecha: a.fecha.clone(),
        numero_ventas: d.ventas.len(),
        corte,
        total_banos,
        gastos_del_dia,
        proveedores_caja_menor_efectivo: menor,
        proveedores_otros: otros,
        total_gastos,
        restante,
        base,
        efectivo_contado: contado,
        efectivo_sacado: contado.filter(|_| turnos.iter().all(|t| t.efectivo_sacado.is_some())).map(|_| turnos.iter().filter_map(|t| t.efectivo_sacado).sum()),
        banos_del_cierre,
        caja_abierta,
        hay_turnos: !turnos.is_empty(),
        abonos: Abonos { valor: ab_total, efectivo: ab_ef, otros: ab_total - ab_ef, operaciones: d.abonos.len() },
        efectivo: Efectivo { valor: efectivo, operaciones: ef.operaciones, calculado: contado.is_some(), base_fija },
        efectivo_ventas,
        banos_efectivo: suma_banos,
        transferencias: Metodo { valor: transferencias, operaciones: tr.operaciones, sistema: Some(tr_sistema) },
        datafono: Metodo { valor: datafono, operaciones: da.operaciones, sistema: Some(da.valor) },
        deben: Metodo { valor: deben, operaciones: fi.operaciones, sistema: None },
        total,
        diferencia: contado.map(|_| total - restante),
        departamentos: deptos,
        domicilios: d.ventas.iter().map(|v| v.domicilio.unwrap_or(0.0)).sum(),
    }
}

fn sumar(l: &mut Vec<Departamento>, nombre: &str, valor: f64, unidades: f64) {
    match l.iter_mut().find(|d| d.nombre == nombre) {
        Some(d) => {
            d.valor += valor;
            d.unidades += unidades;
        }
        None => l.push(Departamento { nombre: nombre.into(), valor, unidades }),
    }
}

/// Precio + adicionales de los baños TERMINADOS (formato de Nuno-Baños)
pub fn banos_terminados(citas: &[Value]) -> Vec<Value> {
    let texto = |c: &Value, k: &str| c.get(k).and_then(Value::as_str).filter(|s| !s.is_empty()).map(String::from);
    let numero = |v: Option<&Value>| v.map(|v| f64::de(v.clone())).unwrap_or(0.0).max(0.0);
    citas
        .iter()
        .filter(|c| c["status"] == "done")
        .map(|c| {
            let base = numero(c.get("price"));
            let extras: f64 = c.get("extras").and_then(Value::as_array).into_iter().flatten().map(|x| numero(x.get("amount"))).sum();
            let cuando = texto(c, "scheduled_at").unwrap_or_default();
            let mut b = json!({
                "id": String::de(c["id"].clone()),
                "mascota": texto(c, "pet_name").unwrap_or("Mascota".into()),
                "tipo": texto(c, "bath_type").unwrap_or("Baño".into()),
                "hora": js::ms(&cuando).map(|m| js::local(m).format("%H:%M").to_string()).unwrap_or_default(),
                "fechaHora": cuando,
                "total": redondear(base + extras),
                "base": redondear(base),
            });
            if let Some(n) = texto(c, "client_name") {
                b["cliente"] = json!(n);
            }
            b
        })
        .collect()
}

// ---------------- Varios días juntos (dashboard y Excel) ----------------

/// Total de baños de un día: lo que diga Nuno-Baños; si no hay conexión, lo guardado en el cuadre
fn banos_del_dia(fecha: &str, en_vivo: Option<&HashMap<String, f64>>, c: Option<&Cuadre>) -> f64 {
    match (c, en_vivo) {
        (Some(c), _) if c.banos_origen == "manual" => c.total_banos,
        (_, Some(b)) => b.get(fecha).copied().unwrap_or(0.0),
        (Some(c), None) => c.total_banos,
        _ => 0.0,
    }
}
pub fn del_dia(fecha: &str, i: &Indice, cuadres: &[Cuadre], en_vivo: Option<&HashMap<String, f64>>) -> Resultado {
    let g = cuadres.iter().find(|c| c.fecha == fecha);
    calcular(
        i,
        &Ajustes {
            fecha: fecha.into(),
            total_banos: Some(banos_del_dia(fecha, en_vivo, g)),
            transferencias_manual: g.and_then(|c| c.transferencias),
            datafono_manual: g.and_then(|c| c.datafono),
            banos_efectivo: g.and_then(|c| c.banos_efectivo),
        },
    )
}
/// Solo los días que tuvieron algo (ventas, caja, baños, gastos o cuadre guardado)
pub fn historial(desde: &str, hasta: &str, i: &Indice, cuadres: &[Cuadre], en_vivo: Option<&HashMap<String, f64>>) -> Vec<Resultado> {
    (0..400)
        .map(|n| js::sumar_dias(desde, n))
        .take_while(|f| !f.is_empty() && f.as_str() <= hasta)
        .map(|f| del_dia(&f, i, cuadres, en_vivo))
        .filter(|r| {
            r.numero_ventas > 0
                || r.hay_turnos
                || r.total_banos > 0.0
                || r.total_gastos > 0.0
                || r.proveedores_otros > 0.0
                || r.abonos.valor > 0.0
                || cuadres.iter().any(|c| c.fecha == r.fecha)
        })
        .collect()
}
pub fn categorias_del_periodo(h: &[Resultado]) -> Vec<Departamento> {
    let mut l = Vec::new();
    h.iter().flat_map(|r| &r.departamentos).for_each(|d| sumar(&mut l, &d.nombre, d.valor, d.unidades));
    l.sort_by(|a, b| b.valor.total_cmp(&a.valor));
    l
}
