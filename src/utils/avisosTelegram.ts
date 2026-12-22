// Textos de los avisos que la caja manda por Telegram.
// Funciones puras: se prueban sin Telegram ni Electron.
import type { AvisosTelegramConfig, Producto } from '../types/index.ts';

export const AVISOS_TELEGRAM_POR_DEFECTO: AvisosTelegramConfig = { stock_bajo: true, agotado: true, cierre: true, clientes_inactivos: true, fiados_sin_pagar: true };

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

const LINEA = '━━━━━━━━━━━━━━━━';

/** Datos extra (opcionales) para que el aviso diga más que el nombre. */
export interface ProductoAviso extends ProductoStock {
  categoria?: string;
  precio?: number;
  proveedor?: string;
}

/** ▰▰▱▱▱: qué tan lleno está respecto al mínimo */
export const barrita = (stock: number, minimo: number) => {
  const llenas = minimo > 0 ? Math.max(1, Math.min(5, Math.round((stock / minimo) * 5))) : 1;
  return '▰'.repeat(llenas) + '▱'.repeat(5 - llenas);
};

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
const dia = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const detalleProducto = (p: ProductoAviso) =>
  [p.categoria ? esc(p.categoria) : '', p.precio ? plata(p.precio) : '', p.proveedor ? `🚚 ${esc(p.proveedor)}` : '']
    .filter(Boolean)
    .join(' · ');

export const textoStock = (c: { pocos: ProductoAviso[]; agotados: ProductoAviso[] }, prendidos: AvisosTelegramConfig, cuando?: string): string | null => {
  const agotados = prendidos.agotado ? c.agotados : [];
  const pocos = prendidos.stock_bajo ? c.pocos : [];
  if (!agotados.length && !pocos.length) return null;
  const b: string[] = [];
  const titulo = agotados.length && pocos.length ? 'HAY QUE REPONER' : agotados.length ? 'PRODUCTO AGOTADO' : 'QUEDAN POCAS UNIDADES';
  b.push(`📦 <b>${titulo}</b>${cuando ? `\n<i>${mayuscula(dia(cuando))} · ${hora(cuando)}</i>` : ''}\n${LINEA}`);
  if (agotados.length) {
    b.push(
      `🔴 <b>Se ${agotados.length > 1 ? `agotaron (${agotados.length})` : 'agotó'}</b>\n<blockquote>${agotados
        .map((p) => {
          const det = detalleProducto(p);
          return `▸ <b>${esc(p.nombre)}</b>\n   Quedan <b>0</b> · mínimo ${p.stock_minimo}${det ? `\n   ${det}` : ''}`;
        })
        .join('\n\n')}</blockquote>`
    );
  }
  if (pocos.length) {
    b.push(
      `🟡 <b>Quedan pocos${pocos.length > 1 ? ` (${pocos.length})` : ''}</b>\n<blockquote>${pocos
        .map((p) => {
          const det = detalleProducto(p);
          return `▸ <b>${esc(p.nombre)}</b>\n   ${barrita(p.stock_actual, p.stock_minimo)}  quedan <b>${p.stock_actual}</b> · mínimo ${p.stock_minimo}${
            det ? `\n   ${det}` : ''
          }`;
        })
        .join('\n\n')}</blockquote>`
    );
  }
  b.push(`${LINEA}\n👉 <i>Pídelos al proveedor o revisa Inventario.</i>`);
  return b.join('\n\n');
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
  /** Efectivo que había que sacar del cajón (la base fija se queda). */
  porSacar?: number;
  /** Lo que de verdad se sacó. */
  sacado?: number;
  transferenciasPorRevisar?: { cuantas: number; total: number };
  masVendidos?: { nombre: string; cantidad: number }[];
  nota?: string;
}

const duracion = (desde: string, hasta: string) => {
  const min = Math.max(0, Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 60000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};

export const textoCierre = (d: DatosCierre): string => {
  const total = d.porMetodo.efectivo + d.porMetodo.transferencia + d.porMetodo.datafono + d.porMetodo.fiado;
  const metodos: [keyof DatosCierre['porMetodo'], string][] = [
    ['efectivo', '💵 Efectivo'],
    ['transferencia', '📲 Transferencia'],
    ['datafono', '💳 Datáfono'],
    ['fiado', '📝 Fiado'],
  ];
  const b: string[] = [];
  b.push(
    `🧾 <b>CIERRE DE CAJA</b>\n<i>${mayuscula(dia(d.cerrado_en))} · ${duracion(d.abierto_en, d.cerrado_en)} abierta</i>\n👤 ${esc(
      d.empleado
    )}  ·  🕗 ${hora(d.abierto_en)} → ${hora(d.cerrado_en)}\n${LINEA}`
  );

  const pagos = metodos
    .filter(([k]) => d.porMetodo[k])
    .map(([k, n]) => `${n}: <b>${plata(d.porMetodo[k])}</b> <i>(${Math.round((d.porMetodo[k] / Math.max(1, total)) * 100)}%)</i>`);
  b.push(
    `💰 <b>VENDIERON ${plata(total)}</b>\n${d.ventas} venta${d.ventas === 1 ? '' : 's'}${
      d.ventas ? ` · promedio ${plata(total / d.ventas)}` : ''
    }${pagos.length ? `\n<blockquote>${pagos.join('\n')}</blockquote>` : ''}`
  );

  if (d.masVendidos && d.masVendidos.length) {
    const medallas = ['🥇', '🥈', '🥉'];
    b.push(
      `🏆 <b>Lo más vendido</b>\n${d.masVendidos
        .slice(0, 3)
        .map((p, i) => `${medallas[i]} ${esc(p.nombre)} <i>× ${p.cantidad}</i>`)
        .join('\n')}`
    );
  }

  const extras: string[] = [];
  if (d.deudasSaldadas) extras.push(`🤝 Deudas saldadas: <b>${plata(d.deudasSaldadas)}</b>`);
  if (d.devoluciones) extras.push(`↩️ Devoluciones: <b>${plata(d.devoluciones)}</b>`);
  if (extras.length) b.push(extras.join('\n'));

  let resultado: string;
  if (d.diferencia === 0) resultado = '✅ <b>¡Cuadró exacto!</b>';
  else if (d.diferencia > 0) resultado = `🟡 <b>Sobró ${plata(d.diferencia)}</b>`;
  else resultado = `🔴 <b>Faltó ${plata(-d.diferencia)}</b>`;
  b.push(
    d.sacado !== undefined
      ? `🗄 <b>CAJÓN</b>\n<blockquote>Había que sacar: ${plata(d.porSacar || 0)}\nSacaron: <b>${plata(d.sacado)}</b>\nQuedó en el cajón: <b>${plata(d.contado)}</b> <i>(base ${plata(d.esperado)})</i></blockquote>\n${resultado}`
      : `🗄 <b>CAJÓN</b>\n<blockquote>Base: ${plata(d.base)}\nDebía haber: <b>${plata(d.esperado)}</b>\nContaron: <b>${plata(d.contado)}</b></blockquote>\n${resultado}`
  );

  if (d.transferenciasPorRevisar && d.transferenciasPorRevisar.cuantas > 0) {
    const t = d.transferenciasPorRevisar;
    b.push(`⏳ <b>${t.cuantas} transferencia${t.cuantas > 1 ? 's' : ''} sin confirmar</b> · ${plata(t.total)}\n<i>Revísalas en Transferencias.</i>`);
  }
  if (d.nota && d.nota.trim()) b.push(`📝 <b>Nota</b>\n<blockquote>${esc(d.nota.trim().slice(0, 300))}</blockquote>`);
  b.push(`${LINEA}\n🐾 <i>NUNO Pet Shop</i>`);
  return b.join('\n\n');
};
