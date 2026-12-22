//! Lo que manda el celular se revisa antes de usarlo: tamaños, números y textos.
use crate::js::{self, cortar, redondear};
use crate::tienda::{EntradaCelular, LineaEntrada, VentaCelular};
use serde_json::Value;

const MAX_PLATA: f64 = 100_000_000.0;
const MAX_FOTO: usize = 120 * 1024; // la foto llega achicada (~30 KB)

fn control(c: char) -> bool {
    c < ' ' || c == '\u{7f}'
}
fn crudo(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        v => v.to_string(),
    }
}
/// Código limpio: sin saltos de línea ni caracteres de control, y no muy largo
pub fn codigo(v: &Value) -> String {
    cortar(crudo(v).replace(control, "").trim(), 128)
}
pub fn texto(v: &Value, max: usize) -> String {
    cortar(crudo(v).replace(control, " ").trim(), max)
}
fn numero(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str()?.trim().parse().ok()).filter(|n: &f64| n.is_finite())
}
fn entre(v: &Value, min: f64, max: f64) -> Option<f64> {
    numero(v).map(redondear).filter(|n| (min..=max).contains(n))
}
pub fn id(v: &Value) -> Option<String> {
    v.as_str().filter(|x| !x.is_empty()).map(|x| cortar(x, 40))
}
fn hora(v: &Value) -> f64 {
    numero(v).unwrap_or(js::ahora_ms() as f64)
}
fn lista(v: &Value, max: usize) -> impl Iterator<Item = &Value> {
    v.as_array().into_iter().flatten().take(max)
}

/// Ventas hechas con la caja apagada. Fiado no: queda en efectivo.
pub fn ventas(v: &Value) -> Vec<VentaCelular> {
    lista(v, 50)
        .filter_map(|v| {
            Some(VentaCelular {
                id: id(&v["id"])?,
                code: Some(codigo(&v["code"])).filter(|c| !c.is_empty())?,
                cantidad: entre(&v["cantidad"], 1.0, 9999.0)?,
                precio: entre(&v["precio"], 0.0, MAX_PLATA)?,
                metodo: v["metodo"].as_str().filter(|m| ["transferencia", "datafono"].contains(m)).unwrap_or("efectivo").into(),
                ts: hora(&v["ts"]),
            })
        })
        .collect()
}

pub struct ProductoNuevo {
    pub id: String,
    pub code: String,
    pub nombre: String,
    pub categoria: String,
    pub unidad: String,
    pub costo: f64,
    pub precio: f64,
    pub unidades: f64,
    pub minimo: f64,
    pub proveedor: String,
    pub notas: String,
    pub foto: Option<String>,
}
fn foto(v: &Value) -> Option<String> {
    let f = v.as_str().filter(|f| f.len() <= MAX_FOTO)?;
    let datos = ["jpeg", "png", "webp"].iter().find_map(|t| f.strip_prefix("data:image/")?.strip_prefix(t)?.strip_prefix(";base64,"))?;
    (!datos.is_empty() && datos.bytes().all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b))).then(|| f.into())
}
fn o(t: String, si_no: &str) -> String {
    if t.is_empty() { si_no.into() } else { t }
}
/// Los que sirven, y los ids de los que no
pub fn productos(v: &Value) -> (Vec<ProductoNuevo>, Vec<String>) {
    let (mut bien, mut mal) = (vec![], vec![]);
    for (i, p) in lista(v, 60).enumerate() {
        let Some(id) = id(&p["id"]) else { continue };
        let (code, nombre, precio) = (codigo(&p["code"]), texto(&p["nombre"], 80), entre(&p["precio"], 1.0, MAX_PLATA));
        let Some(precio) = precio.filter(|_| i < 5 && !code.is_empty() && !nombre.is_empty()) else {
            mal.push(id);
            continue;
        };
        bien.push(ProductoNuevo {
            id,
            code,
            nombre,
            precio,
            categoria: o(texto(&p["categoria"], 40), "General"),
            unidad: o(texto(&p["unidad"], 30).to_lowercase(), "unidad"),
            costo: entre(&p["costo"], 0.0, MAX_PLATA).unwrap_or(0.0),
            unidades: entre(&p["unidades"], 0.0, 99999.0).unwrap_or(0.0),
            minimo: entre(&p["minimo"], 0.0, 9999.0).unwrap_or(2.0),
            proveedor: texto(&p["proveedor"], 80),
            notas: texto(&p["notas"], 300),
            foto: foto(&p["foto"]),
        });
    }
    (bien, mal)
}

/// Mercancía que llegó: los códigos repetidos se juntan
pub fn entrada(v: &Value) -> Option<EntradaCelular> {
    let id = id(&v["id"])?;
    let mut items: Vec<LineaEntrada> = Vec::new();
    for x in lista(&v["items"], 80) {
        let code = codigo(&x["code"]);
        let Some(cantidad) = entre(&x["cantidad"], 1.0, 9999.0).filter(|_| !code.is_empty()) else { continue };
        let costo = entre(&x["costo"], 1.0, MAX_PLATA);
        match items.iter_mut().find(|y| y.code.to_lowercase() == code.to_lowercase()) {
            Some(ya) => {
                ya.cantidad = (ya.cantidad + cantidad).min(9999.0);
                ya.costo = costo.or(ya.costo);
            }
            None => items.push(LineaEntrada { code, cantidad, costo }),
        }
    }
    (!items.is_empty()).then(|| EntradaCelular { id, proveedor: Some(texto(&v["proveedor"], 80)), items })
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use serde_json::json;
    #[test]
    fn codigos() {
        assert_eq!(codigo(&json!("  7702\r\n001\t ")), "7702001");
        assert_eq!(codigo(&Value::Null), "");
        assert_eq!(codigo(&json!("x".repeat(500))).len(), 128);
    }
    #[test]
    fn ventas_malas_no_pasan() {
        let l = ventas(&json!([
            { "id": "a", "code": " 770000 ", "cantidad": 2, "precio": 8500, "metodo": "transferencia", "ts": 1 },
            { "id": "b", "code": "770001", "cantidad": 1, "precio": 100, "metodo": "fiado" },
            { "id": "c", "code": "", "cantidad": 1, "precio": 1 },
            { "id": "d", "code": "1", "cantidad": 0, "precio": 1 },
            { "id": "e", "code": "1", "cantidad": 1, "precio": -1 }, 5, null
        ]));
        assert_eq!(l.iter().map(|v| (v.id.as_str(), v.code.as_str(), v.metodo.as_str())).collect::<Vec<_>>(), [("a", "770000", "transferencia"), ("b", "770001", "efectivo")]);
    }
    #[test]
    fn productos_y_fotos() {
        let f = "data:image/jpeg;base64,AAAA";
        let (b, m) = productos(&json!([
            { "id": "1", "code": " 77\n", "nombre": "  Pechera ", "unidad": "Unidad", "precio": 35000, "costo": -4, "foto": f },
            { "id": "2", "code": "78", "nombre": "Galletas", "precio": 8500, "foto": "data:text/html;base64,PHNj" },
            { "id": "3", "code": "1", "nombre": "Sin precio", "precio": 0 }
        ]));
        assert_eq!((b[0].code.as_str(), b[0].nombre.as_str(), b[0].unidad.as_str(), b[0].costo, b[0].minimo, b[0].foto.as_deref()), ("77", "Pechera", "unidad", 0.0, 2.0, Some(f)));
        assert_eq!((b[1].categoria.as_str(), b[1].foto.is_none()), ("General", true));
        assert_eq!(m, ["3"]);
    }
    #[test]
    fn entrada_junta_repetidos() {
        let x = entrada(&json!({ "id": "e", "proveedor": " Dist\nPet ", "items": [
            { "code": "1", "cantidad": 12, "costo": 24000 }, { "code": "1 ", "cantidad": 3 }, { "code": "2", "cantidad": 0 }, { "code": "", "cantidad": 5 }, { "code": "3", "cantidad": 10, "costo": -5 }
        ] })).unwrap();
        assert_eq!(x.proveedor.unwrap(), "Dist Pet");
        assert_eq!(x.items.iter().map(|i| (i.code.as_str(), i.cantidad, i.costo)).collect::<Vec<_>>(), [("1", 15.0, Some(24000.0)), ("3", 10.0, None)]);
        assert!(entrada(&json!({ "id": "e", "items": [] })).is_none());
    }
}
