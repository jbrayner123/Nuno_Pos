process.env.TZ = 'America/Bogota';
import test from 'node:test';
import assert from 'node:assert/strict';
import { listaTransferencias, sinConfirmarPorDia, resumenTransferencias } from './transferencias.ts';
import type { Venta, MovimientoFiado, RevisionTransferencia } from '../types/index.ts';

const venta = (id: string, fecha: string, pagos: [string, string, number][], extra: Partial<Venta> = {}): Venta => ({
  id, numero: `V-${id}`, fecha_hora: fecha, empleado_id: 'e', turno_id: 't', total: pagos.reduce((a, p) => a + p[2], 0), estado: 'completada',
  items: [{ id: `i-${id}`, venta_id: id, producto_id: 'p', cantidad: 2, precio_unitario: 1, subtotal: 2, nombre_producto: 'Dog Chow' }],
  pagos: pagos.map(([pid, metodo, monto]) => ({ id: pid, venta_id: id, metodo: metodo as 'efectivo', monto })),
  ...extra,
});
const rev = (id: string, estado: 'confirmada' | 'no_llego'): RevisionTransferencia => ({ id, origen: 'venta', estado, empleado_id: 'e', empleado_nombre: 'Kat', revisado_en: 'x' });

test('transferencias: ventas y pagos de deudas por transferencia, con su estado', () => {
  const ventas = [
    venta('1', '2026-12-14T15:00:00.000Z', [['p1', 'transferencia', 30000]]),
    venta('2', '2026-12-14T16:00:00.000Z', [['p2a', 'efectivo', 10000], ['p2b', 'transferencia', 5000]]), // pago mixto
    venta('3', '2026-12-14T17:00:00.000Z', [['p3', 'transferencia', 9000]], { estado: 'anulada' }), // anulada: no
    venta('4', '2026-12-14T18:00:00.000Z', [['p4', 'efectivo', 7000]]), // efectivo: no
    venta('5', '2026-12-15T04:00:00.000Z', [['p5', 'transferencia', 4000]]), // 11 p. m. del 14 en Colombia
  ];
  const movs: MovimientoFiado[] = [
    { id: 'm1', cliente_id: 'c', tipo: 'abono', monto: 12000, nota: '', empleado_id: 'e', creado_en: '2026-12-14T19:00:00.000Z', metodo: 'transferencia' },
    { id: 'm2', cliente_id: 'c', tipo: 'abono', monto: 3000, nota: '', empleado_id: 'e', creado_en: '2026-12-14T19:00:00.000Z', metodo: 'efectivo' },
  ];
  const lista = listaTransferencias({ ventas, movimientosFiado: movs, revisiones: [rev('p1', 'confirmada'), rev('p2b', 'no_llego')] });
  assert.deepEqual(lista.map((t) => `${t.id}:${t.estado}:${t.monto}`), ['p5:pendiente:4000', 'm1:pendiente:12000', 'p2b:no_llego:5000', 'p1:confirmada:30000']);
  assert.equal(lista[0].dia, '2026-12-14');
  assert.equal(lista.find((t) => t.id === 'p1')!.detalle, '2 × Dog Chow');
  // El Dashboard no suma lo de ventas sin confirmar ni lo que no llegó (los abonos no son venta)
  assert.deepEqual(sinConfirmarPorDia(lista), { '2026-12-14': 9000 });
  const r = resumenTransferencias(lista);
  assert.deepEqual(r.pendientes, { cuantas: 2, total: 16000 });
  assert.deepEqual(r.noLlegaron, { cuantas: 1, total: 5000 });
  assert.deepEqual(r.confirmadas, { cuantas: 1, total: 30000 });
});

test('transferencias: lo de antes de empezar a revisar cuenta como confirmado y no sale', () => {
  const ventas = [venta('1', '2026-12-10T15:00:00.000Z', [['p1', 'transferencia', 30000]]), venta('2', '2026-12-14T15:00:00.000Z', [['p2', 'transferencia', 8000]])];
  const lista = listaTransferencias({ ventas, movimientosFiado: [], revisiones: [], desde: '2026-12-12T00:00:00.000Z' });
  assert.deepEqual(lista.map((t) => t.id), ['p2']);
});
