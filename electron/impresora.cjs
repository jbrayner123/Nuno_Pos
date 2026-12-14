// Impresión del recibo en la impresora de tickets (58 u 80 mm) o en cualquier otra.
// No hace falta un modelo especial: basta con que la impresora esté instalada en Windows.

const MICRAS_POR_PX = 25400 / 96;

const registrarImpresora = ({ ipcMain, BrowserWindow, getVentana }) => {
  ipcMain.handle('impresora:lista', async () => {
    const ventana = getVentana();
    if (!ventana) return [];
    try {
      const lista = await ventana.webContents.getPrintersAsync();
      return lista.map((p) => ({ nombre: p.name, visible: p.displayName || p.name, porDefecto: !!p.isDefault }));
    } catch {
      return [];
    }
  });

  // html: el recibo ya armado. opciones: { impresora?: string, anchoMm?: 58 | 80, copias?: number, pdf?: boolean }
  ipcMain.handle('impresora:imprimir', async (_e, html, opciones = {}) => {
    const anchoMm = Number(opciones.anchoMm) === 58 ? 58 : 80;
    const hoja = new BrowserWindow({
      show: false,
      width: Math.round((anchoMm * 1000) / MICRAS_POR_PX),
      height: 800,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    try {
      await hoja.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(html || ''))}`);
      const altoPx = await hoja.webContents.executeJavaScript('Math.ceil(document.body.getBoundingClientRect().height)');
      const pageSize = { width: anchoMm * 1000, height: Math.max(50000, Math.ceil((altoPx + 8) * MICRAS_POR_PX)) };

      // Para las pruebas: devuelve el PDF en vez de imprimir
      if (opciones.pdf) {
        // printToPDF mide en pulgadas (print() en micras)
        const pulgadas = { width: pageSize.width / 25400, height: pageSize.height / 25400 };
        const datos = await hoja.webContents.printToPDF({ pageSize: pulgadas, margins: { top: 0, bottom: 0, left: 0, right: 0 }, printBackground: true });
        return { ok: true, pdf: datos.toString('base64') };
      }

      const impresora = String(opciones.impresora || '');
      return await new Promise((resolver) => {
        hoja.webContents.print(
          {
            silent: !!impresora, // sin impresora elegida se muestra la ventana de Windows para escogerla
            deviceName: impresora || undefined,
            printBackground: true,
            copies: Math.min(5, Math.max(1, Number(opciones.copias) || 1)),
            margins: { marginType: 'none' },
            pageSize,
          },
          (ok, motivo) => {
            if (ok) resolver({ ok: true });
            else if (motivo === 'cancelled') resolver({ ok: false, cancelado: true });
            else resolver({ ok: false, error: `No se pudo imprimir${impresora ? ` en "${impresora}"` : ''}. Revisa que esté encendida y con papel.` });
          }
        );
      });
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    } finally {
      setTimeout(() => !hoja.isDestroyed() && hoja.destroy(), 1500);
    }
  });
};

module.exports = { registrarImpresora };
