export type Role = 'administrador' | 'cajero';

export interface Empleado {
  id: string;
  nombre_completo: string;
  email: string;
  username?: string;
  password?: string;
  rol: Role;
  activo: boolean;
  creado_en: string;
  avatar_url?: string;
}

export interface Categoria {
  id: string;
  nombre: string;
  color_etiqueta: string; // e.g. '#fbcfe8', '#86f2e4', '#f8db42', '#cddbf4'
  activa: boolean;
}

export type UnidadMedida = 'unidad' | 'bolsa' | 'caja' | 'frasco' | 'paquete' | 'litro' | 'kg' | (string & {});

export interface Producto {
  id: string;
  sku: string;
  nombre: string;
  categoria_id: string;
  unidad_medida: UnidadMedida;
  precio_venta: number; // Integer COP
  precio_compra?: number; // Integer COP (precio al que se compró para calcular ganancias)
  costo?: number; // Integer COP (compatible con inventario)
  color_etiqueta?: string; // Color pastel personalizado para la etiqueta
  stock_actual: number; // Integer
  stock_minimo: number; // Integer
  proveedor?: string;
  descripcion?: string;
  codigo_barras?: string;
  imagen_url?: string;
  activo: boolean;
  creado_en: string;
  por_revisar?: string; // Lo creó alguien desde el celular: falta que una administradora lo revise
}

export type TipoMovimientoStock = 'compra' | 'venta' | 'devolucion' | 'merma' | 'ajuste' | 'conteo';

export interface MovimientoInventario {
  id: string;
  producto_id: string;
  tipo: TipoMovimientoStock;
  cantidad: number; // Signed integer (+ or -)
  stock_resultante: number;
  motivo: string;
  empleado_id: string;
  venta_id?: string;
  creado_en: string;
}

export interface Mascota {
  id: string;
  cliente_id: string;
  nombre: string;
  especie: 'perro' | 'gato';
  raza: string;
  fecha_nacimiento?: string;
  notas?: string;
  banos_id?: string; // id de la mascota en Nuno-Baños
  foto_url?: string;
}

export interface Cliente {
  id: string;
  nombre_completo: string;
  telefono: string; // +57 followed by 10 digits
  email?: string;
  notas?: string;
  activo: boolean;
  creado_en: string;
  banos_id?: string; // id del cliente en Nuno-Baños (una sola lista de clientes)
}

export type MetodoPago = 'efectivo' | 'transferencia' | 'datafono' | 'fiado';

export interface Pago {
  id: string;
  venta_id: string;
  metodo: MetodoPago;
  monto: number; // COP
  referencia?: string;
}

export interface VentaItem {
  id: string;
  venta_id: string;
  producto_id: string;
  cantidad: number; // Integer
  precio_unitario: number; // COP
  subtotal: number; // COP (after this line's discount)
  nombre_producto: string;
  descuento?: number; // COP taken off this line
  costo_unitario?: number; // COP que costó cada unidad al momento de vender (para la ganancia)
}

export type EstadoVenta = 'completada' | 'anulada';

export interface Venta {
  id: string;
  numero: string; // fecha del día + venta del día, ej. "211226-003" (las viejas: "V-0041")
  fecha_hora: string; // ISO UTC
  empleado_id: string;
  cliente_id?: string; // Optional (Mostrador if empty)
  turno_id: string;
  total: number; // COP
  subtotal?: number; // COP items before discounts
  descuento?: number; // COP total discount (lines + whole ticket)
  domicilio?: number; // COP delivery fee
  estado: EstadoVenta;
  items: VentaItem[];
  pagos: Pago[];
  anulada_por?: string;
  motivo_anulacion?: string;
  anulada_en?: string;
}

export interface DevolucionItem {
  id: string;
  devolucion_id: string;
  venta_item_id: string;
  producto_id: string;
  nombre_producto: string;
  cantidad: number;
  destino: 'reingresa' | 'merma';
}

export interface Devolucion {
  id: string;
  venta_id: string;
  turno_id: string;
  empleado_id: string;
  motivo: string; // 'producto defectuoso' | 'error de venta' | 'cliente no conforme' | 'otro'
  total: number; // COP
  metodo_reembolso: 'efectivo' | 'transferencia' | 'descuento_fiado';
  fecha_hora: string;
  items: DevolucionItem[];
}

export type TipoMovimientoFiado = 'cargo' | 'abono' | 'devolucion';

export interface MovimientoFiado {
  id: string;
  cliente_id: string;
  venta_id?: string;
  devolucion_id?: string;
  tipo: TipoMovimientoFiado;
  monto: number; // Positive integer
  nota: string;
  empleado_id: string;
  creado_en: string;
  metodo?: 'efectivo' | 'transferencia' | 'datafono'; // Cómo pagó el abono (los antiguos no lo tienen)
}

export type TipoServicio = 'bano' | 'cita_medica';
export type EstadoCita = 'programada' | 'en_curso' | 'completada' | 'cancelada' | 'no_asistio';

export interface Cita {
  id: string;
  cliente_id: string;
  mascota_id: string;
  tipo_servicio: TipoServicio;
  servicio: string; // "Baño completo", "Baño y corte", "Consulta", "Vacunación", "Desparasitación"
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:mm
  duracion_min: number;
  estado: EstadoCita;
  urgente: boolean;
  color_etiqueta: string; // e.g. '#fbcfe8', '#86f2e4', '#f8db42', '#e5bad3'
  notas?: string;
  creado_por: string;
  creado_en: string;
}

export interface TurnoCaja {
  id: string;
  empleado_id: string;
  abierto_en: string;
  cerrado_en?: string;
  monto_inicial: number;
  efectivo_esperado?: number;
  efectivo_contado?: number;
  diferencia?: number;
  notas_cierre?: string;
  estado: 'abierto' | 'cerrado';
  conteo_apertura?: Record<string, number>; // (versiones viejas) billetes y monedas contados al abrir
  apertura_billetes?: number; // Con cuánto en billetes se abrió la caja
  apertura_monedas?: number; // Con cuánto en monedas se abrió la caja
  conteo_cierre?: Record<string, number>; // Billetes y monedas contados al cerrar: { "50000": 2, ... }
  efectivo_por_sacar?: number; // Lo que había que sacar al cerrar para que quedara la base
  efectivo_sacado?: number; // Lo que de verdad se sacó (los cierres de antes no lo tienen)
  banos_efectivo?: number; // De los baños del día, lo que entró al cajón en efectivo
}

// ---------- Cuadre del día ----------

export interface Gasto {
  id: string;
  fecha: string; // YYYY-MM-DD (día del cuadre)
  detalle: string;
  valor: number; // COP, sale del cajón
  empleado_id: string;
  creado_en: string;
}

export type CajaProveedor = 'menor' | 'mayor';
export type MetodoProveedor = 'efectivo' | 'credito' | 'transferencia';

export interface PagoProveedor {
  id: string;
  fecha: string; // YYYY-MM-DD
  proveedor: string;
  caja: CajaProveedor; // menor = plata del cajón; mayor = plata aparte (solo se anota)
  metodo: MetodoProveedor;
  valor: number;
  empleado_id: string;
  creado_en: string;
}

export interface BanoDelDia {
  id: string;
  mascota: string;
  cliente?: string;
  tipo: string;
  hora: string; // HH:mm
  fechaHora?: string; // ISO de la cita
  total: number; // precio + adicionales
  base?: number; // solo el precio del baño (sin adicionales)
}

/** Un cambio del costo o del precio de venta de un producto (historial de precios). */
export interface CambioPrecio {
  id: string;
  producto_id: string;
  fecha: string;
  /** nuevo: al crear el producto · editar: desde Inventario · celular: Rellenar inventario · caja: otro */
  origen: 'nuevo' | 'editar' | 'celular';
  compra_antes?: number;
  compra?: number;
  venta_antes?: number;
  venta?: number;
  empleado_id: string;
  empleado_nombre: string;
  /** Proveedor u otra nota */
  nota?: string;
}

/** Recordatorio: llega por Telegram, como notificación de Windows y en la campanita de la caja. */
export interface Recordatorio {
  id: string;
  texto: string; // qué hay que recordar
  cuando: string; // ISO
  origen: 'telegram' | 'caja';
  chat_id?: string; // quién lo pidió por Telegram (se le avisa a esa persona)
  creado_por?: string; // nombre de quien lo creó
  creado_en: string;
  estado: 'pendiente' | 'avisado' | 'listo';
  avisado_en?: string;
  dicho?: string; // lo que se dijo o escribió tal cual (si vino por audio, el texto del audio)
}

/** Revisión de un pago por transferencia: si la plata llegó o no. Sin revisión = por confirmar. */
export interface RevisionTransferencia {
  id: string; // id del pago (venta) o del abono de fiado
  origen: 'venta' | 'abono';
  estado: 'confirmada' | 'no_llego';
  nota?: string;
  empleado_id: string;
  empleado_nombre: string;
  revisado_en: string;
}

export interface Cuadre {
  id: string; // = fecha
  fecha: string; // YYYY-MM-DD
  total_banos: number;
  banos_origen: 'nuno-banos' | 'manual';
  banos_detalle?: BanoDelDia[];
  transferencias?: number; // Si se corrigió a mano (por ejemplo, transferencias de baños)
  datafono?: number;
  banos_efectivo?: number; // Cuánto de los baños se pagó en efectivo
  resumen?: Record<string, unknown>; // Foto de los números al guardar (para el historial y el dashboard)
  notas?: string;
  empleado_id: string;
  creado_en: string;
}

export interface AuditoriaLog {
  id: string;
  empleado_id: string;
  empleado_nombre: string;
  accion: 'venta' | 'devolucion' | 'anulacion' | 'ajuste_stock' | 'apertura_caja' | 'cierre_caja' | 'abono_fiado' | 'cargo_fiado' | 'edicion_producto' | 'copia_seguridad' | 'abrir_cajon' | 'borrado' | 'cambio_equipo' | 'cambio_ajuste' | 'edicion_cliente';
  entidad: string;
  entidad_id: string;
  monto?: number;
  detalle: string;
  creado_en: string;
}

export interface CajonConfig {
  activo: boolean;
  conexion: 'windows' | 'red'; // impresora instalada en Windows o impresora de red
  impresora?: string; // nombre en Windows ('' = la del recibo o la predeterminada)
  host?: string; // IP de la impresora de red
  puerto?: number; // casi siempre 9100
  pin?: 0 | 1; // 0 = pin 2 (normal), 1 = pin 5
  al_cobrar_efectivo: boolean; // se abre solo al cobrar con efectivo
}

export interface AvisosTelegramConfig {
  stock_bajo: boolean; // un producto bajó de su mínimo
  agotado: boolean; // un producto llegó a cero
  cierre: boolean; // resumen al cerrar la caja
  clientes_inactivos: boolean; // clientes habituales que llevan 40 días o más sin venir
  fiados_sin_pagar: boolean; // personas que llevan 15 días o más sin pagar un fiado
}

/** Una fila de la mercancía que llegó desde el celular (apartado "Rellenar inventario"). */
export interface FilaEntradaCelular {
  code: string;
  producto_id?: string;
  nombre?: string;
  antes?: number;
  ahora?: number;
  llegaron: number;
  costo?: number; // costo nuevo por unidad (si lo pusieron en el celular)
  costo_antes?: number;
  error?: string; // p. ej. "No está en la caja"
}

/** Mercancía que llegó y se sumó desde el celular. Se guarda para no sumarla dos veces y poder deshacerla. */
export interface EntradaCelular {
  id: string;
  ts: string;
  proveedor?: string;
  filas: FilaEntradaCelular[];
  deshecha?: boolean;
}

export interface Configuracion {
  nombre_negocio: string;
  stock_minimo_defecto: number;
  plazo_devolucion_dias: number;
  /** Avisos por Telegram que están prendidos (si falta, todos prendidos) */
  telegram_avisos?: AvisosTelegramConfig;
  telegram_fiados_avisados?: Record<string, string>; // cliente → día en que se avisó por Telegram que no ha pagado el fiado
  telegram_recordados?: Record<string, string>; // cliente → último día que vino cuando se le recordó por Telegram
  lector_entradas?: EntradaCelular[]; // últimas entradas de mercancía hechas desde el celular
  telefono_contacto: string;
  instagram?: string; // usuario o enlace: sale en el QR del recibo
  pin_fiados?: string; // PIN cashiers must type to open Fiados (set by an admin)
  base_caja?: number; // Base con la que se abre la caja cada día (160.000 si no se cambia)
  banos_usuario?: string; // Correo de la cuenta de Nuno-Baños que usa la caja (la contraseña va cifrada aparte)
  // Recibo impreso
  nit?: string;
  direccion?: string;
  mensaje_recibo?: string; // Ej: "¡Gracias por consentir a tu mascota!"
  impresora?: string; // Nombre de la impresora en Windows ('' = preguntar cada vez)
  /** Cajón monedero conectado a la impresora térmica */
  cajon?: CajonConfig;
  papel_mm?: 58 | 80;
  /** Recibo directo a la impresora térmica (si falta, se decide por el nombre de la impresora) */
  recibo_directo?: boolean;
  imprimir_siempre?: boolean; // Imprime solo al terminar cada venta
  // Copias de seguridad automáticas
  copias_carpeta?: string;
  copias_guardar?: number; // Cuántas copias se dejan (5 si no se cambia)
  copias_ultima?: string; // Fecha y hora ISO de la última copia automática
  copias_error?: string;
  // Copias en Google Drive (lo pone el programa según la conexión de este computador)
  drive_correo?: string;
  drive_desde?: string;
  drive_ultima?: string;
  drive_error?: string;
  // Las transferencias desde esta fecha se revisan (¿llegó la plata?); las de antes cuentan como confirmadas
  transferencias_desde?: string;
}

export type ViewTab = 'inventario' | 'caja' | 'agenda' | 'clientes' | 'fiados' | 'cuadre' | 'transferencias' | 'dashboard' | 'administracion' | 'lector';

// ---------- Base de datos local (SQLite en el proceso principal de Electron) ----------

export type TablaDB =
  | 'empleados'
  | 'categorias'
  | 'unidades_medida'
  | 'productos'
  | 'clientes'
  | 'mascotas'
  | 'citas'
  | 'turnos_caja'
  | 'ventas'
  | 'devoluciones'
  | 'movimientos_fiado'
  | 'movimientos_inventario'
  | 'auditoria'
  | 'gastos'
  | 'pagos_proveedor'
  | 'cuadres'
  | 'revisiones_transferencia'
  | 'recordatorios'
  | 'cambios_precio';

export type Operacion =
  | { tipo: 'upsert'; tabla: TablaDB; fila: object }
  | { tipo: 'borrar'; tabla: TablaDB; id: string }
  | { tipo: 'config'; clave: string; valor: unknown };

export interface Datos {
  empleados: Empleado[];
  categorias: Categoria[];
  unidadesMedida: string[];
  productos: Producto[];
  clientes: Cliente[];
  mascotas: Mascota[];
  citas: Cita[];
  turnos: TurnoCaja[];
  ventas: Venta[];
  devoluciones: Devolucion[];
  movimientosFiado: MovimientoFiado[];
  movimientosInventario: MovimientoInventario[];
  auditoria: AuditoriaLog[];
  gastos: Gasto[];
  pagosProveedor: PagoProveedor[];
  cuadres: Cuadre[];
  revisionesTransferencia?: RevisionTransferencia[];
  recordatorios?: Recordatorio[];
  cambiosPrecio?: CambioPrecio[];
  configuracion: Partial<Configuracion> | null;
  meta: { migracion_localstorage?: string; pines_4_digitos?: string };
}

export interface ResultadoDB {
  ok: boolean;
  error?: string;
  cancelado?: boolean;
}
