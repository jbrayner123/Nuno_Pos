// Panel que se abre a la altura de la fila elegida de una lista (como si saliera de ella),
// para no tener que subir a buscarlo. En pantallas angostas queda debajo y se desplaza solo.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

const ANCHO_LG = 1024;

export const JuntoALaFila: React.FC<{
  /** La lista donde están las filas, cada una con data-fila="id". */
  lista: React.RefObject<HTMLElement | null>;
  /** El id de la fila elegida. */
  fila: string;
  children: React.ReactNode;
}> = ({ lista, fila, children }) => {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ arriba: number; flecha: number | null; colorFlecha: string } | null>(null);

  useLayoutEffect(() => {
    const medir = () => {
      const l = lista.current;
      const p = panel.current;
      if (!l || !p) return;
      const f = l.querySelector<HTMLElement>(`[data-fila="${CSS.escape(fila)}"]`);
      if (!f || window.innerWidth < ANCHO_LG) {
        setPos({ arriba: 0, flecha: null, colorFlecha: 'white' });
        return;
      }
      const filaArriba = f.getBoundingClientRect().top - l.getBoundingClientRect().top;
      const alto = p.offsetHeight;
      // Alineado con la fila, pero sin pasarse del final de la lista
      const arriba = Math.max(0, Math.min(filaArriba - 12, l.offsetHeight - alto));
      const flecha = filaArriba + f.offsetHeight / 2 - arriba;
      const cabeza = p.querySelector<HTMLElement>('[data-ficha-cabeza]')?.offsetHeight ?? 0;
      setPos({
        arriba,
        flecha: flecha > 22 && flecha < alto - 22 ? flecha : null,
        colorFlecha: flecha < cabeza ? 'color-mix(in srgb, #fadadd 35%, white)' : 'white',
      });
    };
    medir();
    const obs = new ResizeObserver(medir);
    if (panel.current) obs.observe(panel.current);
    if (lista.current) obs.observe(lista.current);
    window.addEventListener('resize', medir);
    return () => {
      obs.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, [lista, fila]);

  // En pantallas angostas el panel queda debajo de la lista: llevarlo a la vista
  useLayoutEffect(() => {
    if (window.innerWidth < ANCHO_LG) panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [fila]);

  // En pantallas anchas: si la ficha no cabe entera, se mueve la pantalla lo justo para verla toda
  // (si es más alta que la pantalla, se deja ver desde su comienzo, debajo de la cabecera)
  const yaMovida = useRef('');
  useEffect(() => {
    if (!pos || window.innerWidth < ANCHO_LG || yaMovida.current === fila) return;
    const t = setTimeout(() => {
      const p = panel.current;
      if (!p) return;
      yaMovida.current = fila;
      let caja: HTMLElement | null = p.parentElement;
      while (caja && !/(auto|scroll)/.test(getComputedStyle(caja).overflowY)) caja = caja.parentElement;
      if (!caja) return;
      const cabeza = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const visible = caja.getBoundingClientRect();
      const arriba = Math.max(visible.top, cabeza) + 12;
      const abajo = visible.bottom - 12;
      // offsetHeight: el alto real (la animación de abrir lo encoge un momento)
      // Donde va a quedar (el margen se anima, así que se mide contra el final)
      const top = p.getBoundingClientRect().top - parseFloat(getComputedStyle(p).marginTop || '0') + pos.arriba;
      const alto = p.offsetHeight;
      const espacio = abajo - arriba;
      if (top >= arriba && top + alto <= abajo) return; // ya se ve entera
      // Si cabe, queda centrada; si es más alta que la pantalla, se ve desde su comienzo
      const destino = alto >= espacio ? arriba : arriba + (espacio - alto) / 2;
      const mover = top - destino;
      if (Math.abs(mover) > 4) caja.scrollBy({ top: mover, behavior: 'smooth' });
    }, 120);
    return () => clearTimeout(t);
  }, [pos, fila]);

  return (
    <div
      ref={panel}
      data-junto=""
      className={`relative ${pos ? 'junto-fila' : 'invisible'}`}
      style={{ marginTop: pos?.arriba ?? 0 }}
    >
      {pos?.flecha != null && (
        <span
          aria-hidden
          className="hidden lg:block absolute -left-[7px] w-4 h-4 rotate-45 rounded-[3px] z-10 junto-fila"
          style={{ top: pos.flecha - 8, backgroundColor: pos.colorFlecha, boxShadow: '-1px 1px 2px rgba(14,28,46,0.06)' }}
        />
      )}
      <div key={fila} className="anim-extender">
        {children}
      </div>
    </div>
  );
};
