// El recibo de una venta como página HTML: se ve igual en la pantalla y en el papel (58 u 80 mm).
import type { Venta } from '../types/index.ts';
import { calcular } from '../nucleo.ts';
import { formatCOP, formatDateConHora } from './formatters.ts';
import { LETRAS, PERRO } from './reciboDibujos.ts';

export interface DatosRecibo {
  negocio: string;
  nit?: string;
  direccion?: string;
  telefono?: string;
  /** Usuario o enlace: el QR lleva allá. */
  instagram?: string;
  mensaje?: string;
  cajero?: string;
  cliente?: string;
  /** Solo si el cliente tiene una: "Esto es lo que se lleva Max". */
  mascota?: string;
  /** Con cuánto pagó en efectivo (para mostrar el vuelto). */
  recibido?: number;
  anchoMm?: 58 | 80;
}

const escapar = (t: unknown) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const NOMBRE_METODO: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  datafono: 'Datáfono',
  fiado: 'Fiado (queda debiendo)',
};

export const nombreMetodo = (m: string) => NOMBRE_METODO[m] ?? m;

/** Descuento puesto a todo el ticket (no a un producto). */
export const descuentoAlTicket = (v: Venta) => Math.max(0, (v.descuento || 0) - v.items.reduce((a, i) => a + (i.descuento || 0), 0));

/** Una impresora de 58 mm solo pinta 48 mm (y una de 80, 72): lo que quede en los bordes no sale. */
const BORDE_MM = { 58: 5, 80: 4 } as const;
/** ¿Es de las que imprimen recibos? A esas se les manda directo, sin pasar por el tamaño de hoja de Windows. */
export const esDeRecibos = (impresora: string) => /pos[-_ ]?\d*[-_ ]?(58|80)|\b58\d\d|xp[-_ ]?[nqc]?\d\d|\b(58|80) ?mm|col-?pos|tm-?t\d|t[ée]rmic|thermal|receipt/i.test(impresora);

/** "ANA MARÍA PÉREZ" → "Ana"; "Doña Carmen" se deja completo. */
export const nombreParaSaludar = (nombre: string) => {
  const p = nombre.trim().split(/\s+/);
  const n = /^(don|doña|dona|sra?|dra?|señora?)\.?$/i.test(p[0]) && p[1] ? 2 : 1;
  return p
    .slice(0, n)
    .map((x) => (x === x.toUpperCase() || x === x.toLowerCase() ? x.charAt(0).toUpperCase() + x.slice(1).toLowerCase() : x))
    .join(' ');
};

/** "@nuno", "nuno" o el enlace copiado de Instagram → "nuno" ('' si no parece un usuario). */
export const usuarioInstagram = (t = '') => {
  const u = t
    .trim()
    .replace(/^(https?:\/\/)?(www\.|m\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
  return /^[\w.]{1,30}$/.test(u) ? u : '';
};

const qrs = new Map<string, string>();
/** Cada cuadrito son 5 puntos de la impresora (8 por mm): así salen parejos y se leen bien. */
const qrDe = (texto: string) => {
  let svg = qrs.get(texto);
  if (svg === undefined) {
    const q = calcular<{ lado: number; camino: string } | null>('qr', { texto });
    svg = q ? `<svg class="qr" style="width:${(q.lado * 5) / 8}mm;height:${(q.lado * 5) / 8}mm" viewBox="0 0 ${q.lado} ${q.lado}" shape-rendering="crispEdges"><path d="${q.camino}"/></svg>` : '';
    qrs.set(texto, svg);
  }
  return svg;
};

const HUELLA =
  '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="16.2" rx="5.2" ry="4.4"/><ellipse cx="4.6" cy="11" rx="2.1" ry="2.8" transform="rotate(-25 4.6 11)"/><ellipse cx="19.4" cy="11" rx="2.1" ry="2.8" transform="rotate(25 19.4 11)"/><ellipse cx="9" cy="6" rx="2.2" ry="3"/><ellipse cx="15" cy="6" rx="2.2" ry="3"/></svg>';

export const htmlRecibo = (v: Venta, d: DatosRecibo): string => {
  const ancho = d.anchoMm === 58 ? 58 : 80;
  const fila = (izq: string, der: string, clase = '') => `<div class="fila ${clase}"><span>${izq}</span><span>${der}</span></div>`;
  const efectivo = v.pagos.filter((p) => p.metodo === 'efectivo').reduce((a, p) => a + p.monto, 0);
  const vuelto = d.recibido && efectivo > 0 && d.recibido > efectivo ? d.recibido - efectivo : 0;
  const [marca, ...resto] = (d.negocio || 'NUNO Pet Shop').trim().split(/\s+/);
  const telefono = (d.telefono || '').trim();
  const instagram = usuarioInstagram(d.instagram);
  const qr = instagram ? qrDe(`https://instagram.com/${instagram}`) : '';
  const [fecha, ...hora] = formatDateConHora(v.fecha_hora).split(' ');
  const huellas = `<div class="huellas">${HUELLA.repeat(ancho === 58 ? 9 : 11)}</div>`;
  // "4 kg" no se parte en dos renglones
  const nombre = (t: string) => escapar(t).replace(/(\d) (kg|g|gr|lb|ml|l|cm|un)\b/gi, '$1&#160;$2');

  const productos = v.items
    .map(
      (i) => `
    <div class="item"><span class="cuantos">${i.cantidad}</span><div class="que"><b>${nombre(i.nombre_producto)}</b>${
      i.cantidad !== 1 ? `<div class="chico">${formatCOP(i.precio_unitario)} cada uno</div>` : ''
    }${i.descuento ? `<div class="chico">Descuento -${formatCOP(i.descuento)}</div>` : ''}</div><b>${formatCOP(i.precio_unitario * i.cantidad)}</b></div>`
    )
    .join('');

  // El vuelto va con el primer pago en efectivo: "Efectivo $50.000 · Cambio $8.000"
  const conVuelto = v.pagos.findIndex((p) => p.metodo === 'efectivo');

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Recibo ${escapar(v.numero)}</title>
<style>${LETRAS}
  @page { size: ${ancho}mm auto; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { width: ${ancho}mm; padding: 2mm ${BORDE_MM[ancho]}mm 4mm; font: 500 ${ancho === 58 ? 10.9 : 13.5}px/1.35 RFigtree, sans-serif; overflow-wrap: anywhere; }
  b { font-weight: 700; }
  svg { fill: #000; flex: none; }
  .marca { background: #000; color: #fff; border: 2px solid #000; border-radius: 1.05em; padding: .5em .6em 0 .8em; display: flex; align-items: flex-end; justify-content: space-between; overflow: hidden; }
  .marca > div { padding-bottom: 1em; min-width: 0; }
  .marca img { width: 7.3em; display: block; margin-right: -.6em; flex: none; }
  .negocio { font: 700 2.5em/.95 RBricolage, sans-serif; }
  .negocio.largo { font-size: 1.6em; }
  .apellido { font-weight: 700; line-height: 1.3; letter-spacing: .17em; text-transform: uppercase; }
  .titulo { font: 700 1.4em/1.2 RBricolage, sans-serif; margin-top: .6em; }
  .chico { font-size: .88em; font-weight: 700; }
  .huellas { display: flex; justify-content: space-between; margin: .6em 0; }
  .huellas svg { width: 1.05em; height: 1.05em; transform: translateY(-.08em) rotate(-18deg); }
  .huellas svg:nth-child(even) { transform: translateY(.17em) rotate(18deg); }
  .item { display: flex; gap: .6em; padding: .45em 0; align-items: flex-start; }
  .item + .item { border-top: 1px dotted #000; }
  .item > b { white-space: nowrap; }
  .que { flex: 1; min-width: 0; }
  .cuantos { flex: none; min-width: 1.65em; height: 1.65em; padding: 0 .3em; background: #000; color: #fff; border-radius: 1em; font-weight: 800; line-height: 1.65em; text-align: center; }
  .cuentas { border-top: 1.5px solid #000; padding-top: .4em; }
  .fila { display: flex; justify-content: space-between; gap: 0 .7em; }
  .fila span:last-child { text-align: right; }
  .plata span:last-child { white-space: nowrap; }
  .total { background: #000; color: #fff; border-radius: .5em; padding: .28em .5em; margin: .3em 0; font-size: 1.56em; font-weight: 800; }
  .redes { text-align: center; }
  .qr { display: block; margin: .8em auto 0; }
  .redes .titulo { text-wrap: balance; font-size: 1.2em; margin-top: .5em; }
  .pie { border-top: 1.5px dashed #000; margin-top: .8em; padding-top: .45em; }
  .mensaje { text-align: center; font-weight: 700; margin-top: .7em; }
  .anulada { border: 2px solid #000; text-align: center; font-weight: 800; font-size: 1.2em; padding: 3px; margin-top: .5em; }
</style></head><body>
  <div class="marca"><div><div class="negocio${marca.length > 5 ? ' largo' : ''}">${escapar(marca)}</div>${resto.length ? `<div class="apellido">${escapar(resto.join(' '))}</div>` : ''}</div><img src="${PERRO}" alt=""/></div>
  ${v.estado === 'anulada' ? '<div class="anulada">VENTA ANULADA</div>' : ''}
  <div class="titulo">¡Hola${d.cliente ? `, ${escapar(nombreParaSaludar(d.cliente))}` : ''}!</div>
  <div>${d.mascota ? `Esto es lo que se lleva <b>${escapar(d.mascota)}</b>:` : 'Esto es lo que llevas hoy:'}</div>
  ${huellas}
  ${productos}
  <div class="cuentas"></div>
  ${v.descuento || v.domicilio ? fila('Subtotal', formatCOP(v.items.reduce((a, i) => a + i.precio_unitario * i.cantidad, 0)), 'plata') : ''}
  ${v.descuento ? fila('Descuento', `-${formatCOP(v.descuento)}`, 'plata') : ''}
  ${v.domicilio ? fila('Domicilio', formatCOP(v.domicilio), 'plata') : ''}
  ${fila('TOTAL', formatCOP(v.total), 'plata total')}
  ${v.pagos.map((p, i) => fila(nombreMetodo(p.metodo) + (p.referencia ? ` (${escapar(p.referencia)})` : ''), formatCOP(p.monto + (i === conVuelto ? vuelto : 0)), 'plata')).join('')}
  ${vuelto ? fila('<b>Cambio</b>', `<b>${formatCOP(vuelto)}</b>`, 'plata') : ''}
  ${huellas}
  ${qr || telefono ? `<div class="redes">${qr ? `${qr}<div class="titulo">¡Síguenos para saber de más novedades!</div><div>@${instagram}</div>` : ''}${telefono ? `<b>WhatsApp ${escapar(telefono)}</b>` : ''}</div>` : ''}
  <div class="pie chico">
    ${fila(`Recibo ${escapar(v.numero)}`, fecha)}
    ${fila(d.cajero ? `Atendió ${escapar(d.cajero)}` : '', escapar(hora.join(' ')))}
    ${d.cliente ? `<div>Cliente: ${escapar(d.cliente)}</div>` : ''}
    ${d.nit ? `<div>NIT ${escapar(d.nit)}</div>` : ''}
    ${d.direccion ? `<div>${escapar(d.direccion)}</div>` : ''}
  </div>
  ${d.mensaje ? `<div class="mensaje">${escapar(d.mensaje)}</div>` : ''}
</body></html>`;
};
