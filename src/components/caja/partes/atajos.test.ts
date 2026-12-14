import test from 'node:test';
import assert from 'node:assert';
import { accionDeTecla } from './atajos.ts';

const t = (key: string, extra: Partial<{ ctrlKey: boolean; altKey: boolean; metaKey: boolean }> = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, ...extra });

test('teclas de función de la Caja', () => {
  assert.strictEqual(accionDeTecla(t('F1'), false), 'ayuda');
  assert.strictEqual(accionDeTecla(t('F2'), false), 'cliente');
  assert.strictEqual(accionDeTecla(t('F5'), false), 'siguiente');
  assert.strictEqual(accionDeTecla(t('F6'), false), 'nuevo');
  assert.strictEqual(accionDeTecla(t('F10'), false), 'buscar');
  assert.strictEqual(accionDeTecla(t('F12'), true), 'cobrar'); // también con el cursor en el buscador
  assert.strictEqual(accionDeTecla(t('p', { ctrlKey: true }), true), 'comun');
  assert.strictEqual(accionDeTecla(t('P', { ctrlKey: true }), false), 'comun');
});

test('Supr, + y − no estorban mientras se escribe', () => {
  assert.strictEqual(accionDeTecla(t('Delete'), false), 'borrarUltimo');
  assert.strictEqual(accionDeTecla(t('+'), false), 'mas');
  assert.strictEqual(accionDeTecla(t('-'), false), 'menos');
  assert.strictEqual(accionDeTecla(t('Delete'), true), null);
  assert.strictEqual(accionDeTecla(t('+'), true), null);
  assert.strictEqual(accionDeTecla(t('-'), true), null);
});

test('letras y combinaciones raras no hacen nada', () => {
  assert.strictEqual(accionDeTecla(t('a'), false), null);
  assert.strictEqual(accionDeTecla(t('F1', { altKey: true }), false), null);
  assert.strictEqual(accionDeTecla(t('F3'), false), null); // F3/F4 son de toda la app
});
