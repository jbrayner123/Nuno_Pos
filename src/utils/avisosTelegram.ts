// Textos de los avisos que la caja manda por Telegram.
// Funciones puras: se prueban sin Telegram ni Electron.
import type { AvisosTelegramConfig, Producto } from '../types/index.ts';
import { calcular } from '../nucleo.ts';

export const AVISOS_TELEGRAM_POR_DEFECTO: AvisosTelegramConfig = { stock_bajo: true, agotado: true, cierre: true, clientes_inactivos: true, fiados_sin_pagar: true };

export const avisosPrendidos = (avisos?: Partial<AvisosTelegramConfig> | null): AvisosTelegramConfig => calcular('avisosPrendidos', { avisos });

/** $45.000 (solo puntos de miles) */
export const plata = (n: number): string => calcular('plata', { n });

export type ProductoStock = Pick<Producto, 'id' | 'nombre' | 'stock_actual' | 'stock_minimo' | 'activo'>;

export interface CambiosStock {
  pocos: ProductoStock[]; // acaban de bajar a su mínimo (o menos) sin llegar a cero
  agotados: ProductoStock[]; // acaban de llegar a cero
}

/**
 * Compara el stock de antes con el de ahora y devuelve solo los productos que
 * CRUZARON la raya: así cada producto avisa una vez, no en cada venta.
 * Un producto que no estaba antes (recién creado) no avisa.
 */
export const cambiosDeStock = (antes: Map<string, number>, ahora: ProductoStock[]): CambiosStock => calcular('cambiosDeStock', { antes: Object.fromEntries(antes), ahora });

export const fotoDeStock = (productos: ProductoStock[]) => new Map(productos.map((p) => [p.id, p.stock_actual]));

/** Telegram lee los mensajes como HTML: los nombres se escapan para que no rompan el formato. */
export const esc = (t: string) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Datos extra (opcionales) para que el aviso diga más que el nombre. */
export interface ProductoAviso extends ProductoStock {
  categoria?: string;
  precio?: number;
  proveedor?: string;
}

/** ▰▰▱▱▱: qué tan lleno está respecto al mínimo */
export const barrita = (stock: number, minimo: number): string => calcular('barrita', { stock, minimo });

export const textoStock = (c: { pocos: ProductoAviso[]; agotados: ProductoAviso[] }, prendidos: AvisosTelegramConfig, cuando?: string): string | null =>
  calcular('textoStock', { ...c, prendidos, cuando });

export interface DatosCierre {
  empleado: string;
  abierto_en: string;
  cerrado_en: string;
  ventas: number; // cuántas
  porMetodo: { efectivo: number; transferencia: number; datafono: number; fiado: number };
  deudasSaldadas: number;
  devoluciones: number;
  base: number;
  esperado: number;
  contado: number;
  diferencia: number;
  /** Efectivo que había que sacar del cajón (la base fija se queda). */
  porSacar?: number;
  /** Lo que de verdad se sacó. */
  sacado?: number;
  transferenciasPorRevisar?: { cuantas: number; total: number };
  masVendidos?: { nombre: string; cantidad: number }[];
  nota?: string;
}

export const textoCierre = (d: DatosCierre): string => calcular('textoCierre', d);
