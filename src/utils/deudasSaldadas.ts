// Deudas saldadas: lo que pagaron clientes que debían (fiados de otros días).
// No es venta nueva (la venta ya se contó el día que se fió), pero la plata sí
// entra: la que llegó en efectivo está en el cajón y se suma a lo que debe haber.
import type { MovimientoFiado, TurnoCaja } from '../types';
import { calcular } from '../nucleo.ts';

export interface DeudasSaldadas {
  lista: MovimientoFiado[];
  total: number;
  efectivo: number;
  transferencia: number;
  datafono: number;
}

/** Pagos de deudas hechos mientras la caja estuvo abierta (desde que se abrió hasta que se cerró, o hasta ahora). */
export const deudasSaldadasDelTurno = (movimientosFiado: MovimientoFiado[], turno: Pick<TurnoCaja, 'abierto_en' | 'cerrado_en'>): DeudasSaldadas =>
  calcular('deudasSaldadas', { movimientosFiado, turno });
