// Esquema de la base de datos local de NUNO Pet Shop.
// Los nombres de columna son los mismos campos de src/types/index.ts.

const TABLAS = {
  empleados: {
    columnas: ['id', 'nombre_completo', 'email', 'username', 'password', 'rol', 'activo', 'creado_en', 'avatar_url'],
    booleanas: ['activo'],
  },
  categorias: {
    columnas: ['id', 'nombre', 'color_etiqueta', 'activa'],
    booleanas: ['activa'],
  },
  unidades_medida: {
    pk: 'nombre',
    columnas: ['nombre'],
    booleanas: [],
  },
  productos: {
    columnas: [
      'id', 'sku', 'nombre', 'categoria_id', 'unidad_medida', 'precio_venta', 'precio_compra', 'costo',
      'color_etiqueta', 'stock_actual', 'stock_minimo', 'proveedor', 'descripcion', 'codigo_barras',
      'imagen_url', 'activo', 'creado_en', 'por_revisar',
    ],
    booleanas: ['activo'],
  },
  clientes: {
    columnas: ['id', 'nombre_completo', 'telefono', 'email', 'notas', 'activo', 'creado_en', 'banos_id'],
    booleanas: ['activo'],
  },
  mascotas: {
    columnas: ['id', 'cliente_id', 'nombre', 'especie', 'raza', 'fecha_nacimiento', 'notas', 'banos_id', 'foto_url'],
    booleanas: [],
  },
  citas: {
    columnas: [
      'id', 'cliente_id', 'mascota_id', 'tipo_servicio', 'servicio', 'fecha', 'hora', 'duracion_min',
      'estado', 'urgente', 'color_etiqueta', 'notas', 'creado_por', 'creado_en',
    ],
    booleanas: ['urgente'],
  },
  turnos_caja: {
    columnas: [
      'id', 'empleado_id', 'abierto_en', 'cerrado_en', 'monto_inicial', 'efectivo_esperado',
      'efectivo_contado', 'diferencia', 'notas_cierre', 'estado', 'conteo_apertura',
      'apertura_billetes', 'apertura_monedas', 'conteo_cierre',
      'efectivo_por_sacar', 'efectivo_sacado', 'banos_efectivo',
    ],
    booleanas: [],
    json: ['conteo_apertura', 'conteo_cierre'],
  },
  ventas: {
    columnas: [
      'id', 'numero', 'fecha_hora', 'empleado_id', 'cliente_id', 'turno_id', 'total', 'subtotal',
      'descuento', 'domicilio', 'estado', 'anulada_por', 'motivo_anulacion', 'anulada_en',
    ],
    booleanas: [],
    hijos: { items: 'venta_items', pagos: 'venta_pagos' },
    claveHijo: 'venta_id',
  },
  venta_items: {
    columnas: ['id', 'venta_id', 'producto_id', 'cantidad', 'precio_unitario', 'subtotal', 'nombre_producto', 'descuento', 'costo_unitario'],
    booleanas: [],
    esHijo: true,
  },
  venta_pagos: {
    columnas: ['id', 'venta_id', 'metodo', 'monto', 'referencia'],
    booleanas: [],
    esHijo: true,
  },
  devoluciones: {
    columnas: ['id', 'venta_id', 'turno_id', 'empleado_id', 'motivo', 'total', 'metodo_reembolso', 'fecha_hora'],
    booleanas: [],
    hijos: { items: 'devolucion_items' },
    claveHijo: 'devolucion_id',
  },
  devolucion_items: {
    columnas: ['id', 'devolucion_id', 'venta_item_id', 'producto_id', 'nombre_producto', 'cantidad', 'destino'],
    booleanas: [],
    esHijo: true,
  },
  movimientos_fiado: {
    columnas: ['id', 'cliente_id', 'venta_id', 'devolucion_id', 'tipo', 'monto', 'nota', 'empleado_id', 'creado_en', 'metodo'],
    booleanas: [],
  },
  movimientos_inventario: {
    columnas: ['id', 'producto_id', 'tipo', 'cantidad', 'stock_resultante', 'motivo', 'empleado_id', 'venta_id', 'creado_en'],
    booleanas: [],
  },
  auditoria: {
    columnas: ['id', 'empleado_id', 'empleado_nombre', 'accion', 'entidad', 'entidad_id', 'monto', 'detalle', 'creado_en'],
    booleanas: [],
  },
  // ---- Versión 2: cuadre del día ----
  gastos: {
    columnas: ['id', 'fecha', 'detalle', 'valor', 'empleado_id', 'creado_en'],
    booleanas: [],
  },
  pagos_proveedor: {
    columnas: ['id', 'fecha', 'proveedor', 'caja', 'metodo', 'valor', 'empleado_id', 'creado_en'],
    booleanas: [],
  },
  cuadres: {
    columnas: [
      'id', 'fecha', 'total_banos', 'banos_origen', 'banos_detalle', 'transferencias', 'datafono',
      'resumen', 'notas', 'empleado_id', 'creado_en', 'banos_efectivo',
    ],
    booleanas: [],
    json: ['banos_detalle', 'resumen'],
  },
  // ---- Versión 4: revisión de transferencias (¿llegó la plata?) ----
  // id = id del pago de la venta o del abono de fiado que se revisó
  revisiones_transferencia: {
    columnas: ['id', 'origen', 'estado', 'nota', 'empleado_id', 'empleado_nombre', 'revisado_en'],
    booleanas: [],
  },
  // ---- Versión 8: recordatorios (por audio o texto en Telegram, o desde la caja) ----
  // estado: pendiente → avisado (ya sonó, se ve en la campanita) → listo
  recordatorios: {
    columnas: ['id', 'texto', 'cuando', 'origen', 'chat_id', 'creado_por', 'creado_en', 'estado', 'avisado_en', 'dicho'],
    booleanas: [],
  },
  // ---- Versión 9: historial de precios (cada vez que cambia el costo o el precio de venta) ----
  // origen: nuevo (al crear el producto) · editar (Inventario) · celular (Rellenar inventario)
  cambios_precio: {
    columnas: [
      'id', 'producto_id', 'fecha', 'origen', 'compra_antes', 'compra', 'venta_antes', 'venta', 'empleado_id', 'empleado_nombre', 'nota',
    ],
    booleanas: [],
  },
};

// Columnas que se agregaron después de la versión 1 (la versión 1 se crea sin ellas)
const COLUMNAS_NUEVAS = {
  turnos_caja: ['conteo_apertura'],
  movimientos_fiado: ['metodo'],
};
const TABLAS_V2 = ['gastos', 'pagos_proveedor', 'cuadres'];
const TABLAS_V4 = ['revisiones_transferencia'];
const TABLAS_V8 = ['recordatorios'];
const TABLAS_V9 = ['cambios_precio'];
// Versión 3: costo de cada producto vendido (para la ganancia real) y enlace con Nuno-Baños
const COLUMNAS_V3 = {
  venta_items: ['costo_unitario'],
  clientes: ['banos_id'],
  mascotas: ['banos_id', 'foto_url'],
};

// Versión 5: la caja se abre diciendo billetes y monedas; los billetes se cuentan al cerrar
const COLUMNAS_V5 = {
  turnos_caja: ['apertura_billetes', 'apertura_monedas', 'conteo_cierre'],
};

// Versión 6: productos que se crearon desde el celular y falta que una administradora los revise
const COLUMNAS_V6 = {
  productos: ['por_revisar'],
};

// Versión 7: cuánto de los baños se pagó en efectivo (con la base fija esa plata no la ve la caja)
const COLUMNAS_V7 = {
  cuadres: ['banos_efectivo'],
};

// Versión 10: al cerrar se dice cuánto efectivo se sacó (y se compara con lo que había que sacar)
const COLUMNAS_V10 = {
  turnos_caja: ['efectivo_por_sacar', 'efectivo_sacado', 'banos_efectivo'],
};

// Columnas comunes para la futura sincronización con la nube (Fase 2)
const COLUMNAS_SYNC = 'actualizado_en TEXT, sincronizado INTEGER NOT NULL DEFAULT 0';

const crearTabla = (nombre) => {
  const t = TABLAS[nombre];
  const pk = t.pk || 'id';
  const nuevas = [...(COLUMNAS_NUEVAS[nombre] || []), ...(COLUMNAS_V3[nombre] || []), ...(COLUMNAS_V5[nombre] || []), ...(COLUMNAS_V6[nombre] || [])];
  const despues = [...(COLUMNAS_V7[nombre] || []), ...(COLUMNAS_V10[nombre] || [])]; // se agregan con ALTER aunque la tabla sea de la versión 2 o 4
  const cols = t.columnas
    .filter((c) => !despues.includes(c))
    .filter((c) => TABLAS_V2.includes(nombre) || TABLAS_V4.includes(nombre) || TABLAS_V8.includes(nombre) || TABLAS_V9.includes(nombre) || !nuevas.includes(c))
    .map((c) => (c === pk ? `${c} TEXT PRIMARY KEY` : `${c}`));
  let fk = '';
  if (nombre === 'venta_items' || nombre === 'venta_pagos') {
    fk = ', FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE';
  }
  if (nombre === 'devolucion_items') {
    fk = ', FOREIGN KEY (devolucion_id) REFERENCES devoluciones(id) ON DELETE CASCADE';
  }
  return `CREATE TABLE ${nombre} (${cols.join(', ')}, ${COLUMNAS_SYNC}${fk});`;
};

// Cada elemento es una versión del esquema (PRAGMA user_version = índice + 1)
const MIGRACIONES = [
  [
    ...Object.keys(TABLAS).filter((t) => !TABLAS_V2.includes(t) && !TABLAS_V4.includes(t) && !TABLAS_V8.includes(t) && !TABLAS_V9.includes(t)).map(crearTabla),
    `CREATE TABLE configuracion (clave TEXT PRIMARY KEY, valor TEXT, ${COLUMNAS_SYNC});`,
    'CREATE INDEX idx_ventas_turno ON ventas(turno_id);',
    'CREATE INDEX idx_ventas_fecha ON ventas(fecha_hora);',
    'CREATE INDEX idx_fiado_cliente ON movimientos_fiado(cliente_id);',
    'CREATE INDEX idx_venta_items_venta ON venta_items(venta_id);',
    'CREATE INDEX idx_venta_pagos_venta ON venta_pagos(venta_id);',
    'CREATE INDEX idx_mascotas_cliente ON mascotas(cliente_id);',
    'CREATE INDEX idx_devolucion_items_dev ON devolucion_items(devolucion_id);',
  ].join('\n'),
  [
    ...TABLAS_V2.map(crearTabla),
    ...Object.entries(COLUMNAS_NUEVAS).flatMap(([tabla, cols]) => cols.map((c) => `ALTER TABLE ${tabla} ADD COLUMN ${c};`)),
    'CREATE INDEX idx_gastos_fecha ON gastos(fecha);',
    'CREATE INDEX idx_pagos_proveedor_fecha ON pagos_proveedor(fecha);',
  ].join('\n'),
  [
    ...Object.entries(COLUMNAS_V3).flatMap(([tabla, cols]) => cols.map((c) => `ALTER TABLE ${tabla} ADD COLUMN ${c};`)),
    'CREATE INDEX idx_clientes_banos ON clientes(banos_id);',
  ].join('\n'),
  [...TABLAS_V4.map(crearTabla)].join('\n'),
  [...Object.entries(COLUMNAS_V5).flatMap(([tabla, cols]) => cols.map((c) => `ALTER TABLE ${tabla} ADD COLUMN ${c};`))].join('\n'),
  [...Object.entries(COLUMNAS_V6).flatMap(([tabla, cols]) => cols.map((c) => `ALTER TABLE ${tabla} ADD COLUMN ${c};`))].join('\n'),
  [...Object.entries(COLUMNAS_V7).flatMap(([tabla, cols]) => cols.map((c) => `ALTER TABLE ${tabla} ADD COLUMN ${c};`))].join('\n'),
  [...TABLAS_V8.map(crearTabla), 'CREATE INDEX idx_recordatorios_cuando ON recordatorios(cuando);'].join('\n'),
  [...TABLAS_V9.map(crearTabla), 'CREATE INDEX idx_cambios_precio_producto ON cambios_precio(producto_id, fecha);'].join('\n'),
  [...Object.entries(COLUMNAS_V10).flatMap(([tabla, cols]) => cols.map((c) => `ALTER TABLE ${tabla} ADD COLUMN ${c};`))].join('\n'),
];

const aplicarMigraciones = (db) => {
  const actual = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = actual; v < MIGRACIONES.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRACIONES[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
};

module.exports = { TABLAS, MIGRACIONES, aplicarMigraciones };
