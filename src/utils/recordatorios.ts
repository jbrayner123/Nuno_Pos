// Entender un recordatorio dicho o escrito en español:
//   "Recuérdame mañana a las 3 llamar a Agroventa"
//   "el viernes a las 10 de la mañana pagar el arriendo"
//   "en media hora sacar la ropa de los baños"
// Devuelve cuándo avisar y qué recordar. Todo en la hora del computador de la tienda.
import { calcular } from '../nucleo.ts';

export interface RecordatorioEntendido {
  cuando: Date;
  que: string;
}

export const entenderRecordatorio = (texto: string, ahora: Date = new Date()): RecordatorioEntendido | null => {
  const r = calcular<{ cuando: string; que: string } | null>('entender', { texto, ahora });
  return r && { cuando: new Date(r.cuando), que: r.que };
};

/** "hoy a las 3:00 p. m.", "mañana a las 9:00 a. m.", "viernes 26 de dic. a las 10:00 a. m." */
export const textoCuando = (cuando: Date, ahora: Date = new Date()): string => calcular('textoCuando', { cuando, ahora });

export const AYUDA_BOT = calcular<string>('ayudaBot');

export type AccionBot =
  | { tipo: 'crear'; texto: string; cuando: Date; respuesta: string }
  | { tipo: 'borrar'; id: string; respuesta: string }
  | { tipo: 'responder'; respuesta: string }
  | { tipo: 'nada' };

interface RecordatorioCorto {
  id: string;
  texto: string;
  cuando: string;
  estado: string;
}

/** Los recordatorios que faltan, en orden, numerados como los ve la persona. */
export const pendientesEnOrden = <T extends RecordatorioCorto>(lista: T[]) =>
  lista.filter((r) => r.estado === 'pendiente').sort((a, b) => a.cuando.localeCompare(b.cuando));

/**
 * Qué hacer con un mensaje que le llegó al bot.
 * `pendientes`: los recordatorios que faltan de esa persona. `escuchado`: si vino por audio.
 */
export const accionDelBot = (mensaje: string, ahora: Date, pendientes: RecordatorioCorto[], escuchado = false): AccionBot => {
  const r = calcular<AccionBot>('accionBot', { mensaje, ahora, pendientes, escuchado });
  return r.tipo === 'crear' ? { ...r, cuando: new Date(r.cuando) } : r;
};

/** Mensaje de Telegram cuando suena el recordatorio. */
export const mensajeAlSonar = (texto: string, cuando: Date, ahora: Date): string => calcular('alSonar', { texto, cuando, ahora });
