// Personas que deben un fiado y llevan 15 días o más sin pagarlo.
// Funciones puras: se prueban sin Telegram ni Electron.
import type { Cliente, MovimientoFiado } from '../types/index.ts';
import { calcular } from '../nucleo.ts';

/** Días sin pagar para que llegue el aviso. */
export const DIAS_SIN_PAGAR = 15;

/** Si sigue debiendo, se vuelve a avisar cada tantos días. */
export const REPETIR_CADA = 15;

/** Cuántas personas van en un mismo mensaje (cada una con su botón). */
export const POR_MENSAJE = 8;

export interface FiadoVencido {
  id: string;
  nombre: string;
  telefono: string;
  debe: number;
  /** Día (YYYY-MM-DD) del fiado más viejo que todavía no ha pagado. */
  desde: string;
  /** Días desde ese fiado. */
  dias: number;
  /** Último día que abonó algo (si alguna vez abonó). */
  ultimoAbono?: string;
}

export interface DeudaCliente {
  debe: number;
  /** Día del fiado más viejo sin pagar (los abonos pagan primero lo más viejo). */
  desde?: string;
  ultimoAbono?: string;
}

/** Cuánto debe y desde cuándo. Los abonos y devoluciones pagan primero lo más viejo. */
export const deudaDe = (movimientosFiado: MovimientoFiado[]): DeudaCliente => calcular('deudaDe', { movimientosFiado });

export interface DatosFiadosVencidos {
  clientes: Cliente[];
  movimientos: MovimientoFiado[];
  /** Hoy en Colombia (YYYY-MM-DD). */
  hoy: string;
  /** clienteId → día en que se avisó por última vez. */
  avisados?: Record<string, string>;
  dias?: number;
}

/**
 * Quienes deben y tienen un fiado de 15 días o más sin pagar. Si ya se avisó,
 * se vuelve a avisar 15 días después mientras siga debiendo.
 */
export const fiadosParaAvisar = (d: DatosFiadosVencidos, todos = false): FiadoVencido[] => calcular('fiadosVencidos', { ...d, todos });

/** Enlace de WhatsApp con un recordatorio amable ya escrito. Se manda a mano: nada sale solo. */
export const enlaceCobro = (telefono: string, nombre: string, debe: number): string => calcular('enlaceCobro', { telefono, nombre, debe });

export interface MensajeFiados {
  texto: string;
  botones: { texto: string; url: string }[];
}

/** Mensajes de Telegram (uno cada 8 personas) con botón de WhatsApp para quien tiene celular. */
export const mensajesFiados = (lista: FiadoVencido[]): MensajeFiados[] => calcular('mensajesFiados', { lista });
