// Paso de los datos de la versión antigua (localStorage / respaldo .json) a SQLite.
const fs = require('node:fs');
const path = require('node:path');
const { TABLAS } = require('./esquema.cjs');
const { enTransaccion, aplicarOperacion } = require('./conexion.cjs');
const { guardarDataUrl } = require('./imagenes.cjs');

// Clave antigua de localStorage -> tabla nueva ('lista' = se espera un arreglo)
const CLAVES = {
  nuno_empleados_v2: 'empleados',
  nuno_productos_clean: 'productos',
  nuno_categorias_v2: 'categorias',
  nuno_clientes_clean: 'clientes',
  nuno_mascotas_clean: 'mascotas',
  nuno_ventas_prod: 'ventas',
  nuno_historial_turnos_prod: 'turnos_caja',
  nuno_turno_actual_prod: 'turno_actual',
  nuno_movimientos_fiado_prod: 'movimientos_fiado',
  nuno_citas_prod: 'citas',
  nuno_auditoria_v2: 'auditoria',
  nuno_configuracion_v2: 'configuracion',
  nuno_unidades_medida_v1: 'unidades_medida',
};

// Campos del respaldo .json de la versión antigua -> clave de localStorage
const CAMPOS_RESPALDO_JSON = {
  empleados: 'nuno_empleados_v2',
  productos: 'nuno_productos_clean',
  categorias: 'nuno_categorias_v2',
  clientes: 'nuno_clientes_clean',
  mascotas: 'nuno_mascotas_clean',
  ventas: 'nuno_ventas_prod',
  turnos: 'nuno_historial_turnos_prod',
  turnoActual: 'nuno_turno_actual_prod',
  movimientosFiado: 'nuno_movimientos_fiado_prod',
  citas: 'nuno_citas_prod',
  auditoria: 'nuno_auditoria_v2',
  configuracion: 'nuno_configuracion_v2',
  unidadesMedida: 'nuno_unidades_medida_v1',
};

const sello = () => new Date().toISOString().replace(/[:.]/g, '-').replace('T', '-').slice(0, 19);

// Lee cada clave; las que no se pueden interpretar se devuelven en "omitidas"
const interpretar = (crudo) => {
  const valores = {};
  const omitidas = [];
  for (const [clave, tabla] of Object.entries(CLAVES)) {
    if (crudo[clave] === undefined || crudo[clave] === null) continue;
    try {
      const v = JSON.parse(crudo[clave]);
      const esperaObjeto = tabla === 'configuracion' || tabla === 'turno_actual';
      if (esperaObjeto ? v !== null && typeof v !== 'object' : !Array.isArray(v)) throw new Error('formato');
      valores[tabla] = v;
    } catch {
      omitidas.push(clave);
    }
  }
  return { valores, omitidas };
};

const operacionesDe = (valores, carpetaDatos) => {
  const ops = [];
  const conteos = {};
  const agregar = (tabla, filas) => {
    const validas = filas.filter((f) => f && typeof f === 'object' && f[TABLAS[tabla].pk || 'id'] !== undefined);
    validas.forEach((fila) => ops.push({ tipo: 'upsert', tabla, fila }));
    conteos[tabla] = (conteos[tabla] || 0) + validas.length;
  };

  if (valores.empleados) {
    agregar('empleados', valores.empleados.map((e) => ({ ...e, avatar_url: guardarDataUrl(carpetaDatos, 'avatares', e.avatar_url) })));
  }
  if (valores.productos) {
    agregar('productos', valores.productos.map((p) => ({ ...p, imagen_url: guardarDataUrl(carpetaDatos, 'productos', p.imagen_url) })));
  }
  for (const tabla of ['categorias', 'clientes', 'mascotas', 'ventas', 'movimientos_fiado', 'citas', 'auditoria']) {
    if (valores[tabla]) agregar(tabla, valores[tabla]);
  }

  // Historial de turnos + turno actual, sin duplicar (el turno actual manda)
  const turnos = new Map();
  for (const t of valores.turnos_caja || []) if (t && t.id) turnos.set(t.id, t);
  const actual = valores.turno_actual;
  if (actual && actual.id) turnos.set(actual.id, { ...turnos.get(actual.id), ...actual });
  if (turnos.size > 0) agregar('turnos_caja', [...turnos.values()]);

  if (valores.unidades_medida) {
    agregar('unidades_medida', valores.unidades_medida.filter((u) => typeof u === 'string' && u.trim()).map((nombre) => ({ nombre })));
  }
  if (valores.configuracion) {
    for (const [clave, valor] of Object.entries(valores.configuracion)) ops.push({ tipo: 'config', clave, valor });
  }
  return { ops, conteos };
};

const vaciarTodo = (db) => {
  for (const tabla of Object.keys(TABLAS)) db.exec(`DELETE FROM ${tabla}`);
  db.exec("DELETE FROM configuracion WHERE clave <> 'migracion_localstorage'");
};

const importarLegado = (db, carpetaDatos, crudo, opciones = {}) => {
  try {
    if (opciones.respaldoJson) {
      fs.mkdirSync(carpetaDatos, { recursive: true });
      fs.writeFileSync(path.join(carpetaDatos, `respaldo-migracion-${sello()}.json`), JSON.stringify(crudo, null, 2));
    }
    const { valores, omitidas } = interpretar(crudo || {});
    // Al reemplazar todo, una parte dañada dejaría esa tabla vacía: mejor no tocar nada
    if (opciones.reemplazar && omitidas.length > 0) {
      return {
        ok: false,
        conteos: {},
        omitidas,
        error: `El respaldo tiene partes dañadas (${omitidas.map((c) => CLAVES[c] || c).join(', ')}). No se cambió nada.`,
      };
    }
    const { ops, conteos } = operacionesDe(valores, carpetaDatos);
    ops.push({ tipo: 'config', clave: 'migracion_localstorage', valor: new Date().toISOString() });
    enTransaccion(db, () => {
      if (opciones.reemplazar) vaciarTodo(db);
      ops.forEach((op) => aplicarOperacion(db, op));
    });
    return { ok: true, conteos, omitidas };
  } catch (err) {
    return { ok: false, conteos: {}, omitidas: [], error: err && err.message ? err.message : String(err) };
  }
};

const importarRespaldoJson = (db, carpetaDatos, json) => {
  const datos = json && (json.datos || json);
  if (!datos || typeof datos !== 'object' || (!datos.productos && !datos.empleados)) {
    return { ok: false, conteos: {}, omitidas: [], error: 'El archivo no tiene el formato de copia de seguridad de NUNO Pet Shop.' };
  }
  const crudo = {};
  for (const [campo, clave] of Object.entries(CAMPOS_RESPALDO_JSON)) {
    if (datos[campo] !== undefined) crudo[clave] = JSON.stringify(datos[campo]);
  }
  return importarLegado(db, carpetaDatos, crudo, { reemplazar: true, respaldoJson: false });
};

const sembrarInicial = (db, semilla) => {
  try {
    const ops = [];
    (semilla.empleados || []).forEach((fila) => ops.push({ tipo: 'upsert', tabla: 'empleados', fila }));
    (semilla.categorias || []).forEach((fila) => ops.push({ tipo: 'upsert', tabla: 'categorias', fila }));
    (semilla.unidadesMedida || []).forEach((nombre) => ops.push({ tipo: 'upsert', tabla: 'unidades_medida', fila: { nombre } }));
    Object.entries(semilla.configuracion || {}).forEach(([clave, valor]) => ops.push({ tipo: 'config', clave, valor }));
    ops.push({ tipo: 'config', clave: 'migracion_localstorage', valor: 'sin-datos-previos' });
    enTransaccion(db, () => ops.forEach((op) => aplicarOperacion(db, op)));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
};

// Si la base es nueva pero esta carpeta ya hizo la migración alguna vez (hay respaldo-migracion-*.json),
// no se vuelve a traer el localStorage antiguo: sus datos serían viejos.
const marcarSiYaMigrado = (db, carpetaDatos) => {
  const ya = db.prepare("SELECT 1 FROM configuracion WHERE clave = 'migracion_localstorage'").get();
  if (ya || !fs.existsSync(carpetaDatos)) return false;
  const huella = fs.readdirSync(carpetaDatos).some((n) => n.startsWith('respaldo-migracion-') && n.endsWith('.json'));
  if (!huella) return false;
  enTransaccion(db, () =>
    aplicarOperacion(db, { tipo: 'config', clave: 'migracion_localstorage', valor: 'ya-migrado-antes' })
  );
  return true;
};

module.exports = { importarLegado, importarRespaldoJson, sembrarInicial, marcarSiYaMigrado, CLAVES };
