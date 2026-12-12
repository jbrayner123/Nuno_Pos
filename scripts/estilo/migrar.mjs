import { readFileSync, writeFileSync } from 'node:fs';
import { TABLA, VERDE, VERDE_OSCURO } from './tabla.mjs';

const ANCHOS = /^border-(2|\[3px\]|\[2\.5px\]|\[4px\])$/;
const OSCURO = /^border-\[#(0e1c2e)\]$/i;

/** Quita el borde grueso oscuro dentro de cada cadena de clases. */
function limpiar(cuerpo) {
  const t = cuerpo.split(' ');
  if (!t.some((x) => ANCHOS.test(x)) || !t.some((x) => OSCURO.test(x))) return cuerpo;
  return t.filter((x) => !ANCHOS.test(x) && !OSCURO.test(x)).join(' ');
}

function quitarBordes(texto) {
  if (!/["'`]/.test(texto)) return limpiar(texto);
  return texto.replace(/(["'`])([^"'`\n]*)\1/g, (_, q, cuerpo) => q + limpiar(cuerpo) + q);
}

/** Aplica la tabla de equivalencias a un texto con clases de Tailwind. */
export function migrarClases(texto) {
  let s = quitarBordes(texto);
  s = s.replace(/([\w:-]*?)-\[#([0-9a-fA-F]{6})\]/g, (todo, prefijo, hex) => {
    const h = hex.toLowerCase();
    const utilidad = prefijo.split(':').pop();
    if (h === VERDE) return `${prefijo}-${utilidad === 'bg' ? 'carbon' : 'teal'}`;
    if (VERDE_OSCURO.includes(h)) return `${prefijo}-carbon${utilidad === 'bg' ? '/85' : ''}`;
    if (h === '0e1c2e' && utilidad === 'border') return todo; // se decide abajo
    return TABLA[h] ? `${prefijo}-${TABLA[h][0]}` : todo;
  });
  // borde oscuro suelto: con opacidad queda carbon/NN, sin opacidad pasa a nube (sin líneas duras)
  s = s.replace(/border-\[#0e1c2e\](\/\d+)?/gi, (_, op) => (op ? `border-carbon${op}` : 'border-nube'));
  s = s.replace(/(^|\s)neo-shadow-(xl|lg|2xl)\b/g, '$1shadow-flota');
  s = s.replace(/ ?\bneo-shadow(-(xs|sm|md))?\b ?/g, (m) => (m.startsWith(' ') && m.endsWith(' ') ? ' ' : ''));
  // colores sueltos en estilos de JS
  s = s.replace(/(['"])#([0-9a-fA-F]{6})\1/g, (todo, q, hex) => {
    const h = hex.toLowerCase();
    if (h === VERDE) return `${q}#489898${q}`;
    if (VERDE_OSCURO.includes(h)) return `${q}#1C1C1E${q}`;
    return TABLA[h] ? `${q}${TABLA[h][1]}${q}` : todo;
  });
  return s;
}

if (process.argv[1]?.endsWith('migrar.mjs')) {
  for (const f of process.argv.slice(2)) {
    const antes = readFileSync(f, 'utf8');
    const despues = migrarClases(antes);
    if (despues !== antes) writeFileSync(f, despues);
    console.log(f, despues === antes ? 'sin cambios' : 'migrado');
  }
}
