// Puente con el lector del celular (electron/lector/lector.cjs).
import { useEffect, useState } from 'react';

export type ModoLector = 'internet' | 'iphone' | 'wifi' | 'usb';
export type OrigenLectura = 'wifi' | 'usb' | 'internet';

export interface Lectura {
  codigo: string;
  formato: string;
  origen: OrigenLectura;
  hora?: number;
}

export interface EstadoLector {
  encendido: boolean;
  servidor: 'apagado' | 'encendiendo' | 'listo' | 'ocupado' | 'error';
  error: string;
  puerto: number;
  ips: string[];
  ip: string;
  relay: 'apagado' | 'conectando' | 'conectado' | 'sin-conexion';
  celulares: Record<OrigenLectura, number>;
  ultimos: Lectura[];
  adb: string;
  usb: string;
  secretoDelExe: boolean;
  paginaWeb?: string;
  /** Celulares con llave propia (entraron una vez con usuario y PIN). */
  dispositivos?: { id: string; equipo: string; nombre: string; creado: number; visto: number }[];
  /** Cuándo intentó mandar algo un celular sin llave (app vieja). */
  sinLlave?: number;
}

interface ApiLector {
  estado: () => Promise<EstadoLector>;
  encendido: (si: boolean) => Promise<EstadoLector>;
  qr: (modo: ModoLector, ip?: string) => Promise<{ texto: string; imagen: string }>;
  nuevaVinculacion: () => Promise<EstadoLector>;
  paginaWeb?: (url: string) => Promise<{ ok: boolean; mensaje: string; estado: EstadoLector }>;
  quitarDispositivo?: (id: string) => Promise<EstadoLector>;
  usb: () => Promise<{ ok: boolean; mensaje: string; sinAdb?: boolean }>;
  buscarAdb: () => Promise<EstadoLector>;
  reintentar: () => Promise<EstadoLector>;
  onCodigo: (cb: (l: Lectura) => void) => () => void;
  onEstado: (cb: (e: EstadoLector) => void) => () => void;
  onBuscar?: (buscar: (codigo: string) => Promise<ProductoParaCelular | null | undefined> | ProductoParaCelular | null | undefined) => () => void;
  onCatalogo?: (dar: () => ProductoDeLaLista[] | undefined) => () => void;
  onVentas?: (registrar: (lista: VentaDelCelular[]) => ResultadoVentaCelular[] | undefined) => () => void;
  onProductos?: (registrar: (lista: ProductoDelCelular[]) => ResultadoProductoCelular[] | undefined) => () => void;
  onFormulario?: (dar: () => FormularioCelular | undefined) => () => void;
  onEntrada?: (registrar: (entrada: EntradaDelCelular) => ResultadoEntradaCelular | undefined) => () => void;
  onLogin?: (revisar: (datos: { usuario: string; pin: string }) => { ok: boolean; nombre?: string; admin?: boolean }) => () => void;
}

/** Un producto nuevo creado en el celular (ya revisado por electron/lector). */
export interface ProductoDelCelular {
  id: string;
  code: string;
  nombre: string;
  categoria: string;
  unidad: string;
  costo: number;
  precio: number;
  unidades: number;
  minimo: number;
  proveedor: string;
  notas: string;
  foto?: string;
  ts: number;
}

/** Lo que la caja le contesta al celular por cada producto. */
export interface ResultadoProductoCelular {
  id: string;
  estado: 'creado' | 'existe' | 'espera' | 'error';
  nombre?: string;
  motivo?: string;
}

/** Botones del formulario del celular: los tipos (categorías) y presentaciones de la caja. */
export interface FormularioCelular {
  categorias: string[];
  unidades: string[];
}

/** El producto que ya tiene ese código (activo o no), para no crearlo dos veces. */
export const productoConCodigo = <T extends ProductoBuscable>(productos: T[], codigo: string): T | undefined => {
  const q = codigo.trim().toLowerCase();
  if (!q) return undefined;
  return productos.find((x) => (x.codigo_barras || '').trim().toLowerCase() === q || (x.sku || '').trim().toLowerCase() === q);
};

/** Mismo nombre sin importar mayúsculas, tildes ni espacios de más. */
export const mismoNombre = (a: string, b: string) => {
  const n = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
  return n(a) === n(b);
};

/** Una venta hecha en el celular con la caja apagada. */
export interface VentaDelCelular {
  id: string;
  code: string;
  nombre: string;
  cantidad: number;
  precio: number;
  metodo: 'efectivo' | 'transferencia' | 'datafono';
  ts: number;
}

/** Lo que la caja le contesta al celular por cada venta. */
export interface ResultadoVentaCelular {
  id: string;
  estado: 'registrada' | 'espera' | 'error';
  numero?: string;
  motivo?: string;
  /** Entró ahora (no la había mandado antes). */
  nueva?: boolean;
}

/** Mercancía que llegó, escaneada en el apartado "Rellenar inventario" del celular. */
export interface EntradaDelCelular {
  id: string;
  proveedor: string;
  items: { code: string; cantidad: number; costo?: number }[];
  ts: number;
}

/** Lo que la caja le contesta al celular por una entrada de mercancía. */
export interface ResultadoEntradaCelular {
  estado: 'sumada' | 'repetida' | 'espera' | 'error';
  motivo?: string;
  filas: { code: string; nombre?: string; antes?: number; ahora?: number; llegaron: number; error?: string }[];
  /** Se sumó ahora (no es una repetición). */
  nueva?: boolean;
}

/** Un producto de la lista de precios que el celular guarda para usar con la caja apagada. */
export interface ProductoDeLaLista {
  codigos: string[];
  nombre: string;
  precio: number;
}

/** Lo que el celular muestra del producto que escaneó. */
export interface ProductoParaCelular {
  nombre: string;
  precio: number;
  stock: number;
  costo?: number;
}

interface ProductoBuscable {
  id: string;
  nombre: string;
  precio_venta: number;
  stock_actual: number;
  precio_compra?: number;
  costo?: number;
  activo: boolean;
  codigo_barras?: string | null;
  sku?: string | null;
}

/** Busca el producto con la misma regla que la Caja (código de barras, SKU o id exactos). */
export const productoDelCodigo = (productos: ProductoBuscable[], codigo: string): ProductoParaCelular | null => {
  const q = codigo.trim().toLowerCase();
  if (!q) return null;
  const p = productos.find(
    (x) => x.activo && ((x.codigo_barras || '').trim().toLowerCase() === q || (x.sku || '').toLowerCase() === q || x.id.toLowerCase() === q),
  );
  if (!p) return null;
  const costo = p.precio_compra ?? p.costo;
  return { nombre: p.nombre, precio: p.precio_venta, stock: p.stock_actual, ...(costo && costo > 0 ? { costo } : {}) };
};

export const apiLector = (): ApiLector | null => {
  const e = typeof window !== 'undefined' ? (window as { electronAPI?: { lector?: ApiLector } }).electronAPI : undefined;
  return e?.lector ?? null;
};

export const celularesConectados = (e: EstadoLector | null) => (e ? e.celulares.wifi + e.celulares.usb + e.celulares.internet : 0);

/** Estado del lector, al día (se actualiza solo cuando algo cambia). */
export const usarEstadoLector = () => {
  const [estado, setEstado] = useState<EstadoLector | null>(null);
  useEffect(() => {
    const a = apiLector();
    if (!a) return;
    let vivo = true;
    void a.estado().then((e) => vivo && setEstado(e));
    const quitar = a.onEstado((e) => setEstado(e));
    return () => {
      vivo = false;
      quitar();
    };
  }, []);
  return [estado, setEstado] as const;
};

/**
 * Evento que recibe cada código del celular. La pantalla que lo use (la Caja) llama
 * preventDefault(); si nadie lo usa, se escribe en el campo que tenga el cursor o se avisa.
 */
export const EVENTO_CODIGO_CELULAR = 'nuno:codigo-celular';

export const repartirCodigo = (lectura: Lectura): boolean =>
  !window.dispatchEvent(new CustomEvent<Lectura>(EVENTO_CODIGO_CELULAR, { detail: lectura, cancelable: true }));

/** Escribe el texto donde está el cursor (como si se tecleara). Devuelve false si no hay dónde. */
export const escribirEnCampo = (texto: string): boolean => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const esCampo =
    (el.tagName === 'INPUT' && /^(text|search|tel|number|)$/i.test((el as HTMLInputElement).type)) || el.tagName === 'TEXTAREA' || el.isContentEditable;
  if (!esCampo || (el as HTMLInputElement).readOnly || (el as HTMLInputElement).disabled) return false;
  return document.execCommand('insertText', false, texto);
};

/**
 * Lista de precios para el celular: solo productos activos con algún código.
 * Devuelve undefined si los productos aún no cargan, para que el celular no
 * cambie su copia por una lista vacía.
 */
export const catalogoParaCelular = (productos: ProductoBuscable[]): ProductoDeLaLista[] | undefined => {
  if (!productos.length) return undefined;
  return productos
    .filter((p) => p.activo)
    .map((p) => ({
      codigos: [p.codigo_barras, p.sku, p.id].map((c) => (c || '').trim()).filter(Boolean),
      nombre: p.nombre,
      precio: p.precio_venta,
    }))
    .filter((p) => p.codigos.length > 0);
};
