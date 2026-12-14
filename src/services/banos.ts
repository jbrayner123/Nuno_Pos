// Puente con la conexión a Nuno-Baños (electron/banos.cjs).
import type { CitaNunoBanos } from '../utils/cuadre';

/** 'caja': la que usan los cajeros (cuenta normal). 'admin': la de las administradoras (opcional). */
export type CuentaBanos = 'caja' | 'admin';

export interface EstadoConexionBanos {
  configurado: boolean; // hay cuenta para quien usa el POS ahora
  usuario: string | null; // la cuenta que se está usando
  caja?: string | null;
  admin?: string | null;
}

interface ApiBanos {
  estado: () => Promise<EstadoConexionBanos>;
  guardarCuenta: (usuario: string, password: string, cual?: CuentaBanos | 'auto') => Promise<{ ok: boolean; error?: string; cual?: CuentaBanos }>;
  olvidarCuenta: (cual?: CuentaBanos) => Promise<{ ok: boolean }>;
  perfil?: (rol: 'admin' | 'cajero') => Promise<{ ok: boolean }>;
  citas: (desde: string, hasta: string) => Promise<{ ok: boolean; citas?: CitaNunoBanos[]; error?: string }>;
  rpc: (nombre: string, params: Record<string, unknown>) => Promise<RespuestaRpc>;
  servicios: () => Promise<{ ok: boolean; servicios?: string[]; error?: string }>;
  razas?: () => Promise<{ ok: boolean; razas?: RazaBanos[]; error?: string }>;
  subirFoto?: (petId: string, bytes: Uint8Array) => Promise<{ ok: boolean; url?: string; error?: string }>;
  enlaceWeb?: (ruta: string) => Promise<{ ok: boolean; url?: string; error?: string }>;
}

export interface RazaBanos {
  id: string;
  nombre: string;
  minutos: number;
}

export interface CruceBanos {
  mascota: string;
  inicio: string;
  fin: string;
}

export interface RespuestaRpc<T = unknown> {
  ok: boolean;
  datos?: T;
  error?: string;
  cruce?: CruceBanos | null;
  sinRed?: boolean;
}

const api = (): ApiBanos | null => {
  const e = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  return e && e.banos ? (e.banos as ApiBanos) : null;
};

const SIN_APP: { ok: boolean; error: string; citas?: CitaNunoBanos[]; cancelado?: boolean; ruta?: string } = {
  ok: false,
  error: 'Solo funciona dentro de la app de escritorio.',
};

export const estadoBanos = async (): Promise<EstadoConexionBanos> => {
  const a = api();
  return a ? a.estado() : { configurado: false, usuario: null };
};

export const guardarCuentaBanos = async (
  usuario: string,
  password: string,
  cual: CuentaBanos | 'auto' = 'auto'
): Promise<{ ok: boolean; error?: string; cual?: CuentaBanos }> => {
  const a = api();
  return a ? a.guardarCuenta(usuario, password, cual) : SIN_APP;
};

export const olvidarCuentaBanos = async (cual: CuentaBanos = 'caja') => {
  const a = api();
  return a ? a.olvidarCuenta(cual) : SIN_APP;
};

// Le dice a la conexión quién usa el POS (las administradoras pueden usar su propia cuenta)
export const perfilBanos = (rol: 'admin' | 'cajero') => {
  const a = api();
  if (a && a.perfil) void a.perfil(rol);
};

export const citasBanos = async (desde: string, hasta: string) => {
  const a = api();
  return a ? a.citas(desde, hasta) : SIN_APP;
};

export const rpcBanos = async <T = unknown>(nombre: string, params: Record<string, unknown> = {}): Promise<RespuestaRpc<T>> => {
  const a = api();
  return a ? ((await a.rpc(nombre, params)) as RespuestaRpc<T>) : { ok: false, error: SIN_APP.error };
};

export const serviciosBanos = async (): Promise<{ ok: boolean; servicios?: string[]; error?: string }> => {
  const a = api();
  return a ? a.servicios() : { ok: false, error: SIN_APP.error };
};

export const razasBanos = async (): Promise<{ ok: boolean; razas?: RazaBanos[]; error?: string }> => {
  const a = api();
  return a && a.razas ? a.razas() : { ok: false, error: SIN_APP.error };
};

/** Sube la foto (JPEG) de una mascota y la deja guardada en su ficha. */
export const subirFotoMascotaBanos = async (petId: string, bytes: Uint8Array): Promise<{ ok: boolean; url?: string; error?: string }> => {
  const a = api();
  return a && a.subirFoto ? a.subirFoto(petId, bytes) : { ok: false, error: SIN_APP.error };
};

/** Enlace temporal para ver la foto o el audio que mandaron por la web. */
export const enlaceWebBanos = async (ruta: string): Promise<{ ok: boolean; url?: string; error?: string }> => {
  const a = api();
  return a && a.enlaceWeb ? a.enlaceWeb(ruta) : { ok: false, error: SIN_APP.error };
};

// Excel
export const exportarExcelCuadres = async (libro: unknown): Promise<{ ok: boolean; error?: string; cancelado?: boolean; ruta?: string }> => {
  const e = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  if (!e || !e.excel) return SIN_APP;
  return e.excel.exportarCuadres(libro);
};
