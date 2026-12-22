import test from 'node:test';
import assert from 'node:assert/strict';
import { porQueNoAnular, porQueNoDevolver, valorADevolver } from './devoluciones.ts';

const turno = { id: 't', estado: 'abierto' } as any;
const venta = (x = {}) =>
  ({
    id: 'v', numero: '1', turno_id: 't', total: 50000, estado: 'completada', cliente_id: 'c',
    items: [{ id: 'i1', producto_id: 'p1', nombre_producto: 'Collar', cantidad: 5, precio_unitario: 10000, subtotal: 50000 }],
    pagos: [{ id: 'p', metodo: 'efectivo', monto: 50000 }],
    ...x,
  }) as any;
const dev = (cantidad: number, metodo = 'efectivo') =>
  ({ id: 'd', venta_id: 'v', turno_id: 't', total: cantidad * 10000, metodo_reembolso: metodo, items: [{ venta_item_id: 'i1', producto_id: 'p1', cantidad }] }) as any;
const pedir = (cantidad: number) => [{ venta_item_id: 'i1', producto_id: 'p1', cantidad }];
const base = { venta: venta(), devoluciones: [], turno, items: pedir(2), metodo: 'efectivo' as const, saldoFiado: 0 };

test('anular: solo una venta sin devoluciones y de la caja abierta', () => {
  assert.equal(porQueNoAnular(venta(), [], turno), null);
  assert.match(porQueNoAnular(venta(), [dev(2)], turno)!, /ya tiene una devolución/);
  assert.match(porQueNoAnular(venta({ turno_id: 'ayer' }), [], turno)!, /ya se cerró/);
  assert.match(porQueNoAnular(venta(), [], null)!, /ya se cerró/);
  assert.match(porQueNoAnular(venta({ estado: 'anulada' }), [], turno)!, /anulada/);
});

test('devolver: no más de lo que queda, ni de una venta anulada, ni con la caja cerrada', () => {
  assert.equal(porQueNoDevolver(base), null);
  assert.equal(porQueNoDevolver({ ...base, devoluciones: [dev(3)] }), null);
  assert.match(porQueNoDevolver({ ...base, devoluciones: [dev(4)] })!, /solo se pueden devolver 1/);
  assert.match(porQueNoDevolver({ ...base, devoluciones: [dev(5)] })!, /ya se devolvió todo/);
  assert.match(porQueNoDevolver({ ...base, items: [...pedir(3), ...pedir(3)] })!, /solo se pueden devolver 5/);
  assert.match(porQueNoDevolver({ ...base, items: pedir(-1) })!, /no es válida/);
  assert.match(porQueNoDevolver({ ...base, venta: venta({ estado: 'anulada' }) })!, /anulada/);
  assert.match(porQueNoDevolver({ ...base, turno: null })!, /Abre la caja/);
});

test('venta fiada: primero se baja la deuda; si ya la pagó, se devuelve la plata', () => {
  const fiada = venta({ pagos: [{ id: 'p', metodo: 'fiado', monto: 50000 }] });
  assert.match(porQueNoDevolver({ ...base, venta: fiada, saldoFiado: 50000 })!, /todavía debe/);
  assert.equal(porQueNoDevolver({ ...base, venta: fiada, saldoFiado: 50000, metodo: 'descuento_fiado' }), null);
  assert.equal(porQueNoDevolver({ ...base, venta: fiada, saldoFiado: 0 }), null);
  assert.match(porQueNoDevolver({ ...base, venta: fiada, saldoFiado: 0, metodo: 'descuento_fiado' })!, /ya pagó/);
  assert.match(porQueNoDevolver({ ...base, metodo: 'descuento_fiado' })!, /no fue fiada/);
  // Mitad y mitad, y devuelve un producto que vale más que cada mitad: no se queda trancado
  const mitad = venta({ pagos: [{ id: 'a', metodo: 'efectivo', monto: 25000 }, { id: 'b', metodo: 'fiado', monto: 25000 }] });
  assert.equal(porQueNoDevolver({ ...base, venta: mitad, saldoFiado: 25000, items: pedir(5) }), null);
});

test('se devuelve lo que se pagó de verdad, con el descuento repartido', () => {
  assert.equal(valorADevolver(venta(), pedir(2)), 20000);
  assert.equal(valorADevolver(venta({ descuento: 5000, total: 45000 }), pedir(2)), 18000);
});
