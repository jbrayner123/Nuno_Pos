// La cuenta del efectivo al cerrar la caja. En el cajón siempre queda la base (160.000);
// todo lo demás se saca. Aquí se calcula cuánto hay que sacar, para poder comparar con lo
// que de verdad se sacó: antes solo se contaba la base y una plata que faltara no se notaba.
import type { Devolucion, Gasto, MovimientoFiado, PagoProveedor, TurnoCaja, Venta } from '../types';
import { fechaLocal } from './cuadre.ts';
import { deudasSaldadasDelTurno } from './deudasSaldadas.ts';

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

const suma = (xs: number[]) => xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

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
}): CuentaCierre => {
  const { turno } = e;
  const hasta = turno.cerrado_en || e.ahora || new Date().toISOString();
  const desdeDia = fechaLocal(turno.abierto_en);
  // Un gasto cuenta en la caja que estaba abierta cuando se anotó, si es de esos días
  // (anotar hoy un gasto de la semana pasada no saca plata del cajón de hoy)
  const enTurno = (x: { creado_en: string; fecha: string }) => x.creado_en >= turno.abierto_en && x.creado_en <= hasta && x.fecha >= desdeDia;

  const anuladas = new Set(e.ventas.filter((v) => v.estado === 'anulada').map((v) => v.id));
  const ventas = suma(
    e.ventas
      .filter((v) => v.turno_id === turno.id && v.estado === 'completada')
      .flatMap((v) => v.pagos.filter((p) => p.metodo === 'efectivo').map((p) => p.monto))
  );
  const devoluciones = suma(
    e.devoluciones.filter((d) => d.turno_id === turno.id && d.metodo_reembolso === 'efectivo' && !anuladas.has(d.venta_id)).map((d) => d.total)
  );
  const deudas = deudasSaldadasDelTurno(e.movimientosFiado, turno).efectivo;
  const gastos =
    suma(e.gastos.filter(enTurno).map((g) => g.valor)) +
    suma(e.pagosProveedor.filter((p) => p.caja === 'menor' && p.metodo === 'efectivo' && enTurno(p)).map((p) => p.valor));
  const banos = Math.max(0, Math.round(e.banosEfectivo || 0));
  const inicial = turno.monto_inicial || 0;
  const total = inicial + ventas + deudas + banos - devoluciones - gastos;
  return { inicial, base: e.base, ventas, deudas, banos, devoluciones, gastos, total, porSacar: total - e.base };
};

/** Cuánto sobró (+) o faltó (−): lo que se sacó más lo que quedó, contra lo que debía haber. */
export const diferenciaDelCierre = (c: CuentaCierre, sacado: number, quedo: number) => sacado + quedo - c.total;
