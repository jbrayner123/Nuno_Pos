import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Producto } from '../types/index.ts';
import { cambioDePrecio, haceCuanto, historialDe, sobrantesDe, ultimosCambios } from './precios.ts';

const prod = (x: Partial<Producto> = {}): Producto =>
  ({ id: 'p1', sku: 'S', nombre: 'Dog Chow', categoria_id: 'c', unidad_medida: 'unidad', precio_venta: 32000, precio_compra: 25000, costo: 25000, stock_actual: 3, stock_minimo: 1, activo: true, creado_en: 'x', ...x }) as Producto;
const datos = { id: 'cp', fecha: '2026-12-21T15:00:00.000Z', origen: 'editar' as const, empleado_id: 'e', empleado_nombre: 'Katherin' };

test('sin cambio de precio no guarda nada', () => {
  assert.equal(cambioDePrecio(prod(), prod({ nombre: 'Otro nombre', stock_actual: 9 }), datos), null);
});

test('cambio solo del precio de venta', () => {
  const c = cambioDePrecio(prod(), prod({ precio_venta: 34000 }), datos);
  assert.deepEqual(c, { ...datos, producto_id: 'p1', venta_antes: 32000, venta: 34000 });
});

test('cambio del costo y de la venta a la vez', () => {
  const c = cambioDePrecio(prod(), prod({ precio_compra: 26500, costo: 26500, precio_venta: 35000 }), { ...datos, origen: 'celular', nota: 'Agroventa' });
  assert.deepEqual(c, { ...datos, origen: 'celular', nota: 'Agroventa', producto_id: 'p1', compra_antes: 25000, compra: 26500, venta_antes: 32000, venta: 35000 });
});

test('costo puesto por primera vez', () => {
  const c = cambioDePrecio(prod({ precio_compra: undefined, costo: undefined }), prod({ precio_compra: 20000 }), datos);
  assert.deepEqual(c, { ...datos, producto_id: 'p1', compra: 20000 });
});

test('producto nuevo guarda los precios iniciales', () => {
  assert.deepEqual(cambioDePrecio(null, prod(), { ...datos, origen: 'nuevo' }), { ...datos, origen: 'nuevo', producto_id: 'p1', compra: 25000, venta: 32000 });
});

test('última vez de cada precio', () => {
  const h = historialDe(
    [
      { id: 'a', producto_id: 'p1', fecha: '2026-10-01T00:00:00Z', origen: 'nuevo', compra: 20000, venta: 30000, empleado_id: 'e', empleado_nombre: 'K' },
      { id: 'b', producto_id: 'p1', fecha: '2026-12-01T00:00:00Z', origen: 'celular', compra_antes: 20000, compra: 25000, empleado_id: 'e', empleado_nombre: 'K' },
      { id: 'c', producto_id: 'p2', fecha: '2026-12-10T00:00:00Z', origen: 'editar', venta: 1, empleado_id: 'e', empleado_nombre: 'K' },
    ],
    'p1'
  );
  assert.deepEqual(h.map((x) => x.id), ['b', 'a']);
  const u = ultimosCambios(h);
  assert.equal(u.compra?.id, 'b');
  assert.equal(u.venta?.id, 'a');
});

test('hace cuánto', () => {
  const ahora = new Date(2026, 11, 21, 10);
  assert.equal(haceCuanto(new Date(2026, 11, 21, 8).toISOString(), ahora), 'hoy');
  assert.equal(haceCuanto(new Date(2026, 11, 20, 22).toISOString(), ahora), 'ayer');
  assert.equal(haceCuanto(new Date(2026, 11, 1).toISOString(), ahora), 'hace 20 días');
  assert.equal(haceCuanto(new Date(2026, 8, 1).toISOString(), ahora), 'hace 3 meses');
  assert.equal(haceCuanto(new Date(2025, 10, 1).toISOString(), ahora), 'hace 1 año');
});

test('al hacer el tercer cambio sobra el primero', () => {
  const fila = (id: string, fecha: string, producto_id = 'p1') => ({ id, producto_id, fecha, origen: 'editar' as const, venta: 1, empleado_id: 'e', empleado_nombre: 'K' });
  const dos = [fila('a', '2026-10-01T00:00:00Z'), fila('b', '2026-11-01T00:00:00Z'), fila('x', '2026-09-01T00:00:00Z', 'p2')];
  assert.deepEqual(sobrantesDe(dos, 'p1'), []);
  assert.deepEqual(sobrantesDe([...dos, fila('c', '2026-12-01T00:00:00Z')], 'p1'), ['a']);
});
