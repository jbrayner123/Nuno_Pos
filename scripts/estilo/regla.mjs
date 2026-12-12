import { VIEJOS } from './tabla.mjs';

const PASTEL = /\bbg-(lima|rosa|mantequilla|lavanda|nube)\b/;

/** Motivos por los que un archivo aún tiene estilo antiguo (vacío = limpio). */
export function problemasDeEstilo(texto) {
  const p = [];
  const bajo = texto.toLowerCase();
  for (const h of VIEJOS) if (bajo.includes('#' + h)) p.push(`color antiguo #${h}`);
  if (/neo-shadow/.test(texto)) p.push('neo-shadow');
  if (/border-\[3px\]/.test(texto)) p.push('border-[3px]');
  if (/repeat:\s*Infinity/.test(texto)) p.push('animación infinita');
  for (const [, c] of texto.matchAll(/(["'`])([^"'`\n]*)\1/g))
    if (PASTEL.test(c) && /\btext-white\b/.test(c)) p.push(`texto blanco sobre pastel: ${c.slice(0, 60)}`);
  if (PASTEL.test(texto) && /\btext-white\b/.test(texto) && !/["'`]/.test(texto)) p.push('texto blanco sobre pastel');
  return p;
}
