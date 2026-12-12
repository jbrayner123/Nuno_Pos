const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { carpetaTemporal } = require('./ayuda.cjs');
const { abrirBase, cargarTodo } = require('../conexion.cjs');
const { rutaDesdeUrl } = require('../imagenes.cjs');
const { importarLegado, importarRespaldoJson, sembrarInicial, marcarSiYaMigrado } = require('../legado.cjs');
const { crudo, datos } = require('./fixtures/localstorage-tienda.cjs');

const preparar = () => {
  const dir = carpetaTemporal();
  return { dir, db: abrirBase(path.join(dir, 'nuno.db')) };
};
const OPC = { reemplazar: false, respaldoJson: false };

test('importa todo con los conteos esperados', () => {
  const { dir, db } = preparar();
  const res = importarLegado(db, dir, crudo(), OPC);
  assert.equal(res.ok, true);
  assert.deepEqual(res.omitidas, []);
  const d = cargarTodo(db);
  assert.equal(d.empleados.length, 2);
  assert.equal(d.productos.length, 3);
  assert.equal(d.categorias.length, 2);
  assert.equal(d.clientes.length, 2);
  assert.equal(d.mascotas.length, 1);
  assert.equal(d.ventas.length, 2);
  assert.equal(d.turnos.length, 2);
  assert.equal(d.movimientosFiado.length, 2);
  assert.equal(d.citas.length, 1);
  assert.equal(d.auditoria.length, 3);
  assert.deepEqual(d.unidadesMedida, ['unidad', 'bolsa', 'bulto']);
  assert.equal(d.configuracion.pin_fiados, '4321');
  assert.equal(res.conteos.ventas, 2);
  assert.equal(d.turnos.find((t) => t.id === 'turno-104').estado, 'abierto');
});

test('la foto base64 queda como nuno-img://productos/... y el archivo existe', () => {
  const { dir, db } = preparar();
  importarLegado(db, dir, crudo(), OPC);
  const p = cargarTodo(db).productos.find((x) => x.id === 'prod-1');
  assert.match(p.imagen_url, /^nuno-img:\/\/productos\//);
  assert.ok(fs.existsSync(rutaDesdeUrl(dir, p.imagen_url)));
});

test('la venta mixta conserva turno_id y sus 2 pagos', () => {
  const { dir, db } = preparar();
  importarLegado(db, dir, crudo(), OPC);
  const v = cargarTodo(db).ventas.find((x) => x.id === 'v-100');
  assert.equal(v.turno_id, 'turno-104');
  assert.deepEqual(v.pagos.map((p) => [p.metodo, p.monto]), [['efectivo', 20000], ['transferencia', 30000]]);
});

test('una clave dañada se omite y el resto se importa', () => {
  const { dir, db } = preparar();
  const res = importarLegado(db, dir, { ...crudo(), nuno_citas_prod: '{roto' }, OPC);
  assert.equal(res.ok, true);
  assert.deepEqual(res.omitidas, ['nuno_citas_prod']);
  const d = cargarTodo(db);
  assert.equal(d.ventas.length, 2);
  assert.equal(d.citas.length, 0);
});

test('segunda importación sin reemplazar no duplica', () => {
  const { dir, db } = preparar();
  importarLegado(db, dir, crudo(), OPC);
  importarLegado(db, dir, crudo(), OPC);
  const d = cargarTodo(db);
  assert.equal(d.ventas.length, 2);
  assert.equal(d.turnos.length, 2);
  assert.equal(d.ventas.find((x) => x.id === 'v-100').pagos.length, 2);
});

test('escribe respaldo-migracion-<fecha>.json idéntico al crudo', () => {
  const { dir, db } = preparar();
  importarLegado(db, dir, crudo(), { reemplazar: false, respaldoJson: true });
  const archivo = fs.readdirSync(dir).find((f) => /^respaldo-migracion-\d{4}-\d{2}-\d{2}.*\.json$/.test(f));
  assert.ok(archivo, 'no se creó el respaldo');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, archivo), 'utf8')), crudo());
});

test('meta.migracion_localstorage queda definido', () => {
  const { dir, db } = preparar();
  importarLegado(db, dir, crudo(), OPC);
  assert.ok(cargarTodo(db).meta.migracion_localstorage);
});

test('importarRespaldoJson con el formato actual reemplaza los datos', () => {
  const { dir, db } = preparar();
  importarLegado(db, dir, crudo(), OPC);
  const json = {
    version: '2.0',
    datos: {
      empleados: datos.nuno_empleados_v2,
      productos: [{ id: 'prod-9', sku: 'SKU-9', nombre: 'Solo este', precio_venta: 1000, stock_actual: 1, stock_minimo: 0, activo: true, creado_en: '2026-12-11T10:00:00Z' }],
      ventas: [],
      turnos: [],
      turnoActual: null,
    },
  };
  const res = importarRespaldoJson(db, dir, json);
  assert.equal(res.ok, true);
  const d = cargarTodo(db);
  assert.deepEqual(d.productos.map((p) => p.id), ['prod-9']);
  assert.equal(d.ventas.length, 0);
  assert.equal(d.clientes.length, 0);
  assert.equal(d.empleados.length, 2);
});

test('sembrarInicial crea 2 empleados y las categorías', () => {
  const { db } = preparar();
  const res = sembrarInicial(db, {
    empleados: datos.nuno_empleados_v2,
    categorias: datos.nuno_categorias_v2,
    unidadesMedida: ['unidad', 'bolsa'],
    configuracion: { nombre_negocio: 'NUNO Pet Shop', pin_fiados: '1234' },
  });
  assert.equal(res.ok, true);
  const d = cargarTodo(db);
  assert.equal(d.empleados.length, 2);
  assert.equal(d.categorias.length, 2);
  assert.equal(d.meta.migracion_localstorage, 'sin-datos-previos');
});

test('un respaldo .json con una parte dañada no reemplaza nada', () => {
  const { dir, db } = preparar();
  importarLegado(db, dir, crudo(), OPC);
  const antes = cargarTodo(db);
  const res = importarRespaldoJson(db, dir, { datos: { empleados: datos.empleados, productos: 'esto no es una lista' } });
  assert.equal(res.ok, false);
  assert.match(res.error, /productos/i);
  assert.deepEqual(cargarTodo(db), antes);
  db.close();
});

test('una base nueva en una carpeta que ya migró no vuelve a migrar el localStorage', () => {
  const { dir, db } = preparar();
  fs.writeFileSync(path.join(dir, 'respaldo-migracion-2026-12-01-10-00-00.json'), '{}');
  marcarSiYaMigrado(db, dir);
  assert.ok(cargarTodo(db).meta.migracion_localstorage);
  db.close();
});

test('una carpeta sin migración previa queda lista para migrar', () => {
  const { dir, db } = preparar();
  marcarSiYaMigrado(db, dir);
  assert.equal(cargarTodo(db).meta.migracion_localstorage, undefined);
  db.close();
});
