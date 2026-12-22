// ¿Están saliendo bien las copias de seguridad automáticas?
import type { Configuracion } from '../types';
import { calcular } from '../nucleo.ts';

export const problemaDeCopias = (configuracion: Pick<Configuracion, 'copias_carpeta' | 'copias_error' | 'copias_ultima'>, hoy: Date): string | null =>
  calcular('problemaCopias', { configuracion, hoy });
