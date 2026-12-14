import test from 'node:test';
import assert from 'node:assert/strict';
import { festivosDelAnio, festivo, diaCerrado, domingoDePascua } from './festivos.ts';

test('Pascua bien calculada', () => {
  assert.equal(domingoDePascua(2026).toDateString(), new Date(2026, 3, 5).toDateString());
  assert.equal(domingoDePascua(2027).toDateString(), new Date(2027, 2, 28).toDateString());
});

test('festivos de Colombia 2026 (calendario oficial)', () => {
  assert.deepEqual(
    [...festivosDelAnio(2026).keys()].sort(),
    [
      '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01',
      '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07',
      '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25',
    ]
  );
  assert.equal(festivo('2026-12-08'), 'Inmaculada Concepción');
  assert.equal(festivo('2026-12-09'), null);
});

test('domingos y festivos cerrados, días normales abiertos', () => {
  assert.equal(diaCerrado('2026-12-13'), true); // domingo
  assert.equal(diaCerrado('2026-12-08'), true); // festivo martes
  assert.equal(diaCerrado('2026-12-14'), false); // lunes normal
});
