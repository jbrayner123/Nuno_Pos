// Lector de código de barras (pistola) y flechas para cambiar de ticket.
// La pistola "escribe" muy rápido y termina con Enter; eso se reconoce aunque
// no haya ningún campo seleccionado.
import { useEffect, useRef } from 'react';

export const usarLector = (op: {
  pausado: boolean; // hay una ventana abierta encima de la Caja
  onCodigo: (codigo: string) => void;
  onAnterior: () => void;
  onSiguiente: () => void;
}) => {
  const ultimo = useRef(op);
  ultimo.current = op;

  useEffect(() => {
    let buffer = '';
    let ultimaTecla = 0;
    let espera: ReturnType<typeof setTimeout> | null = null;

    const tecla = (e: KeyboardEvent) => {
      const o = ultimo.current;
      if (o.pausado) return;
      const el = document.activeElement as HTMLElement | null;
      const escribiendo = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

      // Alt + flechas (siempre) o flechas solas (si no se está escribiendo): cambiar de ticket
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (e.altKey || !escribiendo)) {
        e.preventDefault();
        (e.key === 'ArrowLeft' ? o.onAnterior : o.onSiguiente)();
        return;
      }
      // El buscador ya maneja su propio Enter
      if (escribiendo && el?.getAttribute('data-scanner-ignore') === 'true') return;
      if (escribiendo && el?.id === 'pos-buscar') return;
      if (escribiendo) return;

      const ahora = Date.now();
      if (ahora - ultimaTecla > 250) buffer = '';
      ultimaTecla = ahora;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (espera) clearTimeout(espera);
        const codigo = buffer.trim();
        buffer = '';
        if (codigo.length >= 3) {
          e.preventDefault();
          o.onCodigo(codigo);
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        buffer += e.key;
        // Por si la pistola no manda Enter
        if (espera) clearTimeout(espera);
        espera = setTimeout(() => {
          const codigo = buffer.trim();
          if (codigo.length >= 4) {
            buffer = '';
            ultimo.current.onCodigo(codigo);
          }
        }, 110);
      }
    };
    window.addEventListener('keydown', tecla);
    return () => {
      window.removeEventListener('keydown', tecla);
      if (espera) clearTimeout(espera);
    };
  }, []);
};
