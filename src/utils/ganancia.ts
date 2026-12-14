// Ganancia real de las ventas: lo que se cobró por cada producto menos lo que costó.
// Usa el costo guardado en la venta; las ventas viejas (antes de guardarlo) usan el costo
// que tiene hoy el producto. Lo que no tiene costo se cuenta aparte para avisar.
import type { Devolucion, Producto, Venta } from '../types';
import { fechaLocal } from './cuadre.ts';

export interface Ganancia {
  ganancia: number;
  vendidoConCosto: number; // lo cobrado por productos con costo conocido
  costo: number;
  sinCosto: number; // lo cobrado por productos sin costo (no entra en la ganancia)
  nombresSinCosto: string[];
}

const costoActual = (p?: Producto) => {
  const c = p ? (p.precio_compra ?? p.costo ?? 0) : 0;
  return c > 0 ? c : 0;
};

export const gananciaDe = (
  ventas: Venta[],
  productos: Producto[],
  desde: string,
  hasta: string,
  devoluciones: Devolucion[] = [],
  /** Plata de cada venta (por id) que llegó por transferencia sin confirmar o que no llegó: esa parte no cuenta. */
  sinConfirmarPorVenta: Record<string, number> = {}
): Ganancia => {
  const r: Ganancia = { ganancia: 0, vendidoConCosto: 0, costo: 0, sinCosto: 0, nombresSinCosto: [] };
  const sinCosto = new Set<string>();
  for (const v of ventas) {
    if (v.estado !== 'completada') continue;
    const dia = fechaLocal(new Date(v.fecha_hora));
    if (dia < desde || dia > hasta) continue;
    // El descuento a todo el ticket se reparte entre los productos según su valor
    const neto = v.items.reduce((a, i) => a + (i.subtotal ?? i.precio_unitario * i.cantidad), 0);
    const alTicket = Math.max(0, (v.descuento || 0) - v.items.reduce((a, i) => a + (i.descuento || 0), 0));
    // Si parte de la venta se pagó con una transferencia sin confirmar, esa parte no cuenta todavía
    const pendiente = sinConfirmarPorVenta[v.id] || 0;
    const seguro = v.total > 0 ? Math.max(0, Math.min(1, (v.total - pendiente) / v.total)) : 1;
    if (seguro === 0) continue;
    const factor = (neto > 0 ? (neto - alTicket) / neto : 1) * seguro;
    for (const i of v.items) {
      const devueltas = devoluciones
        .filter((d) => d.venta_id === v.id)
        .reduce((a, d) => a + d.items.filter((x) => x.venta_item_id === i.id).reduce((b, x) => b + x.cantidad, 0), 0);
      const cant = Math.max(0, i.cantidad - devueltas);
      if (cant === 0) continue;
      const cobrado = ((i.subtotal ?? i.precio_unitario * i.cantidad) / i.cantidad) * cant * factor;
      const costoU = i.costo_unitario && i.costo_unitario > 0 ? i.costo_unitario : costoActual(productos.find((p) => p.id === i.producto_id));
      if (costoU > 0) {
        r.vendidoConCosto += cobrado;
        r.costo += costoU * cant * seguro;
      } else {
        r.sinCosto += cobrado;
        sinCosto.add(i.nombre_producto);
      }
    }
  }
  r.ganancia = Math.round(r.vendidoConCosto - r.costo);
  r.vendidoConCosto = Math.round(r.vendidoConCosto);
  r.costo = Math.round(r.costo);
  r.sinCosto = Math.round(r.sinCosto);
  r.nombresSinCosto = [...sinCosto].sort();
  return r;
};
