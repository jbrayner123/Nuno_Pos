// Notificaciones de Windows (las que salen abajo a la derecha, junto al reloj).
// Las usan los recordatorios. Al tocar la notificación se abre la caja y la campanita.
//
// Windows solo muestra notificaciones de programas que tengan un acceso directo en
// el menú Inicio con su "AppUserModelId". Como la app se entrega en .zip (sin
// instalador), ese acceso directo se crea solo la primera vez que se abre.
const fs = require('node:fs');
const path = require('node:path');

const ID_APP = 'com.nunopetshop.pos';

const prepararAvisosWindows = ({ app, shell }) => {
  if (process.platform !== 'win32') return;
  try {
    app.setAppUserModelId(ID_APP);
    if (!app.isPackaged) return;
    const carpeta = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const acceso = path.join(carpeta, 'NUNO Pet Shop.lnk');
    const datos = { target: process.execPath, cwd: path.dirname(process.execPath), appUserModelId: ID_APP, description: 'NUNO Pet Shop' };
    // Si la carpeta de la app cambió de lugar, el acceso directo se actualiza
    let igual = false;
    try {
      const actual = shell.readShortcutLink(acceso);
      igual = actual.target === datos.target && actual.appUserModelId === ID_APP;
    } catch {
      igual = false;
    }
    if (!igual) {
      fs.mkdirSync(carpeta, { recursive: true });
      shell.writeShortcutLink(acceso, fs.existsSync(acceso) ? 'replace' : 'create', datos);
    }
  } catch {
    // Sin acceso directo igual quedan el aviso dentro de la app y el de Telegram
  }
};

const registrarAvisosWindows = ({ ipcMain, Notification, getVentana }) => {
  const abrirVentana = () => {
    const v = getVentana();
    if (!v) return;
    if (v.isMinimized()) v.restore();
    v.show();
    v.focus();
  };
  ipcMain.handle('aviso:windows', (_e, tituloCrudo, cuerpoCrudo) => {
    const titulo = String(tituloCrudo || '').slice(0, 120) || 'NUNO Pet Shop';
    const cuerpo = String(cuerpoCrudo || '').slice(0, 400);
    const v = getVentana();
    // La barra de tareas parpadea hasta que vuelvan a la app
    if (v && !v.isFocused()) v.flashFrame(true);
    if (!Notification.isSupported()) return { ok: false, error: 'Este computador no muestra notificaciones.' };
    try {
      const n = new Notification({ title: titulo, body: cuerpo, silent: false, urgency: 'critical', timeoutType: 'never' });
      n.on('click', () => {
        abrirVentana();
        getVentana()?.webContents.send('aviso:abrir');
      });
      n.show();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'No se pudo mostrar.' };
    }
  });
};

module.exports = { prepararAvisosWindows, registrarAvisosWindows, ID_APP };
