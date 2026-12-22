// Reglas para devolver productos y anular ventas (aparte de la pantalla, para poder probarlas).
import type { Devolucion, TurnoCaja, Venta } from '../types';

export interface ItemADevolver {
  venta_item_id: string;
  producto_id: string;
  cantidad: number;
}
type Metodo = Devolucion['metodo_reembolso'];

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
const deLaVenta = (devoluciones: Devolucion[], ventaId: string) => devoluciones.filter((d) => d.venta_id === ventaId);

export const unidadesDevueltas = (devoluciones: Devolucion[], ventaId: string, itemId: string) =>
  deLaVenta(devoluciones, ventaId).reduce((a, d) => a + d.items.filter((i) => i.venta_item_id === itemId).reduce((b, i) => b + i.cantidad, 0), 0);

/** Lo que se devuelve por esas unidades: lo que de verdad se pagó, con los descuentos repartidos. */
export const valorADevolver = (venta: Venta, items: ItemADevolver[]) => {
  const neto = venta.items.reduce((a, i) => a + (i.subtotal ?? i.precio_unitario * i.cantidad), 0);
  const porLinea = venta.items.reduce((a, i) => a + (i.descuento || 0), 0);
  const alTicket = Math.max(0, (venta.descuento || 0) - porLinea);
  const factor = neto > 0 ? (neto - alTicket) / neto : 1;
  return items.reduce((a, item) => {
    const v = venta.items.find((i) => i.id === item.venta_item_id);
    if (!v) return a;
    return a + Math.round(((v.subtotal ?? v.precio_unitario * v.cantidad) / v.cantidad) * factor * item.cantidad);
  }, 0);
};

/** Por qué no se puede anular, o null si sí se puede. */
export const porQueNoAnular = (venta: Venta | undefined, devoluciones: Devolucion[], turno: TurnoCaja | null | undefined): string | null => {
  if (!venta) return 'Venta no encontrada.';
  if (venta.estado === 'anulada') return 'La venta ya se encuentra anulada.';
  // Anular después de devolver contaría dos veces las unidades, la plata y el fiado
  if (deLaVenta(devoluciones, venta.id).length) return 'Esta venta ya tiene una devolución. Usa "Devolver" para devolver lo que falta.';
  // Una caja cerrada ya se contó: la plata sale de la caja de ahora, y eso es una devolución
  if (!turno || turno.estado !== 'abierto' || venta.turno_id !== turno.id)
    return 'Esta venta es de una caja que ya se cerró. Usa "Devolver": así la plata sale de la caja de ahora.';
  return null;
};

/** Por qué no se puede devolver, o null si sí se puede. */
export const porQueNoDevolver = (e: {
  venta: Venta | undefined;
  devoluciones: Devolucion[];
  turno: TurnoCaja | null | undefined;
  items: ItemADevolver[];
  metodo: Metodo;
  /** Lo que debe hoy el cliente de la venta. */
  saldoFiado: number;
}): string | null => {
  const { venta, items, metodo } = e;
  if (!venta) return 'Venta no encontrada.';
  if (venta.estado === 'anulada') return 'Esta venta está anulada: ya no se puede devolver nada de ella.';
  if (!e.turno || e.turno.estado !== 'abierto') return 'Abre la caja primero: la devolución tiene que quedar en una caja abierta.';
  if (!items.length) return 'Marca al menos una unidad para devolver.';
  const pedidas = new Map<string, number>();
  for (const i of items) {
    if (!Number.isInteger(i.cantidad) || i.cantidad <= 0) return 'La cantidad a devolver no es válida.';
    pedidas.set(i.venta_item_id, (pedidas.get(i.venta_item_id) || 0) + i.cantidad);
  }
  for (const [id, cantidad] of pedidas) {
    const linea = venta.items.find((i) => i.id === id);
    if (!linea) return 'Ese producto no es de esta venta.';
    const quedan = linea.cantidad - unidadesDevueltas(e.devoluciones, venta.id, id);
    if (cantidad > quedan) return quedan > 0 ? `De ${linea.nombre_producto} solo se pueden devolver ${quedan}.` : `${linea.nombre_producto} ya se devolvió todo.`;
  }

  // Si la venta fue fiada, primero se baja la deuda: no se entrega plata que el cliente no ha pagado
  const fiado = venta.pagos.filter((p) => p.metodo === 'fiado').reduce((a, p) => a + p.monto, 0);
  const previas = deLaVenta(e.devoluciones, venta.id);
  const yaBajado = previas.filter((d) => d.metodo_reembolso === 'descuento_fiado').reduce((a, d) => a + d.total, 0);
  const debe = Math.max(0, Math.min(fiado - yaBajado, e.saldoFiado));
  const pagado = Math.max(0, venta.total - previas.reduce((a, d) => a + d.total, 0) - debe);
  const valor = valorADevolver(venta, items);
  if (metodo === 'descuento_fiado') {
    if (!fiado || !venta.cliente_id) return 'Esta venta no fue fiada: no hay deuda para restar.';
    if (valor > debe && valor <= pagado) return debe > 0 ? `De esta venta solo debe ${pesos(debe)}. Devuélvele la plata.` : 'El cliente ya pagó esta venta. Devuélvele la plata.';
  } else if (valor > pagado && valor <= debe) {
    return `El cliente todavía debe ${pesos(debe)} de esta venta. Elige "Se resta del fiado".`;
  }
  return null;
};
