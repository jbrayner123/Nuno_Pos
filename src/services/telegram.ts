// Puente con los avisos por Telegram (rust/nucleo/src/telegram.rs).
import { alEvento, pide, pideSeguro } from '../puente';

export interface PersonaTelegram {
  id: string;
  nombre: string;
  desde?: string;
}

export interface EstadoTelegram {
  configurado: boolean;
  bot: string | null;
  chats: PersonaTelegram[];
  pendientes: number; // mensajes que no salieron por falta de internet
  codigo: string | null; // código vigente para conectar a alguien
}

export interface RespuestaTelegram {
  ok: boolean;
  error?: string;
  bot?: string | null;
  codigo?: string;
  nuevas?: PersonaTelegram[];
  enviados?: number;
  guardado?: boolean;
  bloqueados?: string[];
}

/** Botón con enlace debajo del mensaje (solo https). */
export interface BotonTelegram {
  texto: string;
  url: string;
}

/** Lo que una persona conectada le escribió o grabó al bot. */
export interface MensajeTelegram {
  chatId: string;
  nombre: string;
  texto: string;
  audio: { fileId: string; duracion: number; tamano: number } | null;
  fecha: string;
}

const SIN_ESTADO: EstadoTelegram = { configurado: false, bot: null, chats: [], pendientes: 0, codigo: null };
const manda = (que: string, ...args: unknown[]) => pideSeguro<RespuestaTelegram>(`telegram/${que}`, ...args);

export const estadoTelegram = () => pide<EstadoTelegram>('telegram/estado').catch(() => SIN_ESTADO);
export const guardarTokenTelegram = (token: string) => manda('guardarToken', token);
export const olvidarTelegram = () => manda('olvidar');
export const nuevoCodigoTelegram = () => manda('nuevoCodigo');
export const buscarPersonasTelegram = () => manda('buscarPersonas');
export const quitarPersonaTelegram = (id: string) => manda('quitarPersona', id);
/** Manda el aviso a todas las personas conectadas. Nunca falla hacia afuera. */
export const enviarTelegram = (texto: string, botones?: BotonTelegram[]) => manda('enviar', texto, botones);
/** Responde solo a una persona conectada. */
export const responderTelegram = (chatId: string, texto: string) => manda('responder', chatId, texto);

/** Mensajes nuevos de las personas conectadas (para los recordatorios). */
export const mensajesTelegram = async (): Promise<MensajeTelegram[]> => {
  const r = await pideSeguro<{ ok: boolean; mensajes?: MensajeTelegram[] }>('telegram/mensajes');
  return Array.isArray(r.mensajes) ? r.mensajes : [];
};
/** Baja una nota de voz que mandaron al bot. */
export const bajarAudioTelegram = async (fileId: string): Promise<Blob | null> => {
  const r = await pideSeguro<{ ok: boolean; base64?: string; tipo?: string }>('telegram/bajarAudio', fileId);
  if (!r.ok || !r.base64) return null;
  try {
    return new Blob([Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0))], { type: r.tipo || 'audio/ogg' });
  } catch {
    return null;
  }
};

// ---- Notificaciones de Windows ----
/** Notificación de Windows (abajo a la derecha). Si no se puede, no pasa nada. */
export const avisoWindows = (titulo: string, cuerpo: string) => pideSeguro<{ ok: boolean; error?: string }>('ventana/aviso', titulo, cuerpo);
/** Cuando tocan la notificación de Windows. */
export const alTocarAvisoWindows = (cb: () => void) => alEvento('aviso:abrir', cb);
