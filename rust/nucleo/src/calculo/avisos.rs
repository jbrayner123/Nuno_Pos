//! Textos de los avisos que la caja manda por Telegram, y a quién hay que recordar.
use super::plata::deuda_de;
use crate::js::{self, esc, plata};
use crate::tipos::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};

const LINEA: &str = "━━━━━━━━━━━━━━━━";
const POR_MENSAJE: usize = 8;

pub fn prendidos(c: Option<&Value>) -> Map<String, Value> {
    let mut m = json!({ "stock_bajo": true, "agotado": true, "cierre": true, "clientes_inactivos": true, "fiados_sin_pagar": true }).as_object().cloned().unwrap();
    if let Some(Value::Object(c)) = c {
        m.extend(c.clone());
    }
    m
}
pub fn prendido(conf: &Map<String, Value>, cual: &str) -> bool {
    prendidos(conf.get("telegram_avisos")).get(cual) == Some(&Value::Bool(true))
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct ProductoAviso {
    pub id: String,
    pub nombre: String,
    pub stock_actual: f64,
    pub stock_minimo: f64,
    pub activo: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub categoria: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub precio: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proveedor: Option<String>,
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Cruce {
    Pocos,
    Agotado,
}
/// Solo avisa cuando el producto CRUZA la raya: así avisa una vez, no en cada venta
pub fn cruce_stock(antes: f64, ahora: f64, minimo: f64) -> Option<Cruce> {
    if ahora >= antes {
        None
    } else if ahora <= 0.0 && antes > 0.0 {
        Some(Cruce::Agotado)
    } else if ahora > 0.0 && ahora <= minimo && antes > minimo {
        Some(Cruce::Pocos)
    } else {
        None
    }
}

/// ▰▰▱▱▱: qué tan lleno está respecto al mínimo
pub fn barrita(stock: f64, minimo: f64) -> String {
    let n = if minimo > 0.0 { js::redondear(stock / minimo * 5.0).clamp(1.0, 5.0) as usize } else { 1 };
    "▰".repeat(n) + &"▱".repeat(5 - n)
}
fn hora(iso: &str) -> String {
    js::ms(iso).map(|m| js::hora12(&js::bogota(m))).unwrap_or_default()
}
fn dia(iso: &str) -> String {
    js::ms(iso).map(|m| js::mayuscula(&js::dia_largo(&js::bogota(m)))).unwrap_or_default()
}
fn dia_corto(d: &str) -> String {
    js::dia_naive(d).map(|d| js::dia_mes(&d)).unwrap_or_default()
}

pub fn texto_stock(pocos: &[ProductoAviso], agotados: &[ProductoAviso], prendidos: &Map<String, Value>, cuando: Option<&str>) -> Option<String> {
    let si = |k: &str| prendidos.get(k) == Some(&Value::Bool(true));
    let agotados = if si("agotado") { agotados } else { &[] };
    let pocos = if si("stock_bajo") { pocos } else { &[] };
    let titulo = match (agotados.is_empty(), pocos.is_empty()) {
        (true, true) => return None,
        (false, false) => "HAY QUE REPONER",
        (false, true) => "PRODUCTO AGOTADO",
        (true, false) => "QUEDAN POCAS UNIDADES",
    };
    let detalle = |p: &ProductoAviso| {
        let d: Vec<String> = [
            p.categoria.as_deref().filter(|c| !c.is_empty()).map(esc),
            p.precio.filter(|x| *x != 0.0).map(plata),
            p.proveedor.as_deref().filter(|c| !c.is_empty()).map(|x| format!("🚚 {}", esc(x))),
        ]
        .into_iter()
        .flatten()
        .collect();
        if d.is_empty() { String::new() } else { format!("\n   {}", d.join(" · ")) }
    };
    let mut b = vec![format!("📦 <b>{titulo}</b>{}\n{LINEA}", cuando.map(|c| format!("\n<i>{} · {}</i>", dia(c), hora(c))).unwrap_or_default())];
    if !agotados.is_empty() {
        let l: Vec<String> = agotados.iter().map(|p| format!("▸ <b>{}</b>\n   Quedan <b>0</b> · mínimo {}{}", esc(&p.nombre), js::num(p.stock_minimo), detalle(p))).collect();
        let t = if l.len() > 1 { format!("agotaron ({})", l.len()) } else { "agotó".into() };
        b.push(format!("🔴 <b>Se {t}</b>\n<blockquote>{}</blockquote>", l.join("\n\n")));
    }
    if !pocos.is_empty() {
        let l: Vec<String> = pocos
            .iter()
            .map(|p| format!("▸ <b>{}</b>\n   {}  quedan <b>{}</b> · mínimo {}{}", esc(&p.nombre), barrita(p.stock_actual, p.stock_minimo), js::num(p.stock_actual), js::num(p.stock_minimo), detalle(p)))
            .collect();
        let t = if l.len() > 1 { format!(" ({})", l.len()) } else { String::new() };
        b.push(format!("🟡 <b>Quedan pocos{t}</b>\n<blockquote>{}</blockquote>", l.join("\n\n")));
    }
    b.push(format!("{LINEA}\n👉 <i>Pídelos al proveedor o revisa Inventario.</i>"));
    Some(b.join("\n\n"))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Metodos {
    pub efectivo: f64,
    pub transferencia: f64,
    pub datafono: f64,
    pub fiado: f64,
}
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Cuantas {
    pub cuantas: f64,
    pub total: f64,
}
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Vendido {
    pub nombre: String,
    pub cantidad: f64,
}
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct DatosCierre {
    pub empleado: String,
    pub abierto_en: String,
    pub cerrado_en: String,
    pub ventas: f64,
    #[serde(rename = "porMetodo")]
    pub por_metodo: Metodos,
    #[serde(rename = "deudasSaldadas")]
    pub deudas_saldadas: f64,
    pub devoluciones: f64,
    pub base: f64,
    pub esperado: f64,
    pub contado: f64,
    pub diferencia: f64,
    #[serde(rename = "porSacar")]
    pub por_sacar: Option<f64>,
    pub sacado: Option<f64>,
    #[serde(rename = "transferenciasPorRevisar")]
    pub por_revisar: Option<Cuantas>,
    #[serde(rename = "masVendidos")]
    pub mas_vendidos: Vec<Vendido>,
    pub nota: Option<String>,
}

fn duracion(desde: &str, hasta: &str) -> String {
    let min = match (js::ms(desde), js::ms(hasta)) {
        (Some(a), Some(b)) => js::redondear((b - a) as f64 / 60000.0).max(0.0) as i64,
        _ => 0,
    };
    match (min / 60, min % 60) {
        (0, m) => format!("{m} min"),
        (h, 0) => format!("{h} h"),
        (h, m) => format!("{h} h {m} min"),
    }
}

pub fn texto_cierre(d: &DatosCierre) -> String {
    let m = &d.por_metodo;
    let total = m.efectivo + m.transferencia + m.datafono + m.fiado;
    let mut b = vec![format!(
        "🧾 <b>CIERRE DE CAJA</b>\n<i>{} · {} abierta</i>\n👤 {}  ·  🕗 {} → {}\n{LINEA}",
        dia(&d.cerrado_en),
        duracion(&d.abierto_en, &d.cerrado_en),
        esc(&d.empleado),
        hora(&d.abierto_en),
        hora(&d.cerrado_en)
    )];
    let pagos: Vec<String> = [("💵 Efectivo", m.efectivo), ("📲 Transferencia", m.transferencia), ("💳 Datáfono", m.datafono), ("📝 Fiado", m.fiado)]
        .iter()
        .filter(|x| x.1 != 0.0)
        .map(|(n, v)| format!("{n}: <b>{}</b> <i>({}%)</i>", plata(*v), js::num(js::redondear(v / total.max(1.0) * 100.0))))
        .collect();
    b.push(format!(
        "💰 <b>VENDIERON {}</b>\n{} venta{}{}{}",
        plata(total),
        js::num(d.ventas),
        if d.ventas == 1.0 { "" } else { "s" },
        if d.ventas != 0.0 { format!(" · promedio {}", plata(total / d.ventas)) } else { String::new() },
        if pagos.is_empty() { String::new() } else { format!("\n<blockquote>{}</blockquote>", pagos.join("\n")) }
    ));
    if !d.mas_vendidos.is_empty() {
        let l: Vec<String> = ["🥇", "🥈", "🥉"].iter().zip(&d.mas_vendidos).map(|(e, p)| format!("{e} {} <i>× {}</i>", esc(&p.nombre), js::num(p.cantidad))).collect();
        b.push(format!("🏆 <b>Lo más vendido</b>\n{}", l.join("\n")));
    }
    let mut extras = Vec::new();
    if d.deudas_saldadas != 0.0 {
        extras.push(format!("🤝 Deudas saldadas: <b>{}</b>", plata(d.deudas_saldadas)));
    }
    if d.devoluciones != 0.0 {
        extras.push(format!("↩️ Devoluciones: <b>{}</b>", plata(d.devoluciones)));
    }
    if !extras.is_empty() {
        b.push(extras.join("\n"));
    }
    let resultado = if d.diferencia == 0.0 {
        "✅ <b>¡Cuadró exacto!</b>".to_string()
    } else if d.diferencia > 0.0 {
        format!("🟡 <b>Sobró {}</b>", plata(d.diferencia))
    } else {
        format!("🔴 <b>Faltó {}</b>", plata(-d.diferencia))
    };
    b.push(match d.sacado {
        Some(s) => format!(
            "🗄 <b>CAJÓN</b>\n<blockquote>Había que sacar: {}\nSacaron: <b>{}</b>\nQuedó en el cajón: <b>{}</b> <i>(base {})</i></blockquote>\n{resultado}",
            plata(d.por_sacar.unwrap_or(0.0)),
            plata(s),
            plata(d.contado),
            plata(d.esperado)
        ),
        None => format!("🗄 <b>CAJÓN</b>\n<blockquote>Base: {}\nDebía haber: <b>{}</b>\nContaron: <b>{}</b></blockquote>\n{resultado}", plata(d.base), plata(d.esperado), plata(d.contado)),
    });
    if let Some(t) = d.por_revisar.as_ref().filter(|t| t.cuantas > 0.0) {
        b.push(format!("⏳ <b>{} transferencia{} sin confirmar</b> · {}\n<i>Revísalas en Transferencias.</i>", js::num(t.cuantas), if t.cuantas > 1.0 { "s" } else { "" }, plata(t.total)));
    }
    if let Some(n) = d.nota.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
        b.push(format!("📝 <b>Nota</b>\n<blockquote>{}</blockquote>", esc(&js::cortar(n, 300))));
    }
    b.push(format!("{LINEA}\n🐾 <i>NUNO Pet Shop</i>"));
    b.join("\n\n")
}

// ---------------- A quién recordar ----------------

/// Celular para leer: 300 123 4567
pub fn celular_legible(t: &str) -> String {
    let n = js::diez_digitos(t);
    if n.len() == 10 { format!("{} {} {}", &n[..3], &n[3..6], &n[6..]) } else { t.into() }
}
fn wa(telefono: &str, texto: &str) -> String {
    format!("https://wa.me/57{}?text={}", js::diez_digitos(telefono), js::para_url(texto))
}
/// Enlaces de WhatsApp con el mensaje ya escrito. Se mandan a mano: nada sale solo.
pub fn enlace_whatsapp(telefono: &str, nombre: &str) -> String {
    wa(telefono, &format!("¡Hola {}! 🐾 Te saludamos de NUNO Pet Shop. Hace rato no sabemos de ti y de tu peludito, ¿necesitas algo? Con gusto te ayudamos.", js::primer_nombre(nombre)))
}
pub fn enlace_cobro(telefono: &str, nombre: &str, debe: f64) -> String {
    wa(telefono, &format!("¡Hola {}! 🐾 Te saludamos de NUNO Pet Shop. Te recordamos con cariño que tienes un saldo pendiente de {}. Cuando puedas, nos avisas. ¡Gracias!", js::primer_nombre(nombre), plata(debe)))
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
pub struct Inactivo {
    pub id: String,
    pub nombre: String,
    pub telefono: String,
    pub ultima: String,
    pub dias: i64,
    pub visitas: usize,
    #[serde(rename = "ultimoQue")]
    pub que: String,
}

pub const DIAS_SIN_VENIR: i64 = 40;
/// Si ya pasó mucho más, se da por perdido: no se avisa (evita una avalancha la primera vez)
pub const DIAS_MAXIMO: i64 = 120;

/// Habituales (2 visitas o más) que llevan 40 días o más sin comprar ni bañar a su mascota.
/// No incluye a quien tiene una cita por venir, a quien ya se avisó por esta ausencia, ni a quien no tiene celular.
/// Las citas de Nuno-Baños vienen con `origen: "banos"` y `remoto.telefono`.
pub fn inactivos(clientes: &[Cliente], mascotas: &[Mascota], ventas: &[Venta], citas: &[Value], hoy: &str, avisados: &Map<String, Value>, limite: Option<i64>) -> Vec<Inactivo> {
    let limite = limite.unwrap_or(DIAS_SIN_VENIR);
    let (mut por_banos, mut por_tel, mut dueno) = (HashMap::new(), HashMap::new(), HashMap::new());
    for c in clientes {
        if let Some(b) = c.banos_id.as_deref().filter(|b| !b.is_empty()) {
            por_banos.insert(b, c.id.as_str());
        }
        let t = js::diez_digitos(&c.telefono);
        if t.len() == 10 {
            por_tel.insert(t, c.id.as_str());
        }
    }
    for m in mascotas {
        dueno.insert(m.id.as_str(), m.cliente_id.as_str());
        if let Some(b) = m.banos_id.as_deref().filter(|b| !b.is_empty()) {
            dueno.insert(b, &m.cliente_id);
        }
    }
    let mut visitas: HashMap<&str, BTreeMap<String, &'static str>> = HashMap::new();
    let mut anotar = |id: &'_ str, dia: String, que: &'static str| {
        if id.is_empty() || dia.is_empty() || dia.as_str() > hoy {
            return;
        }
        let Some(c) = clientes.iter().find(|c| c.id == id) else { return };
        let m = visitas.entry(&c.id).or_default();
        if que == "baño" || !m.contains_key(&dia) {
            m.insert(dia, que);
        }
    };
    for v in ventas.iter().filter(|v| v.estado == "completada") {
        anotar(v.cliente_id.as_deref().unwrap_or(""), js::dia_colombia(&v.fecha_hora), if v.domicilio.unwrap_or(0.0) != 0.0 { "domicilio" } else { "compra" });
    }
    let mut con_cita: HashSet<&str> = HashSet::new();
    for c in citas {
        let t = |k: &str| c.get(k).and_then(Value::as_str).unwrap_or("");
        let id = if t("origen") == "banos" {
            let tel = js::diez_digitos(c.pointer("/remoto/telefono").and_then(Value::as_str).unwrap_or(""));
            por_banos.get(t("cliente_id")).or_else(|| dueno.get(t("mascota_id"))).or_else(|| por_tel.get(&tel)).copied()
        } else {
            Some(t("cliente_id")).filter(|x| !x.is_empty()).or_else(|| dueno.get(t("mascota_id")).copied())
        };
        let Some(id) = id else { continue };
        match t("estado") {
            "completada" => anotar(id, t("fecha").into(), "baño"),
            "programada" | "en_curso" if t("fecha") >= hoy => {
                con_cita.insert(id);
            }
            _ => {}
        }
    }
    let mut out: Vec<Inactivo> = clientes
        .iter()
        .filter(|c| c.activo && !con_cita.contains(c.id.as_str()))
        .filter_map(|c| {
            let dias = visitas.get(c.id.as_str()).filter(|d| d.len() >= 2)?;
            let (ultima, que) = dias.last_key_value()?;
            let sin = js::dias_entre(ultima, hoy);
            let tel = js::diez_digitos(&c.telefono);
            let avisado = avisados.get(&c.id).and_then(Value::as_str) == Some(ultima);
            (sin >= limite && sin <= DIAS_MAXIMO.max(limite) && !avisado && tel.len() == 10).then(|| Inactivo {
                id: c.id.clone(),
                nombre: c.nombre_completo.trim().into(),
                telefono: tel,
                ultima: ultima.clone(),
                dias: sin,
                visitas: dias.len(),
                que: que.to_string(),
            })
        })
        .collect();
    out.sort_by(|a, b| b.visitas.cmp(&a.visitas).then(a.dias.cmp(&b.dias)));
    out
}

#[derive(Serialize)]
pub struct Mensaje {
    pub texto: String,
    pub botones: Vec<Value>,
}

pub fn mensajes_inactivos(l: &[Inactivo]) -> Vec<Mensaje> {
    let titulo = if l.len() == 1 { "CLIENTE PARA RECORDAR".to_string() } else { format!("CLIENTES PARA RECORDAR ({})", l.len()) };
    l.chunks(POR_MENSAJE)
        .map(|g| {
            let filas: Vec<String> = g
                .iter()
                .map(|c| {
                    let que = match c.que.as_str() {
                        "compra" => "🛍 compra",
                        "domicilio" => "🛵 domicilio",
                        _ => "🛁 baño",
                    };
                    format!("▸ <b>{}</b>\n   📱 {}\n   ⏳ <b>{} días</b> sin venir · último {que} el {}\n   ⭐ {} visitas", esc(&c.nombre), celular_legible(&c.telefono), c.dias, dia_corto(&c.ultima), c.visitas)
                })
                .collect();
            Mensaje {
                texto: format!(
                    "💌 <b>{titulo}</b>\n<i>Habituales que llevan {DIAS_SIN_VENIR} días o más sin pedir domicilio ni baño</i>\n{LINEA}\n\n{}\n\n{LINEA}\n👉 <i>Toca su botón para escribirle por WhatsApp.</i>",
                    filas.join("\n\n")
                ),
                botones: g.iter().map(|c| json!({ "texto": format!("💬 WhatsApp a {}", js::primer_nombre(&c.nombre)), "url": enlace_whatsapp(&c.telefono, &c.nombre) })).collect(),
            }
        })
        .collect()
}

pub const DIAS_SIN_PAGAR: i64 = 15;
const REPETIR_CADA: i64 = 15;

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default, rename_all = "camelCase")]
pub struct Vencido {
    pub id: String,
    pub nombre: String,
    pub telefono: String,
    pub debe: f64,
    pub desde: String,
    pub dias: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ultimo_abono: Option<String>,
}

/// Quienes tienen un fiado de 15 días o más sin pagar. Si ya se avisó, se repite 15 días después.
pub fn fiados_vencidos(clientes: &[Cliente], movs: &[MovimientoFiado], hoy: &str, avisados: &Map<String, Value>, limite: Option<i64>, todos: bool) -> Vec<Vencido> {
    let mut por: HashMap<&str, Vec<&MovimientoFiado>> = HashMap::new();
    movs.iter().for_each(|m| por.entry(&m.cliente_id).or_default().push(m));
    let mut out: Vec<Vencido> = clientes
        .iter()
        .filter_map(|c| {
            let d = deuda_de(por.get(c.id.as_str())?);
            let desde = d.desde.filter(|x| !x.is_empty())?;
            let dias = js::dias_entre(&desde, hoy);
            let hace_poco = avisados.get(&c.id).and_then(Value::as_str).is_some_and(|a| !a.is_empty() && js::dias_entre(a, hoy) < REPETIR_CADA);
            (d.debe > 0.0 && dias >= limite.unwrap_or(DIAS_SIN_PAGAR) && (todos || !hace_poco)).then(|| Vencido {
                id: c.id.clone(),
                nombre: c.nombre_completo.trim().into(),
                telefono: js::diez_digitos(&c.telefono),
                debe: d.debe,
                desde,
                dias,
                ultimo_abono: d.ultimo_abono,
            })
        })
        .collect();
    out.sort_by(|a, b| b.dias.cmp(&a.dias).then(b.debe.total_cmp(&a.debe)));
    out
}

pub fn mensajes_fiados(l: &[Vencido]) -> Vec<Mensaje> {
    let total: f64 = l.iter().map(|c| c.debe).sum();
    let titulo = if l.len() == 1 { "FIADO SIN PAGAR".to_string() } else { format!("FIADOS SIN PAGAR ({})", l.len()) };
    l.chunks(POR_MENSAJE)
        .map(|g| {
            let filas: Vec<String> = g
                .iter()
                .map(|c| {
                    let mut f = vec![format!("▸ <b>{}</b> · debe <b>{}</b>", esc(&c.nombre), plata(c.debe))];
                    if c.telefono.len() == 10 {
                        f.push(format!("   📱 {}", celular_legible(&c.telefono)));
                    }
                    f.push(format!("   ⏳ <b>{} días</b> · fiado desde el {}", c.dias, dia_corto(&c.desde)));
                    f.push(match &c.ultimo_abono {
                        Some(u) => format!("   💵 Último abono el {}", dia_corto(u)),
                        None => "   💵 No ha abonado nada".into(),
                    });
                    f.join("\n")
                })
                .collect();
            Mensaje {
                texto: format!(
                    "💸 <b>{titulo}</b>\n<i>Llevan {DIAS_SIN_PAGAR} días o más sin pagar · en total {}</i>\n{LINEA}\n\n{}\n\n{LINEA}\n👉 <i>Toca su botón para escribirle por WhatsApp.</i>",
                    plata(total),
                    filas.join("\n\n")
                ),
                botones: g
                    .iter()
                    .filter(|c| c.telefono.len() == 10)
                    .map(|c| json!({ "texto": format!("💬 WhatsApp a {}", js::primer_nombre(&c.nombre)), "url": enlace_cobro(&c.telefono, &c.nombre, c.debe) }))
                    .collect(),
            }
        })
        .collect()
}
