// El recibo de una venta como página HTML: se ve igual en la pantalla y en el papel (58 u 80 mm).
import type { Venta } from '../types/index.ts';
import { formatCOP, formatDateConHora } from './formatters.ts';

export interface DatosRecibo {
  negocio: string;
  nit?: string;
  direccion?: string;
  telefono?: string;
  mensaje?: string;
  cajero?: string;
  cliente?: string;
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

export const htmlRecibo = (v: Venta, d: DatosRecibo): string => {
  const ancho = d.anchoMm === 58 ? 58 : 80;
  const letra = ancho === 58 ? 11 : 12.5;
  const fila = (izq: string, der: string, clase = '') => `<div class="fila ${clase}"><span>${izq}</span><span>${der}</span></div>`;
  const efectivo = v.pagos.filter((p) => p.metodo === 'efectivo').reduce((a, p) => a + p.monto, 0);
  const vuelto = d.recibido && efectivo > 0 && d.recibido > efectivo ? d.recibido - efectivo : 0;
  const unidades = v.items.reduce((a, i) => a + i.cantidad, 0);
  const anulada = v.estado === 'anulada';

  const productos = v.items
    .map(
      (i) => `
      <div class="item">
        <div>${escapar(i.nombre_producto)}</div>
        ${fila(`${i.cantidad} x ${formatCOP(i.precio_unitario)}`, formatCOP(i.precio_unitario * i.cantidad), 'suave')}
        ${i.descuento ? fila('Descuento', `-${formatCOP(i.descuento)}`, 'suave') : ''}
      </div>`
    )
    .join('');

  const alTicket = descuentoAlTicket(v);

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Recibo ${escapar(v.numero)}</title>
<style>
  @page { size: ${ancho}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { width: ${ancho}mm; padding: 3mm ${ancho === 58 ? 2 : 4}mm 6mm; font: ${letra}px/1.35 'Consolas', 'Courier New', monospace; }
  .centro { text-align: center; }
  .negocio { font-size: ${letra + 5}px; font-weight: 700; letter-spacing: .5px; }
  .chico { font-size: ${letra - 1.5}px; }
  .linea { border-top: 1px dashed #000; margin: 6px 0; }
  .fila { display: flex; justify-content: space-between; gap: 8px; }
  .fila span:last-child { white-space: nowrap; }
  .suave { color: #333; }
  .item { margin-bottom: 4px; }
  .total { font-size: ${letra + 4}px; font-weight: 700; }
  .anulada { border: 2px solid #000; text-align: center; font-weight: 700; padding: 3px; margin: 6px 0; }
</style></head><body>
  <div class="centro">
    <div class="negocio">${escapar(d.negocio || 'NUNO Pet Shop')}</div>
    ${d.nit ? `<div class="chico">NIT ${escapar(d.nit)}</div>` : ''}
    ${d.direccion ? `<div class="chico">${escapar(d.direccion)}</div>` : ''}
    ${d.telefono ? `<div class="chico">Tel. ${escapar(d.telefono)}</div>` : ''}
  </div>
  <div class="linea"></div>
  ${fila(`Recibo ${escapar(v.numero)}`, escapar(formatDateConHora(v.fecha_hora)), 'chico')}
  ${d.cajero ? fila('Atendió', escapar(d.cajero), 'chico') : ''}
  ${d.cliente ? fila('Cliente', escapar(d.cliente), 'chico') : ''}
  ${anulada ? '<div class="anulada">VENTA ANULADA</div>' : ''}
  <div class="linea"></div>
  ${productos}
  <div class="linea"></div>
  ${fila(`Subtotal (${unidades} ${unidades === 1 ? 'artículo' : 'artículos'})`, formatCOP(v.items.reduce((a, i) => a + i.precio_unitario * i.cantidad, 0)))}
  ${v.descuento ? fila('Descuentos', `-${formatCOP(v.descuento)}`) : ''}
  ${alTicket && alTicket !== v.descuento ? fila('  · al ticket', `-${formatCOP(alTicket)}`, 'suave chico') : ''}
  ${v.domicilio ? fila('Domicilio', formatCOP(v.domicilio)) : ''}
  ${fila('TOTAL', formatCOP(v.total), 'total')}
  <div class="linea"></div>
  ${v.pagos.map((p) => fila(nombreMetodo(p.metodo) + (p.referencia ? ` (${escapar(p.referencia)})` : ''), formatCOP(p.monto))).join('')}
  ${vuelto ? fila('Recibido en efectivo', formatCOP(d.recibido!)) + fila('Vuelto', formatCOP(vuelto)) : ''}
  <div class="linea"></div>
  <div class="centro chico">${escapar(d.mensaje || '¡Gracias por tu compra!')}</div>
  <div class="centro chico suave" style="margin-top:4px">Este documento no es una factura electrónica.</div>
</body></html>`;
};
