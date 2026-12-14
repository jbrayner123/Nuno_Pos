import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface FlotanteProps {
  /** Elemento junto al que se abre (el botón que lo despliega). */
  ancla: React.RefObject<HTMLElement | null>;
  abierto: boolean;
  onCerrar: () => void;
  /** Ancho en píxeles, o 'ancla' para usar el mismo ancho del campo. */
  ancho: number | 'ancla';
  /** Alinear con el borde izquierdo (por defecto) o derecho del ancla. */
  alinear?: 'izquierda' | 'derecha';
  etiqueta?: string;
  /** Relleno interno (clase de Tailwind). */
  relleno?: string;
  /** Rol accesible del panel. */
  rol?: string;
  children: React.ReactNode;
}

const MARGEN = 8;

/**
 * Panel flotante propio (calendario, horas, sugerencias). Se dibuja encima de
 * todo, así ninguna ventana lo recorta, y se abre hacia arriba si abajo no cabe.
 */
export const Flotante: React.FC<FlotanteProps> = ({
  ancla,
  abierto,
  onCerrar,
  ancho,
  alinear = 'izquierda',
  etiqueta,
  relleno = 'p-3',
  rol = 'dialog',
  children,
}) => {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; w: number } | null>(null);

  const ubicar = useCallback(() => {
    const a = ancla.current;
    const p = panel.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const alto = p.offsetHeight;
    const w = Math.min(ancho === 'ancla' ? r.width : ancho, window.innerWidth - MARGEN * 2);
    let left = alinear === 'derecha' ? r.right - w : r.left;
    left = Math.max(MARGEN, Math.min(left, window.innerWidth - w - MARGEN));
    const cabeAbajo = r.bottom + 6 + alto <= window.innerHeight - MARGEN;
    const cabeArriba = r.top - 6 - alto >= MARGEN;
    let top = cabeAbajo || !cabeArriba ? r.bottom + 6 : r.top - 6 - alto;
    top = Math.max(MARGEN, Math.min(top, window.innerHeight - alto - MARGEN));
    setPos({ top, left, w });
  }, [ancla, ancho, alinear]);

  useLayoutEffect(() => {
    if (!abierto) {
      setPos(null);
      return;
    }
    ubicar();
  }, [abierto, ubicar, children]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || ancla.current?.contains(t)) return;
      onCerrar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Cierra solo el panel, no la ventana que lo contiene
        e.stopPropagation();
        onCerrar();
      }
    };
    document.addEventListener('mousedown', fuera);
    window.addEventListener('keydown', tecla, true);
    window.addEventListener('resize', ubicar);
    window.addEventListener('scroll', ubicar, true);
    return () => {
      document.removeEventListener('mousedown', fuera);
      window.removeEventListener('keydown', tecla, true);
      window.removeEventListener('resize', ubicar);
      window.removeEventListener('scroll', ubicar, true);
    };
  }, [abierto, onCerrar, ubicar, ancla]);

  if (!abierto) return null;
  return createPortal(
    <div
      ref={panel}
      role={rol}
      aria-label={etiqueta}
      className={`nuno-flotante fixed z-[1000] bg-white rounded-2xl border border-[#eef0f5] ${relleno} select-none`}
      style={{
        boxShadow: '0 18px 40px -12px rgba(14, 28, 46, 0.28)',
        width: pos?.w ?? (ancho === 'ancla' ? undefined : ancho),
        top: pos?.top ?? 0,
        left: pos?.left ?? 0,
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body
  );
};
