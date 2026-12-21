// Impresión del recibo en la impresora de tickets (58 u 80 mm) o en cualquier otra.
// No hace falta un modelo especial: basta con que la impresora esté instalada en Windows.

const { clipboard, ClipboardItem } = require('electron');

const MICRAS_POR_PX = 25400 / 96;
// El recibo como imagen se hace al doble de tamaño para que se lea bien en WhatsApp
const ZOOM_IMAGEN = 2;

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

  // El mismo recibo, pero como imagen PNG (para mostrarlo y pegarlo en WhatsApp)
  ipcMain.handle('impresora:imagen', async (_e, html, opciones = {}) => {
    const anchoMm = Number(opciones.anchoMm) === 58 ? 58 : 80;
    const anchoPx = Math.round((anchoMm * 1000) / MICRAS_POR_PX);
    const hoja = new BrowserWindow({
      show: false,
      width: anchoPx * ZOOM_IMAGEN,
      height: 800,
      useContentSize: true,
      paintWhenInitiallyHidden: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, zoomFactor: ZOOM_IMAGEN },
    });
    try {
      await hoja.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(html || ''))}`);
      await hoja.webContents.insertCSS('html, body { overflow: hidden !important; } ::-webkit-scrollbar { display: none; }');
      await hoja.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => 1) : 1');
      const alto = await hoja.webContents.executeJavaScript('Math.ceil(document.body.getBoundingClientRect().height)');
      const altoPx = Math.min(8000, Math.ceil(alto * ZOOM_IMAGEN));
      hoja.setContentSize(anchoPx * ZOOM_IMAGEN, altoPx);
      await new Promise((r) => setTimeout(r, 150));
      const imagen = await hoja.webContents.capturePage({ x: 0, y: 0, width: anchoPx * ZOOM_IMAGEN, height: altoPx });
      if (imagen.isEmpty()) return { ok: false, error: 'No se pudo hacer la imagen del recibo.' };
      return { ok: true, imagen: imagen.toDataURL() };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    } finally {
      if (!hoja.isDestroyed()) hoja.destroy();
    }
  });

  // Copia la imagen del recibo para pegarla (Ctrl+V) en el chat del cliente
  ipcMain.handle('impresora:copiarImagen', async (_e, dataUrl) => {
    const texto = String(dataUrl || '');
    const prefijo = 'data:image/png;base64,';
    if (!texto.startsWith(prefijo)) return { ok: false, error: 'Imagen no válida.' };
    const png = Buffer.from(texto.slice(prefijo.length), 'base64');
    if (png.length < 8) return { ok: false, error: 'Imagen no válida.' };
    try {
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `No se pudo copiar la imagen: ${err && err.message ? err.message : err}` };
    }
  });
};

module.exports = { registrarImpresora };
