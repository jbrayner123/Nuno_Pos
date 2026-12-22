//! Los cálculos de la tienda. Cada uno usa los datos que ya están en memoria; las pruebas les pasan los suyos.
pub mod avisos;
pub mod banos;
pub mod cuadre;
pub mod libro;
pub mod plata;
pub mod recordatorios;

use crate::base::{e, R};
use crate::js;
use crate::tienda::Datos;
use crate::tipos::*;
use chrono::{DateTime, Local};
use serde::de::DeserializeOwned;
use serde_json::{json, Map, Value};
use std::borrow::Cow;
use std::collections::HashMap;

/// Lo que se pide: los datos vienen del pedido si trae los suyos; si no, de la tienda.
pub struct Pedido<'a> {
    pub a: &'a Value,
    pub d: &'a Datos,
}
impl<'a> Pedido<'a> {
    fn lista<T: DeserializeOwned + Clone>(&self, campo: &str, de: &'a [T]) -> R<Cow<'a, [T]>> {
        match self.a.get(campo) {
            Some(v) if v.is_array() => Ok(Cow::Owned(serde_json::from_value(v.clone()).map_err(|m| format!("{campo}: {m}"))?)),
            _ => Ok(Cow::Borrowed(de)),
        }
    }
    fn t(&self, campo: &str) -> &str {
        self.a.get(campo).and_then(Value::as_str).unwrap_or("")
    }
    fn n(&self, campo: &str) -> f64 {
        self.a.get(campo).and_then(Value::as_f64).unwrap_or(0.0)
    }
    fn si(&self, campo: &str) -> bool {
        self.a.get(campo) == Some(&Value::Bool(true))
    }
    fn leer<T: DeserializeOwned>(&self, campo: &str) -> R<T> {
        serde_json::from_value(self.a.get(campo).cloned().unwrap_or(Value::Null)).map_err(|m| format!("{campo}: {m}"))
    }
    fn objeto(&self, campo: &str) -> Map<String, Value> {
        self.a.get(campo).and_then(Value::as_object).cloned().unwrap_or_default()
    }
    fn cuando(&self, campo: &str) -> DateTime<Local> {
        js::ms(self.t(campo)).map(js::local).unwrap_or_else(Local::now)
    }
    fn turno(&self) -> R<Option<TurnoCaja>> {
        if self.a.get("turno").is_some() { self.leer("turno") } else { Ok(self.d.turno_abierto().cloned()) }
    }
}

macro_rules! fuentes {
    ($p:ident, $f:ident) => {
        let ventas = $p.lista("ventas", &$p.d.ventas)?;
        let devoluciones = $p.lista("devoluciones", &$p.d.devoluciones)?;
        let turnos = $p.lista("turnos", &$p.d.turnos)?;
        let fiado = $p.lista("movimientosFiado", &$p.d.fiado)?;
        let productos = $p.lista("productos", &$p.d.productos)?;
        let categorias = $p.lista("categorias", &$p.d.categorias)?;
        let gastos = $p.lista("gastos", &$p.d.gastos)?;
        let pagos = $p.lista("pagosProveedor", &$p.d.pagos_proveedor)?;
        let $f = cuadre::Fuentes {
            ventas: &ventas,
            devoluciones: &devoluciones,
            turnos: &turnos,
            fiado: &fiado,
            productos: &productos,
            categorias: &categorias,
            gastos: &gastos,
            pagos: &pagos,
        };
    };
}

fn salida<T: serde::Serialize>(v: T) -> R<Value> {
    serde_json::to_value(v).map_err(e)
}

/// Los números enteros van sin ".0" (y la suma de una lista vacía es 0, no "-0")
fn limpiar(v: &mut Value) {
    match v {
        Value::Number(n) => {
            if let Some(f) = n.as_f64().filter(|f| n.is_f64() && f.fract() == 0.0) {
                *v = js::valor_num(f + 0.0);
            }
        }
        Value::Array(l) => l.iter_mut().for_each(limpiar),
        Value::Object(m) => m.values_mut().for_each(limpiar),
        _ => {}
    }
}

pub fn calcular(nombre: &str, a: &Value, d: &Datos) -> R<Value> {
    let mut v = cual(nombre, a, d)?;
    limpiar(&mut v);
    Ok(v)
}

fn cual(nombre: &str, a: &Value, d: &Datos) -> R<Value> {
    let p = Pedido { a, d };
    let transferencias = |p: &Pedido| -> R<Vec<plata::Transferencia>> {
        let desde = if a.get("desde_revision").is_some() || a.get("ventas").is_some() { p.t("desde_revision").to_string() } else { d.texto("transferencias_desde").to_string() };
        Ok(plata::transferencias(&p.lista("ventas", &d.ventas)?, &p.lista("movimientosFiado", &d.fiado)?, &p.lista("revisiones", &d.revisiones)?, &desde))
    };
    match nombre {
        "cuadre" => {
            fuentes!(p, f);
            salida(cuadre::calcular(&cuadre::Indice::nuevo(&f), &serde_json::from_value(a.clone()).map_err(e)?))
        }
        "historial" | "cuadreDelDia" => {
            fuentes!(p, f);
            let i = cuadre::Indice::nuevo(&f);
            let cuadres = p.lista("cuadres", &d.cuadres)?;
            let banos: Option<HashMap<String, f64>> = p.leer("banosPorDia")?;
            if nombre == "cuadreDelDia" {
                return salida(cuadre::del_dia(p.t("fecha"), &i, &cuadres, banos.as_ref()));
            }
            let h = cuadre::historial(p.t("desde"), p.t("hasta"), &i, &cuadres, banos.as_ref());
            Ok(json!({ "categorias": cuadre::categorias_del_periodo(&h), "dias": h }))
        }
        "categoriasDelPeriodo" => salida(cuadre::categorias_del_periodo(&p.leer::<Vec<cuadre::Resultado>>("historial")?)),
        "agrupar" => salida(libro::agrupar(&p.leer::<Vec<cuadre::Departamento>>("lista")?, p.n("max") as usize)),
        "banosTerminados" => salida(cuadre::banos_terminados(&p.leer::<Vec<Value>>("citas")?)),
        "libro" => salida(libro::construir(&serde_json::from_value(a.clone()).map_err(e)?)),
        "xlsx" => {
            use base64::Engine;
            let l: libro::Libro = serde_json::from_value(a.clone()).map_err(e)?;
            Ok(json!(base64::engine::general_purpose::STANDARD.encode(crate::xlsx::crear(&l)?)))
        }
        "ganancia" => {
            let ventas = p.lista("ventas", &d.ventas)?;
            let turnos: Option<std::collections::HashSet<String>> = p.leer("turnos")?;
            let pendiente = match a.get("pendiente") {
                Some(v) if v.is_object() => p.leer("pendiente")?,
                Some(Value::Bool(true)) => plata::sin_confirmar_por_venta(&transferencias(&p)?),
                _ => HashMap::new(),
            };
            let (desde, hasta) = if turnos.is_some() { ("0000-01-01", "9999-12-31") } else { (p.t("desde"), p.t("hasta")) };
            salida(plata::ganancia(
                ventas.iter().filter(|v| turnos.as_ref().is_none_or(|t| t.contains(&v.turno_id))),
                &p.lista("productos", &d.productos)?,
                desde,
                hasta,
                &p.lista("devoluciones", &d.devoluciones)?,
                &pendiente,
            ))
        }
        "transferencias" => {
            let l = transferencias(&p)?;
            Ok(json!({ "resumen": plata::resumen_transferencias(&l), "porDia": plata::sin_confirmar_por_dia(&l), "porVenta": plata::sin_confirmar_por_venta(&l), "lista": l }))
        }
        "cuentasTransferencias" => {
            let l: Vec<plata::Transferencia> = p.leer("lista")?;
            Ok(json!({ "resumen": plata::resumen_transferencias(&l), "porDia": plata::sin_confirmar_por_dia(&l), "porVenta": plata::sin_confirmar_por_venta(&l) }))
        }
        "deudasSaldadas" => Ok(p.turno()?.map_or(Value::Null, |t| plata::deudas_saldadas(p.lista("movimientosFiado", &d.fiado).as_deref().unwrap_or(&[]), &t))),
        "cierre" => {
            let Some(t) = p.turno()? else { return Ok(Value::Null) };
            let base = a.get("base").and_then(Value::as_f64).unwrap_or_else(|| d.base_caja());
            let ahora = Some(p.t("ahora")).filter(|x| !x.is_empty()).map(String::from).unwrap_or_else(js::ahora_iso);
            let c = plata::cuenta_cierre(
                &t,
                base,
                p.n("banosEfectivo"),
                &ahora,
                &plata::ParaCierre {
                    ventas: &p.lista("ventas", &d.ventas)?,
                    devoluciones: &p.lista("devoluciones", &d.devoluciones)?,
                    fiado: &p.lista("movimientosFiado", &d.fiado)?,
                    gastos: &p.lista("gastos", &d.gastos)?,
                    pagos: &p.lista("pagosProveedor", &d.pagos_proveedor)?,
                },
            );
            Ok(json!({ "diferencia": plata::diferencia_cierre(&c, p.n("sacado"), p.n("quedo")), "cuenta": c }))
        }
        "diferenciaCierre" => Ok(json!(plata::diferencia_cierre(&p.leer("cuenta")?, p.n("sacado"), p.n("quedo")))),
        // Por qué no se puede anular cada venta de la caja de ahora
        "noAnular" => {
            if a.get("venta").is_some() || a.get("devoluciones").is_some() {
                return Ok(json!(plata::no_anular(p.leer::<Option<Venta>>("venta")?.as_ref(), &p.lista("devoluciones", &d.devoluciones)?, p.turno()?.as_ref())));
            }
            let con: std::collections::HashSet<&str> = d.devoluciones.iter().map(|x| x.venta_id.as_str()).collect();
            let turno = d.turno_abierto();
            Ok(d.ventas
                .iter()
                .filter_map(|v| {
                    let suyas: &[Devolucion] = if con.contains(v.id.as_str()) { &d.devoluciones } else { &[] };
                    plata::no_anular(Some(v), suyas, turno).map(|m| (v.id.clone(), json!(m)))
                })
                .collect::<Map<_, _>>()
                .into())
        }
        "devolver" => {
            let venta: Option<Venta> = if a.get("venta_id").is_some() { d.ventas.iter().find(|v| v.id == p.t("venta_id")).cloned() } else { p.leer("venta")? };
            let items: Vec<plata::ItemADevolver> = p.leer::<Option<_>>("items")?.unwrap_or_default();
            let dev = p.lista("devoluciones", &d.devoluciones)?;
            let saldo = a.get("saldoFiado").and_then(Value::as_f64).unwrap_or_else(|| venta.as_ref().and_then(|v| v.cliente_id.as_deref()).map_or(0.0, |c| plata::saldo_de(&d.fiado, c)));
            let devueltas: Map<String, Value> = venta.iter().flat_map(|v| v.items.iter().map(|i| (i.id.clone(), json!(plata::unidades_devueltas(&dev, &v.id, &i.id))))).collect();
            Ok(json!({
                "motivo": plata::no_devolver(venta.as_ref(), &dev, p.turno()?.as_ref(), &items, p.t("metodo"), saldo),
                "valor": venta.as_ref().map_or(0.0, |v| plata::valor_a_devolver(v, &items)),
                "devueltas": devueltas,
            }))
        }
        "saldos" => salida(plata::saldos(&p.lista("movimientosFiado", &d.fiado)?).into_iter().filter(|x| x.1 > 0.0).collect::<HashMap<_, _>>()),
        "deudaDe" => salida(plata::deuda_de(&p.lista("movimientosFiado", &d.fiado)?.iter().collect::<Vec<_>>())),
        "cambioDePrecio" => salida(plata::cambio_precio(p.leer::<Option<Producto>>("antes")?.as_ref(), &p.leer("despues")?, p.leer("datos")?)),
        "sobrantes" => salida(plata::precios_sobrantes(&p.lista("lista", &d.cambios_precio)?, p.t("producto"), p.leer::<Option<usize>>("guardar")?.unwrap_or(plata::CAMBIOS_POR_PRODUCTO))),
        "numeroVenta" => {
            let n: Vec<Value> = p.leer("ventas")?;
            Ok(json!(plata::numero_venta(p.t("fecha"), n.iter().filter_map(|v| v["numero"].as_str()))))
        }
        "pinCorrecto" => Ok(json!(plata::pin_correcto(a.get("guardado").and_then(Value::as_str), p.t("escrito")))),
        "pinesFijados" => salida(plata::pines_fijados(&p.lista("empleados", &d.empleados)?)),
        "quienEntra" => salida(plata::quien_entra(&p.lista("empleados", &d.empleados)?, p.t("usuario"), p.t("pin"))),
        "problemaCopias" => Ok(json!(plata::problema_copias(a.get("configuracion").and_then(Value::as_object).unwrap_or(&d.conf), p.cuando("hoy").timestamp_millis()))),
        // Un QR como dibujo SVG de lado×lado cuadritos (el del recibo)
        "qr" => Ok(qrcode::QrCode::with_error_correction_level(p.t("texto"), qrcode::EcLevel::L).map_or(Value::Null, |q| {
            let lado = q.width();
            let camino: String = q.to_colors().iter().enumerate().filter(|(_, c)| **c == qrcode::Color::Dark).map(|(i, _)| format!("M{} {}h1v1h-1z", i % lado, i / lado)).collect();
            json!({ "lado": lado, "camino": camino })
        })),
        "avisosPrendidos" => Ok(Value::Object(avisos::prendidos(a.get("avisos")))),
        "plata" => Ok(json!(js::plata(p.n("n")))),
        "barrita" => Ok(json!(avisos::barrita(p.n("stock"), p.n("minimo")))),
        // Compara el stock de antes con el de ahora: quedan solo los que cruzaron la raya
        "cambiosDeStock" => {
            let antes = p.objeto("antes");
            let (mut pocos, mut agotados) = (vec![], vec![]);
            for x in p.leer::<Vec<Value>>("ahora")? {
                let n = |k: &str| x[k].as_f64().unwrap_or(0.0);
                let Some(a) = antes.get(x["id"].as_str().unwrap_or("")).and_then(Value::as_f64).filter(|_| x["activo"] == true) else { continue };
                match avisos::cruce_stock(a, n("stock_actual"), n("stock_minimo")) {
                    Some(avisos::Cruce::Pocos) => pocos.push(x),
                    Some(avisos::Cruce::Agotado) => agotados.push(x),
                    None => {}
                }
            }
            Ok(json!({ "pocos": pocos, "agotados": agotados }))
        }
        "ayudaBot" => Ok(json!(recordatorios::AYUDA_BOT)),
        "textoStock" => Ok(json!(avisos::texto_stock(&p.leer::<Vec<_>>("pocos")?, &p.leer::<Vec<_>>("agotados")?, &p.objeto("prendidos"), a.get("cuando").and_then(Value::as_str)))),
        "textoCierre" => Ok(json!(avisos::texto_cierre(&serde_json::from_value(a.clone()).map_err(e)?))),
        "celularLegible" => Ok(json!(avisos::celular_legible(p.t("telefono")))),
        "enlaceWhatsApp" => Ok(json!(avisos::enlace_whatsapp(p.t("telefono"), p.t("nombre")))),
        "enlaceCobro" => Ok(json!(avisos::enlace_cobro(p.t("telefono"), p.t("nombre"), p.n("debe")))),
        "inactivos" => salida(avisos::inactivos(
            &p.lista("clientes", &d.clientes)?,
            &p.lista("mascotas", &d.mascotas)?,
            &p.lista("ventas", &d.ventas)?,
            &p.leer::<Vec<Value>>("citas")?,
            p.t("hoy"),
            &p.objeto("avisados"),
            p.leer("dias")?,
        )),
        "mensajesInactivos" => salida(avisos::mensajes_inactivos(&p.leer::<Vec<_>>("lista")?)),
        "fiadosVencidos" => {
            let hoy = Some(p.t("hoy")).filter(|x| !x.is_empty()).map(String::from).unwrap_or_else(|| js::dia_colombia(&js::ahora_iso()));
            salida(avisos::fiados_vencidos(&p.lista("clientes", &d.clientes)?, &p.lista("movimientos", &d.fiado)?, &hoy, &p.objeto("avisados"), p.leer("dias")?, p.si("todos")))
        }
        "mensajesFiados" => salida(avisos::mensajes_fiados(&p.leer::<Vec<_>>("lista")?)),
        "entender" => Ok(recordatorios::entender(p.t("texto"), p.cuando("ahora")).map_or(Value::Null, |(c, q)| json!({ "cuando": js::iso(c.timestamp_millis()), "que": q }))),
        "textoCuando" => Ok(json!(recordatorios::texto_cuando(p.cuando("cuando"), p.cuando("ahora")))),
        "accionBot" => Ok(recordatorios::accion_bot(p.t("mensaje"), p.cuando("ahora"), &p.leer::<Vec<Value>>("pendientes")?, p.si("escuchado"))),
        "alSonar" => Ok(json!(recordatorios::al_sonar(p.t("texto"), p.cuando("cuando"), p.cuando("ahora")))),
        "fusionar" => {
            let mut n = 0;
            let mut id = |x: &str| {
                n += 1;
                if a.get("contar").is_some() { format!("{x}-{n}") } else { js::nuevo_id(x) }
            };
            let (c, m) = banos::fusionar(&p.lista("clientes", &d.clientes)?, &p.lista("mascotas", &d.mascotas)?, &p.leer::<Vec<_>>("lista")?, &mut id, p.t("ahora"));
            Ok(json!({ "clientes": c, "mascotas": m }))
        }
        _ => Err(format!("No existe el cálculo {nombre}")),
    }
}
