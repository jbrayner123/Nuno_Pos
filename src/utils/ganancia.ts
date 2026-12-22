// Ganancia real de las ventas: lo que se cobró por cada producto menos lo que costó.
// Usa el costo guardado en la venta; las ventas viejas (antes de guardarlo) usan el costo
// que tiene hoy el producto. Lo que no tiene costo se cuenta aparte para avisar.
import type { Devolucion, Producto, Venta } from '../types';
import { calcular } from '../nucleo.ts';

export interface Ganancia {
  ganancia: number;
  vendidoConCosto: number; // lo cobrado por productos con costo conocido
  costo: number;
  sinCosto: number; // lo cobrado por productos sin costo (no entra en la ganancia)
  nombresSinCosto: string[];
}

export const gananciaDe = (
  ventas: Venta[],
  productos: Producto[],
  desde: string,
  hasta: string,
  devoluciones: Devolucion[] = [],
  /** Plata de cada venta (por id) que llegó por transferencia sin confirmar o que no llegó: esa parte no cuenta. */
  pendiente: Record<string, number> = {}
): Ganancia => calcular('ganancia', { ventas, productos, desde, hasta, devoluciones, pendiente });
