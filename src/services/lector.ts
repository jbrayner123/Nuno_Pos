// Puente con el lector del celular (rust/nucleo/src/lector).
import { useEffect, useState } from 'react';
import { alEvento, pide } from '../puente';

export type ModoLector = 'internet' | 'iphone' | 'wifi' | 'usb';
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
  paginaWeb?: string;
  /** Celulares con llave propia (entraron una vez con usuario y PIN). */
  dispositivos?: { id: string; equipo: string; nombre: string; creado: number; visto: number }[];
  /** Cuándo intentó mandar algo un celular sin llave (app vieja). */
  sinLlave?: number;
}

/** Lo que se le puede pedir al lector. */
export const lector = {
  encendido: (si: boolean) => pide<EstadoLector>('lector/encendido', si),
  qr: (modo: ModoLector, ip?: string) => pide<{ texto: string; imagen: string }>('lector/qr', modo, ip),
  nuevaVinculacion: () => pide<EstadoLector>('lector/nuevaVinculacion'),
  paginaWeb: (url: string) => pide<{ ok: boolean; mensaje: string; estado: EstadoLector }>('lector/paginaWeb', url),
  quitarDispositivo: (id: string) => pide<EstadoLector>('lector/quitarDispositivo', id),
  usb: () => pide<{ ok: boolean; mensaje: string; sinAdb?: boolean }>('lector/usb'),
  buscarAdb: () => pide<EstadoLector>('lector/buscarAdb'),
  reintentar: () => pide<EstadoLector>('lector/reintentar'),
};

export const celularesConectados = (e: EstadoLector | null) => (e ? e.celulares.wifi + e.celulares.usb + e.celulares.internet : 0);

/** Estado del lector, al día (se actualiza solo cuando algo cambia). */
export const usarEstadoLector = () => {
  const [estado, setEstado] = useState<EstadoLector | null>(null);
  useEffect(() => {
    let vivo = true;
    void pide<EstadoLector>('lector/estado').then((e) => vivo && setEstado(e));
    const quitar = alEvento<EstadoLector>('lector:estado', setEstado);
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
