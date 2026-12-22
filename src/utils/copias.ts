// ¿Están saliendo bien las copias de seguridad automáticas?
import type { Configuracion } from '../types';

const DIAS_SIN_COPIA = 3;

export const problemaDeCopias = (c: Pick<Configuracion, 'copias_carpeta' | 'copias_error' | 'copias_ultima'>, hoy: Date): string | null => {
  if (!c.copias_carpeta) return 'No se están haciendo copias de seguridad: falta elegir la carpeta. Si este computador se daña, se pierde todo.';
  if (c.copias_error) return `La última copia de seguridad falló: ${c.copias_error}`;
  if (!c.copias_ultima) return null; // recién elegida: la primera sale sola
  const dias = Math.floor((hoy.getTime() - new Date(c.copias_ultima).getTime()) / 864e5);
  return dias >= DIAS_SIN_COPIA ? `Hace ${dias} días no se hace una copia de seguridad.` : null;
};
