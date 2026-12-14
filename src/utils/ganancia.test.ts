import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Producto, Venta } from '../types/index.ts';
import { gananciaDe } from './ganancia.ts';

const prod = (id: string, costo?: number): Producto => ({ id, nombre: id, categoria_id: 'c', unidad_medida: 'unidad', precio_venta: 0, precio_compra: costo, stock_actual: 1, stock_minimo: 0, activo: true, sku: id, creado_en: '' }) as Producto;
const venta = (items: Venta['items'], extra: Partial<Venta> = {}): Venta => ({
  id: 'v', numero: 'V-1', fecha_hora: new Date(2026, 11, 14, 10).toISOString(), empleado_id: 'e', turno_id: 't', total: 0, estado: 'completada', items, pagos: [], ...extra,
});
const item = (producto_id: string, cantidad: number, precio: number, costo?: number, descuento = 0) =>
  ({ id: `i-${producto_id}`, venta_id: 'v', producto_id, cantidad, precio_unitario: precio, subtotal: precio * cantidad - descuento, nombre_producto: producto_id, descuento, costo_unitario: costo });

test('usa el costo guardado en la venta aunque el producto haya cambiado de costo', () => {
  const g = gananciaDe([venta([item('a', 2, 10000, 6000)])], [prod('a', 9000)], '2026-12-14', '2026-12-14');
  assert.equal(g.ganancia, 8000);
});

test('ventas viejas sin costo guardado usan el costo de hoy; sin costo se avisa aparte', () => {
  const g = gananciaDe([venta([item('a', 1, 10000), item('b', 1, 5000)])], [prod('a', 7000), prod('b')], '2026-12-14', '2026-12-14');
  assert.equal(g.ganancia, 3000);
  assert.equal(g.sinCosto, 5000);
  assert.deepEqual(g.nombresSinCosto, ['b']);
});

test('el descuento a todo el ticket baja la ganancia y las anuladas no cuentan', () => {
  const v = venta([item('a', 1, 10000, 6000)], { descuento: 1000 });
  assert.equal(gananciaDe([v], [], '2026-12-14', '2026-12-14').ganancia, 3000);
  assert.equal(gananciaDe([{ ...v, estado: 'anulada' }], [], '2026-12-14', '2026-12-14').ganancia, 0);
});

test('transferencias sin confirmar: esa parte de la venta no entra en la ganancia', () => {
  const v = venta([item('a', 2, 10000, 6000)], { total: 20000 });
  // toda por transferencia sin confirmar: no cuenta
  assert.equal(gananciaDe([v], [], '2026-12-14', '2026-12-14', [], { v: 20000 }).ganancia, 0);
  // mitad efectivo, mitad transferencia sin confirmar: cuenta la mitad
  const g = gananciaDe([v], [], '2026-12-14', '2026-12-14', [], { v: 10000 });
  assert.equal(g.ganancia, 4000);
  assert.equal(g.vendidoConCosto, 10000);
  // confirmada (no está en la lista): cuenta toda
  assert.equal(gananciaDe([v], [], '2026-12-14', '2026-12-14', [], {}).ganancia, 8000);
});
