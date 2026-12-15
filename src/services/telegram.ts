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

/** texto: va solo si no se pudo hacer la foto. html: la tarjeta. leyenda: lo que va debajo de la foto. */
export interface AvisoTelegram {
  texto: string;
  leyenda?: string;
  html?: string | null;
}

interface ApiTelegram {
  estado: () => Promise<EstadoTelegram>;
  guardarToken: (token: string) => Promise<RespuestaTelegram>;
  olvidar: () => Promise<RespuestaTelegram>;
  nuevoCodigo: () => Promise<RespuestaTelegram>;
  buscarPersonas: () => Promise<RespuestaTelegram>;
  quitarPersona: (id: string) => Promise<RespuestaTelegram>;
  enviar: (aviso: string | AvisoTelegram) => Promise<RespuestaTelegram>;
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
export const enviarTelegram = (aviso: string | AvisoTelegram) => seguro((a) => a.enviar(aviso));
