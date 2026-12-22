//! Lo que comparten todas las partes: los datos de la tienda y cómo avisarle a la pantalla.
use crate::tienda::Tienda;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex, MutexGuard};

pub fn mio<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Lo que solo puede hacer la ventana
pub trait Pantalla: Send + Sync {
    /// Le avisa algo a la pantalla (no espera respuesta)
    fn evento(&self, nombre: &str, dato: Value);
    fn guardar_como(&self, titulo: &str, nombre: &str, tipo: (&str, &[&str])) -> Option<PathBuf>;
    fn elegir_archivo(&self, titulo: &str, tipo: (&str, &[&str])) -> Option<PathBuf>;
    fn elegir_carpeta(&self, titulo: &str) -> Option<PathBuf>;
    /// Todo lo demás que depende de la ventana: imprimir, notificaciones de Windows, minimizar…
    fn hacer(&self, que: &str, a: &Value) -> Value;
}

/// Lo que se hace por detrás, sin que nadie espere
pub enum Tarea {
    Telegram(String),
    RevisarStock,
    /// La base se abrió otra vez: el stock de ahora es el nuevo punto de partida
    StockNuevo,
    Copia,
    /// Terminó de conectarse (o no) con Google Drive
    Drive(bool),
}

pub struct Comun {
    tienda: Mutex<Tienda>,
    pub pantalla: Arc<dyn Pantalla>,
    tareas: Mutex<Sender<Tarea>>,
}

impl Comun {
    pub fn nuevo(tienda: Tienda, pantalla: Arc<dyn Pantalla>) -> (Arc<Comun>, Receiver<Tarea>) {
        let (t, r) = channel();
        (Arc::new(Comun { tienda: Mutex::new(tienda), pantalla, tareas: Mutex::new(t) }), r)
    }
    pub fn encargar(&self, t: Tarea) {
        mio(&self.tareas).send(t).ok();
    }
    /// Usa los datos. Si algo cambió, la pantalla se entera (ella pide los cambios, en orden).
    pub fn con<T>(&self, f: impl FnOnce(&mut Tienda) -> T) -> T {
        self.usar(f, false).0
    }
    /// Lo mismo, pero devuelve también los cambios: la pantalla los recibe junto con la respuesta
    pub fn con_cambios<T>(&self, f: impl FnOnce(&mut Tienda) -> T) -> (T, Vec<Value>) {
        self.usar(f, true)
    }
    fn usar<T>(&self, f: impl FnOnce(&mut Tienda) -> T, llevar: bool) -> (T, Vec<Value>) {
        let mut t = mio(&self.tienda);
        let habia = t.cambios.len();
        let r = f(&mut t);
        let nuevos = t.cambios.get(habia..).unwrap_or(&[]);
        let avisar = !nuevos.is_empty() && !llevar;
        if nuevos.iter().any(|c| c["tabla"] == "productos") {
            self.encargar(Tarea::RevisarStock);
        }
        if nuevos.iter().any(|c| c["tabla"] == "turnos_caja" && c["fila"]["estado"] == "cerrado") {
            self.encargar(Tarea::Copia);
        }
        for m in std::mem::take(&mut t.por_telegram) {
            self.encargar(Tarea::Telegram(m));
        }
        let cambios = if llevar { std::mem::take(&mut t.cambios) } else { Vec::new() };
        drop(t);
        if avisar {
            self.pantalla.evento("cambios", Value::Null);
        }
        (r, cambios)
    }
}
