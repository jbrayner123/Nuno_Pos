//! Envío "RAW" al administrador de impresión de Windows: los bytes ESC/POS
//! llegan a la impresora sin pasar por el dibujo del driver.

use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::{GetLastError, HANDLE};
use windows_sys::Win32::Graphics::Printing::*;

fn ancho(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn de_ancho(p: *const u16) -> String {
    if p.is_null() {
        return String::new();
    }
    let mut n = 0;
    while *p.add(n) != 0 {
        n += 1;
    }
    String::from_utf16_lossy(std::slice::from_raw_parts(p, n))
}

pub fn predeterminada() -> Option<String> {
    unsafe {
        let mut n: u32 = 0;
        GetDefaultPrinterW(null_mut(), &mut n);
        if n == 0 {
            return None;
        }
        let mut buf = vec![0u16; n as usize];
        if GetDefaultPrinterW(buf.as_mut_ptr(), &mut n) == 0 {
            return None;
        }
        Some(de_ancho(buf.as_ptr()))
    }
}

pub fn listar() -> Result<Vec<String>, String> {
    unsafe {
        let banderas = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        let (mut necesita, mut cuantas) = (0u32, 0u32);
        EnumPrintersW(banderas, null(), 4, null_mut(), 0, &mut necesita, &mut cuantas);
        if necesita == 0 {
            return Ok(Vec::new());
        }
        // Buffer alineado para las estructuras PRINTER_INFO_4W
        let mut buf = vec![0u64; (necesita as usize).div_ceil(8)];
        if EnumPrintersW(banderas, null(), 4, buf.as_mut_ptr() as *mut u8, necesita, &mut necesita, &mut cuantas) == 0 {
            return Err(format!("Windows no dio la lista de impresoras (error {}).", GetLastError()));
        }
        let info = buf.as_ptr() as *const PRINTER_INFO_4W;
        Ok((0..cuantas as usize).map(|i| de_ancho((*info.add(i)).pPrinterName)).collect())
    }
}

pub fn enviar_raw(nombre: &str, bytes: &[u8], documento: &str) -> Result<(), String> {
    unsafe {
        let nombre_w = ancho(nombre);
        let mut h: HANDLE = null_mut();
        if OpenPrinterW(nombre_w.as_ptr(), &mut h, null()) == 0 {
            return Err(format!("No se encontró la impresora \"{nombre}\" en Windows."));
        }
        let resultado = (|| {
            let mut doc_w = ancho(documento);
            // RAW sirve en casi todos los drivers; los drivers nuevos (v4) piden XPS_PASS
            let mut iniciado = false;
            for tipo in ["RAW", "XPS_PASS"] {
                let mut tipo_w = ancho(tipo);
                let info = DOC_INFO_1W { pDocName: doc_w.as_mut_ptr(), pOutputFile: null_mut(), pDatatype: tipo_w.as_mut_ptr() };
                if StartDocPrinterW(h, 1, &info as *const DOC_INFO_1W) != 0 {
                    iniciado = true;
                    break;
                }
            }
            if !iniciado {
                return Err(format!(
                    "El driver de \"{nombre}\" no acepta impresión directa (error {}). Prueba con el driver \"Generic / Text Only\".",
                    GetLastError()
                ));
            }
            StartPagePrinter(h);
            let mut escritos: u32 = 0;
            let ok = WritePrinter(h, bytes.as_ptr() as *const _, bytes.len() as u32, &mut escritos);
            EndPagePrinter(h);
            EndDocPrinter(h);
            if ok == 0 || escritos as usize != bytes.len() {
                return Err(format!("La impresora \"{nombre}\" no recibió todo (error {}).", GetLastError()));
            }
            Ok(())
        })();
        ClosePrinter(h);
        resultado
    }
}
