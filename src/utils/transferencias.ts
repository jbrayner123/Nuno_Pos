// Transferencias por revisar: cada pago por transferencia (ventas y pagos de deudas)
// queda "por confirmar" hasta que alguien mira el comprobante (WhatsApp, Nequi...)
// y dice si la plata llegó o no. El Dashboard solo suma las confirmadas.
import type { MovimientoFiado, RevisionTransferencia, Venta } from '../types';
import { calcular } from '../nucleo.ts';

export type EstadoTransferencia = 'pendiente' | 'confirmada' | 'no_llego';

export interface Transferencia {
  id: string; // id del pago o del abono
  origen: 'venta' | 'abono';
  fecha: string; // ISO
  dia: string; // YYYY-MM-DD (Colombia)
  monto: number;
  cliente_id?: string;
  venta_id?: string;
  venta_numero?: string;
  referencia?: string;
  detalle: string; // qué se pagó
  estado: EstadoTransferencia;
  revision?: RevisionTransferencia;
}

interface Entrada {
  ventas: Venta[];
  movimientosFiado: MovimientoFiado[];
  revisiones: RevisionTransferencia[];
  /** Desde cuándo se revisan. Lo de antes cuenta como confirmado y no sale en la lista. */
  desde?: string;
}

interface Cuantas {
  cuantas: number;
  total: number;
}
/** Lo que Rust calcula junto con la lista: se guarda para no preguntarlo otra vez. */
interface Cuentas {
  resumen: { pendientes: Cuantas; noLlegaron: Cuantas; confirmadas: Cuantas };
  porDia: Record<string, number>;
  porVenta: Record<string, number>;
}
const cuentas = new WeakMap<Transferencia[], Cuentas>();
const cuentasDe = (lista: Transferencia[]): Cuentas => cuentas.get(lista) ?? calcular('cuentasTransferencias', { lista });

export const listaTransferencias = ({ ventas, movimientosFiado, revisiones, desde }: Entrada): Transferencia[] => {
  const r = calcular<Cuentas & { lista: Transferencia[] }>('transferencias', { ventas, movimientosFiado, revisiones, desde_revision: desde });
  cuentas.set(r.lista, r);
  return r.lista;
};

/** Lo que NO se debe sumar todavía en el Dashboard, por día: ventas por transferencia sin confirmar o que no llegaron. */
export const sinConfirmarPorDia = (lista: Transferencia[]): Record<string, number> => cuentasDe(lista).porDia;

/** Por venta (id): cuánto se pagó con transferencias sin confirmar o que no llegaron. */
export const sinConfirmarPorVenta = (lista: Transferencia[]): Record<string, number> => cuentasDe(lista).porVenta;

export const resumenTransferencias = (lista: Transferencia[]) => cuentasDe(lista).resumen;
