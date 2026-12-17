// Puente con nuno-hw (electron/hardware.cjs): cajón monedero e impresión directa.
import type { CajonConfig, Configuracion } from '../types';

export type DestinoHw = { tipo: 'windows'; nombre?: string } | { tipo: 'red'; host: string; puerto?: number };

export interface RespuestaHw {
  ok: boolean;
  error?: string;
  sinPrograma?: boolean;
  version?: string;
  impresoras?: { nombre: string; predeterminada: boolean }[];
}

interface ApiHw {
  estado: () => Promise<RespuestaHw>;
  impresoras: () => Promise<RespuestaHw>;
  cajon: (o: { destino: DestinoHw; pin?: number }) => Promise<RespuestaHw>;
  prueba: (o: { destino: DestinoHw; ancho?: number; pie?: string; abrirCajon?: boolean; pin?: number }) => Promise<RespuestaHw>;
}

const api = (): ApiHw | null => {
  const e = typeof window !== 'undefined' ? (window as { electronAPI?: { hw?: ApiHw } }).electronAPI : undefined;
  return e?.hw ?? null;
};

const SIN_APP: RespuestaHw = { ok: false, error: 'El cajón solo funciona en la app de escritorio.' };

const seguro = async (f: (a: ApiHw) => Promise<RespuestaHw>): Promise<RespuestaHw> => {
  const a = api();
  if (!a) return SIN_APP;
  try {
    return await f(a);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};

export const CAJON_POR_DEFECTO: CajonConfig = { activo: false, conexion: 'windows', impresora: '', pin: 0, al_cobrar_efectivo: true };

export const cajonDe = (cfg: Configuracion): CajonConfig => ({ ...CAJON_POR_DEFECTO, ...(cfg.cajon || {}) });

/** A qué impresora va el pulso: la del cajón, si no la del recibo, si no la predeterminada. */
export const destinoCajon = (cfg: Configuracion): DestinoHw => {
  const c = cajonDe(cfg);
  if (c.conexion === 'red') return { tipo: 'red', host: c.host || '', puerto: c.puerto || 9100 };
  return { tipo: 'windows', nombre: c.impresora || cfg.impresora || undefined };
};

export const estadoHw = () => seguro((a) => a.estado());
export const impresorasHw = () => seguro((a) => a.impresoras());
export const abrirCajonCon = (cfg: Configuracion) => seguro((a) => a.cajon({ destino: destinoCajon(cfg), pin: cajonDe(cfg).pin || 0 }));
export const hojaDePruebaHw = (cfg: Configuracion, abrirCajon: boolean) =>
  seguro((a) =>
    a.prueba({
      destino: destinoCajon(cfg),
      ancho: cfg.papel_mm === 58 ? 58 : 80,
      pie: 'Impresión directa (nuno-hw)',
      abrirCajon,
      pin: cajonDe(cfg).pin || 0,
    })
  );
