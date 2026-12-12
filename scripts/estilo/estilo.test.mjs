import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrarClases } from './migrar.mjs';
import { problemasDeEstilo } from './regla.mjs';

test('#006a61 de fondo pasa a carbon y de texto a teal', () => {
  assert.equal(migrarClases('bg-[#006a61] text-white'), 'bg-carbon text-white');
  assert.equal(migrarClases('text-[#006a61]'), 'text-teal');
  assert.equal(migrarClases('hover:text-[#006a61] hover:bg-[#006a61]/10'), 'hover:text-teal hover:bg-carbon/10');
});

test('se conserva la opacidad', () => {
  assert.equal(migrarClases('bg-[#86f2e4]/40'), 'bg-lima/40');
});

test('borde grueso oscuro desaparece', () => {
  assert.equal(migrarClases('border-[3px] border-[#0e1c2e] p-3'), 'p-3');
  assert.equal(migrarClases("className='border-2 border-[#0E1C2E] rounded-xl'"), "className='rounded-xl'");
});

test('sombras duras: las pequeñas se quitan y las grandes flotan', () => {
  assert.equal(migrarClases('neo-shadow-sm rounded-xl'), 'rounded-xl');
  assert.equal(migrarClases('neo-shadow-xl'), 'shadow-flota');
});

test('colores sueltos en estilos de JS también cambian', () => {
  assert.equal(migrarClases("color: '#006a61'"), "color: '#489898'");
});

test('la regla marca texto blanco sobre pastel', () => {
  assert.notDeepEqual(problemasDeEstilo('bg-lima text-white'), []);
  assert.deepEqual(problemasDeEstilo('bg-carbon text-white'), []);
});

test('la regla marca animaciones infinitas y restos del estilo anterior', () => {
  assert.notDeepEqual(problemasDeEstilo('transition={{ repeat: Infinity }}'), []);
  assert.notDeepEqual(problemasDeEstilo('text-[#0e1c2e]'), []);
  assert.notDeepEqual(problemasDeEstilo('neo-shadow'), []);
});
