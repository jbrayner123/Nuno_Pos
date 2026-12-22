// Copias en Google Drive (las sube el programa, en Rust). La contraseña de Google nunca pasa por aquí.
import { pideSeguro } from '../puente';

type Hecho<T = object> = { ok: boolean; error?: string } & Partial<T>;

export interface EstadoDrive {
  ok: boolean;
  configurado?: boolean; // ya se pegaron el ID y la clave de Google
  correo?: string | null; // la cuenta conectada
  esperando?: string | null; // la página donde se da el permiso
  aviso?: { ok: boolean; texto: string } | null;
  avance?: { va: number; total: number } | null;
  pendiente?: boolean; // hay una copia esperando para subir
}
export interface CopiaDrive {
  id: string;
  nombre: string;
  bytes: number | null;
  fecha: string;
  aqui: boolean; // la subió este computador
  equipo: string | null;
}

export const estadoDrive = () => pideSeguro<EstadoDrive>('drive/estado');
export const guardarAccesoDrive = (id: string, clave: string) => pideSeguro<Hecho>('drive/guardarAcceso', id, clave);
export const conectarDrive = () => pideSeguro<Hecho>('drive/conectar');
export const cancelarDrive = () => pideSeguro<Hecho>('drive/cancelar');
export const desconectarDrive = () => pideSeguro<Hecho>('drive/desconectar');
export const copiarADrive = () => pideSeguro<Hecho<{ bytes: number; quedan: number; espera: boolean }>>('drive/copiar');
export const copiasEnDrive = () => pideSeguro<Hecho<{ copias: CopiaDrive[] }>>('drive/lista');
export const recuperarDeDrive = (id: string) => pideSeguro<Hecho<{ recargar: boolean }>>('drive/recuperar', id);
