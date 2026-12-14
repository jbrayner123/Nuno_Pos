// Puente con el lector del celular (electron/lector/lector.cjs).
import { useEffect, useState } from 'react';

export type ModoLector = 'internet' | 'wifi' | 'usb';
export type OrigenLectura = 'wifi' | 'usb' | 'internet';

export interface Lectura {
  codigo: string;
  formato: string;
  origen: OrigenLectura;
  hora?: number;
}

export interface EstadoLector {
  encendido: boolean;
  servidor: 'apagado' | 'encendiendo' | 'listo' | 'ocupado' | 'error';
  error: string;
  puerto: number;
  ips: string[];
  ip: string;
  relay: 'apagado' | 'conectando' | 'conectado' | 'sin-conexion';
  celulares: Record<OrigenLectura, number>;
  ultimos: Lectura[];
  adb: string;
  usb: string;
  secretoDelExe: boolean;
}

interface ApiLector {
  estado: () => Promise<EstadoLector>;
  encendido: (si: boolean) => Promise<EstadoLector>;
  qr: (modo: ModoLector, ip?: string) => Promise<{ texto: string; imagen: string }>;
  nuevaVinculacion: () => Promise<EstadoLector>;
  usb: () => Promise<{ ok: boolean; mensaje: string; sinAdb?: boolean }>;
  buscarAdb: () => Promise<EstadoLector>;
  reintentar: () => Promise<EstadoLector>;
  onCodigo: (cb: (l: Lectura) => void) => () => void;
  onEstado: (cb: (e: EstadoLector) => void) => () => void;
}

export const apiLector = (): ApiLector | null => {
  const e = typeof window !== 'undefined' ? (window as { electronAPI?: { lector?: ApiLector } }).electronAPI : undefined;
  return e?.lector ?? null;
};

export const celularesConectados = (e: EstadoLector | null) => (e ? e.celulares.wifi + e.celulares.usb + e.celulares.internet : 0);

/** Estado del lector, al día (se actualiza solo cuando algo cambia). */
export const usarEstadoLector = () => {
  const [estado, setEstado] = useState<EstadoLector | null>(null);
  useEffect(() => {
    const a = apiLector();
    if (!a) return;
    let vivo = true;
    void a.estado().then((e) => vivo && setEstado(e));
    const quitar = a.onEstado((e) => setEstado(e));
    return () => {
      vivo = false;
      quitar();
    };
  }, []);
  return [estado, setEstado] as const;
};

/**
 * Evento que recibe cada código del celular. La pantalla que lo use (la Caja) llama
 * preventDefault(); si nadie lo usa, se escribe en el campo que tenga el cursor o se avisa.
 */
export const EVENTO_CODIGO_CELULAR = 'nuno:codigo-celular';

export const repartirCodigo = (lectura: Lectura): boolean =>
  !window.dispatchEvent(new CustomEvent<Lectura>(EVENTO_CODIGO_CELULAR, { detail: lectura, cancelable: true }));

/** Escribe el texto donde está el cursor (como si se tecleara). Devuelve false si no hay dónde. */
export const escribirEnCampo = (texto: string): boolean => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const esCampo =
    (el.tagName === 'INPUT' && /^(text|search|tel|number|)$/i.test((el as HTMLInputElement).type)) || el.tagName === 'TEXTAREA' || el.isContentEditable;
  if (!esCampo || (el as HTMLInputElement).readOnly || (el as HTMLInputElement).disabled) return false;
  return document.execCommand('insertText', false, texto);
};
