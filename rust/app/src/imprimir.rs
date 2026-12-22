//! Imprime el recibo en cualquier impresora instalada en Windows: se arma en una hoja que no se ve
//! del ancho del papel, se mide y se manda sin preguntar nada.
use crate::sistema::{hwnd, opciones_web};
use crate::ventana::Pide;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::mpsc::{channel, Sender};
use std::time::Duration;
use tao::dpi::LogicalSize;
use tao::event_loop::{EventLoopProxy, EventLoopWindowTarget};
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Window, WindowBuilder};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment6, ICoreWebView2PrintSettings2, ICoreWebView2_16, COREWEBVIEW2_PRINT_MEDIA_SIZE_CUSTOM, COREWEBVIEW2_PRINT_STATUS_SUCCEEDED,
};
use webview2_com::PrintCompletedHandler;
use windows::core::{Interface, HSTRING};
use windows::Win32::Foundation::GlobalFree;
use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};
use windows::Win32::UI::Controls::Dialogs::{PrintDlgW, DEVNAMES, PD_HIDEPRINTTOFILE, PD_NOPAGENUMS, PD_NOSELECTION, PD_USEDEVMODECOPIESANDCOLLATE, PRINTDLGW};
use wry::{PageLoadEvent, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

pub struct Trabajo {
    html: String,
    impresora: String,
    ancho_mm: f64,
    copias: i32,
}
pub enum Paso {
    Cargada,
    Medida(f64),
    Lista(bool),
}

/// Espera a que salga (desde el hilo que atiende a la pantalla)
pub fn pedir(h: isize, a: &Value, manda: impl FnOnce(Trabajo, Sender<Value>)) -> Value {
    let o = &a[1];
    let mut impresora = o["impresora"].as_str().unwrap_or("").to_string();
    // Sin impresora elegida se muestra la ventana de Windows para escogerla
    if impresora.is_empty() {
        match escoger(h) {
            Some(x) => impresora = x,
            None => return json!({ "ok": false, "cancelado": true }),
        }
    }
    let (tx, rx) = channel();
    let error = json!({ "ok": false, "error": format!("No se pudo imprimir en \"{impresora}\". Revisa que esté encendida y con papel.") });
    let t = Trabajo {
        html: a[0].as_str().unwrap_or("").into(),
        impresora,
        ancho_mm: if o["anchoMm"].as_f64() == Some(58.0) { 58.0 } else { 80.0 },
        copias: o["copias"].as_f64().unwrap_or(1.0).clamp(1.0, 5.0) as i32,
    };
    manda(t, tx);
    match rx.recv_timeout(Duration::from_secs(60)) {
        Ok(Value::Bool(true)) => json!({ "ok": true }),
        _ => error,
    }
}

fn escoger(h: isize) -> Option<String> {
    unsafe {
        let mut d = PRINTDLGW { lStructSize: size_of::<PRINTDLGW>() as u32, hwndOwner: hwnd(h), Flags: PD_NOPAGENUMS | PD_NOSELECTION | PD_HIDEPRINTTOFILE | PD_USEDEVMODECOPIESANDCOLLATE, nCopies: 1, ..Default::default() };
        if !PrintDlgW(&mut d).as_bool() {
            return None;
        }
        let nombres = GlobalLock(d.hDevNames) as *const u16;
        let r = (!nombres.is_null()).then(|| {
            let n = nombres.add((*(nombres as *const DEVNAMES)).wDeviceOffset as usize);
            windows::core::PCWSTR(n).to_string().unwrap_or_default()
        });
        GlobalUnlock(d.hDevNames).ok();
        GlobalFree(Some(d.hDevNames)).ok();
        if !d.hDevMode.is_invalid() {
            GlobalFree(Some(d.hDevMode)).ok();
        }
        r.filter(|x| !x.is_empty())
    }
}

struct Hoja {
    trabajo: Trabajo,
    avisa: Sender<Value>,
    w: WebView,
    _v: Window,
}
/// Las hojas que se están imprimiendo
#[derive(Default)]
pub struct Hojas {
    va: u32,
    hojas: HashMap<u32, Hoja>,
}
impl Hojas {
    pub fn nueva(&mut self, ciclo: &EventLoopWindowTarget<Pide>, contexto: &mut WebContext, pide: &EventLoopProxy<Pide>, trabajo: Trabajo, avisa: Sender<Value>) {
        self.va += 1;
        let (id, p) = (self.va, pide.clone());
        let Ok(v) = WindowBuilder::new().with_visible(false).with_skip_taskbar(true).with_decorations(false).with_inner_size(LogicalSize::new((trabajo.ancho_mm * 96.0 / 25.4).round(), 800.0)).build(ciclo) else { return };
        let w = WebViewBuilder::new_with_web_context(contexto)
            .with_additional_browser_args(opciones_web())
            .with_html(&trabajo.html)
            .with_on_page_load_handler(move |e, _| {
                if matches!(e, PageLoadEvent::Finished) {
                    p.send_event(Pide::Hoja(id, Paso::Cargada)).ok();
                }
            })
            .build(&v);
        // Si algo falla se suelta `avisa` y la pantalla dice que no se pudo
        if let Ok(w) = w {
            self.hojas.insert(id, Hoja { trabajo, avisa, w, _v: v });
        }
    }
    pub fn seguir(&mut self, id: u32, paso: Paso, pide: &EventLoopProxy<Pide>) {
        let Some(h) = self.hojas.get(&id) else { return };
        let p = pide.clone();
        match paso {
            Paso::Cargada => {
                let r = h.w.evaluate_script_with_callback("Math.ceil(document.body.getBoundingClientRect().height)", move |x| {
                    p.send_event(Pide::Hoja(id, Paso::Medida(x.parse().unwrap_or(1000.0)))).ok();
                });
                if r.is_err() {
                    self.hojas.remove(&id);
                }
            }
            Paso::Medida(alto) => {
                if h.imprimir(alto, id, p).is_err() {
                    self.hojas.remove(&id);
                }
            }
            Paso::Lista(bien) => {
                h.avisa.send(json!(bien)).ok();
                self.hojas.remove(&id);
            }
        }
    }
}
impl Hoja {
    fn imprimir(&self, alto_px: f64, id: u32, pide: EventLoopProxy<Pide>) -> windows::core::Result<()> {
        unsafe {
            let s: ICoreWebView2PrintSettings2 = self.w.environment().cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?.cast()?;
            s.SetPrinterName(&HSTRING::from(&self.trabajo.impresora))?;
            s.SetCopies(self.trabajo.copias)?;
            // Papel del ancho del rollo y del alto exacto del recibo (mínimo 5 cm), sin márgenes ni encabezado
            s.SetMediaSize(COREWEBVIEW2_PRINT_MEDIA_SIZE_CUSTOM)?;
            s.SetPageWidth(self.trabajo.ancho_mm / 25.4)?;
            s.SetPageHeight(((alto_px + 8.0) / 96.0).max(50.0 / 25.4))?;
            s.SetMarginTop(0.0)?;
            s.SetMarginBottom(0.0)?;
            s.SetMarginLeft(0.0)?;
            s.SetMarginRight(0.0)?;
            s.SetShouldPrintBackgrounds(true)?;
            s.SetShouldPrintHeaderAndFooter(false)?;
            self.w.webview().cast::<ICoreWebView2_16>()?.Print(
                &s,
                &PrintCompletedHandler::create(Box::new(move |r, estado| {
                    pide.send_event(Pide::Hoja(id, Paso::Lista(r.is_ok() && estado == COREWEBVIEW2_PRINT_STATUS_SUCCEEDED))).ok();
                    Ok(())
                })),
            )
        }
    }
}
