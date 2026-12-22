import test from 'node:test';
import assert from 'node:assert/strict';
import { problemaDeCopias } from './copias.ts';

test('avisa si no hay carpeta, si falló o si hace días no se copia', () => {
  const hoy = new Date('2026-12-22T15:00:00Z');
  assert.match(problemaDeCopias({}, hoy)!, /falta elegir la carpeta/);
  assert.match(problemaDeCopias({ copias_carpeta: 'D:', copias_error: 'disco lleno' }, hoy)!, /disco lleno/);
  assert.match(problemaDeCopias({ copias_carpeta: 'D:', copias_ultima: '2026-12-18T15:00:00Z' }, hoy)!, /Hace 4 días/);
  assert.equal(problemaDeCopias({ copias_carpeta: 'D:', copias_ultima: '2026-12-21T15:00:00Z' }, hoy), null);
  assert.equal(problemaDeCopias({ copias_carpeta: 'D:' }, hoy), null);
  assert.equal(problemaDeCopias({ drive_correo: 'a@b.co', drive_ultima: '2026-12-21T15:00:00Z' }, hoy), null);
  assert.match(problemaDeCopias({ drive_correo: 'a@b.co', drive_desde: '2026-12-18T15:00:00Z' }, hoy)!, /Hace 4 días no sube/);
  assert.match(problemaDeCopias({ drive_correo: 'a@b.co', drive_error: 'está lleno' }, hoy)!, /Google Drive: está lleno/);
  assert.match(problemaDeCopias({ drive_correo: '', drive_error: 'viejo' }, hoy)!, /conectar Google Drive/);
});
