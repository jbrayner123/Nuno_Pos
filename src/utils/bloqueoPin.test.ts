import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registrarFallo, segundosQueFaltan, quedan, minutosDeBloqueo, type EstadoBloqueo } from './bloqueoPin.ts';

const inicio: EstadoBloqueo = { fallos: 0, bloqueos: 0, hasta: 0 };

test('4 errores avisan cuántos intentos quedan; el 5.º bloquea 1 minuto', () => {
  let e = inicio;
  for (let i = 0; i < 4; i++) e = registrarFallo(e, 0);
  assert.equal(quedan(e), 1);
  assert.equal(segundosQueFaltan(e, 0), 0);
  e = registrarFallo(e, 1000);
  assert.equal(segundosQueFaltan(e, 1000), 60);
  assert.equal(quedan(e), 5);
});

test('si siguen fallando, cada bloqueo dura el doble hasta 15 minutos', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(minutosDeBloqueo), [1, 2, 4, 8, 15, 15]);
  let e = inicio;
  for (let i = 0; i < 10; i++) e = registrarFallo(e, 0);
  assert.equal(e.bloqueos, 2);
  assert.equal(segundosQueFaltan(e, 0), 120);
});
