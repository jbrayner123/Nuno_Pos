// La impresora de recibos.
import { pide, pideSeguro } from '../puente';
import type { Configuracion } from '../types';
import { esDeRecibos } from '../utils/recibo';

export interface Impresora {
  nombre: string;
  visible: string;
  porDefecto: boolean;
}
type Respuesta = { ok: boolean; error?: string; cancelado?: boolean };

export const listaImpresoras = () => pide<Impresora[]>('impresora/lista').catch(() => [] as Impresora[]);
export const imprimirHtml = (html: string, opciones: { impresora?: string; anchoMm?: number; copias?: number }) => pideSeguro<Respuesta>('impresora/imprimir', html, opciones);

/** Las térmicas pintan 8 puntos por milímetro */
const PUNTOS_MM = 8;

/** El recibo como imagen PNG (data URL), igual a como sale en el papel y al doble de tamaño para que se lea bien en WhatsApp. */
export const imagenRecibo = async (html: string, anchoMm: number, anchoPx?: number): Promise<{ ok: boolean; imagen?: string; error?: string }> => {
  const ancho = Math.round(((anchoMm === 58 ? 58 : 80) * 96) / 25.4);
  const W = anchoPx ?? anchoMm * PUNTOS_MM * 2;
  // Se arma en una hoja aparte (no se ve) para medir el alto
  const hoja = document.createElement('iframe');
  hoja.style.cssText = `position:fixed;left:-9999px;top:0;width:${ancho}px;height:10px;border:0`;
  document.body.appendChild(hoja);
  try {
    await new Promise<void>((listo) => {
      hoja.onload = () => listo();
      hoja.srcdoc = html;
    });
    const d = hoja.contentDocument!;
    // Sin las letras puestas el alto sale mal
    d.body.getBoundingClientRect();
    await d.fonts.ready;
    const alto = Math.min(4000, Math.ceil(d.body.getBoundingClientRect().height));
    d.body.style.width = `${ancho}px`;
    const H = Math.round((alto * W) / ancho);
    const dentro = new XMLSerializer().serializeToString(d.documentElement);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${ancho} ${alto}"><foreignObject width="${ancho}" height="${alto}">${dentro}</foreignObject></svg>`;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const lienzo = document.createElement('canvas');
    lienzo.width = W;
    lienzo.height = H;
    const c = lienzo.getContext('2d')!;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, lienzo.width, lienzo.height);
    c.drawImage(img, 0, 0);
    return { ok: true, imagen: lienzo.toDataURL('image/png') };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'No se pudo hacer la imagen del recibo.' };
  } finally {
    hoja.remove();
  }
};

/** El recibo a la impresora elegida: directo si es de recibos, o como hoja de Windows. */
export const imprimirHtmlRecibo = async (html: string, cfg: Configuracion): Promise<Respuesta> => {
  const anchoMm = cfg.papel_mm === 58 ? 58 : 80;
  const impresora = cfg.impresora || '';
  if (!impresora || !(cfg.recibo_directo ?? esDeRecibos(impresora))) return imprimirHtml(html, { impresora, anchoMm });
  const r = await imagenRecibo(html, anchoMm, anchoMm * PUNTOS_MM);
  if (!r.imagen) return { ok: false, error: r.error };
  return pideSeguro<Respuesta>('hw/recibo', { destino: { tipo: 'windows', nombre: impresora }, imagen: r.imagen, ancho: anchoMm });
};

/** Copia la imagen para pegarla con Ctrl+V en WhatsApp. */
export const copiarImagen = (dataUrl: string) => pideSeguro<Respuesta>('impresora/copiarImagen', dataUrl);
