import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resorteBurbuja, propsBurbuja } from './burbuja.ts';

test('el resorte es el mismo de Nuno-Baños (520/15/1)', () => {
  assert.deepEqual(resorteBurbuja, { type: 'spring', stiffness: 520, damping: 15, mass: 1 });
});

test('un botón se encoge a 0,9 y una tarjeta a 0,97', () => {
  assert.deepEqual(propsBurbuja('boton', false).whileTap, { scale: 0.9 });
  assert.deepEqual(propsBurbuja('tarjeta', false).whileTap, { scale: 0.97 });
});

test('con reducir movimiento no hay rebote', () => {
  assert.deepEqual(propsBurbuja('boton', true), {});
});
