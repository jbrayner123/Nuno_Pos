import test from 'node:test';
import assert from 'node:assert/strict';
import { mensajeOmitidas } from './legado.ts';

test('sin claves omitidas no hay aviso', () => {
  assert.equal(mensajeOmitidas([]), null);
  assert.equal(mensajeOmitidas(undefined), null);
});

test('el aviso nombra lo que no se pudo pasar en palabras sencillas', () => {
  const m = mensajeOmitidas(['nuno_citas_prod', 'nuno_movimientos_fiado_prod']);
  assert.ok(m);
  assert.match(m!, /citas/);
  assert.match(m!, /fiados/);
  assert.match(m!, /respaldo-migracion/);
});
