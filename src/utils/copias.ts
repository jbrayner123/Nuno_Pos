// ¿Están saliendo bien las copias de seguridad automáticas?
import type { Configuracion } from '../types';
import { calcular } from '../nucleo.ts';

export const problemaDeCopias = (configuracion: Pick<Configuracion, 'copias_carpeta' | 'copias_error' | 'copias_ultima' | 'drive_correo' | 'drive_desde' | 'drive_ultima' | 'drive_error'>, hoy: Date): string | null =>
  calcular('problemaCopias', { configuracion, hoy });

/** Lo que pasó con la copia al cerrar la caja. */
export interface CopiaAlCerrar {
  ok: boolean;
  ruta?: string;
  error?: string;
  /** No se pudo en la carpeta elegida (la USB, casi siempre): quedó en este computador. */
  falla?: string;
  drive?: boolean;
}

export const mensajeDeCopia = (r: CopiaAlCerrar): { titulo: string; texto: string; peligro?: boolean } => {
  const nube = r.drive ? ' También va para Google Drive.' : '';
  if (!r.ok) return { titulo: 'No se pudo hacer la copia', texto: `La caja quedó cerrada, pero la copia de seguridad falló: ${r.error || 'no se sabe por qué'}${nube}`, peligro: true };
  if (!r.ruta) return { titulo: 'Copia de seguridad', texto: 'Se hizo una copia de seguridad automática y está subiendo a Google Drive.' };
  const carpeta = r.ruta.replace(/[\\/][^\\/]*$/, '');
  if (r.falla) return { titulo: 'Copia hecha, pero no en la USB', texto: `No se encontró la carpeta de siempre (¿está puesta la USB?). La copia de seguridad quedó en este computador: ${carpeta}${nube && `.${nube}`}`, peligro: true };
  return { titulo: 'Copia de seguridad lista', texto: `Se hizo una copia de seguridad automática. Quedó en: ${carpeta}${nube && `.${nube}`}` };
};
