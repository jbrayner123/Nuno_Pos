// Guardar en disco el Excel de cuadres que arma la ventana.
const fs = require('node:fs');
const { crearXlsx } = require('./xlsx.cjs');

const registrarIpcExcel = ({ ipcMain, dialog, getVentana }) => {
  ipcMain.handle('excel:exportarCuadres', async (_e, libro) => {
    try {
      const buffer = crearXlsx(libro);
      const { canceled, filePath } = await dialog.showSaveDialog(getVentana(), {
        title: 'Guardar Excel de cuadres',
        defaultPath: libro.nombreArchivo || 'cuadres.xlsx',
        filters: [{ name: 'Excel', extensions: ['xlsx'] }],
      });
      if (canceled || !filePath) return { ok: false, cancelado: true };
      fs.writeFileSync(filePath, buffer);
      return { ok: true, ruta: filePath };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
};

module.exports = { registrarIpcExcel };
