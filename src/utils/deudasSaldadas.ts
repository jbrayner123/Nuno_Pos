// Deudas saldadas: lo que pagaron clientes que debían (fiados de otros días).
// No es venta nueva (la venta ya se contó el día que se fió), pero la plata sí
// entra: la que llegó en efectivo está en el cajón y se suma a lo que debe haber.
import type { MovimientoFiado, TurnoCaja } from '../types';

export interface DeudasSaldadas {
  lista: MovimientoFiado[];
  total: number;
  efectivo: number;
  transferencia: number;
  datafono: number;
}

/** Pagos de deudas hechos mientras la caja estuvo abierta (desde que se abrió hasta que se cerró, o hasta ahora). */
export const deudasSaldadasDelTurno = (movimientos: MovimientoFiado[], turno: Pick<TurnoCaja, 'abierto_en' | 'cerrado_en'>): DeudasSaldadas => {
  const desde = new Date(turno.abierto_en).getTime();
  const hasta = turno.cerrado_en ? new Date(turno.cerrado_en).getTime() : Infinity;
  const lista = movimientos.filter((m) => {
    if (m.tipo !== 'abono' || m.devolucion_id) return false;
    const t = new Date(m.creado_en).getTime();
    return t >= desde && t <= hasta;
  });
  const de = (metodo: string) => lista.filter((m) => (m.metodo || 'efectivo') === metodo).reduce((a, m) => a + m.monto, 0);
  return {
    lista,
    total: lista.reduce((a, m) => a + m.monto, 0),
    efectivo: de('efectivo'),
    transferencia: de('transferencia'),
    datafono: de('datafono'),
  };
};
