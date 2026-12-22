//! Escritor mínimo de archivos .xlsx con fórmulas, estilos fijos y gráficas nativas de Excel.
use crate::base::{e, R};
use crate::calculo::libro::{Celda, Grafica, Hoja, Libro};
use serde_json::Value;
use std::collections::HashSet;
use std::fmt::Write as _;
use std::io::Write as _;

const CABEZA: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
const HOJA: &str = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_C: &str = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A: &str = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PESOS: &str = "\"$\"\\ #,##0;\\-\"$\"\\ #,##0;\"$\"\\ 0";
/// En el mismo orden de cellXfs en estilos.xml
const ESTILOS: [&str; 20] = [
    "normal", "titulo", "encabezado", "texto", "pesos", "pesosNegrita", "etiqueta", "total", "amarillo", "verde", "rosado", "numero", "nota", "subtitulo", "kpiValor", "kpiEtiqueta", "kpiNumero",
    "etiquetaRosada", "etiquetaAmarilla", "etiquetaVerde",
];

fn esc(t: &str) -> String {
    let mut s = String::with_capacity(t.len());
    for c in t.chars() {
        match c {
            '&' => s.push_str("&amp;"),
            '<' => s.push_str("&lt;"),
            '>' => s.push_str("&gt;"),
            '"' => s.push_str("&quot;"),
            // Caracteres de control que Excel no acepta
            c if (c as u32) < 32 && !matches!(c, '\t' | '\n' | '\r') => {}
            c => s.push(c),
        }
    }
    s
}
pub fn letra(mut n: usize) -> String {
    let mut s = Vec::new();
    loop {
        s.push(b'A' + (n % 26) as u8);
        if n < 26 {
            break;
        }
        n = n / 26 - 1;
    }
    s.iter().rev().map(|b| *b as char).collect()
}
/// "B3" → (1, 2)
fn partes(r: &str) -> R<(usize, usize)> {
    let letras = r.bytes().take_while(u8::is_ascii_uppercase).count();
    let fila: usize = r[letras..].parse().map_err(|_| format!("Referencia inválida: {r}"))?;
    if letras == 0 || fila == 0 {
        return Err(format!("Referencia inválida: {r}"));
    }
    Ok((r[..letras].bytes().fold(0, |a, b| a * 26 + (b - 64) as usize) - 1, fila - 1))
}

fn celda(x: &mut String, r: &str, c: &Celda) -> R<()> {
    let s = match &c.s {
        Some(n) => ESTILOS.iter().position(|e| e == n).ok_or_else(|| format!("Estilo desconocido: {n}"))?,
        None => 0,
    };
    let s = if s > 0 { format!(" s=\"{s}\"") } else { String::new() };
    let texto = match &c.v {
        Value::String(t) => t.clone(),
        Value::Null => String::new(),
        v => v.to_string(),
    };
    let _ = if let Some(f) = &c.f {
        let tipo = if c.v.is_string() { " t=\"str\"" } else { "" };
        let v = if texto.is_empty() { String::new() } else { format!("<v>{}</v>", esc(&texto)) };
        write!(x, "<c r=\"{r}\"{s}{tipo}><f>{}</f>{v}</c>", esc(f.trim_start_matches('=')))
    } else if c.v.is_number() {
        write!(x, "<c r=\"{r}\"{s}><v>{texto}</v></c>")
    } else if !texto.is_empty() {
        write!(x, "<c r=\"{r}\"{s} t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>", esc(&texto))
    } else if !s.is_empty() {
        write!(x, "<c r=\"{r}\"{s}/>")
    } else {
        Ok(())
    };
    Ok(())
}

fn hoja(h: &Hoja) -> R<String> {
    let mut x = format!("{CABEZA}<worksheet xmlns=\"{HOJA}\" xmlns:r=\"{REL}\">\n<sheetViews><sheetView workbookViewId=\"0\"");
    match &h.congelar {
        Some(donde) => {
            let (col, fila) = partes(donde)?;
            let lado = |n: &str, v: usize| if v > 0 { format!(" {n}=\"{v}\"") } else { String::new() };
            let panel = if fila > 0 && col > 0 { "bottomRight" } else if fila > 0 { "bottomLeft" } else { "topRight" };
            let _ = write!(x, "><pane{}{} topLeftCell=\"{donde}\" activePane=\"{panel}\" state=\"frozen\"/></sheetView></sheetViews>", lado("xSplit", col), lado("ySplit", fila));
        }
        None => x.push_str(" showGridLines=\"0\"/></sheetViews>"),
    }
    x.push_str("<sheetFormatPr defaultRowHeight=\"15\"/>");
    if !h.columnas.is_empty() {
        x.push_str("<cols>");
        for (i, ancho) in h.columnas.iter().enumerate() {
            let _ = write!(x, "<col min=\"{0}\" max=\"{0}\" width=\"{ancho}\" customWidth=\"1\"/>", i + 1);
        }
        x.push_str("</cols>");
    }
    x.push_str("<sheetData>");
    for (i, f) in h.filas.iter().enumerate() {
        let mut c = String::new();
        for (j, v) in f.iter().enumerate() {
            if let Some(v) = v {
                celda(&mut c, &format!("{}{}", letra(j), i + 1), v)?;
            }
        }
        if !c.is_empty() {
            let _ = write!(x, "<row r=\"{}\">{c}</row>", i + 1);
        }
    }
    x.push_str("</sheetData>");
    if !h.combinadas.is_empty() {
        let _ = write!(x, "<mergeCells count=\"{}\">{}</mergeCells>", h.combinadas.len(), h.combinadas.iter().map(|r| format!("<mergeCell ref=\"{r}\"/>")).collect::<String>());
    }
    if !h.graficas.is_empty() {
        x.push_str("<drawing r:id=\"rId1\"/>");
    }
    x.push_str("\n</worksheet>");
    Ok(x)
}

fn color(hex: &str) -> String {
    format!("<c:spPr><a:solidFill><a:srgbClr val=\"{}\"/></a:solidFill></c:spPr>", hex.trim_start_matches('#'))
}
fn grafica(g: &Grafica) -> String {
    let torta = g.tipo == "torta";
    let mut series = String::new();
    for (i, s) in g.series.iter().enumerate() {
        let _ = write!(series, "<c:ser><c:idx val=\"{i}\"/><c:order val=\"{i}\"/><c:tx><c:v>{}</c:v></c:tx>", esc(&s.nombre));
        let datos = format!("<c:cat><c:strRef><c:f>{}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>{}</c:f></c:numRef></c:val>", esc(&g.categorias), esc(&s.valores));
        let _ = match g.tipo.as_str() {
            "torta" => {
                for (k, c) in g.colores.iter().enumerate() {
                    let _ = write!(series, "<c:dPt><c:idx val=\"{k}\"/><c:bubble3D val=\"0\"/>{}</c:dPt>", color(c));
                }
                write!(series, "<c:dLbls><c:numFmt formatCode=\"0%\" sourceLinked=\"0\"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:showLegendKey val=\"0\"/><c:showVal val=\"0\"/><c:showCatName val=\"0\"/><c:showSerName val=\"0\"/><c:showPercent val=\"1\"/><c:showBubbleSize val=\"0\"/><c:showLeaderLines val=\"1\"/></c:dLbls>{datos}")
            }
            "linea" => write!(
                series,
                "<c:spPr><a:ln w=\"28575\" cap=\"rnd\"><a:solidFill><a:srgbClr val=\"{}\"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val=\"circle\"/><c:size val=\"5\"/>{}</c:marker>{datos}<c:smooth val=\"0\"/>",
                s.color.trim_start_matches('#'),
                color(&s.color)
            ),
            _ => write!(series, "{}<c:invertIfNegative val=\"0\"/>{datos}", color(&s.color)),
        };
        series.push_str("</c:ser>");
    }
    let ejes = include_str!("excel/ejes.xml").replace("@F@", &esc(g.formato.as_deref().unwrap_or(PESOS)));
    let cuerpo = match g.tipo.as_str() {
        "torta" => format!("<c:pieChart><c:varyColors val=\"1\"/>{series}<c:firstSliceAng val=\"0\"/></c:pieChart>"),
        "linea" => format!("<c:lineChart><c:grouping val=\"standard\"/><c:varyColors val=\"0\"/>{series}<c:marker val=\"1\"/><c:axId val=\"500\"/><c:axId val=\"600\"/></c:lineChart>{ejes}"),
        t => format!(
            "<c:barChart><c:barDir val=\"{}\"/><c:grouping val=\"{}\"/><c:varyColors val=\"0\"/>{series}<c:gapWidth val=\"60\"/>{}<c:axId val=\"500\"/><c:axId val=\"600\"/></c:barChart>{ejes}",
            if t == "barra" { "bar" } else { "col" },
            if g.apilada { "stacked" } else { "clustered" },
            if g.apilada { "<c:overlap val=\"100\"/>" } else { "" }
        ),
    };
    let leyenda = if g.series.len() > 1 || torta { format!("<c:legend><c:legendPos val=\"{}\"/><c:overlay val=\"0\"/></c:legend>", if torta { "r" } else { "b" }) } else { String::new() };
    format!(
        "{CABEZA}<c:chartSpace xmlns:c=\"{NS_C}\" xmlns:a=\"{NS_A}\" xmlns:r=\"{REL}\">\n<c:lang val=\"es-CO\"/><c:roundedCorners val=\"0\"/>\n<c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz=\"1200\" b=\"1\"/></a:pPr><a:r><a:rPr lang=\"es-CO\" sz=\"1200\" b=\"1\"/><a:t>{}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val=\"0\"/></c:title><c:autoTitleDeleted val=\"0\"/><c:plotArea><c:layout/>{cuerpo}</c:plotArea>{leyenda}<c:plotVisOnly val=\"1\"/><c:dispBlanksAs val=\"gap\"/></c:chart>\n<c:spPr><a:solidFill><a:srgbClr val=\"FFFFFF\"/></a:solidFill><a:ln w=\"9525\"><a:solidFill><a:srgbClr val=\"D0D7E0\"/></a:solidFill></a:ln></c:spPr>\n<c:txPr><a:bodyPr/><a:p><a:pPr><a:defRPr sz=\"900\"><a:latin typeface=\"Calibri\"/></a:defRPr></a:pPr><a:endParaRPr lang=\"es-CO\"/></a:p></c:txPr>\n</c:chartSpace>",
        esc(&g.titulo)
    )
}
fn dibujo(graficas: &[Grafica], primero: usize) -> R<String> {
    let mut x = format!("{CABEZA}<xdr:wsDr xmlns:xdr=\"http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing\" xmlns:a=\"{NS_A}\" xmlns:r=\"{REL}\">");
    for (i, g) in graficas.iter().enumerate() {
        let (d, h, n) = (partes(&g.desde)?, partes(&g.hasta)?, i + 1);
        let punto = |(c, f): (usize, usize)| format!("<xdr:col>{c}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{f}</xdr:row><xdr:rowOff>0</xdr:rowOff>");
        let _ = write!(
            x,
            "<xdr:twoCellAnchor editAs=\"oneCell\"><xdr:from>{}</xdr:from><xdr:to>{}</xdr:to><xdr:graphicFrame macro=\"\"><xdr:nvGraphicFramePr><xdr:cNvPr id=\"{}\" name=\"Gráfica {n}\"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"0\" cy=\"0\"/></xdr:xfrm><a:graphic><a:graphicData uri=\"{NS_C}\"><c:chart xmlns:c=\"{NS_C}\" r:id=\"rId{n}\"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>",
            punto(d),
            punto(h),
            primero + n
        );
    }
    x.push_str("</xdr:wsDr>");
    Ok(x)
}
fn rels(l: &[(String, &str, String)]) -> String {
    let filas: String = l.iter().map(|(id, tipo, destino)| format!("<Relationship Id=\"{id}\" Type=\"{REL}/{tipo}\" Target=\"{destino}\"/>")).collect();
    format!("{CABEZA}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">{filas}</Relationships>")
}
fn nombre_hoja(n: &str) -> String {
    let s: String = n.chars().map(|c| if "\\/?*[]:".contains(c) { ' ' } else { c }).take(31).collect();
    if s.is_empty() { "Hoja".into() } else { s }
}

pub fn crear(l: &Libro) -> R<Vec<u8>> {
    if l.hojas.is_empty() {
        return Err("El libro no tiene hojas".into());
    }
    let mut z = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let mut agregar = |ruta: String, texto: String| -> R<()> {
        z.start_file(ruta, zip::write::SimpleFileOptions::default()).map_err(e)?;
        z.write_all(texto.as_bytes()).map_err(e)
    };
    const XL: &str = "application/vnd.openxmlformats-officedocument.";
    let parte = |ruta: &str, tipo: &str| format!("<Override PartName=\"/{ruta}\" ContentType=\"{XL}{tipo}+xml\"/>");
    let (mut tipos, mut graficas, mut dibujos, mut nombres) = (String::new(), 0, 0, HashSet::new());
    for (i, h) in l.hojas.iter().enumerate() {
        let n = i + 1;
        if !nombres.insert(nombre_hoja(&h.nombre)) {
            return Err(format!("Hoja repetida: {}", nombre_hoja(&h.nombre)));
        }
        agregar(format!("xl/worksheets/sheet{n}.xml"), hoja(h)?)?;
        tipos += &parte(&format!("xl/worksheets/sheet{n}.xml"), "spreadsheetml.worksheet");
        if h.graficas.is_empty() {
            continue;
        }
        dibujos += 1;
        agregar(format!("xl/worksheets/_rels/sheet{n}.xml.rels"), rels(&[("rId1".into(), "drawing", format!("../drawings/drawing{dibujos}.xml"))]))?;
        agregar(format!("xl/drawings/drawing{dibujos}.xml"), dibujo(&h.graficas, graficas)?)?;
        tipos += &parte(&format!("xl/drawings/drawing{dibujos}.xml"), "drawing");
        let mut r = Vec::new();
        for (k, g) in h.graficas.iter().enumerate() {
            graficas += 1;
            agregar(format!("xl/charts/chart{graficas}.xml"), grafica(g))?;
            tipos += &parte(&format!("xl/charts/chart{graficas}.xml"), "drawingml.chart");
            r.push((format!("rId{}", k + 1), "chart", format!("../charts/chart{graficas}.xml")));
        }
        agregar(format!("xl/drawings/_rels/drawing{dibujos}.xml.rels"), rels(&r))?;
    }
    let hojas: String = l.hojas.iter().enumerate().map(|(i, h)| format!("<sheet name=\"{}\" sheetId=\"{1}\" r:id=\"rId{1}\"/>", esc(&nombre_hoja(&h.nombre)), i + 1)).collect();
    agregar(
        "xl/workbook.xml".into(),
        format!("{CABEZA}<workbook xmlns=\"{HOJA}\" xmlns:r=\"{REL}\"><bookViews><workbookView activeTab=\"{}\"/></bookViews><sheets>{hojas}</sheets><calcPr calcId=\"191029\" fullCalcOnLoad=\"1\"/></workbook>", l.hoja_activa.min(l.hojas.len() - 1)),
    )?;
    let mut r: Vec<_> = (1..=l.hojas.len()).map(|n| (format!("rId{n}"), "worksheet", format!("worksheets/sheet{n}.xml"))).collect();
    r.push((format!("rId{}", l.hojas.len() + 1), "styles", "styles.xml".into()));
    agregar("xl/_rels/workbook.xml.rels".into(), rels(&r))?;
    agregar("xl/styles.xml".into(), include_str!("excel/estilos.xml").into())?;
    agregar("_rels/.rels".into(), rels(&[("rId1".into(), "officeDocument", "xl/workbook.xml".into())]))?;
    agregar(
        "[Content_Types].xml".into(),
        format!("{CABEZA}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/>{}{}{tipos}</Types>", parte("xl/workbook.xml", "spreadsheetml.sheet.main"), parte("xl/styles.xml", "spreadsheetml.styles")),
    )?;
    Ok(z.finish().map_err(e)?.into_inner())
}
