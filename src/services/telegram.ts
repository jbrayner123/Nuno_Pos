// Puente con los avisos por Telegram (electron/telegram.cjs).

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

interface ApiTelegram {
  estado: () => Promise<EstadoTelegram>;
  guardarToken: (token: string) => Promise<RespuestaTelegram>;
  olvidar: () => Promise<RespuestaTelegram>;
  nuevoCodigo: () => Promise<RespuestaTelegram>;
  buscarPersonas: () => Promise<RespuestaTelegram>;
  quitarPersona: (id: string) => Promise<RespuestaTelegram>;
  enviar: (texto: string, botones?: BotonTelegram[]) => Promise<RespuestaTelegram>;
  mensajes?: () => Promise<{ ok: boolean; error?: string; mensajes: MensajeTelegram[] }>;
  bajarAudio?: (fileId: string) => Promise<{ ok: boolean; error?: string; base64?: string; tipo?: string }>;
  responder?: (chatId: string, texto: string) => Promise<RespuestaTelegram>;
}

/** Lo que una persona conectada le escribió o grabó al bot. */
export interface MensajeTelegram {
  chatId: string;
  nombre: string;
  texto: string;
  audio: { fileId: string; duracion: number; tamano: number } | null;
  fecha: string;
}

const api = (): ApiTelegram | null => {
  const e = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  return e && e.telegram ? (e.telegram as ApiTelegram) : null;
};

const SIN_APP: RespuestaTelegram = { ok: false, error: 'Solo funciona dentro de la app de escritorio.' };
const SIN_ESTADO: EstadoTelegram = { configurado: false, bot: null, chats: [], pendientes: 0, codigo: null };

const seguro = async (f: (a: ApiTelegram) => Promise<RespuestaTelegram>): Promise<RespuestaTelegram> => {
  const a = api();
  if (!a) return SIN_APP;
  try {
    return await f(a);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};

export const estadoTelegram = async (): Promise<EstadoTelegram> => {
  const a = api();
  if (!a) return SIN_ESTADO;
  try {
    return await a.estado();
  } catch {
    return SIN_ESTADO;
  }
};
export const guardarTokenTelegram = (token: string) => seguro((a) => a.guardarToken(token));
export const olvidarTelegram = () => seguro((a) => a.olvidar());
export const nuevoCodigoTelegram = () => seguro((a) => a.nuevoCodigo());
export const buscarPersonasTelegram = () => seguro((a) => a.buscarPersonas());
export const quitarPersonaTelegram = (id: string) => seguro((a) => a.quitarPersona(id));
/** Manda el aviso a todas las personas conectadas. Nunca falla hacia afuera. */
export const enviarTelegram = (texto: string, botones?: BotonTelegram[]) => seguro((a) => a.enviar(texto, botones));

/** Mensajes nuevos de las personas conectadas (para los recordatorios). */
export const mensajesTelegram = async (): Promise<MensajeTelegram[]> => {
  const a = api();
  if (!a || !a.mensajes) return [];
  try {
    const r = await a.mensajes();
    return r && Array.isArray(r.mensajes) ? r.mensajes : [];
  } catch {
    return [];
  }
};
/** Baja una nota de voz que mandaron al bot. */
export const bajarAudioTelegram = async (fileId: string): Promise<Blob | null> => {
  const a = api();
  if (!a || !a.bajarAudio) return null;
  try {
    const r = await a.bajarAudio(fileId);
    if (!r.ok || !r.base64) return null;
    const bin = atob(r.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: r.tipo || 'audio/ogg' });
  } catch {
    return null;
  }
};
/** Responde solo a una persona conectada. */
export const responderTelegram = (chatId: string, texto: string) => seguro((a) => (a.responder ? a.responder(chatId, texto) : Promise.resolve(SIN_APP)));

// ---- Notificaciones de Windows ----
interface ApiAvisos {
  windows: (titulo: string, cuerpo: string) => Promise<{ ok: boolean; error?: string }>;
  alAbrir: (cb: () => void) => () => void;
}
const avisos = (): ApiAvisos | null => {
  const e = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  return e && e.avisos ? (e.avisos as ApiAvisos) : null;
};
/** Notificación de Windows (abajo a la derecha). Si no se puede, no pasa nada. */
export const avisoWindows = async (titulo: string, cuerpo: string) => {
  const a = avisos();
  if (!a) return { ok: false };
  try {
    return await a.windows(titulo, cuerpo);
  } catch {
    return { ok: false };
  }
};
/** Cuando tocan la notificación de Windows. */
export const alTocarAvisoWindows = (cb: () => void): (() => void) => {
  const a = avisos();
  return a ? a.alAbrir(cb) : () => {};
};
