// Textos de los avisos que la caja manda por Telegram.
// Funciones puras: se prueban sin Telegram ni Electron.
import type { AvisosTelegramConfig, Producto } from '../types/index.ts';

export const AVISOS_TELEGRAM_POR_DEFECTO: AvisosTelegramConfig = { stock_bajo: true, agotado: true, cierre: true };

export const avisosPrendidos = (c?: Partial<AvisosTelegramConfig> | null): AvisosTelegramConfig => ({
  ...AVISOS_TELEGRAM_POR_DEFECTO,
  ...(c || {}),
});

/** $45.000 (solo puntos de miles) */
export const plata = (n: number) => {
  const signo = n < 0 ? '-' : '';
  return `${signo}$${String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
};

export type ProductoStock = Pick<Producto, 'id' | 'nombre' | 'stock_actual' | 'stock_minimo' | 'activo'>;

export interface CambiosStock {
  pocos: ProductoStock[]; // acaban de bajar a su mínimo (o menos) sin llegar a cero
  agotados: ProductoStock[]; // acaban de llegar a cero
}

/**
 * Compara el stock de antes con el de ahora y devuelve solo los productos que
 * CRUZARON la raya: así cada producto avisa una vez, no en cada venta.
 * Un producto que no estaba antes (recién creado) no avisa.
 */
export const cambiosDeStock = (antes: Map<string, number>, ahora: ProductoStock[]): CambiosStock => {
  const pocos: ProductoStock[] = [];
  const agotados: ProductoStock[] = [];
  for (const p of ahora) {
    if (!p.activo) continue;
    const previo = antes.get(p.id);
    if (previo === undefined || p.stock_actual >= previo) continue;
    if (p.stock_actual <= 0 && previo > 0) agotados.push(p);
    else if (p.stock_actual > 0 && p.stock_actual <= p.stock_minimo && previo > p.stock_minimo) pocos.push(p);
  }
  return { pocos, agotados };
};

export const fotoDeStock = (productos: ProductoStock[]) => new Map(productos.map((p) => [p.id, p.stock_actual]));

/** Telegram lee los mensajes como HTML: los nombres se escapan para que no rompan el formato. */
export const esc = (t: string) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Filas "nombre ........ $valor" alineadas (van dentro de <pre>, letra de ancho fijo). */
const tabla = (filas: [string, string][]) => {
  const ancho = Math.max(...filas.map(([a]) => a.length));
  const anchoValor = Math.max(...filas.map(([, b]) => b.length));
  return `<pre>${filas.map(([a, b]) => esc(`${a.padEnd(ancho + 2)}${b.padStart(anchoValor)}`)).join('\n')}</pre>`;
};

export const textoStock = (c: CambiosStock, prendidos: AvisosTelegramConfig): string | null => {
  const partes: string[] = [];
  if (prendidos.agotado && c.agotados.length) {
    partes.push(
      `<b>🔴 Se ${c.agotados.length > 1 ? 'agotaron' : 'agotó'}</b>\n<blockquote>${c.agotados.map((p) => esc(p.nombre)).join('\n')}</blockquote>`
    );
  }
  if (prendidos.stock_bajo && c.pocos.length) {
    partes.push(
      `<b>🟡 Quedan pocos</b>\n<blockquote>${c.pocos
        .map((p) => `${esc(p.nombre)}\n└ quedan <b>${p.stock_actual}</b> · mínimo ${p.stock_minimo}`)
        .join('\n')}</blockquote>`
    );
  }
  if (!partes.length) return null;
  return ['<b>📦 Aviso de inventario</b>', ...partes, '<i>👉 Revísalo en Inventario para pedir más.</i>'].join('\n\n');
};

export interface DatosCierre {
  empleado: string;
  abierto_en: string;
  cerrado_en: string;
  ventas: number; // cuántas
  porMetodo: { efectivo: number; transferencia: number; datafono: number; fiado: number };
  deudasSaldadas: number;
  devoluciones: number;
  base: number;
  esperado: number;
  contado: number;
  diferencia: number;
  transferenciasPorRevisar?: { cuantas: number; total: number };
  nota?: string;
}

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
const dia = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export const textoCierre = (d: DatosCierre): string => {
  const total = d.porMetodo.efectivo + d.porMetodo.transferencia + d.porMetodo.datafono + d.porMetodo.fiado;
  const metodos: [keyof DatosCierre['porMetodo'], string][] = [
    ['efectivo', 'Efectivo'],
    ['transferencia', 'Transferencia'],
    ['datafono', 'Datáfono'],
    ['fiado', 'Fiado'],
  ];
  const filasPago = metodos.filter(([k]) => d.porMetodo[k]).map(([k, n]) => [n, plata(d.porMetodo[k])] as [string, string]);
  const b: string[] = [
    '<b>🧾 Cierre de caja</b>',
    `<i>${esc(mayuscula(dia(d.cerrado_en)))}\n👤 ${esc(d.empleado)} · ${hora(d.abierto_en)} → ${hora(d.cerrado_en)}</i>`,
    `<b>💰 Vendieron ${plata(total)}</b>  ·  ${d.ventas} venta${d.ventas === 1 ? '' : 's'}` + (filasPago.length ? `\n${tabla(filasPago)}` : ''),
  ];
  const extras: string[] = [];
  if (d.deudasSaldadas) extras.push(`🤝 Deudas saldadas: <b>${plata(d.deudasSaldadas)}</b>`);
  if (d.devoluciones) extras.push(`↩️ Devoluciones: <b>${plata(d.devoluciones)}</b>`);
  if (extras.length) b.push(extras.join('\n'));
  let resultado: string;
  if (d.diferencia === 0) resultado = '✅ <b>Cuadró exacto</b>';
  else if (d.diferencia > 0) resultado = `🟡 <b>Sobró ${plata(d.diferencia)}</b>`;
  else resultado = `🔴 <b>Faltó ${plata(-d.diferencia)}</b>`;
  b.push(
    `<b>🗄 Cajón</b>\n${tabla([
      ['Base', plata(d.base)],
      ['Debía haber', plata(d.esperado)],
      ['Contaron', plata(d.contado)],
    ])}\n${resultado}`
  );
  if (d.transferenciasPorRevisar && d.transferenciasPorRevisar.cuantas > 0) {
    const t = d.transferenciasPorRevisar;
    b.push(
      `⏳ <b>${t.cuantas} transferencia${t.cuantas > 1 ? 's' : ''} sin confirmar</b> (${plata(t.total)})\n<i>Revísalas en Transferencias.</i>`
    );
  }
  if (d.nota && d.nota.trim()) b.push(`<blockquote>📝 ${esc(d.nota.trim().slice(0, 300))}</blockquote>`);
  return b.join('\n\n');
};
