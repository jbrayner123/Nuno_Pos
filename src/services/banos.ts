// Puente con la conexión de solo lectura a Nuno-Baños (electron/banos.cjs).
import type { CitaNunoBanos } from '../utils/cuadre';

interface ApiBanos {
  estado: () => Promise<{ configurado: boolean; usuario: string | null }>;
  guardarCuenta: (usuario: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  olvidarCuenta: () => Promise<{ ok: boolean }>;
  citas: (desde: string, hasta: string) => Promise<{ ok: boolean; citas?: CitaNunoBanos[]; error?: string }>;
}

const api = (): ApiBanos | null => {
  const e = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  return e && e.banos ? (e.banos as ApiBanos) : null;
};

const SIN_APP: { ok: boolean; error: string; citas?: CitaNunoBanos[]; cancelado?: boolean; ruta?: string } = {
  ok: false,
  error: 'Solo funciona dentro de la app de escritorio.',
};

export const estadoBanos = async () => {
  const a = api();
  return a ? a.estado() : { configurado: false, usuario: null };
};

export const guardarCuentaBanos = async (usuario: string, password: string) => {
  const a = api();
  return a ? a.guardarCuenta(usuario, password) : SIN_APP;
};

export const olvidarCuentaBanos = async () => {
  const a = api();
  return a ? a.olvidarCuenta() : SIN_APP;
};

export const citasBanos = async (desde: string, hasta: string) => {
  const a = api();
  return a ? a.citas(desde, hasta) : SIN_APP;
};

// Excel
export const exportarExcelCuadres = async (libro: unknown): Promise<{ ok: boolean; error?: string; cancelado?: boolean; ruta?: string }> => {
  const e = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  if (!e || !e.excel) return SIN_APP;
  return e.excel.exportarCuadres(libro);
};
