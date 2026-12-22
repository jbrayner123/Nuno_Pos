// Copias de seguridad (las hace el programa, en Rust).
import { pideSeguro } from '../puente';
import type { ResultadoDB } from '../types';

export interface ResultadoCopia extends ResultadoDB {
  ruta?: string;
  bytes?: number;
  borradas?: string[];
  quedan?: number;
}

export const exportarRespaldo = () => pideSeguro<ResultadoDB & { ruta?: string }>('db/exportarRespaldo');
export const importarRespaldo = () => pideSeguro<ResultadoDB & { recargar?: boolean }>('db/importarRespaldo');
export const elegirCarpetaCopias = () => pideSeguro<ResultadoDB & { ruta?: string }>('db/elegirCarpetaCopias');
/** Hace una copia en la carpeta elegida, deja solo las "guardar" más nuevas y anota cómo salió. */
export const copiaAutomatica = (carpeta: string, guardar = 5) => pideSeguro<ResultadoCopia>('db/copiaAutomatica', carpeta, guardar);
