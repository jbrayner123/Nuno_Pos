const { app, BrowserWindow, shell, ipcMain, dialog, protocol, net, safeStorage, Notification } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { crearServicioDatos, registrarIpc } = require('./db/ipc.cjs');
const { rutaDesdeUrl } = require('./db/imagenes.cjs');
const { crearClienteBanos, registrarIpcBanos } = require('./banos.cjs');
const { crearTelegram, registrarIpcTelegram } = require('./telegram.cjs');
const { crearHardware, registrarHardware, buscarPrograma } = require('./hardware.cjs');
const { registrarIpcExcel } = require('./excel/ipc.cjs');
const { registrarVoz } = require('./voz.cjs');
const { registrarImpresora } = require('./impresora.cjs');
const { registrarLector } = require('./lector/lector.cjs');
const { prepararAvisosWindows, registrarAvisosWindows } = require('./avisos.cjs');
const { registrarSesion } = require('./sesion.cjs');
const fs = require('fs');

// Las fotos guardadas en datos/imagenes/ se muestran con nuno-img://
protocol.registerSchemesAsPrivileged([
  { scheme: 'nuno-img', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  // Audios de la web a texto (motor y modelo de Whisper)
  { scheme: 'nuno-voz', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// Solo una ventana de la app a la vez (una sola dueña de la base de datos)
const tieneBloqueo = app.requestSingleInstanceLock();
if (!tieneBloqueo) {
  app.quit();
}

let servicioDatos = null;
let sesion = null;

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'NUNO Pet Shop',
    icon: path.join(__dirname, 'nuno-logo.ico'),
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: '#fbcfe8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.maximize();

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (isDev) {
    mainWindow.loadURL('http://localhost:3000').catch(() => {
      mainWindow.loadURL('http://localhost:3002').catch(() => {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
      });
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window-maximized-state', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window-maximized-state', false);
  });

  // Al volver a la app deja de parpadear en la barra de tareas (recordatorios)
  mainWindow.on('focus', () => mainWindow?.flashFrame(false));

  // Desde que se cierra la ventana corren los 20 minutos de la sesión
  mainWindow.on('close', () => sesion?.alCerrar());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('app:version', (e) => {
  e.returnValue = app.getVersion();
});

ipcMain.on('window-minimize', () => {
  if (mainWindow) {
    mainWindow.minimize();
  }
});

ipcMain.on('window-maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) {
    mainWindow.close();
  }
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  if (!tieneBloqueo) return;
  const carpetaDatos = process.env.NUNO_DATOS_DIR || path.join(app.getPath('userData'), 'datos');
  try {
    servicioDatos = crearServicioDatos(carpetaDatos);
  } catch (err) {
    dialog.showErrorBox(
      'NUNO Pet Shop',
      `No se pudo abrir la base de datos en ${carpetaDatos}.\n\n${err && err.message ? err.message : err}`
    );
    app.quit();
    return;
  }
  registrarIpc({ ipcMain, dialog, getVentana: () => mainWindow, servicio: servicioDatos });
  sesion = registrarSesion({ ipcMain, carpeta: carpetaDatos });
  registrarIpcBanos({ ipcMain, cliente: crearClienteBanos({ carpetaDatos, safeStorage }) });
  registrarIpcTelegram({
    ipcMain,
    telegram: crearTelegram({ carpetaDatos, safeStorage, api: process.env.NUNO_TELEGRAM_API || undefined }),
  });
  registrarIpcExcel({ ipcMain, dialog, getVentana: () => mainWindow });
  // Notificaciones de Windows para los recordatorios
  prepararAvisosWindows({ app, shell });
  registrarAvisosWindows({ ipcMain, Notification, getVentana: () => mainWindow });
  // Impresora directa y cajón monedero (programa nuno-hw, en Rust)
  registrarHardware({
    ipcMain,
    app,
    hardware: crearHardware({ programa: buscarPrograma({ resourcesPath: app.isPackaged ? process.resourcesPath : null, raiz: path.join(__dirname, '..') }) }),
  });
  registrarImpresora({ ipcMain, BrowserWindow, getVentana: () => mainWindow });
  // Lector de códigos con el celular (lo que antes hacía el NUNO Lector .exe)
  try {
    registrarLector({
      ipcMain,
      dialog,
      app,
      getVentana: () => mainWindow,
      carpeta: process.env.NUNO_LECTOR_DIR || path.join(app.getPath('userData'), 'lector'),
      carpetaWeb: path.join(__dirname, 'lector', 'web'),
    });
  } catch (err) {
    console.error('No se pudo iniciar el lector del celular:', err);
  }

  protocol.handle('nuno-img', (request) => {
    const ruta = rutaDesdeUrl(carpetaDatos, request.url);
    if (!ruta) return new Response('No encontrado', { status: 404 });
    return net.fetch(pathToFileURL(ruta).toString());
  });

  // El motor viene dentro de la app (dist/voz); en desarrollo, desde node_modules
  const wasmArmado = path.join(__dirname, '../dist/voz');
  registrarVoz({
    protocol,
    ipcMain,
    net,
    carpeta: process.env.NUNO_VOZ_DIR || path.join(app.getPath('userData'), 'voz'),
    carpetaWasm: fs.existsSync(wasmArmado) ? wasmArmado : path.join(__dirname, '../node_modules/onnxruntime-web/dist'),
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => {
  if (servicioDatos) servicioDatos.cerrar();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
