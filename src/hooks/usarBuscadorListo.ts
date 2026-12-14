// El buscador de la pantalla queda listo para escanear o escribir sin hacer clic:
//   - Al abrir la pantalla, el cursor queda en el buscador.
//   - Si el cursor no está en ninguna casilla y se teclea (o se escanea con la
//     pistola, que "teclea"), las letras van directo al buscador.
//   - Los códigos que llegan del celular también caen en el buscador.
import { useEffect, useRef, type RefObject } from 'react';
import { hayVentanaEncima, teclaParaBuscador } from '../components/caja/partes/atajos';
import { EVENTO_CODIGO_CELULAR, type Lectura } from '../services/lector';

const visible = (el: HTMLInputElement) => el.isConnected && el.offsetParent !== null && !el.disabled;

interface Opciones {
  /** Si se pasa, los códigos del celular se entregan aquí (si no, se escriben en el buscador). */
  onCodigo?: (codigo: string) => void;
  /** Mientras sea false no hace nada (p. ej. hay una ventana propia abierta). */
  activo?: boolean;
}

export const usarBuscadorListo = (ref: RefObject<HTMLInputElement | null>, { onCodigo, activo = true }: Opciones = {}) => {
  const ultimo = useRef(onCodigo);
  ultimo.current = onCodigo;

  // Al abrir: cursor en el buscador (si nadie más tiene el cursor)
  useEffect(() => {
    if (!activo) return;
    const t = setTimeout(() => {
      const el = ref.current;
      const enfocado = document.activeElement;
      if (el && visible(el) && !hayVentanaEncima() && (!enfocado || enfocado === document.body)) {
        el.focus();
        el.select(); // lo que se escanee después reemplaza la búsqueda anterior
      }
    }, 60);
    return () => clearTimeout(t);
  }, [activo, ref]);

  // Teclas sueltas y lecturas de pistola → al buscador
  useEffect(() => {
    if (!activo) return;
    const alTeclear = (e: KeyboardEvent) => {
      const el = ref.current;
      if (!el || e.defaultPrevented || !visible(el) || hayVentanaEncima()) return;
      if (!teclaParaBuscador(e, document.activeElement)) return;
      // Se mueve el cursor antes de que la letra se escriba: la letra cae en el buscador
      // y reemplaza la búsqueda anterior (así un código escaneado no se pega al viejo)
      el.focus();
      el.select();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [activo, ref]);

  // Códigos del celular
  useEffect(() => {
    if (!activo) return;
    const alLeer = (e: Event) => {
      const el = ref.current;
      if (!el || !visible(el) || hayVentanaEncima()) return;
      el.focus();
      if (ultimo.current) {
        e.preventDefault(); // esta pantalla lo usa
        ultimo.current((e as CustomEvent<Lectura>).detail.codigo);
      }
      // Si no, el repartidor lo escribe donde está el cursor: en el buscador
    };
    window.addEventListener(EVENTO_CODIGO_CELULAR, alLeer);
    return () => window.removeEventListener(EVENTO_CODIGO_CELULAR, alLeer);
  }, [activo, ref]);
};
