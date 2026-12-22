//! Notificaciones de Windows (las que salen abajo a la derecha). Windows solo las muestra si el
//! programa tiene un acceso directo en el menú Inicio con su identificador: se crea solo.
use std::path::Path;
use std::sync::Mutex;
use windows::core::{Interface, HSTRING};
use windows::Data::Xml::Dom::XmlDocument;
use windows::Foundation::TypedEventHandler;
use windows::Win32::Storage::EnhancedStorage::PKEY_AppUserModel_ID;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, STGM_READ};
use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::{IShellLinkW, SetCurrentProcessExplicitAppUserModelID, ShellLink};
use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

const ID: &str = "com.nunopetshop.pos";

/// Antes de crear la ventana, para que la barra de tareas la reconozca
pub fn identificar() {
    unsafe { SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(ID)).ok() };
}
pub fn preparar() {
    unsafe { _ = CoInitializeEx(None, COINIT_MULTITHREADED) };
    // Sin acceso directo igual quedan el aviso dentro de la app y el de Telegram
    if std::env::var_os("NUNO_BASE").is_none() || std::env::var_os("NUNO_ACCESO").is_some() {
        acceso_directo().ok();
    }
}
fn acceso_directo() -> Result<(), Box<dyn std::error::Error>> {
    let exe = std::env::current_exe()?;
    let carpeta = Path::new(&std::env::var_os("APPDATA").ok_or("sin APPDATA")?).join(r"Microsoft\Windows\Start Menu\Programs");
    let lnk = HSTRING::from(carpeta.join("NUNO Pet Shop.lnk").as_os_str());
    unsafe {
        let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let archivo: IPersistFile = l.cast()?;
        // Si ya apunta aquí no se toca; si la carpeta del programa cambió de lugar, se actualiza
        if archivo.Load(&lnk, STGM_READ).is_ok() {
            let mut b = [0u16; 1024];
            l.GetPath(&mut b, std::ptr::null_mut(), 0).ok();
            let ya = String::from_utf16_lossy(&b[..b.iter().position(|x| *x == 0).unwrap_or(0)]);
            if ya.eq_ignore_ascii_case(&exe.to_string_lossy()) && l.cast::<IPropertyStore>()?.GetValue(&PKEY_AppUserModel_ID).is_ok_and(|v| v.to_string() == ID) {
                return Ok(());
            }
        }
        std::fs::create_dir_all(&carpeta)?;
        let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        l.SetPath(&HSTRING::from(exe.as_os_str()))?;
        l.SetWorkingDirectory(&HSTRING::from(exe.parent().ok_or("sin carpeta")?.as_os_str()))?;
        l.SetDescription(&HSTRING::from("NUNO Pet Shop"))?;
        let p: IPropertyStore = l.cast()?;
        p.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(ID))?;
        p.Commit()?;
        l.cast::<IPersistFile>()?.Save(&lnk, true)?;
    }
    Ok(())
}

/// Las últimas se guardan para que Windows pueda avisar cuando las toquen
static VIVAS: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());

pub fn mostrar(titulo: &str, cuerpo: &str, tocada: impl Fn() + Send + 'static) -> Result<(), String> {
    let limpio = |t: &str, n: usize| t.chars().take(n).filter(|c| *c == '\n' || !c.is_control()).collect::<String>().replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let titulo = limpio(titulo, 120);
    let xml = format!(
        r#"<toast scenario="reminder" launch="ver"><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual><actions><action content="Ver" arguments="ver" activationType="foreground"/><action content="" arguments="dismiss" activationType="system"/></actions></toast>"#,
        if titulo.is_empty() { "NUNO Pet Shop" } else { &titulo },
        limpio(cuerpo, 400)
    );
    let mostrar = || -> windows::core::Result<()> {
        let d = XmlDocument::new()?;
        d.LoadXml(&HSTRING::from(xml))?;
        let n = ToastNotification::CreateToastNotification(&d)?;
        n.Activated(&TypedEventHandler::new(move |_, _| {
            tocada();
            Ok(())
        }))?;
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(ID))?.Show(&n)?;
        let mut v = VIVAS.lock().unwrap_or_else(|e| e.into_inner());
        v.push(n);
        let sobran = v.len().saturating_sub(20);
        v.drain(..sobran);
        Ok(())
    };
    mostrar().map_err(|e| format!("Windows no mostró la notificación: {}", e.message()))
}
