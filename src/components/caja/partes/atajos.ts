// Atajos de teclado de la Caja (las mismas teclas del programa de antes, más algunas nuevas).
import { useEffect, useRef } from 'react';

export interface Atajo {
  teclas: string;
  que: string;
}

export const ATAJOS_VENDER: Atajo[] = [
  { teclas: 'Enter', que: 'Agregar el producto escrito o escaneado' },
  { teclas: 'F10', que: 'Buscar un producto' },
  { teclas: 'Ctrl + P', que: 'Producto común' },
  { teclas: 'Supr', que: 'Borrar el último producto del ticket' },
  { teclas: '+ / −', que: 'Subir o bajar la cantidad del último producto' },
  { teclas: 'F2', que: 'Elegir el cliente del ticket' },
  { teclas: 'F12', que: 'Cobrar' },
];

export const ATAJOS_TICKETS: Atajo[] = [
  { teclas: 'F5', que: 'Pasar al siguiente ticket' },
  { teclas: 'F6', que: 'Dejar este en espera y abrir otro' },
  { teclas: '← / →', que: 'Ticket anterior o siguiente' },
  { teclas: 'F1', que: 'Ver esta lista de atajos' },
  { teclas: 'F3', que: 'Ir al Inventario' },
  { teclas: 'F4', que: 'Ir a la Agenda' },
  { teclas: 'Esc', que: 'Cerrar la ventana de encima' },
];

export const ATAJOS_COBRAR: Atajo[] = [
  { teclas: 'F1', que: 'Efectivo' },
  { teclas: 'F2', que: 'Transferencia' },
  { teclas: 'F3', que: 'Datáfono' },
  { teclas: 'F4', que: 'Mixto' },
  { teclas: 'F5', que: 'Fiado' },
  { teclas: 'F12', que: 'Confirmar el cobro' },
];

/** Evento para abrir la lista de clientes del ticket (F2). */
export const EVENTO_ELEGIR_CLIENTE = 'nuno:atajo-cliente';

export const escribiendoEn = (el: Element | null) =>
  !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable);

/** ¿Esta tecla debe ir al buscador? (solo letras/números/símbolos sueltos, sin Ctrl/Alt) */
export const teclaParaBuscador = (
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>,
  enfocado: Element | null,
): boolean => {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key.length !== 1) return false; // F1, Enter, flechas, etc.
  if (escribiendoEn(enfocado)) return false; // ya está escribiendo en otra casilla
  // La barra espaciadora sobre un botón lo presiona: no se roba
  if (e.key === ' ' && enfocado && enfocado.tagName !== 'BODY') return false;
  return true;
};

/** ¿Hay alguna ventana o aviso abierto encima de la pantalla? */
export const hayVentanaEncima = () =>
  !!document.querySelector('[data-ventana-nuno], .nuno-dialogo, .nuno-flotante') ||
  Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0')).some((el) => /bg-\[#1c1c1e\]\//.test(el.className));

export type AccionCaja = 'ayuda' | 'buscar' | 'comun' | 'borrarUltimo' | 'mas' | 'menos' | 'cliente' | 'cobrar' | 'siguiente' | 'nuevo';

/** Qué hace una tecla en la Caja. `escribiendo`: el cursor está en una casilla. */
export const accionDeTecla = (e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>, escribiendo: boolean): AccionCaja | null => {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && !e.altKey && e.key.toLowerCase() === 'p') return 'comun';
  if (ctrl || e.altKey) return null;
  switch (e.key) {
    case 'F1':
      return 'ayuda';
    case 'F2':
      return 'cliente';
    case 'F5':
      return 'siguiente';
    case 'F6':
      return 'nuevo';
    case 'F10':
      return 'buscar';
    case 'F12':
      return 'cobrar';
  }
  if (escribiendo) return null;
  if (e.key === 'Delete') return 'borrarUltimo';
  if (e.key === '+') return 'mas';
  if (e.key === '-') return 'menos';
  return null;
};

/** Escucha las teclas de la Caja mientras no haya una ventana encima. */
export const usarAtajosCaja = (op: { pausado: boolean; hacer: (a: AccionCaja) => void }) => {
  const ultimo = useRef(op);
  ultimo.current = op;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const o = ultimo.current;
      if (o.pausado || hayVentanaEncima()) return;
      const accion = accionDeTecla(e, escribiendoEn(document.activeElement));
      if (!accion) return;
      e.preventDefault();
      o.hacer(accion);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
};
