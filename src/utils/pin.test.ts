import test from 'node:test';
import assert from 'node:assert/strict';
import { esPinValido, pinCorrecto, pinesFijados } from './pin.ts';

test('un PIN válido son exactamente 4 dígitos', () => {
  assert.equal(esPinValido('0112'), true);
  assert.equal(esPinValido('111'), false);
  assert.equal(esPinValido('11122'), false);
  assert.equal(esPinValido('12a4'), false);
  assert.equal(esPinValido(''), false);
});

test('sin PIN guardado nadie entra', () => {
  assert.equal(pinCorrecto(undefined, ''), false);
  assert.equal(pinCorrecto('', ''), false);
});

test('el PIN debe coincidir exactamente', () => {
  assert.equal(pinCorrecto('0112', '0112'), true);
  assert.equal(pinCorrecto('0112', '112'), false);
  assert.equal(pinCorrecto('coco0112', 'coco0112'), false);
});

test('pinesFijados da 0112 a Milena y 1112 a Katherin', () => {
  const emps = [
    { id: 'emp-milena', username: 'mileadmin', password: 'coco0112' },
    { id: 'emp-katherin', username: 'katheadmin', password: 'marty1112' },
    { id: 'emp-otro', username: 'otro', password: 'x' },
  ];
  const r = pinesFijados(emps);
  assert.deepEqual(r.map((e) => [e.id, e.password]), [['emp-milena', '0112'], ['emp-katherin', '1112']]);
});
