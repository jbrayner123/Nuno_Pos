//! Lo que se le pide directo a Windows.
use base64::Engine;
use std::fs::File;
use std::os::windows::fs::OpenOptionsExt;
use std::path::Path;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND};
use windows::Win32::Storage::FileSystem::{FILE_FLAG_DELETE_ON_CLOSE, FILE_SHARE_READ};
use windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Ole::CF_DIB;
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, IsIconic, IsZoomed, MessageBoxW, SetForegroundWindow, ShowWindow, IDOK, MB_ICONERROR, MB_OK, MB_OKCANCEL, SW_RESTORE, SW_SHOWNORMAL,
};
use wry::raw_window_handle::{DisplayHandle, HandleError, HasDisplayHandle, HasWindowHandle, RawWindowHandle, Win32WindowHandle, WindowHandle};

pub const CLASE: &str = "NunoPetShop";

/// Cómo se abre WebView2 (igual en todas las ventanas, porque comparten carpeta). Las pruebas piden un puerto para manejarlo.
pub fn opciones_web() -> String {
    let base = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";
    match std::env::var("NUNO_PUERTO_PRUEBA").ok().and_then(|p| p.parse::<u16>().ok()) {
        Some(p) => format!("{base} --remote-debugging-port={p}"),
        None => base.into(),
    }
}
pub fn hwnd(h: isize) -> HWND {
    HWND(h as *mut _)
}

/// La ventana de la caja, para que los diálogos salgan encima de ella
pub struct Dueno(pub isize);
impl HasWindowHandle for Dueno {
    fn window_handle(&self) -> Result<WindowHandle<'_>, HandleError> {
        let h = Win32WindowHandle::new(std::num::NonZeroIsize::new(self.0).ok_or(HandleError::Unavailable)?);
        Ok(unsafe { WindowHandle::borrow_raw(RawWindowHandle::Win32(h)) })
    }
}
impl HasDisplayHandle for Dueno {
    fn display_handle(&self) -> Result<DisplayHandle<'_>, HandleError> {
        Ok(DisplayHandle::windows())
    }
}

/// El mismo candado que usa la versión anterior (Electron): con una abierta, la otra no abre
pub struct Candado(#[allow(dead_code)] File);
impl Candado {
    pub fn tomar(base: &Path) -> Option<Candado> {
        File::options().write(true).create(true).truncate(true).share_mode(FILE_SHARE_READ.0).custom_flags(FILE_FLAG_DELETE_ON_CLOSE.0).open(base.join("lockfile")).ok().map(Candado)
    }
}

pub fn traer_al_frente() -> bool {
    unsafe {
        let Ok(h) = FindWindowW(&HSTRING::from(CLASE), PCWSTR::null()) else { return false };
        if IsIconic(h).as_bool() {
            _ = ShowWindow(h, SW_RESTORE);
        }
        _ = SetForegroundWindow(h);
        true
    }
}
pub fn maximizada(h: isize) -> bool {
    unsafe { IsZoomed(hwnd(h)).as_bool() }
}
pub fn error(m: &str) {
    unsafe { MessageBoxW(None, &HSTRING::from(m), w!("NUNO Pet Shop"), MB_OK | MB_ICONERROR) };
}
pub fn abrir_enlace(url: &str) {
    if url.starts_with("https://") || url.starts_with("http://") {
        unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), None, None, SW_SHOWNORMAL) };
    }
}
/// Windows 11 y casi todos los Windows 10 ya lo traen; si falta, se ofrece bajarlo de Microsoft
pub fn falta_webview(e: &str) {
    let m = format!("No se pudo abrir la ventana. Casi siempre es porque falta WebView2, un componente gratis de Microsoft.\n\nToca Aceptar para bajarlo, instálalo y vuelve a abrir NUNO Pet Shop.\n\n({e})");
    if unsafe { MessageBoxW(None, &HSTRING::from(m), w!("NUNO Pet Shop"), MB_OKCANCEL | MB_ICONERROR) } == IDOK {
        abrir_enlace("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
    }
}

/// Deja el recibo en el portapapeles: como PNG (WhatsApp, navegadores) y como imagen de Windows (lo demás)
pub fn copiar_imagen(h: isize, url: &str) -> Result<(), String> {
    let png = url.strip_prefix("data:image/png;base64,").and_then(|x| base64::engine::general_purpose::STANDARD.decode(x).ok()).ok_or("Imagen no válida.")?;
    let dib = a_dib(&png).ok_or("Imagen no válida.")?;
    let copiar = || -> windows::core::Result<()> {
        unsafe {
            // Otro programa puede tenerlo ocupado un instante
            let mut veces = 0;
            while let Err(e) = OpenClipboard(Some(hwnd(h))) {
                veces += 1;
                if veces > 10 {
                    return Err(e);
                }
                std::thread::sleep(std::time::Duration::from_millis(30));
            }
            let r = EmptyClipboard().and_then(|_| poner(RegisterClipboardFormatW(w!("PNG")), &png)).and_then(|_| poner(CF_DIB.0.into(), &dib));
            CloseClipboard().ok();
            r
        }
    };
    copiar().map_err(|e| format!("No se pudo copiar la imagen: {}", e.message()))
}
unsafe fn poner(formato: u32, b: &[u8]) -> windows::core::Result<()> {
    let m: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, b.len())?;
    std::ptr::copy_nonoverlapping(b.as_ptr(), GlobalLock(m).cast(), b.len());
    GlobalUnlock(m).ok();
    // Si lo recibe, la memoria ya es de Windows
    if let Err(e) = SetClipboardData(formato, Some(HANDLE(m.0))) {
        GlobalFree(Some(m)).ok();
        return Err(e);
    }
    Ok(())
}
/// PNG → mapa de bits de Windows de 24 bits, de abajo hacia arriba y sobre blanco
fn a_dib(b: &[u8]) -> Option<Vec<u8>> {
    let mut d = png::Decoder::new(std::io::Cursor::new(b));
    d.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut l = d.read_info().ok()?;
    let mut p = vec![0; l.output_buffer_size()?];
    let i = l.next_frame(&mut p).ok()?;
    let (an, al, c) = (i.width as usize, i.height as usize, i.color_type.samples());
    let fila = (an * 3).div_ceil(4) * 4;
    let mut r = Vec::with_capacity(40 + fila * al);
    for x in [40, an as u32, al as u32, 1 | 24 << 16, 0, (fila * al) as u32, 7559, 7559, 0, 0] {
        r.extend(x.to_le_bytes());
    }
    for y in (0..al).rev() {
        for x in p[y * i.line_size..].chunks_exact(c).take(an) {
            let (rgb, a) = if c == 4 { ([x[0], x[1], x[2]], x[3]) } else { ([x[0]; 3], x[c - 1]) };
            r.extend(rgb.iter().rev().map(|v| ((*v as u32 * a as u32 + 255 * (255 - a as u32)) / 255) as u8));
        }
        r.resize(40 + fila * (al - y), 0);
    }
    Some(r)
}
