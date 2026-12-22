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

test('versión 2: una base de la versión 1 recibe las tablas del cuadre sin perder datos', () => {
  const { DatabaseSync } = require('node:sqlite');
  const ruta = path.join(carpetaTemporal(), 'nuno.db');
  const vieja = new DatabaseSync(ruta);
  vieja.exec('BEGIN');
  vieja.exec(MIGRACIONES[0]);
  vieja.exec('PRAGMA user_version = 1');
  vieja.exec('COMMIT');
  vieja.prepare("INSERT INTO turnos_caja (id, empleado_id, abierto_en, monto_inicial, estado) VALUES ('turno-1', 'emp', '2026-12-01T13:00:00Z', 160000, 'cerrado')").run();
  vieja.close();

  const db = abrirBase(ruta);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRACIONES.length);
  const datos = cargarTodo(db);
  assert.equal(datos.turnos[0].monto_inicial, 160000);
  assert.deepEqual(datos.gastos, []);
  assert.deepEqual(datos.pagosProveedor, []);
  assert.deepEqual(datos.cuadres, []);
});

test('versión 3: una base de la versión 2 recibe costo de venta y enlace con Nuno-Baños sin perder datos', () => {
  const { DatabaseSync } = require('node:sqlite');
  const ruta = path.join(carpetaTemporal(), 'nuno.db');
  const vieja = new DatabaseSync(ruta);
  for (let v = 0; v < 2; v++) {
    vieja.exec('BEGIN');
    vieja.exec(MIGRACIONES[v]);
    vieja.exec(`PRAGMA user_version = ${v + 1}`);
    vieja.exec('COMMIT');
  }
  vieja.prepare("INSERT INTO clientes (id, nombre_completo, telefono, activo, creado_en) VALUES ('c-1', 'Ana', '300', 1, 'x')").run();
  vieja.close();

  const db = abrirBase(ruta);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRACIONES.length);
  assert.equal(cargarTodo(db).clientes[0].nombre_completo, 'Ana');
  const res = ejecutar(db, [
    { tipo: 'upsert', tabla: 'clientes', fila: { id: 'c-1', nombre_completo: 'Ana', telefono: '300', activo: true, creado_en: 'x', banos_id: 'b-9' } },
    { tipo: 'upsert', tabla: 'mascotas', fila: { id: 'm-1', cliente_id: 'c-1', nombre: 'Luna', especie: 'perro', banos_id: 'p-1', foto_url: 'https://x/y.jpg' } },
  ]);
  assert.deepEqual(res, { ok: true });
  const d = cargarTodo(db);
  assert.equal(d.clientes[0].banos_id, 'b-9');
  assert.equal(d.mascotas[0].foto_url, 'https://x/y.jpg');
});

test('versión 4: una base de la versión 3 recibe la revisión de transferencias sin perder datos', () => {
  const { DatabaseSync } = require('node:sqlite');
  const ruta = path.join(carpetaTemporal(), 'nuno.db');
  const vieja = new DatabaseSync(ruta);
  for (let v = 0; v < 3; v++) {
    vieja.exec('BEGIN');
    vieja.exec(MIGRACIONES[v]);
    vieja.exec(`PRAGMA user_version = ${v + 1}`);
    vieja.exec('COMMIT');
  }
  vieja.prepare("INSERT INTO clientes (id, nombre_completo, telefono, activo, creado_en) VALUES ('c-1', 'Ana', '300', 1, 'x')").run();
  vieja.close();

  const db = abrirBase(ruta);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRACIONES.length);
  assert.equal(cargarTodo(db).clientes[0].nombre_completo, 'Ana');
  assert.deepEqual(cargarTodo(db).revisionesTransferencia, []);
  const fila = { id: 'pag-1', origen: 'venta', estado: 'no_llego', nota: 'No aparece en Nequi', empleado_id: 'e', empleado_nombre: 'Katherin', revisado_en: '2026-12-14T15:00:00Z' };
  assert.deepEqual(ejecutar(db, [{ tipo: 'upsert', tabla: 'revisiones_transferencia', fila }]), { ok: true });
  assert.deepEqual(cargarTodo(db).revisionesTransferencia[0], fila);
  assert.deepEqual(ejecutar(db, [{ tipo: 'borrar', tabla: 'revisiones_transferencia', id: 'pag-1' }]), { ok: true });
  assert.deepEqual(cargarTodo(db).revisionesTransferencia, []);
});

test('guarda gastos, pagos a proveedor, cuadres y el conteo de apertura (JSON)', () => {
  const db = baseNueva();
  const conteo = { 50000: 2, 20000: 3 };
  const res = ejecutar(db, [
    { tipo: 'upsert', tabla: 'turnos_caja', fila: { id: 't-1', empleado_id: 'e', abierto_en: 'x', monto_inicial: 160000, estado: 'abierto', conteo_apertura: conteo } },
    { tipo: 'upsert', tabla: 'gastos', fila: { id: 'g-1', fecha: '2026-12-14', detalle: 'Hielo', valor: 5000, empleado_id: 'e', creado_en: 'x' } },
    { tipo: 'upsert', tabla: 'pagos_proveedor', fila: { id: 'p-1', fecha: '2026-12-14', proveedor: 'Italcol', caja: 'menor', metodo: 'efectivo', valor: 80000, empleado_id: 'e', creado_en: 'x' } },
    { tipo: 'upsert', tabla: 'cuadres', fila: { id: '2026-12-14', fecha: '2026-12-14', total_banos: 90000, banos_origen: 'nuno-banos', banos_detalle: [{ id: 'a', total: 90000 }], resumen: { diferencia: 0 }, empleado_id: 'e', creado_en: 'x' } },
    { tipo: 'upsert', tabla: 'movimientos_fiado', fila: { id: 'm-1', cliente_id: 'c', tipo: 'abono', monto: 10000, nota: '', empleado_id: 'e', creado_en: 'x', metodo: 'transferencia' } },
  ]);
  assert.deepEqual(res, { ok: true });
  const d = cargarTodo(db);
  assert.deepEqual(d.turnos[0].conteo_apertura, { 50000: 2, 20000: 3 });
  assert.equal(d.gastos[0].valor, 5000);
  assert.equal(d.pagosProveedor[0].caja, 'menor');
  assert.deepEqual(d.cuadres[0].banos_detalle, [{ id: 'a', total: 90000 }]);
  assert.deepEqual(d.cuadres[0].resumen, { diferencia: 0 });
  assert.equal(d.movimientosFiado[0].metodo, 'transferencia');
});

test('versión 8: recordatorios se guardan, cambian de estado y se borran', () => {
  const ruta = path.join(carpetaTemporal(), 'nuno.db');
  const db = abrirBase(ruta);
  assert.deepEqual(cargarTodo(db).recordatorios, []);
  const fila = { id: 'rec-1', texto: 'Llamar a Agroventa', cuando: '2026-12-22T20:00:00.000Z', origen: 'telegram', chat_id: '111', creado_por: 'Milena', creado_en: '2026-12-21T15:00:00.000Z', estado: 'pendiente', dicho: 'recuérdame mañana a las 3 llamar a Agroventa' };
  assert.deepEqual(ejecutar(db, [{ tipo: 'upsert', tabla: 'recordatorios', fila }]), { ok: true });
  assert.deepEqual(cargarTodo(db).recordatorios[0], fila);
  const avisado = { ...fila, estado: 'avisado', avisado_en: '2026-12-22T20:00:05.000Z' };
  ejecutar(db, [{ tipo: 'upsert', tabla: 'recordatorios', fila: avisado }]);
  assert.deepEqual(cargarTodo(db).recordatorios, [avisado]);
  ejecutar(db, [{ tipo: 'borrar', tabla: 'recordatorios', id: 'rec-1' }]);
  assert.deepEqual(cargarTodo(db).recordatorios, []);
});

test('versión 9: historial de precios se guarda y vuelve del más nuevo al más viejo', () => {
  const db = abrirBase(path.join(carpetaTemporal(), 'nuno.db'));
  assert.deepEqual(cargarTodo(db).cambiosPrecio, []);
  const viejo = { id: 'cp-1', producto_id: 'p1', fecha: '2026-11-01T15:00:00.000Z', origen: 'nuevo', compra: 25000, venta: 32000, empleado_id: 'e', empleado_nombre: 'Katherin' };
  const nuevo = { id: 'cp-2', producto_id: 'p1', fecha: '2026-12-20T15:00:00.000Z', origen: 'celular', compra_antes: 25000, compra: 26500, empleado_id: 'e', empleado_nombre: 'Celular', nota: 'Agroventa' };
  assert.deepEqual(ejecutar(db, [{ tipo: 'upsert', tabla: 'cambios_precio', fila: viejo }, { tipo: 'upsert', tabla: 'cambios_precio', fila: nuevo }]), { ok: true });
  assert.deepEqual(cargarTodo(db).cambiosPrecio, [nuevo, viejo]);
});

test('versión 10: el cierre guarda cuánto se sacó, y los cierres de antes siguen sin ese dato', () => {
  const { DatabaseSync } = require('node:sqlite');
  const ruta = path.join(carpetaTemporal(), 'nuno.db');
  const vieja = new DatabaseSync(ruta);
  for (let v = 0; v < 9; v++) vieja.exec(MIGRACIONES[v]);
  vieja.exec('PRAGMA user_version = 9');
  vieja.prepare("INSERT INTO turnos_caja (id, empleado_id, abierto_en, monto_inicial, efectivo_contado, estado) VALUES ('t-1', 'e', 'a', 160000, 160000, 'cerrado')").run();
  vieja.close();
  const db = abrirBase(ruta);
  assert.equal(cargarTodo(db).turnos[0].efectivo_sacado, undefined);
  const fila = { ...cargarTodo(db).turnos[0], id: 't-2', abierto_en: 'b', efectivo_por_sacar: 330000, efectivo_sacado: 0, banos_efectivo: 70000 };
  assert.deepEqual(ejecutar(db, [{ tipo: 'upsert', tabla: 'turnos_caja', fila }]), { ok: true });
  const t2 = cargarTodo(db).turnos.find((t) => t.id === 't-2');
  assert.deepEqual([t2.efectivo_por_sacar, t2.efectivo_sacado, t2.banos_efectivo], [330000, 0, 70000]);
});
