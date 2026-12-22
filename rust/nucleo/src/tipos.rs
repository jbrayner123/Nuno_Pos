//! Las cosas de la tienda (los mismos nombres de src/types/index.ts).
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};

/// Lee sin quejarse: un dato que falta o es null queda en su valor vacío.
pub trait Flojo: Sized + Default {
    fn de(v: Value) -> Self;
}
impl Flojo for String {
    fn de(v: Value) -> Self {
        match v {
            Value::String(s) => s,
            Value::Number(n) => n.to_string(),
            Value::Bool(b) => b.to_string(),
            _ => String::new(),
        }
    }
}
impl Flojo for f64 {
    fn de(v: Value) -> Self {
        match v {
            Value::Number(n) => n.as_f64().unwrap_or(0.0),
            Value::String(s) => s.trim().parse().unwrap_or(0.0),
            Value::Bool(b) => b as u8 as f64,
            _ => 0.0,
        }
    }
}
impl Flojo for bool {
    fn de(v: Value) -> Self {
        match v {
            Value::Bool(b) => b,
            Value::Number(n) => n.as_f64() == Some(1.0),
            _ => false,
        }
    }
}
impl<T: serde::de::DeserializeOwned> Flojo for Vec<T> {
    fn de(v: Value) -> Self {
        match v {
            Value::Array(l) => l.into_iter().filter_map(|x| serde_json::from_value(x).ok()).collect(),
            _ => Vec::new(),
        }
    }
}
fn flojo<'de, D: Deserializer<'de>, T: Flojo>(d: D) -> Result<T, D::Error> {
    Ok(T::de(Value::deserialize(d)?))
}
fn opcional<'de, D: Deserializer<'de>, T: Flojo>(d: D) -> Result<Option<T>, D::Error> {
    let v = Value::deserialize(d)?;
    Ok(if v.is_null() { None } else { Some(T::de(v)) })
}
fn numero<S: serde::Serializer>(n: &f64, s: S) -> Result<S::Ok, S::Error> {
    if n.fract() == 0.0 && n.abs() < 9e15 { s.serialize_i64(*n as i64) } else { s.serialize_f64(*n) }
}
fn numero_op<S: serde::Serializer>(n: &Option<f64>, s: S) -> Result<S::Ok, S::Error> {
    match n {
        Some(n) => numero(n, s),
        None => s.serialize_none(),
    }
}

macro_rules! cosa {
    ($n:ident { $($t:ident)* ; $($num:ident)* ; $($op:ident)* ; $($opn:ident)* ; $($otro:ident : $ty:ty),* $(,)? ; $($oj:ident)* }) => {
        #[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
        pub struct $n {
            $(#[serde(default, deserialize_with = "flojo")] pub $t: String,)*
            $(#[serde(default, deserialize_with = "flojo", serialize_with = "numero")] pub $num: f64,)*
            $(#[serde(default, deserialize_with = "opcional", skip_serializing_if = "Option::is_none")] pub $op: Option<String>,)*
            $(#[serde(default, deserialize_with = "opcional", serialize_with = "numero_op", skip_serializing_if = "Option::is_none")] pub $opn: Option<f64>,)*
            $(#[serde(default, deserialize_with = "flojo")] pub $otro: $ty,)*
            $(#[serde(default, skip_serializing_if = "Option::is_none")] pub $oj: Option<Value>,)*
        }
    };
}

// textos ; números ; textos que pueden faltar ; números que pueden faltar ; otros ; JSON libre
cosa!(Empleado { id nombre_completo email rol creado_en ; ; username password avatar_url ; ; activo: bool ; });
cosa!(Categoria { id nombre color_etiqueta ; ; ; ; activa: bool ; });
cosa!(Producto { id sku nombre categoria_id unidad_medida creado_en ; precio_venta stock_actual stock_minimo ;
    color_etiqueta proveedor descripcion codigo_barras imagen_url por_revisar ; precio_compra costo ; activo: bool ; });
cosa!(Cliente { id nombre_completo telefono creado_en ; ; email notas banos_id ; ; activo: bool ; });
cosa!(Mascota { id cliente_id nombre especie raza ; ; fecha_nacimiento notas banos_id foto_url ; ; ; });
cosa!(Cita { id cliente_id mascota_id tipo_servicio servicio fecha hora estado color_etiqueta creado_por creado_en ; duracion_min ; notas ; ; urgente: bool ; });
cosa!(TurnoCaja { id empleado_id abierto_en estado ; monto_inicial ; cerrado_en notas_cierre ;
    efectivo_esperado efectivo_contado diferencia apertura_billetes apertura_monedas efectivo_por_sacar efectivo_sacado banos_efectivo ; ; conteo_apertura conteo_cierre });
cosa!(VentaItem { id venta_id producto_id nombre_producto ; cantidad precio_unitario ; ; subtotal descuento costo_unitario ; ; });
cosa!(Pago { id venta_id metodo ; monto ; referencia ; ; ; });
cosa!(Venta { id numero fecha_hora empleado_id turno_id estado ; total ; cliente_id anulada_por motivo_anulacion anulada_en ;
    subtotal descuento domicilio ; items: Vec<VentaItem>, pagos: Vec<Pago> ; });
cosa!(DevolucionItem { id devolucion_id venta_item_id producto_id nombre_producto destino ; cantidad ; ; ; ; });
cosa!(Devolucion { id venta_id turno_id empleado_id motivo metodo_reembolso fecha_hora ; total ; ; ; items: Vec<DevolucionItem> ; });
cosa!(MovimientoFiado { id cliente_id tipo nota empleado_id creado_en ; monto ; venta_id devolucion_id metodo ; ; ; });
cosa!(MovimientoInventario { id producto_id tipo motivo empleado_id creado_en ; cantidad stock_resultante ; venta_id ; ; ; });
cosa!(AuditoriaLog { id empleado_id empleado_nombre accion entidad entidad_id detalle creado_en ; ; ; monto ; ; });
cosa!(Gasto { id fecha detalle empleado_id creado_en ; valor ; ; ; ; });
cosa!(PagoProveedor { id fecha proveedor caja metodo empleado_id creado_en ; valor ; ; ; ; });
cosa!(Cuadre { id fecha banos_origen empleado_id creado_en ; total_banos ; notas ; transferencias datafono banos_efectivo ; ; banos_detalle resumen });
cosa!(RevisionTransferencia { id origen estado empleado_id empleado_nombre revisado_en ; ; nota ; ; ; });
cosa!(Recordatorio { id texto cuando origen creado_en estado ; ; chat_id creado_por avisado_en dicho ; ; ; });
cosa!(CambioPrecio { id producto_id fecha origen empleado_id empleado_nombre ; ; nota ; compra_antes compra venta_antes venta ; ; });

impl Producto {
    /// Lo que costó (precio de compra o costo), si se sabe
    pub fn lo_que_costo(&self) -> Option<f64> {
        self.precio_compra.or(self.costo)
    }
}
impl VentaItem {
    pub fn neto(&self) -> f64 {
        self.subtotal.unwrap_or(self.precio_unitario * self.cantidad)
    }
}

/// Un cambio en la base de datos. Lo mismo que se guarda se le manda a la pantalla.
#[derive(Debug, Clone)]
pub enum Op {
    Poner(&'static str, Value),
    Borrar(&'static str, String),
    Ajuste(String, Value),
}
impl Op {
    pub fn poner<T: Serialize>(tabla: &'static str, fila: &T) -> Op {
        Op::Poner(tabla, serde_json::to_value(fila).unwrap_or(Value::Null))
    }
    pub fn a_json(&self) -> Value {
        match self {
            Op::Poner(t, f) => serde_json::json!({ "tipo": "upsert", "tabla": t, "fila": f }),
            Op::Borrar(t, id) => serde_json::json!({ "tipo": "borrar", "tabla": t, "id": id }),
            Op::Ajuste(c, v) => serde_json::json!({ "tipo": "config", "clave": c, "valor": v }),
        }
    }
}

/// Junta los campos de `cambios` encima de una fila (como `{...fila, ...cambios}`; null o ausente borra)
pub fn mezclar(fila: &mut Map<String, Value>, cambios: &Map<String, Value>) {
    for (k, v) in cambios {
        if v.is_null() {
            fila.remove(k);
        } else {
            fila.insert(k.clone(), v.clone());
        }
    }
}
