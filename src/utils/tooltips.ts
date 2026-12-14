/**
 * Etiquetas al pasar el mouse con el diseño de la app, en lugar del recuadro
 * amarillo/gris de Windows. Funciona con cualquier elemento que tenga
 * `title="..."`: mientras el mouse está encima, el texto se pasa a
 * `data-nuno-tip` (así Windows no muestra el suyo) y se dibuja uno propio.
 */

const ESPERA_MS = 350;
let instalado = false;

export function enableNunoTooltips() {
  if (instalado || typeof document === 'undefined') return;
  instalado = true;

  const burbuja = document.createElement('div');
  burbuja.className = 'nuno-tooltip';
  burbuja.setAttribute('role', 'tooltip');
  burbuja.hidden = true;

  let actual: HTMLElement | null = null;
  let temporizador: number | undefined;

  const restaurar = (el: HTMLElement) => {
    const texto = el.getAttribute('data-nuno-tip');
    if (texto !== null) {
      el.setAttribute('title', texto);
      el.removeAttribute('data-nuno-tip');
    }
  };

  const ocultar = () => {
    window.clearTimeout(temporizador);
    burbuja.hidden = true;
    burbuja.classList.remove('visible');
    if (actual) restaurar(actual);
    actual = null;
  };

  const ubicar = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const b = burbuja.getBoundingClientRect();
    const margen = 8;
    let left = r.left + r.width / 2 - b.width / 2;
    left = Math.max(margen, Math.min(left, window.innerWidth - b.width - margen));
    let top = r.bottom + 8;
    if (top + b.height > window.innerHeight - margen) top = r.top - b.height - 8;
    burbuja.style.left = `${Math.round(left)}px`;
    burbuja.style.top = `${Math.round(Math.max(margen, top))}px`;
  };

  const mostrar = (el: HTMLElement, inmediato: boolean) => {
    const texto = el.getAttribute('title');
    if (!texto || !texto.trim()) return;
    if (actual && actual !== el) ocultar();
    actual = el;
    // Quitar el title evita el recuadro de Windows; el nombre accesible se conserva
    if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', texto);
    el.setAttribute('data-nuno-tip', texto);
    el.removeAttribute('title');
    window.clearTimeout(temporizador);
    temporizador = window.setTimeout(
      () => {
        if (actual !== el || !el.isConnected) return;
        if (!burbuja.isConnected) document.body.appendChild(burbuja);
        burbuja.textContent = texto;
        burbuja.hidden = false;
        ubicar(el);
        requestAnimationFrame(() => burbuja.classList.add('visible'));
      },
      inmediato ? 0 : ESPERA_MS
    );
  };

  document.addEventListener(
    'mouseover',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('[title], [data-nuno-tip]') as HTMLElement | null;
      if (!el) return;
      if (el === actual) return;
      if (!el.hasAttribute('title')) restaurar(el);
      mostrar(el, false);
    },
    true
  );

  document.addEventListener(
    'mouseout',
    (e) => {
      if (!actual) return;
      const hacia = e.relatedTarget as Node | null;
      if (hacia && actual.contains(hacia)) return;
      ocultar();
    },
    true
  );

  document.addEventListener(
    'focusin',
    (e) => {
      const el = e.target as HTMLElement | null;
      if (el?.matches?.(':focus-visible') && el.hasAttribute('title')) mostrar(el, true);
    },
    true
  );
  document.addEventListener('focusout', ocultar, true);
  document.addEventListener('mousedown', ocultar, true);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && ocultar(), true);
  window.addEventListener('scroll', ocultar, true);
  window.addEventListener('blur', ocultar);
}
