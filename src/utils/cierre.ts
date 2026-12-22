// La cuenta del efectivo al cerrar la caja. En el cajón siempre queda la base (160.000);
// todo lo demás se saca. Aquí se calcula cuánto hay que sacar, para poder comparar con lo
// que de verdad se sacó: antes solo se contaba la base y una plata que faltara no se notaba.
import type { Devolucion, Gasto, MovimientoFiado, PagoProveedor, TurnoCaja, Venta } from '../types';
import { calcular } from '../nucleo.ts';

export interface CuentaCierre {
  inicial: number; // con cuánto se abrió
  base: number; // lo que se queda siempre en el cajón
  ventas: number; // ventas en efectivo
  deudas: number; // fiados de otros días pagados en efectivo
  banos: number; // baños pagados en efectivo
  devoluciones: number; // lo que se devolvió en efectivo
  gastos: number; // gastos y proveedores de caja menor en efectivo
  /** Todo el efectivo que debe haber antes de sacar nada. */
  total: number;
  /** Lo que hay que sacar para que quede la base (negativo: falta plata para completar la base). */
  porSacar: number;
}

export const cuentaDelCierre = (e: {
  turno: TurnoCaja;
  base: number;
  ventas: Venta[];
  devoluciones: Devolucion[];
  movimientosFiado: MovimientoFiado[];
  gastos: Gasto[];
  pagosProveedor: PagoProveedor[];
  banosEfectivo?: number;
  ahora?: string;
}): CuentaCierre => calcular<{ cuenta: CuentaCierre }>('cierre', e).cuenta;

/** Cuánto sobró (+) o faltó (−): lo que se sacó más lo que quedó, contra lo que debía haber. */
export const diferenciaDelCierre = (cuenta: CuentaCierre, sacado: number, quedo: number): number => calcular('diferenciaCierre', { cuenta, sacado, quedo });
