// Reglas para devolver productos y anular ventas (aparte de la pantalla, para poder probarlas).
import type { Devolucion, TurnoCaja, Venta } from '../types';
import { calcular, calcularUnaVez, esDeLaTienda } from '../nucleo.ts';

export interface ItemADevolver {
  venta_item_id: string;
  producto_id: string;
  cantidad: number;
}

type Metodo = Devolucion['metodo_reembolso'];

export const unidadesDevueltas = (devoluciones: Devolucion[], ventaId: string, itemId: string) =>
  devoluciones.filter((d) => d.venta_id === ventaId).reduce((a, d) => a + d.items.filter((i) => i.venta_item_id === itemId).reduce((b, i) => b + i.cantidad, 0), 0);

/** Lo que se devuelve por esas unidades: lo que de verdad se pagó, con los descuentos repartidos. */
export const valorADevolver = (venta: Venta, items: ItemADevolver[]) => calcular<{ valor: number }>('devolver', { venta, items }).valor;

/** Por qué no se puede anular, o null si sí se puede. */
export const porQueNoAnular = (venta: Venta | undefined, devoluciones: Devolucion[], turno: TurnoCaja | null | undefined): string | null =>
  venta && esDeLaTienda(devoluciones)
    ? calcularUnaVez<Record<string, string>>('noAnular')[venta.id] ?? null
    : calcular('noAnular', { venta, devoluciones, turno });

/** Por qué no se puede devolver, o null si sí se puede. */
export const porQueNoDevolver = (e: {
  venta: Venta | undefined;
  devoluciones: Devolucion[];
  turno: TurnoCaja | null | undefined;
  items: ItemADevolver[];
  metodo: Metodo;
  /** Lo que debe hoy el cliente de la venta. */
  saldoFiado: number;
}): string | null => calcular<{ motivo: string | null }>('devolver', e).motivo;
