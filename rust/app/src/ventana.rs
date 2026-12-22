//! Abre la ventana, le pasa a Rust lo que piden las pantallas y les avisa lo que cambia.
use crate::{avisos, imprimir, sistema};
use nuno_nucleo::app::{Lugares, Nuno};
use nuno_nucleo::comun::Pantalla;
use serde_json::{json, Value};
use std::borrow::Cow;
use std::io::{Cursor, Read};
use std::path::PathBuf;
use std::sync::mpsc::Sender;
use std::sync::{Arc, OnceLock};
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::platform::windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows};
use tao::window::{Icon, UserAttentionType, WindowBuilder};
use webview2_com::ProcessFailedEventHandler;
use wry::http::{header, Request, Response};
use wry::{MemoryUsageLevel, NewWindowResponse, RequestAsyncResponder, WebContext, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

const ROSADO: (u8, u8, u8, u8) = (0xfb, 0xcf, 0xe8, 255);
const INICIO: &str = "http://nuno.localhost/";
const WEB: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/web.zip"));

/// Lo que solo puede hacer el hilo de la ventana
pub enum Pide {
    Js(String),
    Minimizar,
    Maximizar,
    Cerrar,
    /// Tocaron una notificación: se muestra la caja y la campanita
    Abrir,
    Parpadear,
    Recargar,
    Imprimir(imprimir::Trabajo, Sender<Value>),
    /// El recibo terminó de cargar, ya se midió, o ya salió
    Hoja(u32, imprimir::Paso),
}

/// Lo que el núcleo necesita de la ventana
struct Windows {
    pide: EventLoopProxy<Pide>,
    hwnd: OnceLock<isize>,
    base: PathBuf,
}
impl Windows {
    fn manda(&self, p: Pide) {
        self.pide.send_event(p).ok();
    }
    fn dialogo(&self, titulo: &str) -> rfd::FileDialog {
        rfd::FileDialog::new().set_title(titulo).set_parent(&sistema::Dueno(self.hwnd.get().copied().unwrap_or(0)))
    }
}
impl Pantalla for Windows {
    fn evento(&self, nombre: &str, dato: Value) {
        self.manda(Pide::Js(format!("window.__nuno_evento?.({},{dato})", json!(nombre))));
    }
    fn guardar_como(&self, titulo: &str, nombre: &str, (tipo, ext): (&str, &[&str])) -> Option<PathBuf> {
        self.dialogo(titulo).set_file_name(nombre).add_filter(tipo, ext).save_file()
    }
    fn elegir_archivo(&self, titulo: &str, (tipo, ext): (&str, &[&str])) -> Option<PathBuf> {
        self.dialogo(titulo).add_filter(tipo, ext).pick_file()
    }
    fn elegir_carpeta(&self, titulo: &str) -> Option<PathBuf> {
        self.dialogo(titulo).pick_folder()
    }
    fn hacer(&self, que: &str, a: &Value) -> Value {
        let hwnd = self.hwnd.get().copied().unwrap_or(0);
        let bien = |r: Result<(), String>| r.map_or_else(|e| json!({ "ok": false, "error": e }), |_| json!({ "ok": true }));
        match que {
            "minimizar" => self.manda(Pide::Minimizar),
            "maximizar" => self.manda(Pide::Maximizar),
            "cerrar" => self.manda(Pide::Cerrar),
            "estado" => return json!({ "maximizada": sistema::maximizada(hwnd) }),
            "aviso" => {
                self.manda(Pide::Parpadear);
                let pide = self.pide.clone();
                return bien(avisos::mostrar(a[0].as_str().unwrap_or(""), a[1].as_str().unwrap_or(""), move || {
                    pide.send_event(Pide::Abrir).ok();
                }));
            }
            "abrirEnlace" => sistema::abrir_enlace(a[0].as_str().unwrap_or("")),
            "copiarImagen" => return bien(sistema::copiar_imagen(hwnd, a[0].as_str().unwrap_or(""))),
            "imprimir" => return imprimir::pedir(hwnd, a, |t, tx| self.manda(Pide::Imprimir(t, tx))),
            _ => return json!({ "ok": false, "error": format!("No existe {que} en {}", self.base.display()) }),
        }
        json!({ "ok": true })
    }
}

/// Un archivo de las pantallas, que van comprimidas dentro del .exe
fn web(nombre: &str) -> Option<Vec<u8>> {
    let mut z = zip::ZipArchive::new(Cursor::new(WEB)).ok()?;
    let mut f = z.by_name(nombre).ok()?;
    let mut b = Vec::with_capacity(f.size() as usize);
    f.read_to_end(&mut b).ok()?;
    Some(b)
}

fn contestar(n: &Nuno, q: Request<Vec<u8>>, r: RequestAsyncResponder) {
    let rango = q.headers().get(header::RANGE).and_then(|x| x.to_str().ok()).map(String::from);
    let camino = q.uri().path_and_query().map_or("/", |x| x.as_str()).to_string();
    let x = n.servir(&camino, rango.as_deref(), q.body(), &web);
    let mut p = Response::builder()
        .status(x.estado)
        .header(header::CONTENT_TYPE, x.tipo)
        .header(header::CACHE_CONTROL, if x.guardar { "max-age=31536000, immutable" } else { "no-store" });
    if let Some(x) = x.rango {
        p = p.header(header::CONTENT_RANGE, x);
    }
    r.respond(p.body(Cow::Owned::<[u8]>(x.cuerpo)).expect("respuesta"));
}

pub fn abrir() {
    let base = std::env::var_os("NUNO_BASE").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("nuno-pet-shop"));
    std::fs::create_dir_all(&base).ok();
    let fallo = base.join("ultimo-fallo.txt");
    std::panic::set_hook(Box::new(move |i| {
        std::fs::write(&fallo, format!("{i}\n{}", std::backtrace::Backtrace::force_capture())).ok();
    }));
    // Una sola a la vez, y nunca junto con la versión anterior: usan la misma base de datos
    let Some(_candado) = sistema::Candado::tomar(&base) else {
        if !sistema::traer_al_frente() {
            sistema::error("NUNO Pet Shop ya está abierto (puede ser la versión anterior). Ciérralo y vuelve a abrir.");
        }
        return;
    };
    avisos::identificar();
    let ciclo = EventLoopBuilder::<Pide>::with_user_event().build();
    let pide = ciclo.create_proxy();
    let windows = Arc::new(Windows { pide: pide.clone(), hwnd: OnceLock::new(), base: base.clone() });
    let lugares = Lugares::en(&base);
    let datos = lugares.datos.clone();
    // La base de datos se abre mientras Windows arma la ventana
    let abre = {
        let w = windows.clone();
        std::thread::spawn(move || Nuno::abrir(lugares, env!("CARGO_PKG_VERSION"), w))
    };
    let icono = Icon::from_resource(1, None).ok();
    let v = WindowBuilder::new()
        .with_title("NUNO Pet Shop")
        .with_window_classname(sistema::CLASE)
        .with_inner_size(LogicalSize::new(1366.0, 860.0))
        .with_min_inner_size(LogicalSize::new(1024.0, 700.0))
        .with_decorations(false)
        .with_maximized(true)
        .with_background_color(ROSADO)
        .with_taskbar_icon(icono.clone())
        .with_window_icon(icono)
        .build(&ciclo)
        .expect("ventana");
    windows.hwnd.set(v.hwnd()).ok();
    let n = match abre.join().unwrap_or_else(|_| Err("El programa falló al abrir.".into())) {
        Ok(n) => n,
        Err(e) => return sistema::error(&format!("No se pudo abrir la base de datos en {}.\n\n{e}", datos.display())),
    };
    std::thread::spawn(avisos::preparar);

    let mut contexto = WebContext::new(Some(base.join("ventana")));
    let atiende = n.clone();
    let w = WebViewBuilder::new_with_web_context(&mut contexto)
        .with_background_color(ROSADO)
        .with_additional_browser_args(sistema::opciones_web())
        .with_devtools(false)
        .with_browser_accelerator_keys(false) // Ctrl+P y F5 son de la caja, no del navegador
        .with_default_context_menus(false)
        .with_general_autofill_enabled(false)
        .with_asynchronous_custom_protocol("nuno".into(), move |_, q, r| {
            let n = atiende.clone();
            std::thread::spawn(move || contestar(&n, q, r));
        })
        // Los enlaces (WhatsApp, Telegram…) se abren en el navegador de siempre
        .with_new_window_req_handler(|url, _| {
            sistema::abrir_enlace(&url);
            NewWindowResponse::Deny
        })
        .with_navigation_handler(|url| url.starts_with(INICIO) || url == "nuno://localhost" || url.starts_with("nuno://localhost/"))
        .with_url("nuno://localhost/")
        .build(&v);
    let w = match w {
        Ok(w) => w,
        Err(e) => return sistema::falta_webview(&e.to_string()),
    };
    // Si se cae el dibujante de la pantalla, se vuelve a cargar (los datos están en Rust)
    let otra = pide.clone();
    unsafe {
        let mut t = 0;
        w.webview()
            .add_ProcessFailed(
                &ProcessFailedEventHandler::create(Box::new(move |_, _| {
                    otra.send_event(Pide::Recargar).ok();
                    Ok(())
                })),
                &mut t,
            )
            .ok();
    }

    let mut hojas = imprimir::Hojas::default();
    let mut grande = v.is_maximized();
    let mut escondida = false;
    ciclo.run(move |e, destino, control| {
        *control = ControlFlow::Wait;
        match e {
            Event::UserEvent(p) => match p {
                Pide::Js(x) => _ = w.evaluate_script(&x),
                Pide::Minimizar => v.set_minimized(true),
                Pide::Maximizar => v.set_maximized(!v.is_maximized()),
                Pide::Cerrar => *control = ControlFlow::Exit,
                Pide::Abrir => {
                    v.set_minimized(false);
                    v.set_focus();
                    w.evaluate_script("window.__nuno_evento?.('aviso:abrir',null)").ok();
                }
                Pide::Parpadear if !v.is_focused() => v.request_user_attention(Some(UserAttentionType::Critical)),
                Pide::Parpadear => {}
                Pide::Recargar => _ = w.reload(),
                Pide::Imprimir(t, tx) => hojas.nueva(destino, &mut contexto, &pide, t, tx),
                Pide::Hoja(id, paso) => hojas.seguir(id, paso, &pide),
            },
            Event::WindowEvent { event, window_id, .. } if window_id == v.id() => match event {
                WindowEvent::CloseRequested => *control = ControlFlow::Exit,
                WindowEvent::Focused(true) => v.request_user_attention(None),
                WindowEvent::Resized(_) => {
                    if v.is_minimized() != escondida {
                        escondida = !escondida;
                        // Minimizada gasta mucha menos memoria
                        w.set_memory_usage_level(if escondida { MemoryUsageLevel::Low } else { MemoryUsageLevel::Normal }).ok();
                    }
                    if !escondida && v.is_maximized() != grande {
                        grande = !grande;
                        w.evaluate_script(&format!("window.__nuno_evento?.('ventana:maximizada',{grande})")).ok();
                    }
                }
                _ => {}
            },
            // También cuando se apaga el computador: desde aquí corren los 20 minutos de la sesión
            Event::LoopDestroyed => n.cerrar(),
            _ => {}
        }
    })
}
