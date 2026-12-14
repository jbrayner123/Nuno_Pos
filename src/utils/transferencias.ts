// Transferencias por revisar: cada pago por transferencia (ventas y pagos de deudas)
// queda "por confirmar" hasta que alguien mira el comprobante (WhatsApp, Nequi...)
// y dice si la plata llegó o no. El Dashboard solo suma las confirmadas.
import type { MovimientoFiado, RevisionTransferencia, Venta } from '../types';
import { fechaLocal } from './cuadre.ts';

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

const resumenVenta = (v: Venta) => {
  const nombres = v.items.map((i) => (i.cantidad > 1 ? `${i.cantidad} × ${i.nombre_producto}` : i.nombre_producto));
  if (nombres.length <= 2) return nombres.join(', ');
  return `${nombres.slice(0, 2).join(', ')} y ${nombres.length - 2} más`;
};

export const listaTransferencias = ({ ventas, movimientosFiado, revisiones, desde }: Entrada): Transferencia[] => {
  const mapa = new Map(revisiones.map((r) => [r.id, r]));
  const inicio = desde ? new Date(desde).getTime() : 0;
  const lista: Transferencia[] = [];
  const poner = (t: Omit<Transferencia, 'estado' | 'revision' | 'dia'>) => {
    if (new Date(t.fecha).getTime() < inicio) return;
    const revision = mapa.get(t.id);
    lista.push({ ...t, dia: fechaLocal(t.fecha), estado: revision ? revision.estado : 'pendiente', ...(revision ? { revision } : {}) });
  };
  for (const v of ventas) {
    if (v.estado !== 'completada') continue;
    for (const p of v.pagos) {
      if (p.metodo !== 'transferencia' || !(p.monto > 0)) continue;
      poner({
        id: p.id,
        origen: 'venta',
        fecha: v.fecha_hora,
        monto: p.monto,
        cliente_id: v.cliente_id,
        venta_id: v.id,
        venta_numero: v.numero,
        referencia: p.referencia || undefined,
        detalle: resumenVenta(v),
      });
    }
  }
  for (const m of movimientosFiado) {
    if (m.tipo !== 'abono' || m.devolucion_id || m.metodo !== 'transferencia' || !(m.monto > 0)) continue;
    poner({ id: m.id, origen: 'abono', fecha: m.creado_en, monto: m.monto, cliente_id: m.cliente_id, detalle: 'Pago de deuda (fiado)' });
  }
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha));
};

/** Lo que NO se debe sumar todavía en el Dashboard, por día: ventas por transferencia sin confirmar o que no llegaron. */
export const sinConfirmarPorDia = (lista: Transferencia[]): Record<string, number> => {
  const r: Record<string, number> = {};
  for (const t of lista) {
    if (t.origen !== 'venta' || t.estado === 'confirmada') continue;
    r[t.dia] = (r[t.dia] || 0) + t.monto;
  }
  return r;
};

/** Por venta (id): cuánto se pagó con transferencias sin confirmar o que no llegaron. */
export const sinConfirmarPorVenta = (lista: Transferencia[]): Record<string, number> => {
  const r: Record<string, number> = {};
  for (const t of lista) {
    if (t.origen !== 'venta' || !t.venta_id || t.estado === 'confirmada') continue;
    r[t.venta_id] = (r[t.venta_id] || 0) + t.monto;
  }
  return r;
};

export const resumenTransferencias = (lista: Transferencia[]) => {
  const de = (e: EstadoTransferencia) => lista.filter((t) => t.estado === e);
  const total = (l: Transferencia[]) => l.reduce((a, t) => a + t.monto, 0);
  const pendientes = de('pendiente');
  const noLlegaron = de('no_llego');
  const confirmadas = de('confirmada');
  return {
    pendientes: { cuantas: pendientes.length, total: total(pendientes) },
    noLlegaron: { cuantas: noLlegaron.length, total: total(noLlegaron) },
    confirmadas: { cuantas: confirmadas.length, total: total(confirmadas) },
  };
};
