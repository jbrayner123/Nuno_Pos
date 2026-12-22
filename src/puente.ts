// Lo que la pantalla le pide al programa (Rust). Cada función es una dirección /api/…
// y los avisos que llegan solos (el celular leyó un código, algo cambió) entran por alEvento.
import { pedir } from './nucleo.ts';

type Oyente = (dato: never) => void;
const oyentes = new Map<string, Set<Oyente>>();

/** Escucha un aviso del programa. Devuelve cómo dejar de escuchar. */
export const alEvento = <T>(nombre: string, cb: (dato: T) => void): (() => void) => {
  const s = oyentes.get(nombre) ?? new Set<Oyente>();
  oyentes.set(nombre, s);
  s.add(cb as Oyente);
  return () => void s.delete(cb as Oyente);
};

if (typeof window !== 'undefined') {
  (window as unknown as { __nuno_evento: (nombre: string, dato: unknown) => void }).__nuno_evento = (nombre, dato) =>
    oyentes.get(nombre)?.forEach((cb) => cb(dato as never));
}

/** Pide algo con sus datos en orden: pide<Estado>('lector/qr', 'wifi', ip) */
export const pide = <T>(ruta: string, ...args: unknown[]): Promise<T> => pedir<T>(ruta, args);

/** Lo mismo, pero si algo falla lo dice en vez de romperse. */
export const pideSeguro = async <T extends { ok: boolean; error?: string }>(ruta: string, ...args: unknown[]): Promise<T> => {
  try {
    return await pide<T>(ruta, ...args);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) } as T;
  }
};
