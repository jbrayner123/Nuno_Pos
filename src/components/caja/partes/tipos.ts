// Tipos y cuentas simples de la Caja.
import type { Producto } from '../../../types';

export interface LineaTicket {
  producto: Producto;
  cantidad: number;
  descuento?: number; // $ que se le quita a esta línea
}

/** Un ticket abierto (se pueden tener varios en espera). */
export interface Cuenta {
  id: string;
  numero: number;
  cart: LineaTicket[];
  selectedClienteId: string;
  domicilioFee: number;
  descuentoTotal?: number; // $ que se le quita a todo el ticket
}

export type MetodoCobro = 'efectivo' | 'transferencia' | 'datafono' | 'mixto' | 'fiado';

export const cuentaNueva = (numero = 1, id = numero === 1 ? 'cta-1' : `cta-${Date.now()}`): Cuenta => ({
  id,
  numero,
  cart: [],
  selectedClienteId: '',
  domicilioFee: 0,
});

/** "Producto común": algo que no está en el inventario (no descuenta unidades). */
export const esComun = (p: Producto) => p.id.startsWith('comun-');

export const brutoLinea = (l: LineaTicket) => l.producto.precio_venta * l.cantidad;
export const descuentoLinea = (l: LineaTicket) => Math.min(brutoLinea(l), Math.max(0, l.descuento || 0));

/** Todas las cuentas del ticket (sin domicilio y con domicilio). */
export const totalesDe = (c: Cuenta) => {
  const bruto = c.cart.reduce((a, l) => a + brutoLinea(l), 0);
  const enLineas = c.cart.reduce((a, l) => a + descuentoLinea(l), 0);
  const alTicket = Math.min(bruto - enLineas, Math.max(0, c.descuentoTotal || 0));
  const descuento = enLineas + alTicket;
  const total = bruto - descuento;
  return { bruto, enLineas, alTicket, descuento, total, conDomicilio: total + c.domicilioFee, unidades: c.cart.reduce((a, l) => a + l.cantidad, 0) };
};

/** "1 artículo" / "3 artículos" */
export const articulos = (n: number) => `${n} ${n === 1 ? 'artículo' : 'artículos'}`;

/** Solo los números de un texto ("$ 50.000" → 50000). */
export const numero = (t: string) => parseInt((t || '').replace(/\D/g, '') || '0', 10);
