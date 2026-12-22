// Cajón monedero e impresión directa (rust/nucleo/src/hw).
import { pideSeguro } from '../puente';
import type { CajonConfig, Configuracion } from '../types';

export type DestinoHw = { tipo: 'windows'; nombre?: string } | { tipo: 'red'; host: string; puerto?: number };

export interface RespuestaHw {
  ok: boolean;
  error?: string;
  version?: string;
  impresoras?: { nombre: string; predeterminada: boolean }[];
}

const manda = (que: string, ...args: unknown[]) => pideSeguro<RespuestaHw>(`hw/${que}`, ...args);

export const CAJON_POR_DEFECTO: CajonConfig = { activo: false, conexion: 'windows', impresora: '', pin: 0, al_cobrar_efectivo: true };

export const cajonDe = (cfg: Configuracion): CajonConfig => ({ ...CAJON_POR_DEFECTO, ...(cfg.cajon || {}) });

/** A qué impresora va el pulso: la del cajón, si no la del recibo, si no la predeterminada. */
export const destinoCajon = (cfg: Configuracion): DestinoHw => {
  const c = cajonDe(cfg);
  if (c.conexion === 'red') return { tipo: 'red', host: c.host || '', puerto: c.puerto || 9100 };
  return { tipo: 'windows', nombre: c.impresora || cfg.impresora || undefined };
};

export const impresorasHw = () => manda('impresoras');
export const abrirCajonCon = (cfg: Configuracion) => manda('cajon', { destino: destinoCajon(cfg), pin: cajonDe(cfg).pin || 0 });
export const hojaDePruebaHw = (cfg: Configuracion, abrirCajon: boolean) =>
  manda('prueba', {
      destino: destinoCajon(cfg),
      ancho: cfg.papel_mm === 58 ? 58 : 80,
      pie: 'Impresión directa (ESC/POS)',
      abrirCajon,
      pin: cajonDe(cfg).pin || 0,
    });
