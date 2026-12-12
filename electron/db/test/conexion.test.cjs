const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { carpetaTemporal } = require('./ayuda.cjs');
const { abrirBase, cargarTodo, ejecutar } = require('../conexion.cjs');
const { MIGRACIONES, TABLAS } = require('../esquema.cjs');

const baseNueva = () => abrirBase(path.join(carpetaTemporal(), 'nuno.db'));

const ventaMixta = () => ({
  id: 'v-1',
  numero: 'V-0042',
  fecha_hora: '2026-12-11T15:00:00.000Z',
  empleado_id: 'emp-milena',
  turno_id: 'turno-103',
  total: 50000,
  subtotal: 50000,
  descuento: 0,
  domicilio: 0,
  estado: 'completada',
  items: [
    { id: 'vi-1', venta_id: 'v-1', producto_id: 'prod-1', cantidad: 2, precio_unitario: 25000, subtotal: 50000, nombre_producto: 'Dog Chow 2kg' },
  ],
  pagos: [
    { id: 'pag-1', venta_id: 'v-1', metodo: 'efectivo', monto: 20000 },
    { id: 'pag-2', venta_id: 'v-1', metodo: 'transferencia', monto: 30000, referencia: 'NEQ-77' },
  ],
});

test('crea todas las tablas y user_version = MIGRACIONES.length', () => {
  const db = baseNueva();
  const tablas = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  for (const t of [...Object.keys(TABLAS), 'configuracion']) assert.ok(tablas.includes(t), `falta la tabla ${t}`);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRACIONES.length);
});

test('upsert de venta mixta y cargarTodo la devuelve igual', () => {
  const db = baseNueva();
  assert.deepEqual(ejecutar(db, [{ tipo: 'upsert', tabla: 'ventas', fila: ventaMixta() }]), { ok: true });
  const [v] = cargarTodo(db).ventas;
  assert.equal(v.turno_id, 'turno-103');
  assert.equal(v.numero, 'V-0042');
  assert.deepEqual(v.pagos, ventaMixta().pagos);
  assert.deepEqual(v.items, ventaMixta().items);
});

test('upsert repetido de la misma venta no duplica items ni pagos', () => {
  const db = baseNueva();
  ejecutar(db, [{ tipo: 'upsert', tabla: 'ventas', fila: ventaMixta() }]);
  ejecutar(db, [{ tipo: 'upsert', tabla: 'ventas', fila: { ...ventaMixta(), estado: 'anulada' } }]);
  const ventas = cargarTodo(db).ventas;
  assert.equal(ventas.length, 1);
  assert.equal(ventas[0].estado, 'anulada');
  assert.equal(ventas[0].items.length, 1);
  assert.equal(ventas[0].pagos.length, 2);
});

test('si una operación falla no se guarda ninguna', () => {
  const db = baseNueva();
  const res = ejecutar(db, [
    { tipo: 'upsert', tabla: 'productos', fila: { id: 'prod-1', sku: 'SKU-1', nombre: 'Dog Chow', precio_venta: 25000, stock_actual: 10, stock_minimo: 2, activo: true } },
    { tipo: 'upsert', tabla: 'inexistente', fila: { id: 'x' } },
  ]);
  assert.equal(res.ok, false);
  assert.match(res.error, /inexistente/);
  assert.equal(cargarTodo(db).productos.length, 0);
});

test('booleanos ida y vuelta', () => {
  const db = baseNueva();
  ejecutar(db, [
    { tipo: 'upsert', tabla: 'productos', fila: { id: 'prod-1', nombre: 'Arena', activo: false } },
    { tipo: 'upsert', tabla: 'citas', fila: { id: 'cita-1', cliente_id: 'cli-1', mascota_id: 'masc-1', servicio: 'Baño', urgente: true } },
  ]);
  const datos = cargarTodo(db);
  assert.equal(datos.productos[0].activo, false);
  assert.equal(datos.citas[0].urgente, true);
});

test('borrar elimina la fila', () => {
  const db = baseNueva();
  ejecutar(db, [{ tipo: 'upsert', tabla: 'mascotas', fila: { id: 'masc-1', cliente_id: 'cli-1', nombre: 'Coco', especie: 'perro' } }]);
  ejecutar(db, [{ tipo: 'borrar', tabla: 'mascotas', id: 'masc-1' }]);
  assert.equal(cargarTodo(db).mascotas.length, 0);
});

test('config guarda y devuelve objetos y arreglos', () => {
  const db = baseNueva();
  ejecutar(db, [
    { tipo: 'config', clave: 'correos_alerta', valor: ['a@x.com'] },
    { tipo: 'config', clave: 'pin_fiados', valor: '4321' },
    { tipo: 'config', clave: 'migracion_localstorage', valor: '2026-12-11T00:00:00.000Z' },
  ]);
  const datos = cargarTodo(db);
  assert.deepEqual(datos.configuracion.correos_alerta, ['a@x.com']);
  assert.equal(datos.configuracion.pin_fiados, '4321');
  assert.equal(datos.meta.migracion_localstorage, '2026-12-11T00:00:00.000Z');
  assert.equal('migracion_localstorage' in datos.configuracion, false);
});
