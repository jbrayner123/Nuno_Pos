// Lo que ven las pantallas: los datos de la tienda y lo que se puede hacer con ellos.
// Los datos, las reglas y las cuentas viven en Rust (rust/nucleo). Aquí solo hay una copia para
// pintar: cada acción se le pide a Rust y él contesta con las filas que cambiaron.
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type {
  Empleado, Categoria, Producto, Cliente, Mascota, Venta, TurnoCaja, Cita, MovimientoFiado, AuditoriaLog, RevisionTransferencia, Recordatorio,
  CambioPrecio, Configuracion, ViewTab, TipoMovimientoStock, MetodoPago, Role, Datos, Devolucion, Operacion, Gasto, PagoProveedor, Cuadre,
} from '../types';
import { calcularUnaVez, conVacios, pedir, pedirYa, sonDeLaTienda } from '../nucleo';
import { alEvento } from '../puente';
import { resolveAvatarUrl } from '../utils/avatarHelper';
import { exportarRespaldo, importarRespaldo } from '../services/db';
import { abrirCajonCon, cajonDe } from '../services/cajon';
import { avisar } from '../utils/dialogos';

interface AppContextType {
  currentUser: Empleado | null;
  login: (usernameOrEmail: string, password?: string) => boolean;
  logout: () => void;
  activeTab: ViewTab;
  setActiveTab: (tab: ViewTab) => void;
  
  empleados: Empleado[];
  addEmpleado: (data: { nombre_completo: string; email: string; rol: Role; username?: string; password?: string }) => void;
  updateEmpleado: (id: string, data: Partial<Empleado>) => void;
  updateEmpleadoAvatar: (id: string, avatarUrl: string) => void;
  toggleEmpleadoActivo: (id: string) => void;

  categorias: Categoria[];
  addCategoria: (nombre: string, color?: string) => Categoria;
  toggleCategoria: (id: string) => void;

  productos: Producto[];
  unidadesMedida: string[];
  addUnidadMedida: (nueva: string) => void;
  addProducto: (data: Omit<Producto, 'id' | 'sku' | 'creado_en' | 'activo'> & { sku?: string }) => Producto;
  updateProducto: (id: string, data: Partial<Producto>) => void;
  toggleProductoActivo: (id: string) => void;
  ajustarStock: (productoId: string, cantidad: number, motivo: string, tipo: TipoMovimientoStock) => void;

  clientes: Cliente[];
  addCliente: (data: Omit<Cliente, 'id' | 'creado_en' | 'activo'>) => Cliente;
  updateCliente: (id: string, data: Partial<Cliente>) => void;

  mascotas: Mascota[];
  addMascota: (data: Omit<Mascota, 'id'>) => Mascota;
  updateMascota: (id: string, data: Partial<Mascota>) => void;
  deleteMascota: (id: string) => void;

  citas: Cita[];
  addCita: (data: Omit<Cita, 'id' | 'creado_en' | 'creado_por'>) => Cita;
  updateCita: (id: string, data: Partial<Cita>) => void;

  ventas: Venta[];
  registrarVenta: (data: {
    items: { producto_id: string; cantidad: number; precio_unitario: number; nombre_producto: string; descuento?: number }[];
    pagos: { metodo: MetodoPago; monto: number; referencia?: string }[];
    cliente_id?: string;
    domicilio?: number;
    descuento?: number;
  }) => { success: boolean; venta?: Venta; error?: string };
  /** Revisión de transferencias: si la plata llegó (confirmada), no llegó, o null para dejarla por confirmar otra vez. */
  revisionesTransferencia: RevisionTransferencia[];
  revisarTransferencia: (t: { id: string; origen: 'venta' | 'abono' }, estado: 'confirmada' | 'no_llego' | null, nota?: string) => boolean;
  /** Recordatorios (Telegram, notificación de Windows y campanita). Ordenados por cuándo suenan. */
  recordatorios: Recordatorio[];
  guardarRecordatorio: (r: Recordatorio) => boolean;
  borrarRecordatorio: (id: string) => boolean;
  /** Historial de precios (costo y precio de venta), del más nuevo al más viejo. */
  cambiosPrecio: CambioPrecio[];
  /** Quita lo que sumó una entrada del celular (por si se escaneó algo mal). */
  deshacerEntradaCelular: (id: string) => boolean;
  anularVenta: (ventaId: string, motivo: string) => { success: boolean; error?: string };
  registrarDevolucion: (
    ventaId: string,
    motivo: string,
    metodoReembolso: 'efectivo' | 'transferencia' | 'descuento_fiado',
    items: { venta_item_id: string; producto_id: string; cantidad: number; destino: 'reingresa' | 'merma' }[]
  ) => { success: boolean; error?: string };

  turnoActual: TurnoCaja | null;
  turnos: TurnoCaja[];
  abrirTurno: (montoInicial?: number, partes?: { billetes: number; monedas: number }) => void;
  cerrarTurno: (c: { quedo: number; sacado: number; banosEfectivo?: number; notas?: string; conteo?: Record<string, number> }) => boolean;

  movimientosFiado: MovimientoFiado[];
  registrarAbonoFiado: (
    clienteId: string,
    monto: number,
    nota: string,
    metodo?: 'efectivo' | 'transferencia' | 'datafono'
  ) => { success: boolean; error?: string };

  // Cuadre del día
  devoluciones: Devolucion[];
  gastos: Gasto[];
  pagosProveedor: PagoProveedor[];
  cuadres: Cuadre[];
  addGasto: (data: { fecha: string; detalle: string; valor: number }) => boolean;
  borrarGasto: (id: string) => boolean;
  addPagoProveedor: (data: Omit<PagoProveedor, 'id' | 'empleado_id' | 'creado_en'>) => boolean;
  borrarPagoProveedor: (id: string) => boolean;
  guardarCuadre: (data: Omit<Cuadre, 'id' | 'empleado_id' | 'creado_en'>) => boolean;
  registrarDeudor: (
    nombre: string,
    telefono: string,
    montoInicial: number,
    notas?: string,
    mascotaNombre?: string,
    mascotaEspecie?: 'perro' | 'gato',
    clienteId?: string
  ) => { cliente: Cliente; saldoAnterior: number; saldoNuevo: number };

  auditoria: AuditoriaLog[];
  configuracion: Configuracion;
  updateConfiguracion: (data: Partial<Configuracion>) => void;

  // Computed helpers
  getClienteSaldoFiado: (clienteId: string) => number;
  getTotalSaldoFiadoPendiente: () => number;
  getStockStatus: (producto: Producto) => 'optimo' | 'alerta' | 'agotado';
  stockAlerts: { producto: Producto; tipo: 'stock_bajo' | 'agotado' }[];
  activeAlertModal: 'stock_bajo' | 'agotado' | 'resumen_venta' | null;
  setActiveAlertModal: (modal: 'stock_bajo' | 'agotado' | 'resumen_venta' | null) => void;
  selectedAlertProduct: Producto | null;
  setSelectedAlertProduct: (prod: Producto | null) => void;

  exportarCopiaSeguridad: () => Promise<{ success: boolean; error?: string; cancelado?: boolean }>;
  abrirCajon: (motivo: 'boton' | 'efectivo', referencia?: string) => Promise<{ success: boolean; error?: string }>;
  /** Después de recuperar una copia: se vuelve a cargar todo y se entra de nuevo. */
  trasRecuperar: () => Promise<void>;
  importarCopiaSeguridad: () => Promise<{ success: boolean; error?: string; cancelado?: boolean }>;

  // Base de datos local
  estadoDatos: EstadoDatos;
  recargarDatos: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export type EstadoDatos = 'cargando' | 'listo' | 'error';

type Listas = Required<Omit<Datos, 'meta' | 'configuracion' | 'movimientosInventario'>> & { configuracion: Configuracion };
type Lista = Exclude<keyof Listas, 'configuracion' | 'unidadesMedida'>;

const VACIO: Listas = {
  empleados: [], categorias: [], productos: [], unidadesMedida: [], clientes: [], mascotas: [], movimientosFiado: [], turnos: [], ventas: [], citas: [], auditoria: [],
  devoluciones: [], gastos: [], pagosProveedor: [], cuadres: [], revisionesTransferencia: [], recordatorios: [], cambiosPrecio: [], configuracion: {} as Configuracion,
};
/** Cada tabla de la base: su lista y si lo nuevo va de primero. */
const LISTA_DE: Record<string, [Lista, boolean]> = {
  empleados: ['empleados', false],
  categorias: ['categorias', false],
  productos: ['productos', true],
  clientes: ['clientes', true],
  mascotas: ['mascotas', false],
  citas: ['citas', false],
  turnos_caja: ['turnos', true],
  ventas: ['ventas', true],
  devoluciones: ['devoluciones', true],
  movimientos_fiado: ['movimientosFiado', true],
  auditoria: ['auditoria', true],
  gastos: ['gastos', false],
  pagos_proveedor: ['pagosProveedor', false],
  cuadres: ['cuadres', true],
  revisiones_transferencia: ['revisionesTransferencia', true],
  recordatorios: ['recordatorios', false],
  cambios_precio: ['cambiosPrecio', true],
};
const conFoto = (e: Empleado): Empleado => ({ ...e, avatar_url: resolveAvatarUrl(e.avatar_url, e.id) });
const registrar = (d: Listas) => sonDeLaTienda(Object.values(d).filter((x) => typeof x === 'object'));

/** Pone en la copia las filas que cambiaron. Las listas que no cambiaron quedan iguales (no se vuelven a pintar). */
const conCambios = (d: Listas, cambios: Operacion[]): Listas => {
  const n = { ...d };
  const listas = n as unknown as Record<Lista, { id: string }[]>;
  const tocadas = new Set<Lista>();
  for (const c of cambios) {
    if (c.tipo === 'config') {
      n.configuracion = { ...n.configuracion, [c.clave]: c.valor };
      continue;
    }
    if (c.tabla === 'unidades_medida') {
      if (c.tipo === 'upsert') n.unidadesMedida = [...n.unidadesMedida, (c.fila as { nombre: string }).nombre];
      continue;
    }
    const [lista, alFrente] = LISTA_DE[c.tabla] ?? [];
    if (!lista) continue;
    if (!tocadas.has(lista)) listas[lista] = [...listas[lista]];
    tocadas.add(lista);
    const l = listas[lista];
    const id = c.tipo === 'borrar' ? c.id : (c.fila as { id: string }).id;
    const i = l.findIndex((x) => x.id === id);
    if (c.tipo === 'borrar') {
      if (i >= 0) l.splice(i, 1);
      continue;
    }
    const fila = (lista === 'empleados' ? conFoto(c.fila as Empleado) : c.fila) as { id: string };
    if (i >= 0) l[i] = fila;
    else if (alFrente) l.unshift(fila);
    else l.push(fila);
  }
  if (tocadas.has('recordatorios')) n.recordatorios.sort((a, b) => a.cuando.localeCompare(b.cuando));
  if (tocadas.has('cuadres')) n.cuadres.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return n;
};

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Hecho = { success: boolean; error?: string };

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [estadoDatos, setEstadoDatos] = useState<EstadoDatos>('cargando');
  const [d, setD] = useState<Listas>(VACIO);
  // Siempre la copia más nueva, aunque React todavía no haya pintado
  const vivo = useRef(d);
  const [idUsuario, setIdUsuario] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ViewTab>('caja');
  const [activeAlertModal, setActiveAlertModal] = useState<'stock_bajo' | 'agotado' | 'resumen_venta' | null>(null);
  const [selectedAlertProduct, setSelectedAlertProduct] = useState<Producto | null>(null);

  const poner = useCallback((n: Listas) => {
    vivo.current = n;
    registrar(n);
    setD(n);
  }, []);
  const aplicar = useCallback((cambios: Operacion[]) => {
    if (cambios.length) poner(conCambios(vivo.current, cambios));
  }, [poner]);

  /** Le pide a Rust que haga algo. Si no se puede, lanza el motivo. */
  const hacer = <T,>(accion: string, args: object = {}): T => {
    const { r, cambios } = pedirYa<{ r: T; cambios: Operacion[] }>(`hacer/${accion}`, args);
    aplicar(cambios);
    return r;
  };
  /** Igual, pero el motivo sale en una ventana. */
  const hecho = (accion: string, args?: object): boolean => {
    try {
      hacer(accion, args);
      return true;
    } catch (e) {
      void avisar(mensaje(e), { titulo: 'Algo falló', peligro: true });
      return false;
    }
  };
  /** Igual, pero el motivo lo muestra la pantalla que lo pidió. */
  const intento = (accion: string, args: object): Hecho => {
    try {
      hacer(accion, args);
      return { success: true };
    } catch (e) {
      return { success: false, error: mensaje(e) };
    }
  };
  /** Igual, pero devuelve lo creado (o lo que se escribió, si no se pudo). */
  const crear = <T,>(accion: string, data: object): T => {
    try {
      return hacer<T>(accion, { data });
    } catch (e) {
      void avisar(mensaje(e), { titulo: 'Algo falló', peligro: true });
      return { id: '', ...data } as T;
    }
  };

  const recargarDatos = useCallback(async () => {
    setEstadoDatos('cargando');
    try {
      const t = await pedir<Listas>('todo');
      poner({ ...t, empleados: t.empleados.map(conFoto) });
      setEstadoDatos('listo');
    } catch (err) {
      console.error('Error cargando los datos:', err);
      setEstadoDatos('error');
    }
  }, [poner]);

  useEffect(() => {
    void (async () => {
      await recargarDatos();
      // Si se cerró la app hace menos de 20 minutos, entra con la misma persona sin pedir PIN
      const quien = await pedir<Empleado | null>('recuperar').catch(() => null);
      if (quien) setIdUsuario((ya) => ya ?? quien.id);
    })();
    // Lo que cambia sin que la pantalla lo pida (el celular, las copias de seguridad)
    return alEvento('cambios', () => aplicar(pedirYa<Operacion[]>('cambios')));
  }, [recargarDatos, aplicar]);

  const currentUser = useMemo(() => d.empleados.find((e) => e.id === idUsuario) ?? null, [d.empleados, idUsuario]);

  const login = (usuario: string, pin?: string): boolean => {
    const quien = pedirYa<Empleado | null>('entrar', { usuario, pin: pin ?? '' });
    if (quien) setIdUsuario(quien.id);
    return quien !== null;
  };
  const logout = () => {
    pedirYa('salir');
    setIdUsuario(null);
    setActiveTab('caja');
  };

  const getStockStatus = (p: Producto): 'optimo' | 'alerta' | 'agotado' => (p.stock_actual <= 0 ? 'agotado' : p.stock_actual <= p.stock_minimo ? 'alerta' : 'optimo');
  const stockAlerts = useMemo(
    () => d.productos.filter((p) => p.activo && p.stock_actual <= p.stock_minimo).map((p) => ({ producto: p, tipo: p.stock_actual === 0 ? ('agotado' as const) : ('stock_bajo' as const) })),
    [d.productos]
  );
  const turnoActual = useMemo(() => d.turnos.find((t) => t.estado === 'abierto') ?? null, [d.turnos]);
  // Cuánto debe cada cliente: Rust lo suma una sola vez por cada cambio
  const getClienteSaldoFiado = (id: string): number => calcularUnaVez<Record<string, number>>('saldos')[id] ?? 0;
  const getTotalSaldoFiadoPendiente = (): number => d.clientes.reduce((a, c) => a + getClienteSaldoFiado(c.id), 0);

  // ---------- Inventario ----------
  const addUnidadMedida = (nombre: string) => void hecho('addUnidadMedida', { nombre });
  const ajustarStock = (id: string, cantidad: number, motivo: string, tipo: TipoMovimientoStock) => void hecho('ajustarStock', { id, cantidad, motivo, tipo });
  const addProducto = (data: Omit<Producto, 'id' | 'sku' | 'creado_en' | 'activo'> & { sku?: string }) => crear<Producto>('addProducto', data);
  const updateProducto = (id: string, data: Partial<Producto>) => void hecho('updateProducto', { id, data: conVacios(data) });
  const toggleProductoActivo = (id: string) => void hecho('toggleProductoActivo', { id });
  const addCategoria = (nombre: string, color?: string): Categoria => {
    try {
      return hacer('addCategoria', { nombre, color });
    } catch (e) {
      void avisar(mensaje(e), { titulo: 'Algo falló', peligro: true });
      return { id: '', nombre, color_etiqueta: color || '', activa: true };
    }
  };
  const toggleCategoria = (id: string) => void hecho('toggleCategoria', { id });
  const deshacerEntradaCelular = (id: string) => hecho('deshacerEntradaCelular', { id });

  // ---------- Clientes, mascotas y citas ----------
  const addCliente = (data: Omit<Cliente, 'id' | 'creado_en' | 'activo'>) => crear<Cliente>('addCliente', data);
  const updateCliente = (id: string, data: Partial<Cliente>) => void hecho('updateCliente', { id, data: conVacios(data) });
  const addMascota = (data: Omit<Mascota, 'id'>) => crear<Mascota>('addMascota', data);
  const updateMascota = (id: string, data: Partial<Mascota>) => void hecho('updateMascota', { id, data: conVacios(data) });
  const deleteMascota = (id: string) => void hecho('deleteMascota', { id });
  const addCita = (data: Omit<Cita, 'id' | 'creado_en' | 'creado_por'>) => crear<Cita>('addCita', data);
  const updateCita = (id: string, data: Partial<Cita>) => void hecho('updateCita', { id, data: conVacios(data) });

  // ---------- Fiados ----------
  const registrarDeudor: AppContextType['registrarDeudor'] = (nombre, telefono, monto, notas, mascota, especie, cliente_id) => {
    try {
      return hacer('registrarDeudor', { nombre, telefono, monto, notas, mascota, especie, cliente_id });
    } catch (e) {
      void avisar(mensaje(e), { titulo: 'Algo falló', peligro: true });
      const cliente = d.clientes.find((c) => c.id === cliente_id) ?? ({ id: '', nombre_completo: nombre, telefono } as Cliente);
      const saldo = getClienteSaldoFiado(cliente.id);
      return { cliente, saldoAnterior: saldo, saldoNuevo: saldo };
    }
  };
  const registrarAbonoFiado = (cliente_id: string, monto: number, nota: string, metodo: 'efectivo' | 'transferencia' | 'datafono' = 'efectivo') =>
    intento('registrarAbonoFiado', { cliente_id, monto, nota, metodo });

  // ---------- Ventas ----------
  const registrarVenta: AppContextType['registrarVenta'] = (data) => {
    try {
      return { success: true, venta: hacer<Venta>('registrarVenta', data) };
    } catch (e) {
      return { success: false, error: mensaje(e) };
    }
  };
  const anularVenta = (id: string, motivo: string) => intento('anularVenta', { id, motivo });
  const registrarDevolucion: AppContextType['registrarDevolucion'] = (id, motivo, metodo, items) => intento('registrarDevolucion', { id, motivo, metodo, items });
  const revisarTransferencia: AppContextType['revisarTransferencia'] = (t, estado, nota) => hecho('revisarTransferencia', { ...t, estado, nota });
  const guardarRecordatorio = (fila: Recordatorio) => hecho('guardarRecordatorio', { fila });
  const borrarRecordatorio = (id: string) => hecho('borrarRecordatorio', { id });

  // ---------- Caja y cuadre ----------
  const abrirTurno = (monto?: number, partes?: { billetes: number; monedas: number }) => void hecho('abrirTurno', { monto, partes });
  const cerrarTurno: AppContextType['cerrarTurno'] = (c) => hecho('cerrarTurno', c);
  const addGasto = (data: { fecha: string; detalle: string; valor: number }) => hecho('addGasto', { data });
  const borrarGasto = (id: string) => hecho('borrarGasto', { id });
  const addPagoProveedor = (data: Omit<PagoProveedor, 'id' | 'empleado_id' | 'creado_en'>) => hecho('addPagoProveedor', { data });
  const borrarPagoProveedor = (id: string) => hecho('borrarPagoProveedor', { id });
  const guardarCuadre = (data: Omit<Cuadre, 'id' | 'empleado_id' | 'creado_en'>) => hecho('guardarCuadre', { data });

  // ---------- Administración ----------
  const addEmpleado = (data: { nombre_completo: string; email: string; rol: Role; username?: string; password?: string }) => void hecho('addEmpleado', { data });
  const updateEmpleado = (id: string, data: Partial<Empleado>) => void hecho('updateEmpleado', { id, data: conVacios(data) });
  const updateEmpleadoAvatar = (id: string, avatar_url: string) => updateEmpleado(id, { avatar_url });
  const toggleEmpleadoActivo = (id: string) => void hecho('toggleEmpleadoActivo', { id });
  const updateConfiguracion = (data: Partial<Configuracion>) => void hecho('updateConfiguracion', { data: conVacios(data) });

  // Cajón monedero. Nunca frena una venta: si falla, solo se avisa.
  const abrirCajon = async (motivo: 'boton' | 'efectivo', referencia?: string): Promise<Hecho> => {
    if (!cajonDe(d.configuracion).activo) return { success: false, error: 'El cajón está apagado en Administración.' };
    const res = await abrirCajonCon(d.configuracion);
    if (!res.ok) return { success: false, error: res.error || 'No se pudo abrir el cajón.' };
    // Al cobrar en efectivo la venta ya queda registrada; solo se anota la apertura a mano
    if (motivo === 'boton') {
      const detalle = referencia ? `Cajón abierto a mano: ${referencia}` : 'Cajón abierto a mano (sin venta)';
      intento('anotar', { accion: 'abrir_cajon', entidad: 'sistema', entidad_id: 'cajon', detalle });
    }
    return { success: true };
  };

  // Copia de seguridad (.zip con la base de datos y las imágenes)
  const exportarCopiaSeguridad = async () => {
    const res = await exportarRespaldo();
    if (res.cancelado) return { success: false, cancelado: true };
    return res.ok ? { success: true } : { success: false, error: res.error || 'No se pudo guardar la copia de seguridad.' };
  };
  const trasRecuperar = async () => {
    logout();
    await recargarDatos();
  };
  // Reemplaza los datos de este equipo por los del respaldo (.zip o .json antiguo) y pide entrar de nuevo
  const importarCopiaSeguridad = async () => {
    const res = await importarRespaldo();
    if (res.cancelado) return { success: false, cancelado: true };
    if (res.ok || res.recargar) await trasRecuperar();
    return res.ok ? { success: true } : { success: false, error: res.error || 'No se pudo recuperar la copia de seguridad.' };
  };

  return (
    <AppContext.Provider
      value={{
        ...d,
        currentUser,
        login,
        logout,
        activeTab,
        setActiveTab,
        addEmpleado,
        updateEmpleado,
        updateEmpleadoAvatar,
        toggleEmpleadoActivo,
        addCategoria,
        toggleCategoria,
        addUnidadMedida,
        addProducto,
        updateProducto,
        toggleProductoActivo,
        ajustarStock,
        addCliente,
        updateCliente,
        addMascota,
        updateMascota,
        deleteMascota,
        addCita,
        updateCita,
        registrarVenta,
        deshacerEntradaCelular,
        revisarTransferencia,
        guardarRecordatorio,
        borrarRecordatorio,
        anularVenta,
        registrarDevolucion,
        turnoActual,
        abrirTurno,
        cerrarTurno,
        registrarAbonoFiado,
        registrarDeudor,
        addGasto,
        borrarGasto,
        addPagoProveedor,
        borrarPagoProveedor,
        guardarCuadre,
        updateConfiguracion,
        getClienteSaldoFiado,
        getTotalSaldoFiadoPendiente,
        getStockStatus,
        stockAlerts,
        activeAlertModal,
        setActiveAlertModal,
        selectedAlertProduct,
        setSelectedAlertProduct,
        exportarCopiaSeguridad,
        abrirCajon,
        trasRecuperar,
        importarCopiaSeguridad,
        estadoDatos,
        recargarDatos,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
