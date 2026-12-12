// localStorage de ejemplo de la versión antigua: cada clave guarda un string JSON.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const turno103 = { id: 'turno-103', empleado_id: 'emp-milena', abierto_en: '2026-12-10T13:00:00.000Z', cerrado_en: '2026-12-10T23:00:00.000Z', monto_inicial: 100000, efectivo_esperado: 150000, efectivo_contado: 150000, diferencia: 0, estado: 'cerrado' };
const turno104 = { id: 'turno-104', empleado_id: 'emp-katherin', abierto_en: '2026-12-11T13:00:00.000Z', monto_inicial: 150000, estado: 'abierto' };

const datos = {
  nuno_empleados_v2: [
    { id: 'emp-milena', nombre_completo: 'Milena', username: 'mileadmin', password: 'x', email: 'm@n.com', rol: 'administrador', activo: true, creado_en: '2026-01-01T08:00:00Z', avatar_url: './assets/avatar-milena-BjN8iLaL.png' },
    { id: 'emp-katherin', nombre_completo: 'Katherin', username: 'katheadmin', password: 'y', email: 'k@n.com', rol: 'administrador', activo: true, creado_en: '2026-01-01T08:00:00Z' },
  ],
  nuno_productos_clean: [
    { id: 'prod-1', sku: 'SKU-1', nombre: 'Dog Chow 2kg', categoria_id: 'cat-1', unidad_medida: 'bolsa', precio_venta: 25000, precio_compra: 18000, stock_actual: 8, stock_minimo: 2, activo: true, creado_en: '2026-12-01T10:00:00Z', imagen_url: `data:image/png;base64,${PNG_BASE64}` },
    { id: 'prod-2', sku: 'SKU-2', nombre: 'Whiskas 1kg', categoria_id: 'cat-2', unidad_medida: 'bolsa', precio_venta: 15000, stock_actual: 0, stock_minimo: 3, activo: true, creado_en: '2026-12-01T10:00:00Z' },
    { id: 'prod-3', sku: 'SKU-3', nombre: 'Galletas', categoria_id: 'cat-5', unidad_medida: 'bulto', precio_venta: 10000, stock_actual: 20, stock_minimo: 5, activo: false, creado_en: '2026-12-01T10:00:00Z' },
  ],
  nuno_categorias_v2: [
    { id: 'cat-1', nombre: 'Alimento Perros', color_etiqueta: '#fbcfe8', activa: true },
    { id: 'cat-2', nombre: 'Alimento Gatos', color_etiqueta: '#86f2e4', activa: true },
  ],
  nuno_clientes_clean: [
    { id: 'cli-1', nombre_completo: 'Ana Pérez', telefono: '+57 3001112233', activo: true, creado_en: '2026-12-01T10:00:00Z' },
    { id: 'cli-2', nombre_completo: 'Luis Gómez', telefono: '+57 3004445566', activo: true, creado_en: '2026-12-02T10:00:00Z' },
  ],
  nuno_mascotas_clean: [{ id: 'masc-1', cliente_id: 'cli-1', nombre: 'Coco', especie: 'perro', raza: 'Criollo' }],
  nuno_ventas_prod: [
    {
      id: 'v-100', numero: 'V-0041', fecha_hora: '2026-12-11T15:00:00.000Z', empleado_id: 'emp-katherin', turno_id: 'turno-104',
      total: 50000, subtotal: 50000, descuento: 0, domicilio: 0, estado: 'completada',
      items: [{ id: 'vi-1', venta_id: 'v-100', producto_id: 'prod-1', cantidad: 2, precio_unitario: 25000, subtotal: 50000, nombre_producto: 'Dog Chow 2kg' }],
      pagos: [
        { id: 'pag-1', venta_id: 'v-100', metodo: 'efectivo', monto: 20000 },
        { id: 'pag-2', venta_id: 'v-100', metodo: 'transferencia', monto: 30000 },
      ],
    },
    {
      id: 'v-101', numero: 'V-0042', fecha_hora: '2026-12-11T16:00:00.000Z', empleado_id: 'emp-katherin', turno_id: 'turno-104', cliente_id: 'cli-1',
      total: 15000, estado: 'completada',
      items: [{ id: 'vi-2', venta_id: 'v-101', producto_id: 'prod-2', cantidad: 1, precio_unitario: 15000, subtotal: 15000, nombre_producto: 'Whiskas 1kg' }],
      pagos: [{ id: 'pag-3', venta_id: 'v-101', metodo: 'fiado', monto: 15000 }],
    },
  ],
  nuno_historial_turnos_prod: [turno104, turno103],
  nuno_turno_actual_prod: turno104,
  nuno_movimientos_fiado_prod: [
    { id: 'fia-1', cliente_id: 'cli-1', venta_id: 'v-101', tipo: 'cargo', monto: 15000, nota: 'Cargo por venta V-0042', empleado_id: 'emp-katherin', creado_en: '2026-12-11T16:00:00.000Z' },
    { id: 'fia-2', cliente_id: 'cli-1', tipo: 'abono', monto: 5000, nota: 'Abono', empleado_id: 'emp-katherin', creado_en: '2026-12-11T17:00:00.000Z' },
  ],
  nuno_citas_prod: [
    { id: 'cita-1', cliente_id: 'cli-1', mascota_id: 'masc-1', tipo_servicio: 'bano', servicio: 'Baño completo', fecha: '2026-12-12', hora: '10:00', duracion_min: 60, estado: 'programada', urgente: false, color_etiqueta: '#86f2e4', creado_por: 'emp-milena', creado_en: '2026-12-11T10:00:00Z' },
  ],
  nuno_auditoria_v2: [
    { id: 'aud-1', empleado_id: 'emp-katherin', empleado_nombre: 'Katherin', accion: 'venta', entidad: 'ventas', entidad_id: 'V-0041', monto: 50000, detalle: 'Venta', creado_en: '2026-12-11T15:00:00.000Z' },
    { id: 'aud-2', empleado_id: 'emp-katherin', empleado_nombre: 'Katherin', accion: 'venta', entidad: 'ventas', entidad_id: 'V-0042', monto: 15000, detalle: 'Venta', creado_en: '2026-12-11T16:00:00.000Z' },
    { id: 'aud-3', empleado_id: 'emp-katherin', empleado_nombre: 'Katherin', accion: 'apertura_caja', entidad: 'cierres_caja', entidad_id: 'turno-104', detalle: 'Apertura', creado_en: '2026-12-11T13:00:00.000Z' },
  ],
  nuno_configuracion_v2: { nombre_negocio: 'NUNO Pet Shop', stock_minimo_defecto: 5, plazo_devolucion_dias: 30, correos_alerta: ['a@n.com'], telefono_contacto: '+57 300', pin_fiados: '4321' },
  nuno_unidades_medida_v1: ['unidad', 'bolsa', 'bulto'],
};

const crudo = () => Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, JSON.stringify(v)]));

module.exports = { crudo, datos };
