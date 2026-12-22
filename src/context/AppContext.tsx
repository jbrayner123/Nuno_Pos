import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  Empleado,
  Categoria,
  Producto,
  Cliente,
  Mascota,
  Venta,
  TurnoCaja,
  Cita,
  MovimientoFiado,
  AuditoriaLog,
  RevisionTransferencia,
  Recordatorio,
  CambioPrecio,
  Configuracion,
  ViewTab,
  TipoMovimientoStock,
  MetodoPago,
  Role,
  Datos,
  Devolucion,
  MovimientoInventario,
  EntradaCelular,
  FilaEntradaCelular,
  Operacion,
  TablaDB,
  Gasto,
  PagoProveedor,
  Cuadre,
} from '../types';
import {
  INITIAL_EMPLEADOS,
  INITIAL_CATEGORIAS,
  INITIAL_PRODUCTOS,
  INITIAL_CLIENTES,
  INITIAL_MASCOTAS,
  INITIAL_MOVIMIENTOS_FIADO,
  INITIAL_TURNO,
  INITIAL_HISTORIAL_TURNOS,
  INITIAL_VENTAS,
  INITIAL_CITAS,
  INITIAL_AUDITORIA,
  INITIAL_CONFIGURACION,
} from '../data/mockData';
import { numeroVenta } from '../utils/numeroVenta';
import { cambioDePrecio, sobrantesDe } from '../utils/precios';
import { resolveAvatarUrl } from '../utils/avatarHelper';
import {
  hayElectron,
  cargarTodo,
  migrarLegado,
  sembrar,
  guardar,
  guardarImagen,
  exportarRespaldo,
  importarRespaldo,
} from '../services/db';
import { nuevoId } from '../utils/ids';
import { leerLocalStorageLegado, mensajeOmitidas } from '../services/legado';
import { perfilBanos } from '../services/banos';
import { pinCorrecto, pinesFijados } from '../utils/pin';
import { BASE_CAJA_POR_DEFECTO } from '../utils/billetes';
import { avisar } from '../utils/dialogos';
import type { VentaDelCelular, ResultadoVentaCelular, EntradaDelCelular, ResultadoEntradaCelular } from '../services/lector';
import { deudasSaldadasDelTurno } from '../utils/deudasSaldadas';
import { cuentaDelCierre, diferenciaDelCierre } from '../utils/cierre';
import { porQueNoAnular, porQueNoDevolver, valorADevolver } from '../utils/devoluciones';
import { listaTransferencias, resumenTransferencias } from '../utils/transferencias';
import { avisosPrendidos, textoCierre, type DatosCierre } from '../utils/avisosTelegram';
import { enviarTelegram } from '../services/telegram';
import { abrirCajonCon, cajonDe } from '../services/cajon';

interface AppContextType {
  currentUser: Empleado | null;
  login: (usernameOrEmail: string, password?: string) => boolean;
  logout: () => void;
  switchRole: (role: Role) => void;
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
  /** Guarda de una vez los clientes y mascotas que llegan de Nuno-Baños. */
  fusionarClientes: (f: { clientes: Cliente[]; mascotas: Mascota[] }) => boolean;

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
  /** Ventas hechas en el celular con la caja apagada (sin luz). Se guardan al conectarse. */
  registrarVentasCelular: (lista: VentaDelCelular[]) => ResultadoVentaCelular[];
  /** Mercancía que llegó (Rellenar inventario en el celular): suma unidades. No se suma dos veces. */
  registrarEntradaCelular: (entrada: EntradaDelCelular) => ResultadoEntradaCelular;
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
  importarCopiaSeguridad: () => Promise<{ success: boolean; error?: string; cancelado?: boolean }>;

  // Base de datos local
  estadoDatos: EstadoDatos;
  recargarDatos: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export type EstadoDatos = 'cargando' | 'listo' | 'sin-electron' | 'error';

// Unidades que la app ofrece siempre, además de las que se agreguen
const UNIDADES_POR_DEFECTO = ['unidad', 'bolsa', 'frasco', 'caja', 'paquete', 'litro', 'kg'];

const sesionApi = () =>
  (window as unknown as { electronAPI?: { sesion?: { recuperar: () => Promise<string | null>; guardar: (id: string | null) => Promise<void> } } }).electronAPI?.sesion;

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Estado de la carga desde la base de datos local (SQLite)
  const [estadoDatos, setEstadoDatos] = useState<EstadoDatos>(() => (hayElectron() ? 'cargando' : 'sin-electron'));

  const [empleados, setEmpleados] = useState<Empleado[]>([]);

  // Current logged in user (always strictly null on app boot so login view is presented)
  const [currentUser, setCurrentUser] = useState<Empleado | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>('caja');

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [unidadesMedida, setUnidadesMedida] = useState<string[]>(UNIDADES_POR_DEFECTO);

  const addUnidadMedida = (nueva: string) => {
    const clean = nueva.trim().toLowerCase();
    if (!clean || unidadesMedida.includes(clean)) return;
    const res = guardar([{ tipo: 'upsert', tabla: 'unidades_medida', fila: { nombre: clean } }]);
    if (!res.ok) {
      void avisar('No se pudo guardar. Intenta de nuevo.', { titulo: 'Algo falló', peligro: true });
      return;
    }
    setUnidadesMedida((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
  };

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [mascotas, setMascotas] = useState<Mascota[]>([]);
  const [movimientosFiado, setMovimientosFiado] = useState<MovimientoFiado[]>([]);
  const [turnos, setTurnos] = useState<TurnoCaja[]>([]);
  const [turnoActual, setTurnoActual] = useState<TurnoCaja | null>(null);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [citas, setCitas] = useState<Cita[]>([]);
  const [auditoria, setAuditoria] = useState<AuditoriaLog[]>([]);
  const [devoluciones, setDevoluciones] = useState<Devolucion[]>([]);
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [pagosProveedor, setPagosProveedor] = useState<PagoProveedor[]>([]);
  const [cuadres, setCuadres] = useState<Cuadre[]>([]);
  const [revisionesTransferencia, setRevisionesTransferencia] = useState<RevisionTransferencia[]>([]);
  const [recordatorios, setRecordatorios] = useState<Recordatorio[]>([]);
  const [cambiosPrecio, setCambiosPrecio] = useState<CambioPrecio[]>([]);
  const [configuracion, setConfiguracion] = useState<Configuracion>(INITIAL_CONFIGURACION);

  const [activeAlertModal, setActiveAlertModal] = useState<'stock_bajo' | 'agotado' | 'resumen_venta' | null>(null);
  const [selectedAlertProduct, setSelectedAlertProduct] = useState<Producto | null>(null);

  // Reparte en memoria lo que viene de la base de datos
  const aplicarDatos = (d: Datos) => {
    setEmpleados(
      d.empleados.map((e) => ({
        ...e,
        nombre_completo: e.nombre_completo === 'Doña Milena' ? 'Milena' : e.nombre_completo,
        avatar_url: resolveAvatarUrl(e.avatar_url, e.id),
      }))
    );
    setCategorias(d.categorias);
    setProductos(d.productos);
    setUnidadesMedida(Array.from(new Set([...UNIDADES_POR_DEFECTO, ...d.unidadesMedida])));
    setClientes(d.clientes);
    setMascotas(d.mascotas);
    setMovimientosFiado(d.movimientosFiado);
    setTurnos(d.turnos);
    setTurnoActual(d.turnos.find((t) => t.estado === 'abierto') || null);
    setVentas(d.ventas);
    setCitas(d.citas);
    setAuditoria(d.auditoria);
    setDevoluciones(d.devoluciones || []);
    setGastos(d.gastos || []);
    setPagosProveedor(d.pagosProveedor || []);
    setCuadres(d.cuadres || []);
    setRevisionesTransferencia(d.revisionesTransferencia || []);
    setRecordatorios(d.recordatorios || []);
    setCambiosPrecio(d.cambiosPrecio || []);
    const conf = { ...INITIAL_CONFIGURACION, ...(d.configuracion || {}) };
    // Desde hoy se revisan las transferencias; las de antes ya se tomaban como buenas
    if (!conf.transferencias_desde) {
      conf.transferencias_desde = new Date().toISOString();
      guardar([{ tipo: 'config', clave: 'transferencias_desde', valor: conf.transferencias_desde }]);
    }
    setConfiguracion(conf);
  };

  const semillaInicial = (d?: Datos) => ({
    empleados: INITIAL_EMPLEADOS,
    categorias: d && d.categorias.length > 0 ? [] : INITIAL_CATEGORIAS,
    unidadesMedida: [] as string[],
    configuracion: d && d.configuracion ? ({} as Configuracion) : INITIAL_CONFIGURACION,
  });

  // Carga todo desde SQLite. La primera vez pasa los datos de la versión anterior (localStorage).
  const recargarDatos = useCallback(async () => {
    if (!hayElectron()) {
      setEstadoDatos('sin-electron');
      return;
    }
    setEstadoDatos('cargando');
    try {
      let d = await cargarTodo();
      // Solo la primera vez y con la base vacía (como dice el diseño)
      if (!d.meta.migracion_localstorage && d.empleados.length === 0) {
        const crudo = leerLocalStorageLegado();
        if (crudo) {
          const res = await migrarLegado(crudo);
          if (!res.ok) throw new Error(res.error || 'No se pudieron pasar los datos anteriores');
          const aviso = mensajeOmitidas(res.omitidas);
          if (aviso) await avisar(aviso);
        } else {
          const res = await sembrar(semillaInicial());
          if (!res.ok) throw new Error(res.error || 'No se pudieron preparar los datos iniciales');
        }
        d = await cargarTodo();
      }
      // Sin ninguna cuenta no se podría entrar: se crean las de Milena y Katherin
      if (d.empleados.length === 0) {
        const res = await sembrar(semillaInicial(d));
        if (!res.ok) throw new Error(res.error || 'No se pudieron crear las cuentas iniciales');
        d = await cargarTodo();
      }
      // Una sola vez: Milena y Katherin pasan de contraseña a PIN de 4 dígitos
      if (!d.meta.pines_4_digitos) {
        const cambios = pinesFijados(d.empleados);
        const res = guardar([
          ...cambios.map((fila) => ({ tipo: 'upsert' as const, tabla: 'empleados' as const, fila })),
          { tipo: 'config', clave: 'pines_4_digitos', valor: new Date().toISOString() },
        ]);
        if (!res.ok) throw new Error(res.error || 'No se pudieron guardar los PIN');
        d = await cargarTodo();
      }
      aplicarDatos(d);
      setEstadoDatos('listo');
    } catch (err) {
      console.error('Error cargando la base de datos local:', err);
      setEstadoDatos('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    recargarDatos();
  }, [recargarDatos]);


  // Si se cerró la app hace menos de 20 minutos, entra con la misma persona sin pedir PIN
  const sesionRevisada = useRef(false);
  useEffect(() => {
    if (estadoDatos !== 'listo' || sesionRevisada.current || !empleados.length) return;
    sesionRevisada.current = true;
    const api = sesionApi();
    if (!api) return;
    void api.recuperar().then((id) => {
      const quien = id ? empleados.find((e) => e.id === id && e.activo) : undefined;
      if (!quien) return;
      perfilBanos(quien.rol === 'administrador' ? 'admin' : 'cajero');
      void api.guardar(quien.id);
      setCurrentUser((ya) => ya ?? quien);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estadoDatos, empleados]);

  // Real Production Login Handler (Strict validation of Doña Milena, Katherin & employees)
  const login = (usernameOrEmail: string, password?: string): boolean => {
    const cleanUser = usernameOrEmail.trim().toLowerCase();
    const cleanPass = (password || '').trim();

    const found = empleados.find((e) => {
      if (!e.activo) return false;
      const matchUser =
        (e.username && e.username.toLowerCase() === cleanUser) ||
        (e.email && e.email.toLowerCase() === cleanUser) ||
        e.nombre_completo.toLowerCase() === cleanUser;

      if (!matchUser) return false;

      // PIN de 4 dígitos obligatorio
      return pinCorrecto(e.password, cleanPass);
    });

    if (found) {
      // Antes que cualquier pantalla pida baños: así usan la cuenta que le toca
      perfilBanos(found.rol === 'administrador' ? 'admin' : 'cajero');
      void sesionApi()?.guardar(found.id);
      setCurrentUser(found);
      return true;
    }
    return false;
  };

  const logout = () => {
    perfilBanos('cajero');
    void sesionApi()?.guardar(null);
    setCurrentUser(null);
    setActiveTab('caja');
  };

  const switchRole = (role: Role) => {
    const match = empleados.find((e) => e.rol === role && e.activo) || empleados[0];
    if (match) {
      perfilBanos(match.rol === 'administrador' ? 'admin' : 'cajero');
      void sesionApi()?.guardar(match.id);
      setCurrentUser(match);
      if (role !== 'administrador' && activeTab === 'administracion') {
        setActiveTab('inventario');
      }
    }
  };

  // Stock Status helper:
  // INV-02: verde = por encima del mínimo; amarillo = igual o menor al mínimo y > 0; rojo = 0 (agotado)
  const getStockStatus = (producto: Producto): 'optimo' | 'alerta' | 'agotado' => {
    if (producto.stock_actual <= 0) return 'agotado';
    if (producto.stock_actual <= producto.stock_minimo) return 'alerta';
    return 'optimo';
  };

  // Computed Stock Alerts
  const stockAlerts = productos
    .filter((p) => p.activo && (p.stock_actual <= p.stock_minimo || p.stock_actual === 0))
    .map((p) => ({
      producto: p,
      tipo: (p.stock_actual === 0 ? 'agotado' : 'stock_bajo') as 'stock_bajo' | 'agotado',
    }));

  // Debt Balance calculation
  const getClienteSaldoFiado = (clienteId: string): number => {
    const movs = movimientosFiado.filter((m) => m.cliente_id === clienteId);
    const cargos = movs.filter((m) => m.tipo === 'cargo').reduce((acc, m) => acc + m.monto, 0);
    const abonos = movs.filter((m) => m.tipo === 'abono' || m.tipo === 'devolucion').reduce((acc, m) => acc + m.monto, 0);
    return Math.max(0, cargos - abonos);
  };

  const getTotalSaldoFiadoPendiente = (): number => {
    return clientes.reduce((acc, c) => acc + getClienteSaldoFiado(c.id), 0);
  };

  // ---------- Guardado en la base local ----------
  // Regla: se arma la lista de operaciones, se guarda en UNA transacción y solo si salió bien se cambia la pantalla.
  const ahora = () => new Date().toISOString();
  const up = (tabla: TablaDB, fila: object): Operacion => ({ tipo: 'upsert', tabla, fila });
  const ERROR_GUARDAR = 'No se pudo guardar. Intenta de nuevo.';
  const persistir = (ops: Operacion[]): boolean => guardar(ops).ok;
  const avisarError = () => {
    void avisar(ERROR_GUARDAR, { titulo: 'Algo falló', peligro: true });
  };
  const auditar = (
    campos: Omit<AuditoriaLog, 'id' | 'empleado_id' | 'empleado_nombre' | 'creado_en'>,
    nombrePorDefecto = 'Empleado'
  ): AuditoriaLog => ({
    id: nuevoId('aud'),
    empleado_id: currentUser?.id || 'emp-anon',
    empleado_nombre: currentUser?.nombre_completo || nombrePorDefecto,
    creado_en: ahora(),
    ...campos,
  });
  const movInventario = (
    producto_id: string,
    tipo: TipoMovimientoStock,
    cantidad: number,
    stock_resultante: number,
    motivo: string,
    venta_id?: string
  ): MovimientoInventario => ({
    id: nuevoId('movinv'),
    producto_id,
    tipo,
    cantidad,
    stock_resultante,
    motivo,
    empleado_id: currentUser?.id || 'emp-anon',
    ...(venta_id ? { venta_id } : {}),
    creado_en: ahora(),
  });
  // Fotos nuevas (base64) pasan a archivo; devuelve null si no se pudo
  const prepararImagen = (sub: 'productos' | 'avatares', url: string | undefined): string | undefined | null => {
    if (!url) return url;
    try {
      return guardarImagen(sub, url);
    } catch (err) {
      console.error('Error guardando imagen:', err);
      return null;
    }
  };
  const reemplazar = <T extends { id: string }>(lista: T[], cambiados: T[]): T[] =>
    lista.map((x) => cambiados.find((c) => c.id === x.id) || x);

  // Historial de precios: fila nueva si cambió el costo o el precio de venta
  const filaPrecio = (antes: Producto | null, despues: Producto, origen: CambioPrecio['origen'], nota?: string) =>
    cambioDePrecio(antes, despues, {
      id: nuevoId('precio'),
      fecha: ahora(),
      origen,
      empleado_id: currentUser?.id || 'emp-anon',
      empleado_nombre: origen === 'celular' ? 'Celular' : currentUser?.nombre_completo || 'Administrador',
      ...(nota ? { nota } : {}),
    });
  // Solo quedan los 2 últimos cambios de cada producto: al guardar el tercero se borra el más viejo
  const preciosVivos = useRef<CambioPrecio[]>([]);
  preciosVivos.current = cambiosPrecio;
  const opsPrecio = (filas: (CambioPrecio | null)[]): { ops: Operacion[]; aplicar: () => void } => {
    let lista = preciosVivos.current;
    const ops: Operacion[] = [];
    for (const f of filas) {
      if (!f) continue;
      lista = [f, ...lista];
      ops.push(up('cambios_precio', f));
      const sobran = sobrantesDe(lista, f.producto_id);
      lista = lista.filter((c) => !sobran.includes(c.id));
      ops.push(...sobran.map((id): Operacion => ({ tipo: 'borrar', tabla: 'cambios_precio', id })));
    }
    return {
      ops,
      aplicar: () => {
        if (!ops.length) return;
        preciosVivos.current = lista;
        setCambiosPrecio(lista);
      },
    };
  };

  // Adjust stock
  const ajustarStock = (productoId: string, cantidad: number, motivo: string, tipo: TipoMovimientoStock) => {
    const prod = productos.find((p) => p.id === productoId);
    if (!prod) return;
    const actualizado: Producto = { ...prod, stock_actual: Math.max(0, prod.stock_actual + cantidad) };
    const audit = auditar({
      accion: 'ajuste_stock',
      entidad: 'productos',
      entidad_id: productoId,
      detalle: `Ajuste de stock (${cantidad > 0 ? '+' : ''}${cantidad}) en ${prod.nombre}. Motivo: ${motivo}`,
    });
    const mov = movInventario(productoId, tipo, cantidad, actualizado.stock_actual, motivo);
    if (!persistir([up('productos', actualizado), up('movimientos_inventario', mov), up('auditoria', audit)])) return avisarError();
    setProductos((prev) => reemplazar(prev, [actualizado]));
    setAuditoria((prev) => [audit, ...prev]);
  };

  // Add Product
  const addProducto = (data: Omit<Producto, 'id' | 'sku' | 'creado_en' | 'activo'> & { sku?: string }): Producto => {
    const autoSku = data.sku && data.sku.trim() ? data.sku.trim().toUpperCase() : `SKU-${Math.floor(1000 + Math.random() * 9000)}`;
    const newProduct: Producto = {
      ...data,
      id: nuevoId('prod'),
      sku: autoSku,
      activo: true,
      creado_en: ahora(),
    };
    const imagen = prepararImagen('productos', newProduct.imagen_url);
    if (imagen === null) {
      avisarError();
      return newProduct;
    }
    newProduct.imagen_url = imagen;

    const newAudit = auditar(
      {
        accion: 'ajuste_stock',
        entidad: 'productos',
        entidad_id: newProduct.id,
        detalle: `Creación de producto nuevo: ${newProduct.nombre} (Stock inicial: ${newProduct.stock_actual})`,
      },
      'Administrador'
    );
    const precio = opsPrecio([filaPrecio(null, newProduct, 'nuevo', newProduct.proveedor || undefined)]);
    if (!persistir([up('productos', newProduct), up('auditoria', newAudit), ...precio.ops])) {
      avisarError();
      return newProduct;
    }
    precio.aplicar();
    setProductos((prev) => [newProduct, ...prev]);
    setAuditoria((prev) => [newAudit, ...prev]);
    return newProduct;
  };

  const updateProducto = (id: string, data: Partial<Producto>) => {
    const prevProd = productos.find((p) => p.id === id);
    if (!prevProd) return;
    const syncData: Partial<Producto> = {
      ...data,
      ...(data.precio_compra !== undefined ? { costo: data.precio_compra } : {}),
      ...(data.costo !== undefined && data.precio_compra === undefined ? { precio_compra: data.costo } : {}),
    };
    if (syncData.imagen_url !== undefined) {
      const imagen = prepararImagen('productos', syncData.imagen_url);
      if (imagen === null) return avisarError();
      syncData.imagen_url = imagen;
    }
    const actualizado: Producto = { ...prevProd, ...syncData };
    const newAudit = auditar(
      {
        accion: 'edicion_producto',
        entidad: 'productos',
        entidad_id: id,
        detalle: `Edición de producto: ${data.nombre || prevProd.nombre} (Venta: ${data.precio_venta ?? prevProd.precio_venta}, Compra/Costo: ${syncData.precio_compra ?? prevProd.precio_compra ?? prevProd.costo ?? 0})`,
      },
      'Administrador'
    );
    const precio = opsPrecio([filaPrecio(prevProd, actualizado, 'editar')]);
    if (!persistir([up('productos', actualizado), up('auditoria', newAudit), ...precio.ops])) return avisarError();
    precio.aplicar();
    setProductos((prev) => reemplazar(prev, [actualizado]));
    setAuditoria((prev) => [newAudit, ...prev]);
  };

  const toggleProductoActivo = (id: string) => {
    const prod = productos.find((p) => p.id === id);
    if (!prod) return;
    const actualizado = { ...prod, activo: !prod.activo };
    if (!persistir([up('productos', actualizado)])) return avisarError();
    setProductos((prev) => reemplazar(prev, [actualizado]));
  };

  // Clients
  const construirCliente = (data: Omit<Cliente, 'id' | 'creado_en' | 'activo'>): Cliente => ({
    ...data,
    id: nuevoId('cli'),
    activo: true,
    creado_en: ahora(),
  });

  const construirMascota = (data: Omit<Mascota, 'id'>): Mascota => ({ ...data, id: nuevoId('masc') });

  const clientePorTelefono = (telefono: string) =>
    clientes.find((c) => c.telefono.replace(/\s+/g, '') === telefono.replace(/\s+/g, ''));

  const addCliente = (data: Omit<Cliente, 'id' | 'creado_en' | 'activo'>): Cliente => {
    // Check if phone already exists
    const existing = clientePorTelefono(data.telefono);
    if (existing) {
      return existing;
    }
    const newCliente = construirCliente(data);
    if (!persistir([up('clientes', newCliente)])) {
      avisarError();
      return newCliente;
    }
    setClientes((prev) => [newCliente, ...prev]);
    return newCliente;
  };

  const updateCliente = (id: string, data: Partial<Cliente>) => {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    const actualizado = { ...c, ...data };
    const queCambio = ([['nombre_completo', 'el nombre'], ['telefono', 'el teléfono'], ['activo', 'si está activo']] as const).filter(([k]) => data[k] !== undefined && data[k] !== c[k]).map(([, t]) => t);
    const rastro = queCambio.length ? { accion: 'edicion_cliente' as const, entidad: 'clientes', entidad_id: id, detalle: `Se cambió ${queCambio.join(', ')} de ${c.nombre_completo}` } : null;
    if (!guardarConRastro([up('clientes', actualizado)], rastro)) return;
    setClientes((prev) => reemplazar(prev, [actualizado]));
  };

  const fusionarClientes = (f: { clientes: Cliente[]; mascotas: Mascota[] }): boolean => {
    if (f.clientes.length === 0 && f.mascotas.length === 0) return true;
    const ok = persistir([...f.clientes.map((c) => up('clientes', c)), ...f.mascotas.map((m) => up('mascotas', m))]);
    if (!ok) return false;
    const unir = <T extends { id: string }>(lista: T[], nuevos: T[]) => {
      const ids = new Set(lista.map((x) => x.id));
      return [...reemplazar(lista, nuevos), ...nuevos.filter((x) => !ids.has(x.id))];
    };
    setClientes((prev) => unir(prev, f.clientes));
    setMascotas((prev) => unir(prev, f.mascotas));
    return true;
  };

  const addMascota = (data: Omit<Mascota, 'id'>): Mascota => {
    const newMascota = construirMascota(data);
    if (!persistir([up('mascotas', newMascota)])) {
      avisarError();
      return newMascota;
    }
    setMascotas((prev) => [...prev, newMascota]);
    return newMascota;
  };

  const updateMascota = (id: string, data: Partial<Mascota>) => {
    const m = mascotas.find((x) => x.id === id);
    if (!m) return;
    const actualizada = { ...m, ...data };
    if (!persistir([up('mascotas', actualizada)])) return avisarError();
    setMascotas((prev) => reemplazar(prev, [actualizada]));
  };

  const deleteMascota = (id: string) => {
    if (!persistir([{ tipo: 'borrar', tabla: 'mascotas', id }])) return avisarError();
    setMascotas((prev) => prev.filter((m) => m.id !== id));
  };

  // Citas
  const addCita = (data: Omit<Cita, 'id' | 'creado_en' | 'creado_por'>): Cita => {
    const newCita: Cita = {
      ...data,
      id: nuevoId('cita'),
      creado_por: currentUser?.id || 'emp-anon',
      creado_en: ahora(),
    };
    if (!persistir([up('citas', newCita)])) {
      avisarError();
      return newCita;
    }
    setCitas((prev) => [...prev, newCita]);
    return newCita;
  };

  const updateCita = (id: string, data: Partial<Cita>) => {
    const c = citas.find((x) => x.id === id);
    if (!c) return;
    const actualizada = { ...c, ...data };
    if (!persistir([up('citas', actualizada)])) return avisarError();
    setCitas((prev) => reemplazar(prev, [actualizada]));
  };

  // Register debtor (Fiados): cliente, mascota, cargo y auditoría en una sola transacción
  const registrarDeudor = (
    nombre: string,
    telefono: string,
    montoInicial: number,
    notas?: string,
    mascotaNombre?: string,
    mascotaEspecie?: 'perro' | 'gato',
    clienteId?: string
  ): { cliente: Cliente; saldoAnterior: number; saldoNuevo: number } => {
    const cleanTel = telefono.trim();
    const cleanName = nombre.trim();

    // 1. Locate client: by explicit ID, or normalized phone, or exact name
    let cliente = clienteId ? clientes.find((c) => c.id === clienteId) : undefined;
    if (!cliente && cleanTel) {
      const numericInput = cleanTel.replace(/\D/g, '');
      if (numericInput.length >= 7) {
        cliente = clientes.find((c) => c.telefono.replace(/\D/g, '') === numericInput);
      }
    }
    if (!cliente && cleanName) {
      cliente = clientes.find((c) => c.nombre_completo.toLowerCase() === cleanName.toLowerCase());
    }
    if (!cliente && cleanTel) cliente = clientePorTelefono(cleanTel);

    const ops: Operacion[] = [];
    let clienteNuevo: Cliente | null = null;
    let mascotaNueva: Mascota | null = null;

    // 2. If client does not exist, create them
    if (!cliente) {
      clienteNuevo = construirCliente({
        nombre_completo: cleanName,
        telefono: cleanTel,
        notas: notas || 'Registrado desde módulo de fiados',
      });
      cliente = clienteNuevo;
      ops.push(up('clientes', clienteNuevo));
    }
    // Also register their pet if provided and not already registered
    if (mascotaNombre && mascotaNombre.trim()) {
      const yaExiste = mascotas.some(
        (m) => m.cliente_id === cliente!.id && m.nombre.toLowerCase() === mascotaNombre.trim().toLowerCase()
      );
      if (!yaExiste) {
        mascotaNueva = construirMascota({
          cliente_id: cliente.id,
          nombre: mascotaNombre.trim(),
          especie: mascotaEspecie || 'perro',
          raza: 'Criollo',
        });
        ops.push(up('mascotas', mascotaNueva));
      }
    }

    const saldoAnterior = clienteNuevo ? 0 : getClienteSaldoFiado(cliente.id);

    // 3. Register initial or additional debt cargo movement
    let newMov: MovimientoFiado | null = null;
    let newAudit: AuditoriaLog | null = null;
    if (montoInicial > 0) {
      newMov = {
        id: nuevoId('fia'),
        cliente_id: cliente.id,
        tipo: 'cargo',
        monto: montoInicial,
        nota: notas || (saldoAnterior > 0 ? 'Cargo adicional a deuda existente' : 'Saldo inicial registrado'),
        empleado_id: currentUser?.id || 'emp-anon',
        creado_en: ahora(),
      };
      newAudit = auditar({
        accion: 'cargo_fiado',
        entidad: 'movimientos_fiado',
        entidad_id: newMov.id,
        monto: montoInicial,
        detalle: `Fiado de $${montoInicial.toLocaleString('es-CO')} registrado a ${cliente.nombre_completo}. Saldo anterior: $${saldoAnterior.toLocaleString('es-CO')} -> Total: $${(saldoAnterior + montoInicial).toLocaleString('es-CO')}`,
      });
      ops.push(up('movimientos_fiado', newMov), up('auditoria', newAudit));
    }

    if (!persistir(ops)) {
      avisarError();
      return { cliente, saldoAnterior, saldoNuevo: saldoAnterior };
    }
    if (clienteNuevo) setClientes((prev) => [clienteNuevo!, ...prev]);
    if (mascotaNueva) setMascotas((prev) => [...prev, mascotaNueva!]);
    if (newMov) setMovimientosFiado((prev) => [newMov!, ...prev]);
    if (newAudit) setAuditoria((prev) => [newAudit!, ...prev]);

    const saldoNuevo = saldoAnterior + (montoInicial > 0 ? montoInicial : 0);
    return { cliente, saldoAnterior, saldoNuevo };
  };

  // Abono fiado
  const registrarAbonoFiado = (
    clienteId: string,
    monto: number,
    nota: string,
    metodo: 'efectivo' | 'transferencia' | 'datafono' = 'efectivo'
  ) => {
    const saldoActual = getClienteSaldoFiado(clienteId);
    if (monto <= 0) {
      return { success: false, error: 'El monto de abono debe ser mayor a 0' };
    }
    if (monto > saldoActual) {
      return { success: false, error: `El abono no puede superar el saldo pendiente de $${saldoActual.toLocaleString('es-CO')}` };
    }
    // El efectivo entra al cajón: si la caja está cerrada esa plata no quedaría en ningún cierre
    if (metodo === 'efectivo' && turnoActual?.estado !== 'abierto') {
      return { success: false, error: 'Abre la caja primero: un pago en efectivo tiene que entrar en una caja abierta.' };
    }

    const newMov: MovimientoFiado = {
      id: nuevoId('fia'),
      cliente_id: clienteId,
      tipo: 'abono',
      monto,
      nota: nota || 'Abono a deuda',
      empleado_id: currentUser?.id || 'emp-anon',
      creado_en: ahora(),
      metodo,
    };
    const cliente = clientes.find((c) => c.id === clienteId);
    const newAudit = auditar({
      accion: 'abono_fiado',
      entidad: 'movimientos_fiado',
      entidad_id: newMov.id,
      monto,
      detalle: `Abono de $${monto.toLocaleString('es-CO')} recibido de ${cliente?.nombre_completo || 'Cliente'}`,
    });
    if (!persistir([up('movimientos_fiado', newMov), up('auditoria', newAudit)])) {
      return { success: false, error: ERROR_GUARDAR };
    }
    setMovimientosFiado((prev) => [newMov, ...prev]);
    setAuditoria((prev) => [newAudit, ...prev]);
    return { success: true };
  };

  // Sales (Caja)
  const registrarVenta = (data: {
    items: { producto_id: string; cantidad: number; precio_unitario: number; nombre_producto: string; descuento?: number }[];
    pagos: { metodo: MetodoPago; monto: number; referencia?: string }[];
    cliente_id?: string;
    domicilio?: number;
    descuento?: number; // total COP discount: per-line discounts + whole-ticket discount
  }) => {
    if (!turnoActual || turnoActual.estado !== 'abierto') {
      return { success: false, error: 'No se puede vender sin un turno de caja abierto.' };
    }

    // Verify stock only for inventory items (skip for "producto común").
    // Se suma por producto: el mismo puede venir en dos líneas del ticket.
    const pedidas = new Map<string, number>();
    for (const i of data.items) pedidas.set(i.producto_id, (pedidas.get(i.producto_id) || 0) + i.cantidad);
    for (const item of data.items) {
      if (item.producto_id.startsWith('comun-') || item.producto_id === 'comun') {
        continue;
      }
      const prod = productos.find((p) => p.id === item.producto_id);
      if (!prod) {
        return { success: false, error: `Producto no encontrado: ${item.nombre_producto}` };
      }
      if (prod.stock_actual < (pedidas.get(item.producto_id) || 0)) {
        return { success: false, error: `Stock insuficiente para ${prod.nombre}. Disponible: ${prod.stock_actual}` };
      }
    }

    // Check fiado has client
    const pagoFiado = data.pagos.find((p) => p.metodo === 'fiado' && p.monto > 0);
    if (pagoFiado && !data.cliente_id) {
      return { success: false, error: 'Para realizar venta a fiado es obligatorio asociar un cliente.' };
    }

    const itemsTotal = data.items.reduce((acc, i) => acc + i.cantidad * i.precio_unitario, 0);
    const descuento = Math.min(itemsTotal, Math.max(0, Math.round(data.descuento || 0)));
    const costoDomicilio = data.domicilio || 0;
    const total = itemsTotal - descuento + costoDomicilio;
    const totalPagos = data.pagos.reduce((acc, p) => acc + p.monto, 0);
    if (totalPagos !== total) {
      return {
        success: false,
        error: `El total de pagos ($${totalPagos.toLocaleString('es-CO')}) no coincide con el total de la venta ($${total.toLocaleString('es-CO')}).`,
      };
    }

    // Costo de cada producto al momento de vender (si se conoce), para calcular la ganancia real
    const costoDe = (productoId: string): { costo_unitario?: number } => {
      const prod = productos.find((p) => p.id === productoId);
      const costo = prod ? prod.precio_compra ?? prod.costo : undefined;
      return costo && costo > 0 ? { costo_unitario: costo } : {};
    };

    // Número del ticket: fecha del día + venta del día (211226-003)
    const fecha = ahora();
    const numStr = numeroVenta(new Date(fecha), ventas);
    const ventaId = nuevoId('v');

    const nuevaVenta: Venta = {
      id: ventaId,
      numero: numStr,
      fecha_hora: fecha,
      empleado_id: currentUser?.id || 'emp-anon',
      cliente_id: data.cliente_id,
      turno_id: turnoActual.id,
      total,
      subtotal: itemsTotal,
      descuento,
      domicilio: costoDomicilio,
      estado: 'completada',
      items: data.items.map((i) => {
        const lineDesc = Math.min(i.cantidad * i.precio_unitario, Math.max(0, Math.round(i.descuento || 0)));
        return {
          id: nuevoId('vi'),
          venta_id: ventaId,
          producto_id: i.producto_id,
          cantidad: i.cantidad,
          precio_unitario: i.precio_unitario,
          subtotal: i.cantidad * i.precio_unitario - lineDesc,
          nombre_producto: i.nombre_producto,
          ...(lineDesc > 0 ? { descuento: lineDesc } : {}),
          ...costoDe(i.producto_id),
        };
      }),
      pagos: data.pagos.map((p) => ({
        id: nuevoId('pag'),
        venta_id: ventaId,
        metodo: p.metodo,
        monto: p.monto,
        referencia: p.referencia,
      })),
    };

    // Stock descontado (se suma por producto por si aparece en varias líneas)
    const cantidades = new Map<string, number>();
    for (const i of data.items) cantidades.set(i.producto_id, (cantidades.get(i.producto_id) || 0) + i.cantidad);
    const productosActualizados: Producto[] = [];
    const movimientos: MovimientoInventario[] = [];
    for (const [productoId, cantidad] of cantidades) {
      const p = productos.find((x) => x.id === productoId);
      if (!p) continue; // producto común
      const nuevo = { ...p, stock_actual: Math.max(0, p.stock_actual - cantidad) };
      productosActualizados.push(nuevo);
      movimientos.push(movInventario(p.id, 'venta', -cantidad, nuevo.stock_actual, `Venta ${numStr}`, ventaId));
    }

    // If fiado, record cargo (un único ID para pantalla y base)
    const newFiadoMov: MovimientoFiado | null =
      pagoFiado && data.cliente_id
        ? {
            id: nuevoId('fia'),
            cliente_id: data.cliente_id,
            venta_id: ventaId,
            tipo: 'cargo',
            monto: pagoFiado.monto,
            nota: `Cargo por venta ${numStr}`,
            empleado_id: currentUser?.id || 'emp-anon',
            creado_en: fecha,
          }
        : null;

    const clienteNombre = clientes.find((c) => c.id === data.cliente_id)?.nombre_completo || 'Mostrador';
    const audit = auditar(
      {
        accion: 'venta',
        entidad: 'ventas',
        entidad_id: numStr,
        monto: total,
        detalle: `Venta ${numStr} a ${clienteNombre} por $${total.toLocaleString('es-CO')}`,
      },
      'Cajero'
    );

    const ops: Operacion[] = [
      up('ventas', nuevaVenta),
      ...productosActualizados.map((p) => up('productos', p)),
      ...movimientos.map((m) => up('movimientos_inventario', m)),
      ...(newFiadoMov ? [up('movimientos_fiado', newFiadoMov)] : []),
      up('auditoria', audit),
    ];
    if (!persistir(ops)) return { success: false, error: ERROR_GUARDAR };

    setProductos((prev) => reemplazar(prev, productosActualizados));
    if (newFiadoMov) setMovimientosFiado((prev) => [newFiadoMov, ...prev]);
    setVentas((prev) => [nuevaVenta, ...prev]);
    setAuditoria((prev) => [audit, ...prev]);

    return { success: true, venta: nuevaVenta };
  };

  // ¿Llegó la plata de esta transferencia? Queda guardado quién lo revisó y cuándo.
  const revisarTransferencia = (
    t: { id: string; origen: 'venta' | 'abono' },
    estado: 'confirmada' | 'no_llego' | null,
    nota?: string
  ): boolean => {
    if (estado === null) {
      if (!persistir([{ tipo: 'borrar', tabla: 'revisiones_transferencia', id: t.id }])) {
        avisarError();
        return false;
      }
      setRevisionesTransferencia((prev) => prev.filter((r) => r.id !== t.id));
      return true;
    }
    const limpia = (nota || '').trim().slice(0, 300);
    const rev: RevisionTransferencia = {
      id: t.id,
      origen: t.origen,
      estado,
      ...(limpia ? { nota: limpia } : {}),
      empleado_id: currentUser?.id || 'emp-anon',
      empleado_nombre: currentUser?.nombre_completo || 'Empleado',
      revisado_en: ahora(),
    };
    if (!persistir([up('revisiones_transferencia', rev)])) {
      avisarError();
      return false;
    }
    setRevisionesTransferencia((prev) => [rev, ...prev.filter((r) => r.id !== t.id)]);
    return true;
  };

  // Recordatorios: se guarda el recordatorio entero (nuevo o con su estado cambiado)
  const guardarRecordatorio = (r: Recordatorio): boolean => {
    if (!persistir([up('recordatorios', r)])) {
      avisarError();
      return false;
    }
    setRecordatorios((prev) => [...prev.filter((x) => x.id !== r.id), r].sort((a, b) => a.cuando.localeCompare(b.cuando)));
    return true;
  };
  const borrarRecordatorio = (id: string): boolean => {
    if (!persistir([{ tipo: 'borrar', tabla: 'recordatorios', id }])) {
      avisarError();
      return false;
    }
    setRecordatorios((prev) => prev.filter((x) => x.id !== id));
    return true;
  };

  // Ventas que se hicieron en el celular mientras la caja estaba apagada.
  // Cada una entra con su hora real y descuenta las unidades. Si ya entró antes
  // (el celular la volvió a mandar) no se repite. Sin turno abierto quedan
  // esperando en el celular hasta que se abra la caja.
  const vivos = useRef({ productos, ventas, turnoActual, currentUser });
  vivos.current = { productos, ventas, turnoActual, currentUser };
  const registrarVentasCelular = (lista: VentaDelCelular[]): ResultadoVentaCelular[] => {
    const { turnoActual: turno, currentUser: usuario } = vivos.current;
    let prods = vivos.current.productos;
    let todas = vivos.current.ventas;
    if (!turno || turno.estado !== 'abierto') {
      return lista.map((v) => ({ id: v.id, estado: 'espera', motivo: 'Falta abrir la caja en el computador' }));
    }
    const resultados: ResultadoVentaCelular[] = [];
    const nuevas: Venta[] = [];
    const cambiados = new Map<string, Producto>();
    const ops: Operacion[] = [];
    const auditorias: AuditoriaLog[] = [];
    const empleado = usuario?.id || turno.empleado_id || 'emp-anon';
    for (const v of lista) {
      const ventaId = `v-cel-${v.id}`;
      const ya = todas.find((x) => x.id === ventaId);
      if (ya) {
        resultados.push({ id: v.id, estado: 'registrada', numero: ya.numero });
        continue;
      }
      const q = v.code.trim().toLowerCase();
      const coincide = (x: Producto) =>
        (x.codigo_barras || '').trim().toLowerCase() === q || (x.sku || '').trim().toLowerCase() === q || x.id.toLowerCase() === q;
      const prod = prods.find((x) => x.activo && coincide(x)) || prods.find(coincide);
      if (!prod) {
        resultados.push({ id: v.id, estado: 'error', motivo: 'Ese producto ya no está en la caja' });
        continue;
      }
      const cantidad = Math.max(1, Math.round(v.cantidad));
      const precio = Math.max(0, Math.round(v.precio));
      const total = cantidad * precio;
      const fecha = Number.isFinite(v.ts) && v.ts > 0 && v.ts <= Date.now() + 60000 ? new Date(v.ts).toISOString() : ahora();
      const numero = numeroVenta(new Date(fecha), todas);
      const costo = prod.precio_compra ?? prod.costo;
      const venta: Venta = {
        id: ventaId,
        numero,
        fecha_hora: fecha,
        empleado_id: empleado,
        turno_id: turno.id,
        total,
        subtotal: total,
        descuento: 0,
        domicilio: 0,
        estado: 'completada',
        items: [
          {
            id: nuevoId('vi'),
            venta_id: ventaId,
            producto_id: prod.id,
            cantidad,
            precio_unitario: precio,
            subtotal: total,
            nombre_producto: prod.nombre,
            ...(costo && costo > 0 ? { costo_unitario: costo } : {}),
          },
        ],
        pagos: [{ id: nuevoId('pag'), venta_id: ventaId, metodo: v.metodo, monto: total }],
      };
      // Se vendió de verdad: se descuenta aunque el sistema diga que no había
      const nuevo = { ...prod, stock_actual: Math.max(0, prod.stock_actual - cantidad) };
      prods = prods.map((x) => (x.id === prod.id ? nuevo : x));
      cambiados.set(nuevo.id, nuevo);
      todas = [venta, ...todas];
      nuevas.push(venta);
      ops.push(up('ventas', venta));
      ops.push(up('movimientos_inventario', movInventario(prod.id, 'venta', -cantidad, nuevo.stock_actual, `Venta ${numero} (celular, sin luz)`, ventaId)));
      auditorias.push(
        auditar(
          {
            accion: 'venta',
            entidad: 'ventas',
            entidad_id: numero,
            monto: total,
            detalle: `Venta ${numero} hecha en el celular con la caja apagada: ${cantidad} × ${prod.nombre} por $${total.toLocaleString('es-CO')}`,
          },
          'Celular'
        )
      );
      resultados.push({ id: v.id, estado: 'registrada', numero, nueva: true });
    }
    if (!nuevas.length) return resultados;
    ops.push(...[...cambiados.values()].map((p) => up('productos', p)), ...auditorias.map((a) => up('auditoria', a)));
    if (!persistir(ops)) {
      return lista.map((v) => ({ id: v.id, estado: 'espera', motivo: 'La caja no pudo guardar, se intenta otra vez' }));
    }
    vivos.current = { ...vivos.current, productos: prods, ventas: todas };
    const cambiadosLista = [...cambiados.values()];
    setProductos((prev) => reemplazar(prev, cambiadosLista));
    setVentas((prev) => [...nuevas.reverse(), ...prev]);
    setAuditoria((prev) => [...auditorias, ...prev]);
    return resultados;
  };

  // Mercancía que llegó, escaneada en el celular ("Rellenar inventario").
  // Suma unidades a productos que ya existen (y cambia el costo si lo pusieron).
  // Cada entrada se guarda con su id: si el celular la vuelve a mandar no se suma dos veces.
  const entradasVivas = useRef<EntradaCelular[]>(configuracion.lector_entradas ?? []);
  entradasVivas.current = configuracion.lector_entradas ?? entradasVivas.current;
  const filasPublicas = (filas: FilaEntradaCelular[]) =>
    filas.map(({ code, nombre, antes, ahora: despues, llegaron, error }) => ({
      code,
      llegaron,
      ...(nombre ? { nombre } : {}),
      ...(antes !== undefined ? { antes } : {}),
      ...(despues !== undefined ? { ahora: despues } : {}),
      ...(error ? { error } : {}),
    }));
  const registrarEntradaCelular = (e: EntradaDelCelular): ResultadoEntradaCelular => {
    const lista = entradasVivas.current;
    const ya = lista.find((x) => x.id === e.id);
    if (ya) return { estado: 'repetida', filas: filasPublicas(ya.filas) };
    let prods = vivos.current.productos;
    const cambiados = new Map<string, Producto>();
    const filas: FilaEntradaCelular[] = [];
    const ops: Operacion[] = [];
    const proveedor = (e.proveedor || '').trim();
    const precios: (CambioPrecio | null)[] = [];
    const motivo = `Entrada desde el celular${proveedor ? ` · ${proveedor}` : ''}`;
    for (const it of e.items) {
      const q = it.code.trim().toLowerCase();
      const coincide = (x: Producto) =>
        (x.codigo_barras || '').trim().toLowerCase() === q || (x.sku || '').trim().toLowerCase() === q || x.id.toLowerCase() === q;
      const prod = prods.find((x) => x.activo && coincide(x)) || prods.find(coincide);
      const cantidad = Math.max(1, Math.min(9999, Math.round(it.cantidad)));
      if (!prod) {
        filas.push({ code: it.code, llegaron: cantidad, error: 'No está en la caja' });
        continue;
      }
      const costoAntes = prod.precio_compra ?? prod.costo;
      const costo = it.costo && it.costo > 0 ? Math.round(it.costo) : undefined;
      const nuevo: Producto = {
        ...prod,
        stock_actual: prod.stock_actual + cantidad,
        ...(costo && costo !== costoAntes ? { precio_compra: costo, costo } : {}),
      };
      prods = prods.map((x) => (x.id === prod.id ? nuevo : x));
      cambiados.set(nuevo.id, nuevo);
      ops.push(up('movimientos_inventario', movInventario(prod.id, 'compra', cantidad, nuevo.stock_actual, motivo)));
      precios.push(filaPrecio(prod, nuevo, 'celular', proveedor ? `Llegó mercancía · ${proveedor}` : 'Llegó mercancía'));
      filas.push({
        code: it.code,
        producto_id: prod.id,
        nombre: prod.nombre,
        antes: prod.stock_actual,
        ahora: nuevo.stock_actual,
        llegaron: cantidad,
        ...(costo ? { costo } : {}),
        ...(costoAntes !== undefined ? { costo_antes: costoAntes } : {}),
      });
    }
    const sumadas = filas.filter((f) => !f.error);
    if (!sumadas.length) return { estado: 'error', motivo: 'Ninguno de esos códigos está en la caja', filas: filasPublicas(filas) };
    const unidades = sumadas.reduce((s, f) => s + f.llegaron, 0);
    const audit = auditar(
      {
        accion: 'ajuste_stock',
        entidad: 'productos',
        entidad_id: e.id,
        detalle: `Entrada desde el celular: +${unidades} unidades en ${sumadas.length} producto${sumadas.length === 1 ? '' : 's'}${proveedor ? ` (${proveedor})` : ''}`,
      },
      'Celular'
    );
    const entrada: EntradaCelular = { id: e.id, ts: ahora(), ...(proveedor ? { proveedor } : {}), filas };
    const nuevasEntradas = [entrada, ...lista].slice(0, 40);
    const cambiosEntrada = opsPrecio(precios);
    ops.push(...cambiosEntrada.ops);
    ops.push(...[...cambiados.values()].map((p) => up('productos', p)), up('auditoria', audit), { tipo: 'config', clave: 'lector_entradas', valor: nuevasEntradas });
    if (!persistir(ops)) return { estado: 'espera', motivo: 'La caja no pudo guardar, se intenta otra vez', filas: [] };
    cambiosEntrada.aplicar();
    vivos.current = { ...vivos.current, productos: prods };
    entradasVivas.current = nuevasEntradas;
    const cambiadosLista = [...cambiados.values()];
    setProductos((prev) => reemplazar(prev, cambiadosLista));
    setAuditoria((prev) => [audit, ...prev]);
    setConfiguracion((prev) => ({ ...prev, lector_entradas: nuevasEntradas }));
    return { estado: 'sumada', filas: filasPublicas(filas), nueva: true };
  };

  const deshacerEntradaCelular = (id: string): boolean => {
    const lista = entradasVivas.current;
    const e = lista.find((x) => x.id === id);
    if (!e || e.deshecha) return false;
    let prods = vivos.current.productos;
    const cambiados = new Map<string, Producto>();
    const ops: Operacion[] = [];
    const preciosDeshechos: (CambioPrecio | null)[] = [];
    for (const f of e.filas) {
      if (f.error || !f.producto_id) continue;
      const prod = prods.find((x) => x.id === f.producto_id);
      if (!prod) continue;
      const costoActual = prod.precio_compra ?? prod.costo;
      // El costo vuelve al de antes solo si nadie lo cambió después (si antes no tenía costo, vuelve a 0)
      const volverCosto = f.costo !== undefined && costoActual === f.costo;
      const nuevo: Producto = {
        ...prod,
        stock_actual: Math.max(0, prod.stock_actual - f.llegaron),
        ...(volverCosto ? { precio_compra: f.costo_antes ?? 0, costo: f.costo_antes ?? 0 } : {}),
      };
      prods = prods.map((x) => (x.id === prod.id ? nuevo : x));
      cambiados.set(nuevo.id, nuevo);
      ops.push(up('movimientos_inventario', movInventario(prod.id, 'ajuste', -(prod.stock_actual - nuevo.stock_actual), nuevo.stock_actual, 'Se deshizo una entrada del celular')));
      preciosDeshechos.push(filaPrecio(prod, nuevo, 'editar', 'Se deshizo una entrada del celular'));
    }
    const audit = auditar({ accion: 'ajuste_stock', entidad: 'productos', entidad_id: id, detalle: 'Se deshizo una entrada de mercancía hecha desde el celular' });
    const nuevasEntradas = lista.map((x) => (x.id === id ? { ...x, deshecha: true } : x));
    const cambiosDeshechos = opsPrecio(preciosDeshechos);
    ops.push(...cambiosDeshechos.ops);
    ops.push(...[...cambiados.values()].map((p) => up('productos', p)), up('auditoria', audit), { tipo: 'config', clave: 'lector_entradas', valor: nuevasEntradas });
    if (!persistir(ops)) {
      avisarError();
      return false;
    }
    cambiosDeshechos.aplicar();
    vivos.current = { ...vivos.current, productos: prods };
    entradasVivas.current = nuevasEntradas;
    const cambiadosLista = [...cambiados.values()];
    setProductos((prev) => reemplazar(prev, cambiadosLista));
    setAuditoria((prev) => [audit, ...prev]);
    setConfiguracion((prev) => ({ ...prev, lector_entradas: nuevasEntradas }));
    return true;
  };

  // Cancel sale (CAJ-09)
  const anularVenta = (ventaId: string, motivo: string) => {
    const venta = ventas.find((v) => v.id === ventaId);
    const noSePuede = porQueNoAnular(venta, devoluciones, turnoActual);
    if (!venta || noSePuede) return { success: false, error: noSePuede || 'Venta no encontrada.' };

    const anulada: Venta = {
      ...venta,
      estado: 'anulada',
      anulada_por: currentUser?.nombre_completo || 'Cajero',
      motivo_anulacion: motivo,
      anulada_en: ahora(),
    };

    // Revert stock
    const cantidades = new Map<string, number>();
    for (const i of venta.items) cantidades.set(i.producto_id, (cantidades.get(i.producto_id) || 0) + i.cantidad);
    const productosActualizados: Producto[] = [];
    const movimientos: MovimientoInventario[] = [];
    for (const [productoId, cantidad] of cantidades) {
      const p = productos.find((x) => x.id === productoId);
      if (!p) continue;
      const nuevo = { ...p, stock_actual: p.stock_actual + cantidad };
      productosActualizados.push(nuevo);
      movimientos.push(movInventario(p.id, 'devolucion', cantidad, nuevo.stock_actual, `Anulación de venta ${venta.numero}`, venta.id));
    }

    // Revert fiado if applicable
    const fiadoPago = venta.pagos.find((p) => p.metodo === 'fiado');
    const revMov: MovimientoFiado | null =
      fiadoPago && venta.cliente_id
        ? {
            id: nuevoId('fia'),
            cliente_id: venta.cliente_id,
            venta_id: venta.id,
            tipo: 'devolucion',
            monto: fiadoPago.monto,
            nota: `Reversión por anulación de venta ${venta.numero}. Motivo: ${motivo}`,
            empleado_id: currentUser?.id || 'emp-anon',
            creado_en: ahora(),
          }
        : null;

    const audit = auditar(
      {
        accion: 'anulacion',
        entidad: 'ventas',
        entidad_id: venta.numero,
        monto: -venta.total,
        detalle: `Anulación de venta ${venta.numero}. Motivo: ${motivo}`,
      },
      'Cajero'
    );

    const ops: Operacion[] = [
      up('ventas', anulada),
      ...productosActualizados.map((p) => up('productos', p)),
      ...movimientos.map((m) => up('movimientos_inventario', m)),
      ...(revMov ? [up('movimientos_fiado', revMov)] : []),
      up('auditoria', audit),
    ];
    if (!persistir(ops)) return { success: false, error: ERROR_GUARDAR };

    setProductos((prev) => reemplazar(prev, productosActualizados));
    if (revMov) setMovimientosFiado((prev) => [revMov, ...prev]);
    setVentas((prev) => reemplazar(prev, [anulada]));
    setAuditoria((prev) => [audit, ...prev]);
    return { success: true };
  };

  // Returns (CAJ-08)
  const registrarDevolucion = (
    ventaId: string,
    motivo: string,
    metodoReembolso: 'efectivo' | 'transferencia' | 'descuento_fiado',
    items: { venta_item_id: string; producto_id: string; cantidad: number; destino: 'reingresa' | 'merma' }[]
  ) => {
    const venta = ventas.find((v) => v.id === ventaId);
    const noSePuede = porQueNoDevolver({
      venta,
      devoluciones,
      turno: turnoActual,
      items,
      metodo: metodoReembolso,
      saldoFiado: venta?.cliente_id ? getClienteSaldoFiado(venta.cliente_id) : 0,
    });
    if (!venta || noSePuede) return { success: false, error: noSePuede || 'Venta no encontrada.' };
    const totalDevolucion = valorADevolver(venta, items);

    const devolucionId = nuevoId('dev');
    const devolucion: Devolucion = {
      id: devolucionId,
      venta_id: venta.id,
      turno_id: turnoActual?.id || venta.turno_id || '',
      empleado_id: currentUser?.id || 'emp-anon',
      motivo,
      total: totalDevolucion,
      metodo_reembolso: metodoReembolso,
      fecha_hora: ahora(),
      items: items.map((i) => ({
        id: nuevoId('devi'),
        devolucion_id: devolucionId,
        venta_item_id: i.venta_item_id,
        producto_id: i.producto_id,
        nombre_producto: venta.items.find((vi) => vi.id === i.venta_item_id)?.nombre_producto || '',
        cantidad: i.cantidad,
        destino: i.destino,
      })),
    };

    // Reenter stock for items with 'reingresa'; 'merma' only leaves a record
    const productosActualizados: Producto[] = [];
    const movimientos: MovimientoInventario[] = [];
    for (const item of items) {
      const base = productosActualizados.find((p) => p.id === item.producto_id) || productos.find((p) => p.id === item.producto_id);
      if (!base) continue;
      if (item.destino === 'reingresa') {
        const nuevo = { ...base, stock_actual: base.stock_actual + item.cantidad };
        const idx = productosActualizados.findIndex((p) => p.id === nuevo.id);
        if (idx >= 0) productosActualizados[idx] = nuevo;
        else productosActualizados.push(nuevo);
        movimientos.push(movInventario(base.id, 'devolucion', item.cantidad, nuevo.stock_actual, `Devolución en venta ${venta.numero}`, venta.id));
      } else {
        movimientos.push(movInventario(base.id, 'merma', 0, base.stock_actual, `Merma por devolución en venta ${venta.numero}`, venta.id));
      }
    }

    // If fiado refund discount
    const newFiadoMov: MovimientoFiado | null =
      metodoReembolso === 'descuento_fiado' && venta.cliente_id
        ? {
            id: nuevoId('fia'),
            cliente_id: venta.cliente_id,
            venta_id: venta.id,
            tipo: 'devolucion',
            monto: totalDevolucion,
            nota: `Descuento de deuda por devolución en venta ${venta.numero}. Motivo: ${motivo}`,
            empleado_id: currentUser?.id || 'emp-anon',
            creado_en: ahora(),
          }
        : null;

    // Audit with negative amount
    const audit = auditar(
      {
        accion: 'devolucion',
        entidad: 'ventas',
        entidad_id: venta.numero,
        monto: -totalDevolucion,
        detalle: `Devolución en venta ${venta.numero} (${metodoReembolso}). Motivo: ${motivo}`,
      },
      'Cajero'
    );

    const ops: Operacion[] = [
      up('devoluciones', devolucion),
      ...productosActualizados.map((p) => up('productos', p)),
      ...movimientos.map((m) => up('movimientos_inventario', m)),
      ...(newFiadoMov ? [up('movimientos_fiado', newFiadoMov)] : []),
      up('auditoria', audit),
    ];
    if (!persistir(ops)) return { success: false, error: ERROR_GUARDAR };

    setProductos((prev) => reemplazar(prev, productosActualizados));
    setDevoluciones((prev) => [devolucion, ...prev]);
    if (newFiadoMov) setMovimientosFiado((prev) => [newFiadoMov, ...prev]);
    setAuditoria((prev) => [audit, ...prev]);
    return { success: true };
  };

  // Open & Close Cash Shift
  const abrirTurno = (montoInicial?: number, partes?: { billetes: number; monedas: number }) => {
    // Sort closed shifts by closed date descending to guarantee the most recent closed shift
    const cerrados = turnos
      .filter((t) => t.estado === 'cerrado' && t.efectivo_contado !== undefined)
      .sort((a, b) => new Date(b.cerrado_en || b.abierto_en).getTime() - new Date(a.cerrado_en || a.abierto_en).getTime());

    const ultimoCerrado = cerrados[0];
    const monto = (montoInicial !== undefined && !isNaN(montoInicial))
      ? montoInicial
      : (configuracion.base_caja ?? BASE_CAJA_POR_DEFECTO);

    // Compute sequential ID (e.g. turno-102, turno-103)
    const turnoNums = turnos
      .map((t) => {
        const match = t.id.match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
      })
      .filter((n) => !isNaN(n));
    const nextNum = turnoNums.length > 0 ? Math.max(...turnoNums) + 1 : 103;
    const idTurno = `turno-${nextNum.toString().padStart(3, '0')}`;

    const nuevoTurno: TurnoCaja = {
      id: idTurno,
      empleado_id: currentUser?.id || 'emp-1',
      abierto_en: ahora(),
      monto_inicial: monto,
      estado: 'abierto',
      ...(partes ? { apertura_billetes: partes.billetes, apertura_monedas: partes.monedas } : {}),
    };

    // Cualquier turno que siguiera abierto queda cerrado
    const cerradosAhora: TurnoCaja[] = turnos
      .filter((t) => t.id !== nuevoTurno.id && t.estado === 'abierto')
      .map((t) => ({ ...t, estado: 'cerrado' as const, cerrado_en: ahora() }));

    const audit: AuditoriaLog = {
      ...auditar({
        accion: 'apertura_caja',
        entidad: 'cierres_caja',
        entidad_id: nuevoTurno.id,
        monto: monto,
        detalle: `Apertura de turno ${idTurno} con base de $${monto.toLocaleString('es-CO')}${partes ? ` (billetes $${partes.billetes.toLocaleString('es-CO')}, monedas $${partes.monedas.toLocaleString('es-CO')})` : ''}`,
      }),
      empleado_id: currentUser?.id || 'emp-1',
    };

    if (!persistir([up('turnos_caja', nuevoTurno), ...cerradosAhora.map((t) => up('turnos_caja', t)), up('auditoria', audit)])) {
      return avisarError();
    }
    setTurnoActual(nuevoTurno);
    setTurnos([nuevoTurno, ...reemplazar(turnos.filter((t) => t.id !== nuevoTurno.id), cerradosAhora)]);
    setAuditoria((prev) => [audit, ...prev]);
  };

  const cerrarTurno = (c: { quedo: number; sacado: number; banosEfectivo?: number; notas?: string; conteo?: Record<string, number> }): boolean => {
    if (!turnoActual) return false;
    const cerradoEn = ahora();
    const ventasDelTurno = ventas.filter((v) => v.turno_id === turnoActual.id && v.estado === 'completada');
    const deudas = deudasSaldadasDelTurno(movimientosFiado, turnoActual);
    // La caja siempre se cierra con la base fija (160 mil) y el resto se saca. Se compara lo que se
    // sacó MÁS lo que quedó con todo lo que debía haber: así se nota si falta plata de las ventas.
    const baseFija = configuracion.base_caja ?? BASE_CAJA_POR_DEFECTO;
    const cuenta = cuentaDelCierre({
      turno: turnoActual,
      base: baseFija,
      ventas,
      devoluciones,
      movimientosFiado,
      gastos,
      pagosProveedor,
      banosEfectivo: c.banosEfectivo,
      ahora: cerradoEn,
    });
    const efectivoContado = c.quedo;
    const diferencia = diferenciaDelCierre(cuenta, c.sacado, c.quedo);
    const pesos = (n: number) => `$${n.toLocaleString('es-CO')}`;

    const turnoCerrado: TurnoCaja = {
      ...turnoActual,
      cerrado_en: cerradoEn,
      efectivo_esperado: baseFija,
      efectivo_contado: efectivoContado,
      efectivo_por_sacar: cuenta.porSacar,
      efectivo_sacado: c.sacado,
      ...(cuenta.banos ? { banos_efectivo: cuenta.banos } : {}),
      diferencia,
      notas_cierre: c.notas,
      ...(c.conteo && Object.keys(c.conteo).length > 0 ? { conteo_cierre: c.conteo } : {}),
      estado: 'cerrado',
    };

    const audit: AuditoriaLog = {
      ...auditar({
        accion: 'cierre_caja',
        entidad: 'cierres_caja',
        entidad_id: turnoActual.id,
        monto: efectivoContado,
        detalle: `Cierre de turno ${turnoActual.id}. Había que sacar: ${pesos(cuenta.porSacar)} | Se sacó: ${pesos(c.sacado)} | Quedó en el cajón: ${pesos(efectivoContado)} de ${pesos(baseFija)} | Diferencia: ${pesos(diferencia)}`,
      }),
      empleado_id: currentUser?.id || 'emp-1',
    };

    if (!persistir([up('turnos_caja', turnoCerrado), up('auditoria', audit)])) {
      avisarError();
      return false;
    }
    setTurnoActual(null); // Shift is now closed
    setTurnos([turnoCerrado, ...turnos.filter((t) => t.id !== turnoCerrado.id)]);
    setAuditoria((prev) => [audit, ...prev]);

    // Resumen por Telegram (si está conectado). Si falla, la caja sigue normal.
    if (avisosPrendidos(configuracion.telegram_avisos).cierre) {
      try {
        const porMetodo = { efectivo: 0, transferencia: 0, datafono: 0, fiado: 0 };
        for (const v of ventasDelTurno) for (const p of v.pagos) if (p.metodo in porMetodo) porMetodo[p.metodo] += p.monto;
        const devolucionesTurno = devoluciones.filter((d) => d.turno_id === turnoActual.id).reduce((a, d) => a + d.total, 0);
        const pendientes = resumenTransferencias(
          listaTransferencias({
            ventas,
            movimientosFiado,
            revisiones: revisionesTransferencia,
            desde: configuracion.transferencias_desde,
          })
        ).pendientes;
        const unidades = new Map<string, { nombre: string; cantidad: number }>();
        for (const v of ventasDelTurno)
          for (const it of v.items) {
            const u = unidades.get(it.producto_id) || { nombre: it.nombre_producto, cantidad: 0 };
            u.cantidad += it.cantidad;
            unidades.set(it.producto_id, u);
          }
        const masVendidos = [...unidades.values()].sort((a, b) => b.cantidad - a.cantidad).slice(0, 3);
        const quien = empleados.find((e) => e.id === turnoActual.empleado_id)?.nombre_completo || currentUser?.nombre_completo || 'Caja';
        const datosCierre: DatosCierre = {
            empleado: quien,
            abierto_en: turnoActual.abierto_en,
            cerrado_en: turnoCerrado.cerrado_en!,
            ventas: ventasDelTurno.length,
            porMetodo,
            deudasSaldadas: deudas.total,
            devoluciones: devolucionesTurno,
            base: turnoActual.monto_inicial,
            esperado: baseFija,
            contado: efectivoContado,
            diferencia,
            porSacar: cuenta.porSacar,
            sacado: c.sacado,
            transferenciasPorRevisar: pendientes,
            masVendidos,
            nota: c.notas,
          };
        void enviarTelegram(textoCierre(datosCierre));
      } catch {
        // un aviso que no sale no puede dañar el cierre
      }
    }
    return true;
  };

  // ---------- Rastro de lo que se borra o se cambia ----------
  /** Guarda el cambio junto con quién lo hizo y cuándo (todo o nada). */
  const guardarConRastro = (ops: Operacion[], rastro: Parameters<typeof auditar>[0] | null): boolean => {
    const audit = rastro && auditar(rastro);
    if (!persistir(audit ? [...ops, up('auditoria', audit)] : ops)) {
      avisarError();
      return false;
    }
    if (audit) setAuditoria((prev) => [audit, ...prev]);
    return true;
  };
  const enPesos = (n: number) => `$${n.toLocaleString('es-CO')}`;

  // Administration actions
  const addEmpleado = (data: { nombre_completo: string; email: string; rol: Role; username?: string; password?: string }) => {
    const nuevo: Empleado = {
      id: nuevoId('emp'),
      nombre_completo: data.nombre_completo,
      email: data.email,
      username: data.username || data.email.split('@')[0],
      password: data.password || '',
      rol: data.rol,
      activo: true,
      creado_en: ahora(),
      avatar_url: INITIAL_EMPLEADOS[Math.floor(Math.random() * INITIAL_EMPLEADOS.length)].avatar_url,
    };
    if (!guardarConRastro([up('empleados', nuevo)], { accion: 'cambio_equipo', entidad: 'empleados', entidad_id: nuevo.id, detalle: `Se agregó a ${nuevo.nombre_completo} como ${nuevo.rol}` })) return;
    setEmpleados((prev) => [...prev, nuevo]);
  };

  const toggleEmpleadoActivo = (id: string) => {
    const e = empleados.find((x) => x.id === id);
    if (!e) return;
    const actualizado = { ...e, activo: !e.activo };
    if (!guardarConRastro([up('empleados', actualizado)], { accion: 'cambio_equipo', entidad: 'empleados', entidad_id: id, detalle: `${actualizado.activo ? 'Se activó' : 'Se desactivó'} a ${e.nombre_completo}` })) return;
    setEmpleados((prev) => reemplazar(prev, [actualizado]));
  };

  const updateEmpleado = (id: string, data: Partial<Empleado>) => {
    const e = empleados.find((x) => x.id === id);
    if (!e) return;
    const cambios: Partial<Empleado> = { ...data };
    if (cambios.avatar_url !== undefined) {
      const avatar = prepararImagen('avatares', cambios.avatar_url);
      if (avatar === null) return avisarError();
      cambios.avatar_url = avatar;
    }
    const actualizado = { ...e, ...cambios };
    // Se anota QUÉ cambió, nunca el PIN
    const queCambio = ([['password', 'el PIN'], ['username', 'el usuario'], ['nombre_completo', 'el nombre'], ['email', 'el correo'], ['rol', 'el cargo'], ['activo', 'si está activo']] as const)
      .filter(([k]) => cambios[k] !== undefined && cambios[k] !== e[k])
      .map(([, t]) => t);
    const rastro = queCambio.length
      ? { accion: 'cambio_equipo' as const, entidad: 'empleados', entidad_id: id, detalle: `Se cambió ${queCambio.join(', ')} de ${e.nombre_completo}` }
      : null;
    if (!guardarConRastro([up('empleados', actualizado)], rastro)) return;
    setEmpleados((prev) => reemplazar(prev, [actualizado]));
    if (currentUser?.id === id) {
      setCurrentUser((prev) => (prev ? { ...prev, ...cambios } : null));
    }
  };

  const updateEmpleadoAvatar = (id: string, avatarUrl: string) => {
    updateEmpleado(id, { avatar_url: avatarUrl });
  };

  const addCategoria = (nombre: string, color?: string): Categoria => {
    const nueva: Categoria = {
      id: nuevoId('cat'),
      nombre,
      color_etiqueta: color || '#a6dcd4',
      activa: true,
    };
    if (!persistir([up('categorias', nueva)])) {
      avisarError();
      return nueva;
    }
    setCategorias((prev) => [...prev, nueva]);
    return nueva;
  };

  const toggleCategoria = (id: string) => {
    const c = categorias.find((x) => x.id === id);
    if (!c) return;
    const actualizada = { ...c, activa: !c.activa };
    if (!persistir([up('categorias', actualizada)])) return avisarError();
    setCategorias((prev) => reemplazar(prev, [actualizada]));
  };

  // ---------- Cuadre del día: gastos, pagos a proveedores y cuadres guardados ----------
  const addGasto = (data: { fecha: string; detalle: string; valor: number }): boolean => {
    const gasto: Gasto = {
      id: nuevoId('gas'),
      fecha: data.fecha,
      detalle: data.detalle.trim(),
      valor: Math.round(data.valor),
      empleado_id: currentUser?.id || 'emp-anon',
      creado_en: ahora(),
    };
    if (!persistir([up('gastos', gasto)])) {
      avisarError();
      return false;
    }
    setGastos((prev) => [...prev, gasto]);
    return true;
  };

  const borrarGasto = (id: string): boolean => {
    const g = gastos.find((x) => x.id === id);
    if (!g) return false;
    if (!guardarConRastro([{ tipo: 'borrar', tabla: 'gastos', id }], { accion: 'borrado', entidad: 'gastos', entidad_id: id, monto: g.valor, detalle: `Se borró el gasto "${g.detalle}" de ${enPesos(g.valor)} (día ${g.fecha})` })) return false;
    setGastos((prev) => prev.filter((x) => x.id !== id));
    return true;
  };

  const addPagoProveedor = (data: Omit<PagoProveedor, 'id' | 'empleado_id' | 'creado_en'>): boolean => {
    const pago: PagoProveedor = {
      ...data,
      id: nuevoId('prov'),
      proveedor: data.proveedor.trim(),
      valor: Math.round(data.valor),
      empleado_id: currentUser?.id || 'emp-anon',
      creado_en: ahora(),
    };
    if (!persistir([up('pagos_proveedor', pago)])) {
      avisarError();
      return false;
    }
    setPagosProveedor((prev) => [...prev, pago]);
    return true;
  };

  const borrarPagoProveedor = (id: string): boolean => {
    const p = pagosProveedor.find((x) => x.id === id);
    if (!p) return false;
    if (!guardarConRastro([{ tipo: 'borrar', tabla: 'pagos_proveedor', id }], { accion: 'borrado', entidad: 'pagos_proveedor', entidad_id: id, monto: p.valor, detalle: `Se borró el pago a ${p.proveedor} de ${enPesos(p.valor)} (día ${p.fecha})` })) return false;
    setPagosProveedor((prev) => prev.filter((x) => x.id !== id));
    return true;
  };

  // Un cuadre por día: guardar otra vez el mismo día lo actualiza
  const guardarCuadre = (data: Omit<Cuadre, 'id' | 'empleado_id' | 'creado_en'>): boolean => {
    const cuadre: Cuadre = {
      ...data,
      id: data.fecha,
      empleado_id: currentUser?.id || 'emp-anon',
      creado_en: ahora(),
    };
    if (!persistir([up('cuadres', cuadre)])) {
      avisarError();
      return false;
    }
    setCuadres((prev) => [cuadre, ...prev.filter((c) => c.id !== cuadre.id)].sort((a, b) => b.fecha.localeCompare(a.fecha)));
    return true;
  };

  const updateConfiguracion = (data: Partial<Configuracion>) => {
    const ops: Operacion[] = Object.entries(data).map(([clave, valor]) => ({ tipo: 'config', clave, valor }));
    // Los ajustes que importan dejan rastro; los que el programa cambia solo (última copia, avisos ya mandados) no
    const NOMBRES: Partial<Record<keyof Configuracion, string>> = {
      nombre_negocio: 'el nombre del negocio', telefono_contacto: 'el teléfono', nit: 'el NIT', direccion: 'la dirección', mensaje_recibo: 'el mensaje del recibo',
      base_caja: 'la base de la caja', pin_fiados: 'el PIN de Fiados', telegram_avisos: 'los avisos de Telegram', copias_carpeta: 'la carpeta de las copias',
      copias_guardar: 'cuántas copias se guardan', cajon: 'el cajón monedero', impresora: 'la impresora', papel_mm: 'el ancho del papel', imprimir_siempre: 'si se imprime siempre',
    };
    const cambiados = (Object.keys(data) as (keyof Configuracion)[]).filter((k) => NOMBRES[k] && JSON.stringify(data[k]) !== JSON.stringify(configuracion[k]));
    const rastro = cambiados.length
      ? {
          accion: 'cambio_ajuste' as const,
          entidad: 'configuracion',
          entidad_id: cambiados[0],
          detalle: `Se cambió ${cambiados.map((k) => NOMBRES[k]).join(', ')}${data.base_caja !== undefined && cambiados.includes('base_caja') ? ` (ahora ${enPesos(data.base_caja)})` : ''}`,
        }
      : null;
    if (!guardarConRastro(ops, rastro)) return;
    setConfiguracion((prev) => ({ ...prev, ...data }));
  };

  // Cajón monedero (programa nuno-hw). Nunca frena una venta: si falla, solo se avisa.
  const abrirCajon = async (motivo: 'boton' | 'efectivo', referencia?: string): Promise<{ success: boolean; error?: string }> => {
    if (!cajonDe(configuracion).activo) return { success: false, error: 'El cajón está apagado en Administración.' };
    const res = await abrirCajonCon(configuracion);
    if (!res.ok) return { success: false, error: res.error || 'No se pudo abrir el cajón.' };
    // Al cobrar en efectivo la venta ya queda registrada; solo se anota la apertura a mano
    if (motivo === 'boton') {
      const audit = auditar({
        accion: 'abrir_cajon',
        entidad: 'sistema',
        entidad_id: 'cajon',
        detalle: referencia ? `Cajón abierto a mano: ${referencia}` : 'Cajón abierto a mano (sin venta)',
      });
      if (persistir([up('auditoria', audit)])) setAuditoria((prev) => [audit, ...prev]);
    }
    return { success: true };
  };

  // Copia de seguridad (.zip con la base de datos y las imágenes)
  const exportarCopiaSeguridad = async (): Promise<{ success: boolean; error?: string; cancelado?: boolean }> => {
    const res = await exportarRespaldo();
    if (res.cancelado) return { success: false, cancelado: true };
    if (!res.ok) return { success: false, error: res.error || 'No se pudo guardar la copia de seguridad.' };
    const audit = auditar({
      accion: 'copia_seguridad',
      entidad: 'sistema',
      entidad_id: 'respaldo',
      detalle: `Copia de seguridad exportada${res.ruta ? ` en ${res.ruta}` : ''}`,
    });
    if (persistir([up('auditoria', audit)])) setAuditoria((prev) => [audit, ...prev]);
    return { success: true };
  };

  // Reemplaza los datos de este equipo por los del respaldo (.zip o .json antiguo) y pide entrar de nuevo
  const importarCopiaSeguridad = async (): Promise<{ success: boolean; error?: string; cancelado?: boolean }> => {
    const res = await importarRespaldo();
    if (res.cancelado) return { success: false, cancelado: true };
    // Si la base se cerró y reabrió, lo que hay en pantalla puede no coincidir: se recarga todo y se entra de nuevo
    if (res.ok || res.recargar) {
      logout();
      await recargarDatos();
    }
    if (!res.ok) return { success: false, error: res.error || 'No se pudo recuperar la copia de seguridad.' };
    return { success: true };
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        login,
        logout,
        switchRole,
        activeTab,
        setActiveTab,
        empleados,
        addEmpleado,
        updateEmpleado,
        updateEmpleadoAvatar,
        toggleEmpleadoActivo,
        categorias,
        addCategoria,
        toggleCategoria,
        productos,
        unidadesMedida,
        addUnidadMedida,
        addProducto,
        updateProducto,
        toggleProductoActivo,
        ajustarStock,
        clientes,
        addCliente,
        updateCliente,
        mascotas,
        addMascota,
        updateMascota,
        fusionarClientes,
        deleteMascota,
        citas,
        addCita,
        updateCita,
        ventas,
        registrarVenta,
        registrarVentasCelular,
        registrarEntradaCelular,
        deshacerEntradaCelular,
        revisionesTransferencia,
        revisarTransferencia,
        recordatorios,
        guardarRecordatorio,
        borrarRecordatorio,
        cambiosPrecio,
        anularVenta,
        registrarDevolucion,
        turnoActual,
        turnos,
        abrirTurno,
        cerrarTurno,
        movimientosFiado,
        registrarAbonoFiado,
        registrarDeudor,
        devoluciones,
        gastos,
        pagosProveedor,
        cuadres,
        addGasto,
        borrarGasto,
        addPagoProveedor,
        borrarPagoProveedor,
        guardarCuadre,
        auditoria,
        configuracion,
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
