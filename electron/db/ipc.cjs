// Canales IPC entre la ventana (renderizador) y la base de datos local.
const fs = require('node:fs');
const path = require('node:path');
const { abrirBase, cargarTodo, ejecutar } = require('./conexion.cjs');
const { guardarDataUrl } = require('./imagenes.cjs');
const { importarLegado, sembrarInicial, marcarSiYaMigrado } = require('./legado.cjs');
const { exportarZip, importarZip, importarJsonConCopia, copiaAutomatica } = require('./respaldo.cjs');

const mensaje = (err) => (err && err.message ? err.message : String(err));
// El día de la tienda, no el de UTC (después de las 7 p. m. ya sería "mañana")
const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const crearServicioDatos = (carpetaDatos) => {
  const rutaDb = path.join(carpetaDatos, 'nuno.db');
  const abrir = () => {
    const nueva = abrirBase(rutaDb);
    marcarSiYaMigrado(nueva, carpetaDatos);
    return nueva;
  };
  let db = abrir();
  return {
    carpetaDatos,
    get db() {
      return db;
    },
    cerrar() {
      if (db) db.close();
      db = null;
    },
    reabrir() {
      db = abrir();
    },
  };
};

const registrarIpc = ({ ipcMain, dialog, getVentana, servicio }) => {
  const { carpetaDatos } = servicio;

  ipcMain.handle('db:cargarTodo', () => cargarTodo(servicio.db));

  ipcMain.on('db:ejecutar', (event, operaciones) => {
    event.returnValue = ejecutar(servicio.db, operaciones);
  });

  ipcMain.on('db:guardarImagen', (event, sub, dataUrl) => {
    try {
      event.returnValue = { ok: true, url: guardarDataUrl(carpetaDatos, sub, dataUrl) };
    } catch (err) {
      event.returnValue = { ok: false, error: mensaje(err) };
    }
  });

  ipcMain.handle('db:importarLegado', (_e, crudo) =>
    importarLegado(servicio.db, carpetaDatos, crudo, { reemplazar: false, respaldoJson: true })
  );

  ipcMain.handle('db:sembrar', (_e, semilla) => sembrarInicial(servicio.db, semilla));

  ipcMain.handle('db:exportarRespaldo', async () => {
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(getVentana(), {
        title: 'Guardar copia de seguridad',
        defaultPath: `nuno-respaldo-${hoy()}.zip`,
        filters: [{ name: 'Copia de seguridad', extensions: ['zip'] }],
      });
      if (canceled || !filePath) return { ok: false, cancelado: true };
      exportarZip(servicio.db, carpetaDatos, filePath);
      return { ok: true, ruta: filePath };
    } catch (err) {
      return { ok: false, error: mensaje(err) };
    }
  });

  ipcMain.handle('db:importarRespaldo', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(getVentana(), {
        title: 'Elegir copia de seguridad',
        properties: ['openFile'],
        filters: [{ name: 'Copia de seguridad', extensions: ['zip', 'json'] }],
      });
      if (canceled || !filePaths || !filePaths[0]) return { ok: false, cancelado: true };
      const archivo = filePaths[0];
      if (archivo.toLowerCase().endsWith('.json')) {
        const json = JSON.parse(fs.readFileSync(archivo, 'utf8'));
        return { ...importarJsonConCopia(servicio.db, carpetaDatos, json), recargar: true };
      }
      // La base se cierra para cambiar los archivos: la ventana debe recargar todo, salga bien o mal
      servicio.cerrar();
      let resultado;
      try {
        resultado = importarZip(archivo, carpetaDatos);
      } finally {
        servicio.reabrir();
      }
      return { ...resultado, recargar: true };
    } catch (err) {
      return { ok: false, error: mensaje(err) };
    }
  });

  // Carpeta para las copias automáticas (por ejemplo, una carpeta de Google Drive en el PC)
  ipcMain.handle('db:elegirCarpetaCopias', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(getVentana(), {
      title: 'Elegir la carpeta para las copias de seguridad',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (canceled || !filePaths || !filePaths[0]) return { ok: false, cancelado: true };
    return { ok: true, ruta: filePaths[0] };
  });

  ipcMain.handle('db:copiaAutomatica', (_e, carpeta, guardar) => {
    try {
      return copiaAutomatica(servicio.db, carpetaDatos, String(carpeta || ''), Math.min(30, Math.max(1, Number(guardar) || 5)));
    } catch (err) {
      return { ok: false, error: mensaje(err) };
    }
  });
};

module.exports = { crearServicioDatos, registrarIpc };
