//! Arma el Excel de cuadres: hojas, fórmulas y gráficas. El archivo lo escribe xlsx.rs.
use super::cuadre::{Departamento, Resultado};
use crate::js;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Celda {
    pub v: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub f: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub s: Option<String>,
}
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Serie {
    pub nombre: String,
    pub valores: String,
    pub color: String,
}
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Grafica {
    pub tipo: String,
    pub titulo: String,
    pub desde: String,
    pub hasta: String,
    pub categorias: String,
    pub series: Vec<Serie>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub colores: Vec<String>,
    pub apilada: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub formato: Option<String>,
}
type Filas = Vec<Vec<Option<Celda>>>;
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Hoja {
    pub nombre: String,
    pub columnas: Vec<f64>,
    pub filas: Filas,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub combinadas: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub congelar: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub graficas: Vec<Grafica>,
}
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Libro {
    pub nombre_archivo: String,
    pub hoja_activa: usize,
    pub hojas: Vec<Hoja>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Fila {
    pub fecha: String,
    pub tipo: String,
    pub detalle: String,
    pub proveedor: String,
    pub cliente: String,
    pub mascota: String,
    pub hora: String,
    pub caja: String,
    pub metodo: String,
    pub valor: f64,
    pub total: f64,
}
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Detalle {
    pub gastos: Vec<Fila>,
    pub proveedores: Vec<Fila>,
    pub abonos: Vec<Fila>,
    pub banos: Vec<Fila>,
    pub conteo_apertura: Option<Map<String, Value>>,
    pub apertura_billetes: Option<f64>,
    pub apertura_monedas: Option<f64>,
    pub conteo_cierre: Option<Map<String, Value>>,
    pub banos_origen: String,
}
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Entrada {
    pub negocio: String,
    pub dia: Resultado,
    pub detalle: Detalle,
    pub periodo_texto: String,
    pub historial: Vec<Resultado>,
    pub categorias_periodo: Vec<Departamento>,
    pub movimientos_periodo: Vec<Fila>,
}

pub const COLORES: [&str; 8] = ["#0c8f86", "#f47230", "#257de0", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
pub const DENOMINACIONES: [i64; 11] = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];

fn n(v: f64) -> Value {
    js::valor_num(v)
}
fn t(v: &str, s: &str) -> Option<Celda> {
    Some(Celda { v: v.into(), f: None, s: Some(s.into()) })
}
fn x(v: &str) -> Option<Celda> {
    t(v, "texto")
}
fn p(v: f64, s: &str) -> Option<Celda> {
    Some(Celda { v: n(v), f: None, s: Some(s.into()) })
}
fn f(formula: String, v: f64, s: &str) -> Option<Celda> {
    Some(Celda { v: n(v), f: Some(formula), s: Some(s.into()) })
}
fn encabezado(l: &[&str]) -> Vec<Option<Celda>> {
    l.iter().map(|c| t(c, "encabezado")).collect()
}
fn metodo(m: &str) -> &str {
    match m {
        "efectivo" => "Efectivo",
        "transferencia" => "Transferencia",
        "datafono" => "Datáfono",
        "credito" => "Crédito",
        m => m,
    }
}

struct Escribir(Filas);
impl Escribir {
    /// Agrega una fila y devuelve su número (desde 1)
    fn fila<const N: usize>(&mut self, c: [Option<Celda>; N]) -> usize {
        self.0.push(c.into());
        self.0.len()
    }
    fn titulo(&mut self, texto: &str) {
        self.fila([t(texto, "subtitulo")]);
    }
    fn vacia(&mut self) {
        self.0.push(Vec::new());
    }
    /// La lista, o una sola fila cuando no hay nada. Devuelve la primera y la última.
    fn lista<'a, T: 'a, const N: usize>(&mut self, l: &'a [T], cada: impl Fn(&'a T) -> [Option<Celda>; N], nada: [Option<Celda>; N]) -> (usize, usize) {
        let ini = self.0.len() + 1;
        self.0.extend(l.iter().map(|i| cada(i).into()));
        if l.is_empty() {
            self.fila(nada);
        }
        (ini, self.0.len())
    }
}

fn hoja_cuadre(e: &Entrada) -> Hoja {
    let (r, d) = (&e.dia, &e.detalle);
    let mut w = Escribir(Vec::new());
    let fecha = js::dia_naive(&r.fecha).map(|x| format!("{} de {}", js::dia_largo(&x), chrono::Datelike::year(&x))).unwrap_or_default();
    w.fila([t(&format!("Cuadre de caja — {}", e.negocio), "titulo")]);
    w.fila([t(&fecha, "nota")]);
    w.vacia();

    w.titulo("Gastos");
    w.0.push(encabezado(&["Detalle", "Valor"]));
    let (a, b) = w.lista(&d.gastos, |g| [x(&g.detalle), p(g.valor, "pesos")], [x("Sin gastos"), p(0.0, "pesos")]);
    let total_gastos = w.fila([t("Total al día", "etiquetaRosada"), f(format!("SUM(B{a}:B{b})"), r.gastos_del_dia, "rosado")]);
    w.vacia();

    w.titulo("Pagos a proveedores");
    w.0.push(encabezado(&["Proveedor", "Caja menor o mayor", "Efectivo, crédito, transferencia", "Valor menor", "Valor mayor"]));
    let de = |x: &Fila, c: &str| if x.caja == c { x.valor } else { 0.0 };
    let (a, b) = w.lista(
        &d.proveedores,
        |y| [x(&y.proveedor), x(if y.caja == "menor" { "Menor" } else { "Mayor" }), x(metodo(&y.metodo)), p(de(y, "menor"), "pesos"), p(de(y, "mayor"), "pesos")],
        [x("Sin pagos"), x(""), x(""), p(0.0, "pesos"), p(0.0, "pesos")],
    );
    let suma = |c: &str| d.proveedores.iter().map(|y| de(y, c)).sum::<f64>();
    w.fila([x(""), x(""), t("Total", "etiqueta"), f(format!("SUM(D{a}:D{b})"), suma("menor"), "pesosNegrita"), f(format!("SUM(E{a}:E{b})"), suma("mayor"), "pesosNegrita")]);
    let sale = w.fila([
        t("Sale del cajón (caja menor en efectivo)", "etiquetaAmarilla"),
        x(""),
        x(""),
        f(format!("SUMIFS(D{a}:D{b},B{a}:B{b},\"Menor\",C{a}:C{b},\"Efectivo\")"), r.proveedores_caja_menor_efectivo, "amarillo"),
    ]);
    w.fila([t("La caja mayor, lo pagado a crédito o por transferencia solo se anota: no sale del cajón.", "nota")]);
    w.vacia();

    w.titulo("Cuadre");
    let corte = w.fila([t("Total del corte de caja", "etiqueta"), p(r.corte, "pesos")]);
    let banos = w.fila([t(&format!("Total baños{}", if d.banos_origen == "nuno-banos" { " (Nuno-Baños)" } else { " (escrito a mano)" }), "etiqueta"), p(r.total_banos, "pesos")]);
    let gastos = w.fila([t("Total de gastos", "etiqueta"), f(format!("B{total_gastos}+D{sale}"), r.total_gastos, "pesos")]);
    let restante = w.fila([t("Restante o entrada", "etiquetaAmarilla"), f(format!("B{corte}+B{banos}-B{gastos}"), r.restante, "amarillo")]);
    w.vacia();

    w.titulo("Efectivo del cajón");
    let contado = w.fila([x(if r.efectivo_sacado.is_some() { "Efectivo que se sacó + lo que quedó" } else { "Efectivo contado al cerrar" }), r.efectivo_contado.map_or_else(|| x("Caja abierta"), |c| p(c, "pesos"))]);
    let base = w.fila([x("Menos: base de la caja"), p(r.base, "pesos")]);
    let abonos = w.fila([x("Menos: abonos de deudas viejas en efectivo"), p(r.abonos.efectivo, "pesos")]);
    w.vacia();

    w.titulo("Totales");
    w.0.push(encabezado(&["Medio", "Valor", "#"]));
    let cuantas = |c: usize| p(c as f64, "numero");
    // Con la base fija de antes no se contaba todo el cajón: esa resta no da el efectivo del día, va el valor
    let valor = if r.efectivo.calculado && !r.efectivo.base_fija { f(format!("B{contado}-B{base}-B{abonos}"), r.efectivo.valor, "pesos") } else { p(r.efectivo.valor, "pesos") };
    let ef = w.fila([x("Efectivo"), valor, cuantas(r.efectivo.operaciones)]);
    w.fila([x("Transferencias"), p(r.transferencias.valor, "pesos"), cuantas(r.transferencias.operaciones)]);
    w.fila([x("Datáfono"), p(r.datafono.valor, "pesos"), cuantas(r.datafono.operaciones)]);
    let deben = w.fila([x("Deben (fiado de hoy)"), p(r.deben.valor, "pesos"), cuantas(r.deben.operaciones)]);
    let total = w.fila([t("Total", "etiquetaVerde"), f(format!("SUM(B{ef}:B{deben})"), r.total, "verde")]);
    w.fila([t("Diferencia", "etiquetaRosada"), r.diferencia.map_or_else(|| t("Falta cerrar la caja", "rosado"), |v| f(format!("B{total}-B{restante}"), v, "rosado"))]);
    w.fila([t("Debe dar 0: lo que hay (total) igual a lo que debería haber (restante).", "nota")]);
    w.vacia();

    w.titulo("Ventas por departamento");
    w.0.push(encabezado(&["Categoría", "Valor", "Unidades"]));
    let (a, b) = w.lista(&r.departamentos, |d| [x(&d.nombre), p(d.valor, "pesos"), p(d.unidades, "numero")], [x("Sin ventas"), p(0.0, "pesos"), p(0.0, "numero")]);
    w.fila([t("Total", "etiqueta"), f(format!("SUM(B{a}:B{b})"), r.departamentos.iter().map(|d| d.valor).sum(), "pesosNegrita")]);
    if r.domicilios > 0.0 {
        w.fila([x("Domicilios cobrados"), p(r.domicilios, "pesos")]);
    }
    w.vacia();

    w.titulo("Baños terminados");
    w.0.push(encabezado(&["Mascota", "Tipo", "Hora", "Valor"]));
    let manual = d.banos_origen == "manual";
    let nada = [x(if manual { "Total escrito a mano" } else { "Sin baños" }), x(""), x(""), p(if manual { r.total_banos } else { 0.0 }, "pesos")];
    let (a, b) = w.lista(&d.banos, |b| [x(&b.mascota), x(&b.tipo), x(&b.hora), p(b.total, "pesos")], nada);
    w.fila([x(""), x(""), t("Total", "etiqueta"), f(format!("SUM(D{a}:D{b})"), r.total_banos, "pesosNegrita")]);
    w.vacia();

    w.titulo("Apertura de caja");
    if d.apertura_billetes.is_some() || d.apertura_monedas.is_some() {
        w.fila([x("En billetes"), p(d.apertura_billetes.unwrap_or(0.0), "pesos")]);
        w.fila([x("En monedas"), p(d.apertura_monedas.unwrap_or(0.0), "pesos")]);
    }
    w.fila([t("Total", "etiqueta"), p(r.base, "pesosNegrita")]);
    w.vacia();

    // Cierre de caja: billetes y monedas contados (antes se contaban al abrir)
    let conteo = d.conteo_cierre.as_ref().or(d.conteo_apertura.as_ref());
    let al_abrir = d.conteo_cierre.is_none() && d.conteo_apertura.is_some();
    w.titulo(if al_abrir { "Apertura de caja: billetes y monedas" } else { "Cierre de caja: billetes y monedas" });
    w.0.push(encabezado(&["Billete / moneda", "Cantidad", "Total"]));
    let cuantos = |d: &i64| conteo.and_then(|c| c.get(&d.to_string())).and_then(Value::as_f64).unwrap_or(0.0);
    let a = w.0.len() + 1;
    for d in &DENOMINACIONES {
        let i = w.0.len() + 1;
        w.fila([p(*d as f64, "pesos"), p(cuantos(d), "numero"), f(format!("A{i}*B{i}"), *d as f64 * cuantos(d), "pesos")]);
    }
    let b = w.0.len();
    w.fila([t("Total", "etiqueta"), x(""), f(format!("SUM(C{a}:C{b})"), DENOMINACIONES.iter().map(|d| *d as f64 * cuantos(d)).sum(), "pesosNegrita")]);
    w.vacia();

    w.titulo("Pagos anteriores (abonos de deudas)");
    w.0.push(encabezado(&["Cliente", "Método de pago", "Valor"]));
    let (a, b) = w.lista(&d.abonos, |y| [x(&y.cliente), x(metodo(&y.metodo)), p(y.valor, "pesos")], [x("Sin abonos"), x(""), p(0.0, "pesos")]);
    w.fila([x(""), t("Total", "etiqueta"), f(format!("SUM(C{a}:C{b})"), r.abonos.valor, "pesosNegrita")]);
    w.fila([t("Los abonos no cuentan como venta del día.", "nota")]);

    Hoja { nombre: "Cuadre del día".into(), columnas: vec![40., 18., 30., 16., 16.], filas: w.0, combinadas: vec!["A1:E1".into()], ..Default::default() }
}

type Columna = (&'static str, fn(&Resultado) -> f64);
/// Las columnas con plata de la hoja Historial (C a N)
const PLATA: [Columna; 12] = [
    ("C", |r| r.corte),
    ("D", |r| r.total_banos),
    ("E", |r| r.total_gastos),
    ("F", |r| r.restante),
    ("G", |r| r.efectivo.valor),
    ("H", |r| r.transferencias.valor),
    ("I", |r| r.datafono.valor),
    ("J", |r| r.deben.valor),
    ("K", |r| r.total),
    ("L", |r| r.diferencia.unwrap_or(0.0)),
    ("M", |r| r.abonos.valor),
    ("N", |r| r.corte + r.total_banos),
];

fn hoja_historial(e: &Entrada) -> Hoja {
    let mut filas = vec![encabezado(&["Fecha", "Ventas (#)", "Corte de caja", "Baños", "Gastos", "Restante", "Efectivo", "Transferencias", "Datáfono", "Deben", "Total", "Diferencia", "Abonos", "Ingreso total"])];
    for (i, r) in e.historial.iter().enumerate() {
        let k = i + 2;
        let mut fila = vec![x(&r.fecha), p(r.numero_ventas as f64, "numero")];
        fila.extend(PLATA.iter().map(|(c, v)| match *c {
            "F" => f(format!("C{k}+D{k}-E{k}"), v(r), "pesos"),
            "K" => f(format!("SUM(G{k}:J{k})"), v(r), "pesos"),
            "L" if r.diferencia.is_none() => x(""),
            "L" => f(format!("K{k}-F{k}"), v(r), "pesos"),
            "N" => f(format!("C{k}+D{k}"), v(r), "pesos"),
            _ => p(v(r), "pesos"),
        }));
        filas.push(fila);
    }
    if !e.historial.is_empty() {
        let u = e.historial.len() + 1;
        let tot = |v: fn(&Resultado) -> f64| e.historial.iter().map(v).sum::<f64>();
        filas.push(Vec::new());
        let mut fila = vec![t("Totales", "etiqueta"), f(format!("SUM(B2:B{u})"), tot(|r| r.numero_ventas as f64), "numero")];
        fila.extend(PLATA.iter().map(|(c, v)| f(format!("SUM({c}2:{c}{u})"), tot(*v), "total")));
        filas.push(fila);
    }
    Hoja { nombre: "Historial".into(), columnas: vec![12., 10., 15., 13., 13., 15., 14., 15., 13., 13., 15., 13., 13., 15.], filas, congelar: Some("B2".into()), ..Default::default() }
}

fn hoja_categorias(l: &[Departamento]) -> Hoja {
    let mut filas = vec![encabezado(&["Categoría", "Valor", "Unidades", "Participación"])];
    let u = l.len() + 1;
    let total: f64 = l.iter().map(|c| c.valor).sum();
    for (i, c) in l.iter().enumerate() {
        let k = i + 2;
        let parte = if total != 0.0 { format!("{}%", js::num(js::redondear(c.valor / total * 1000.0) / 10.0)) } else { "0%".into() };
        filas.push(vec![
            x(&c.nombre),
            p(c.valor, "pesos"),
            p(c.unidades, "numero"),
            Some(Celda { v: parte.into(), f: Some(format!("IF(SUM($B$2:$B${u})=0,0,ROUND(B{k}/SUM($B$2:$B${u})*100,1))&\"%\"")), s: Some("numero".into()) }),
        ]);
    }
    Hoja { nombre: "Por categoría".into(), columnas: vec![28., 16., 12., 14.], filas, congelar: Some("A2".into()), ..Default::default() }
}

fn hoja_movimientos(l: &[Fila]) -> Hoja {
    let mut filas = vec![encabezado(&["Fecha", "Tipo", "Detalle o proveedor", "Caja", "Método", "Valor"])];
    filas.extend(l.iter().map(|m| vec![x(&m.fecha), x(&m.tipo), x(&m.detalle), x(&m.caja), x(metodo(&m.metodo)), p(m.valor, "pesos")]));
    if !l.is_empty() {
        filas.push(Vec::new());
        filas.push(vec![x(""), x(""), x(""), x(""), t("Total", "etiqueta"), f(format!("SUM(F2:F{})", l.len() + 1), l.iter().map(|m| m.valor).sum(), "total")]);
    }
    Hoja { nombre: "Gastos y proveedores".into(), columnas: vec![12., 12., 34., 10., 14., 15.], filas, congelar: Some("A2".into()), ..Default::default() }
}

fn hoja_dashboard(e: &Entrada, categorias: &[Departamento]) -> Hoja {
    let dias = e.historial.len();
    let h = |c: &str| format!("'Historial'!${c}$2:${c}${}", dias + 1);
    let tot = |v: fn(&Resultado) -> f64| e.historial.iter().map(v).sum::<f64>();
    let ingreso = tot(|r| r.corte + r.total_banos);
    let sin_cuadrar = e.historial.iter().filter(|r| r.diferencia.is_some_and(|d| d != 0.0)).count();
    let mut filas = vec![
        vec![t(&format!("Dashboard de cuadres — {}", e.negocio), "titulo")],
        vec![t(&format!("Periodo: {} · {dias} {} con movimiento", e.periodo_texto, if dias == 1 { "día" } else { "días" }), "nota")],
        vec![],
        ["Ventas de la tienda", "Baños", "Ingreso total", "Promedio por día", "Gastos y proveedores", "Quedó fiado", "Días que no cuadraron"].iter().map(|c| t(c, "kpiEtiqueta")).collect(),
    ];
    filas.push(if dias == 0 {
        vec![x("Sin datos en este periodo")]
    } else {
        let k = |c: &str, v: f64| f(format!("SUM({})", h(c)), v, "kpiValor");
        vec![
            k("C", tot(|r| r.corte)),
            k("D", tot(|r| r.total_banos)),
            k("N", ingreso),
            f(format!("ROUND(AVERAGE({}),0)", h("N")), js::redondear(ingreso / dias as f64), "kpiValor"),
            k("E", tot(|r| r.total_gastos)),
            k("J", tot(|r| r.deben.valor)),
            f(format!("SUMPRODUCT(({0}<>\"\")*({0}<>0))", h("L")), sin_cuadrar as f64, "kpiNumero"),
        ]
    });
    filas.push(vec![]);
    filas.push(vec![t("Los números se calculan desde la hoja Historial. Las gráficas se pueden mover y cambiar de tamaño.", "nota")]);

    let mut graficas = Vec::new();
    if dias > 0 {
        let g = |tipo: &str, titulo: &str, desde: &str, hasta: &str, apilada: bool, series: &[(&str, &str, usize)]| Grafica {
            tipo: tipo.into(),
            titulo: titulo.into(),
            desde: desde.into(),
            hasta: hasta.into(),
            categorias: h("A"),
            apilada,
            series: series.iter().map(|(n, c, color)| Serie { nombre: (*n).into(), valores: h(c), color: COLORES[*color].into() }).collect(),
            ..Default::default()
        };
        graficas.push(g("columna", "Ingresos por día", "A9", "E27", true, &[("Ventas de la tienda", "C", 0), ("Baños", "D", 1)]));
        graficas.push(g("columna", "Cómo pagaron", "F9", "K27", true, &[("Efectivo", "G", 0), ("Transferencias", "H", 1), ("Datáfono", "I", 2), ("Deben", "J", 3)]));
        graficas.push(g("linea", "Gastos y proveedores por día", "F28", "K46", false, &[("Gastos", "E", 6)]));
        graficas.push(g("columna", "Diferencia del cuadre por día (debe ser 0)", "A47", "K64", false, &[("Diferencia", "L", 7)]));
        if !categorias.is_empty() {
            let u = categorias.len() + 1;
            graficas.push(Grafica {
                tipo: "torta".into(),
                titulo: "Ventas por categoría".into(),
                desde: "A28".into(),
                hasta: "E46".into(),
                categorias: format!("'Por categoría'!$A$2:$A${u}"),
                series: vec![Serie { nombre: "Ventas".into(), valores: format!("'Por categoría'!$B$2:$B${u}"), color: COLORES[0].into() }],
                colores: (0..categorias.len()).map(|i| COLORES[i % 8].into()).collect(),
                ..Default::default()
            });
        }
    }
    Hoja { nombre: "Dashboard".into(), columnas: vec![20., 16., 18., 16., 20., 16., 18., 12., 12., 12., 12.], filas, combinadas: vec!["A1:G1".into(), "A2:G2".into()], graficas, congelar: None }
}

/// Pocas categorías se leen bien en torta: después de 7 se juntan en "Otras"
pub fn agrupar(l: &[Departamento], max: usize) -> Vec<Departamento> {
    let mut o = l.to_vec();
    o.sort_by(|a, b| b.valor.total_cmp(&a.valor));
    if o.len() > max {
        let resto = o.split_off(max - 1);
        o.push(Departamento { nombre: "Otras".into(), valor: resto.iter().map(|x| x.valor).sum(), unidades: resto.iter().map(|x| x.unidades).sum() });
    }
    o
}

pub fn construir(e: &Entrada) -> Libro {
    let categorias = agrupar(&e.categorias_periodo, 8);
    Libro {
        nombre_archivo: format!("cuadre-{}.xlsx", e.dia.fecha),
        hoja_activa: 0,
        hojas: vec![hoja_cuadre(e), hoja_dashboard(e, &categorias), hoja_historial(e), hoja_categorias(&categorias), hoja_movimientos(&e.movimientos_periodo)],
    }
}
