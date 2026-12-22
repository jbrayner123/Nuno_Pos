//! NUNO Pet Shop: la ventana. Todo lo demás está en `nuno-nucleo`.
#![windows_subsystem = "windows"]

#[cfg(windows)]
mod avisos;
#[cfg(windows)]
mod imprimir;
#[cfg(windows)]
mod sistema;
#[cfg(windows)]
mod ventana;

fn main() {
    #[cfg(windows)]
    ventana::abrir();
    #[cfg(not(windows))]
    eprintln!("La ventana solo funciona en Windows. Para probar aquí: nuno-pruebas servir <carpeta> <puerto>");
}
