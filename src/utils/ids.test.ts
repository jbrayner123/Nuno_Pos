import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevoId } from './ids.ts';

test('nuevoId genera 10.000 IDs distintos en un bucle síncrono', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 10000; i++) ids.add(nuevoId('aud'));
  assert.equal(ids.size, 10000);
});

test('nuevoId empieza por el prefijo', () => {
  assert.match(nuevoId('fia'), /^fia-\d+-[a-z0-9]{4}$/);
});
