// Recordatorio de clientes habituales que llevan tiempo sin venir.
// Funciones puras: se prueban sin Telegram ni Electron.
import type { Cita, Cliente, Mascota, Venta } from '../types/index.ts';
import { calcular } from '../nucleo.ts';

/** Días sin pedir (domicilio, compra o baño) para que llegue el recordatorio. */
export const DIAS_SIN_VENIR = 40;

/** Visitas (días distintos) para contar como cliente habitual. */
export const VISITAS_HABITUAL = 2;

/** Si ya pasó mucho más, se da por perdido: no se avisa (evita una avalancha la primera vez). */
export const DIAS_MAXIMO = 120;

/** Cuántos clientes van en un mismo mensaje (cada uno con su botón). */
export const POR_MENSAJE = 8;

/** Lo mínimo de una cita (de la caja o de Nuno-Baños) para saber si el cliente vino o va a venir. */
export interface CitaParaRecordar extends Pick<Cita, 'cliente_id' | 'mascota_id' | 'fecha' | 'estado'> {
  origen?: 'pos' | 'banos';
  remoto?: { telefono?: string | null };
}

export interface ClienteInactivo {
  id: string;
  nombre: string;
  telefono: string;
  /** Último día que vino (YYYY-MM-DD). */
  ultima: string;
  dias: number;
  visitas: number;
  /** Qué fue lo último: una compra o domicilio, o un baño. */
  ultimoQue: 'compra' | 'domicilio' | 'baño';
}

/** Fecha YYYY-MM-DD en Colombia. */
export const diaColombia = (iso: string | Date) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

export interface DatosRecordatorio {
  clientes: Cliente[];
  mascotas: Mascota[];
  ventas: Venta[];
  citas: CitaParaRecordar[];
  /** Hoy en Colombia (YYYY-MM-DD). */
  hoy: string;
  /** clienteId → último día que vino cuando ya se avisó. Si volvió y se volvió a perder, se avisa otra vez. */
  avisados?: Record<string, string>;
  dias?: number;
}

/**
 * Clientes habituales (2 o más visitas) que llevan 40 días o más sin pedir un
 * domicilio, comprar o bañar a su mascota. No incluye a quien tiene una cita
 * por venir, a quien ya se avisó por esta misma ausencia, ni a quien no tiene celular.
 */
export const clientesParaRecordar = (d: DatosRecordatorio): ClienteInactivo[] => calcular('inactivos', d);

/** Enlace de WhatsApp con un saludo ya escrito. Se manda a mano: nada sale solo. */
export const enlaceWhatsApp = (telefono: string, nombre: string): string => calcular('enlaceWhatsApp', { telefono, nombre });

/** Celular para leer: 300 123 4567 */
export const celularLegible = (telefono: string): string => calcular('celularLegible', { telefono });

export interface MensajeRecordatorio {
  texto: string;
  botones: { texto: string; url: string }[];
}

/** Mensajes de Telegram (uno cada 8 clientes) con un botón de WhatsApp por cliente. */
export const mensajesRecordatorio = (lista: ClienteInactivo[]): MensajeRecordatorio[] => calcular('mensajesInactivos', { lista });
