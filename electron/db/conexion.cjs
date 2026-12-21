// Conexión a la base SQLite local y operaciones en una sola transacción.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { TABLAS, aplicarMigraciones } = require('./esquema.cjs');

// Claves de "configuracion" que no son ajustes del negocio sino datos internos
const CLAVES_META = ['migracion_localstorage', 'pines_4_digitos'];

const abrirBase = (rutaArchivo) => {
  fs.mkdirSync(path.dirname(rutaArchivo), { recursive: true });
  const db = new DatabaseSync(rutaArchivo);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  aplicarMigraciones(db);
  return db;
};

const aValorSQL = (valor, esBooleana) => {
  if (valor === undefined || valor === null) return null;
  if (esBooleana) return valor ? 1 : 0;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  if (typeof valor === 'object') return JSON.stringify(valor);
  return valor;
};

const deFilaSQL = (fila, tabla) => {
  const def = TABLAS[tabla];
  const obj = {};
  for (const col of def.columnas) {
    const v = fila[col];
    if (v === null || v === undefined) continue;
    if (def.json && def.json.includes(col) && typeof v === 'string') {
      try {
        obj[col] = JSON.parse(v);
      } catch {
        obj[col] = v;
      }
      continue;
    }
    obj[col] = def.booleanas.includes(col) ? v === 1 : v;
  }
  return obj;
};

const insertarFila = (db, tabla, fila) => {
  const def = TABLAS[tabla];
  const pk = def.pk || 'id';
  const cols = [...def.columnas, 'actualizado_en', 'sincronizado'];
  const valores = def.columnas.map((c) => aValorSQL(fila[c], def.booleanas.includes(c)));
  valores.push(new Date().toISOString(), 0);
  const actualizar = cols.filter((c) => c !== pk).map((c) => `${c} = excluded.${c}`).join(', ');
  const sql =
    `INSERT INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ` +
    `ON CONFLICT(${pk}) DO UPDATE SET ${actualizar}`;
  db.prepare(sql).run(...valores);
};

const upsert = (db, tabla, fila) => {
  const def = TABLAS[tabla];
  if (!def || def.esHijo) throw new Error(`Tabla no permitida: ${tabla}`);
  if (!fila || fila[def.pk || 'id'] === undefined) throw new Error(`Fila sin clave en ${tabla}`);
  insertarFila(db, tabla, fila);
  // Las ventas y devoluciones llevan sus filas hijas: se reemplazan completas
  if (def.hijos) {
    for (const [campo, tablaHija] of Object.entries(def.hijos)) {
      db.prepare(`DELETE FROM ${tablaHija} WHERE ${def.claveHijo} = ?`).run(fila.id);
      (Array.isArray(fila[campo]) ? fila[campo] : []).forEach((hijo, idx) => {
        insertarFila(db, tablaHija, {
          ...hijo,
          id: hijo.id || `${fila.id}-${campo}-${idx}`,
          [def.claveHijo]: fila.id,
        });
      });
    }
  }
};

const borrar = (db, tabla, id) => {
  const def = TABLAS[tabla];
  if (!def || def.esHijo) throw new Error(`Tabla no permitida: ${tabla}`);
  db.prepare(`DELETE FROM ${tabla} WHERE ${def.pk || 'id'} = ?`).run(id);
};

const guardarConfig = (db, clave, valor) => {
  if (typeof clave !== 'string' || !clave) throw new Error('Clave de configuración inválida');
  db.prepare(
    'INSERT INTO configuracion (clave, valor, actualizado_en, sincronizado) VALUES (?, ?, ?, 0) ' +
      'ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado_en = excluded.actualizado_en, sincronizado = 0'
  ).run(clave, JSON.stringify(valor === undefined ? null : valor), new Date().toISOString());
};

const aplicarOperacion = (db, op) => {
  if (op.tipo === 'upsert') return upsert(db, op.tabla, op.fila);
  if (op.tipo === 'borrar') return borrar(db, op.tabla, op.id);
  if (op.tipo === 'config') return guardarConfig(db, op.clave, op.valor);
  throw new Error(`Operación desconocida: ${op && op.tipo}`);
};

// Ejecuta dentro de una transacción una función que recibe la base.
const enTransaccion = (db, fn) => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultado = fn(db);
    db.exec('COMMIT');
    return resultado;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
};

const ejecutar = (db, operaciones) => {
  try {
    if (!Array.isArray(operaciones)) throw new Error('Se esperaba una lista de operaciones');
    enTransaccion(db, () => operaciones.forEach((op) => aplicarOperacion(db, op)));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
};

const leerTabla = (db, tabla, orden) =>
  db.prepare(`SELECT * FROM ${tabla}${orden ? ` ORDER BY ${orden}` : ''}`).all().map((f) => deFilaSQL(f, tabla));

const agrupar = (filas, clave) => {
  const mapa = new Map();
  for (const f of filas) {
    if (!mapa.has(f[clave])) mapa.set(f[clave], []);
    mapa.get(f[clave]).push(f);
  }
  return mapa;
};

const cargarTodo = (db) => {
  const items = agrupar(leerTabla(db, 'venta_items', 'rowid'), 'venta_id');
  const pagos = agrupar(leerTabla(db, 'venta_pagos', 'rowid'), 'venta_id');
  const itemsDev = agrupar(leerTabla(db, 'devolucion_items', 'rowid'), 'devolucion_id');

  const configuracion = {};
  const meta = {};
  for (const { clave, valor } of db.prepare('SELECT clave, valor FROM configuracion').all()) {
    const v = valor === null ? null : JSON.parse(valor);
    if (CLAVES_META.includes(clave)) meta[clave] = v;
    else configuracion[clave] = v;
  }

  return {
    empleados: leerTabla(db, 'empleados', 'creado_en'),
    categorias: leerTabla(db, 'categorias', 'rowid'),
    unidadesMedida: leerTabla(db, 'unidades_medida', 'rowid').map((u) => u.nombre),
    productos: leerTabla(db, 'productos', 'creado_en DESC'),
    clientes: leerTabla(db, 'clientes', 'creado_en DESC'),
    mascotas: leerTabla(db, 'mascotas', 'rowid'),
    citas: leerTabla(db, 'citas', 'fecha, hora'),
    turnos: leerTabla(db, 'turnos_caja', 'abierto_en DESC'),
    ventas: leerTabla(db, 'ventas', 'fecha_hora DESC').map((v) => ({
      ...v,
      items: items.get(v.id) || [],
      pagos: pagos.get(v.id) || [],
    })),
    devoluciones: leerTabla(db, 'devoluciones', 'fecha_hora DESC').map((d) => ({ ...d, items: itemsDev.get(d.id) || [] })),
    movimientosFiado: leerTabla(db, 'movimientos_fiado', 'creado_en DESC'),
    movimientosInventario: leerTabla(db, 'movimientos_inventario', 'creado_en DESC'),
    auditoria: leerTabla(db, 'auditoria', 'creado_en DESC'),
    gastos: leerTabla(db, 'gastos', 'creado_en'),
    pagosProveedor: leerTabla(db, 'pagos_proveedor', 'creado_en'),
    cuadres: leerTabla(db, 'cuadres', 'fecha DESC'),
    revisionesTransferencia: leerTabla(db, 'revisiones_transferencia', 'revisado_en DESC'),
    recordatorios: leerTabla(db, 'recordatorios', 'cuando ASC'),
    cambiosPrecio: leerTabla(db, 'cambios_precio', 'fecha DESC'),
    configuracion: Object.keys(configuracion).length > 0 ? configuracion : null,
    meta,
  };
};

module.exports = { abrirBase, cargarTodo, ejecutar, enTransaccion, aplicarOperacion };
