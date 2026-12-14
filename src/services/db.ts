// Acceso a la base de datos local a través del puente de Electron (preload.cjs).
import type { Datos, Operacion, ResultadoDB, Empleado, Categoria, Configuracion } from '../types';

interface ApiDB {
  cargarTodo: () => Promise<Datos>;
  ejecutar: (ops: Operacion[]) => ResultadoDB;
  guardarImagen: (sub: 'productos' | 'avatares', dataUrl: string) => ResultadoDB & { url?: string };
  importarLegado: (crudo: Record<string, string>) => Promise<ResultadoDB & { conteos?: Record<string, number>; omitidas?: string[] }>;
  sembrar: (semilla: Semilla) => Promise<ResultadoDB>;
  exportarRespaldo: () => Promise<ResultadoDB & { ruta?: string }>;
  importarRespaldo: () => Promise<ResultadoDB & { recargar?: boolean }>;
  elegirCarpetaCopias: () => Promise<ResultadoDB & { ruta?: string }>;
  copiaAutomatica: (carpeta: string, guardar: number) => Promise<ResultadoCopia>;
}

export interface ResultadoCopia extends ResultadoDB {
  ruta?: string;
  bytes?: number;
  borradas?: string[];
  quedan?: number;
}

export interface Semilla {
  empleados: Empleado[];
  categorias: Categoria[];
  unidadesMedida: string[];
  configuracion: Configuracion;
}

const api = (): ApiDB | null => {
  const e = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  return e && e.db ? (e.db as ApiDB) : null;
};

const SIN_BASE: ResultadoDB = { ok: false, error: 'Sin base de datos' };

export const hayElectron = (): boolean => api() !== null;

export const cargarTodo = (): Promise<Datos> => {
  const a = api();
  if (!a) return Promise.reject(new Error(SIN_BASE.error));
  return a.cargarTodo();
};

// Guarda todas las operaciones en una sola transacción. Síncrono: al volver, ya está en disco.
export const guardar = (ops: Operacion[]): ResultadoDB => {
  const a = api();
  if (!a) return SIN_BASE;
  if (ops.length === 0) return { ok: true };
  const res = a.ejecutar(ops);
  if (!res.ok) console.error('Error guardando en la base de datos local:', res.error);
  return res;
};

// Convierte una foto base64 en archivo y devuelve su URL nuno-img://. Otros valores pasan sin cambio.
export const guardarImagen = (sub: 'productos' | 'avatares', dataUrl: string): string => {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;
  const a = api();
  if (!a) throw new Error(SIN_BASE.error);
  const res = a.guardarImagen(sub, dataUrl);
  if (!res.ok || !res.url) throw new Error(res.error || 'No se pudo guardar la imagen');
  return res.url;
};

export const migrarLegado = (
  crudo: Record<string, string>
): Promise<ResultadoDB & { conteos?: Record<string, number>; omitidas?: string[] }> => {
  const a = api();
  return a ? a.importarLegado(crudo) : Promise.resolve(SIN_BASE);
};

export const sembrar = (semilla: Semilla) => {
  const a = api();
  return a ? a.sembrar(semilla) : Promise.resolve(SIN_BASE);
};

export const exportarRespaldo = (): Promise<ResultadoDB & { ruta?: string }> => {
  const a = api();
  return a ? a.exportarRespaldo() : Promise.resolve(SIN_BASE);
};

export const importarRespaldo = (): Promise<ResultadoDB & { recargar?: boolean }> => {
  const a = api();
  return a ? a.importarRespaldo() : Promise.resolve(SIN_BASE);
};

export const elegirCarpetaCopias = (): Promise<ResultadoDB & { ruta?: string }> => {
  const a = api();
  return a ? a.elegirCarpetaCopias() : Promise.resolve(SIN_BASE);
};

/** Hace una copia en la carpeta elegida y deja solo las "guardar" más nuevas. */
export const copiaAutomatica = (carpeta: string, guardar = 5): Promise<ResultadoCopia> => {
  const a = api();
  return a ? a.copiaAutomatica(carpeta, guardar) : Promise.resolve(SIN_BASE);
};
