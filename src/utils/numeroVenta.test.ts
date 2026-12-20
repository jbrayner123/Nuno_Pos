import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numeroVenta, prefijoDelDia } from './numeroVenta.ts';

const dia = new Date(2026, 11, 21, 9, 30);

test('la fecha va día-mes-año', () => {
  assert.equal(prefijoDelDia(dia), '211226');
  assert.equal(prefijoDelDia(new Date(2027, 0, 5)), '050127');
});

test('la primera venta del día es la 001', () => {
  assert.equal(numeroVenta(dia, []), '211226-001');
  // Las ventas viejas (V-0041) y las de otros días no cuentan
  assert.equal(numeroVenta(dia, [{ numero: 'V-0041' }, { numero: '201226-007' }]), '211226-001');
});

test('sigue el número más alto del día, aunque falte alguno', () => {
  const ventas = [{ numero: '211226-001' }, { numero: '211226-002' }, { numero: '211226-005' }];
  assert.equal(numeroVenta(dia, ventas), '211226-006');
});

test('al otro día vuelve a empezar', () => {
  const ventas = [{ numero: '211226-001' }, { numero: '211226-002' }];
  assert.equal(numeroVenta(new Date(2026, 11, 22, 8, 0), ventas), '221226-001');
});

test('pasa de 999 sin romperse', () => {
  assert.equal(numeroVenta(dia, [{ numero: '211226-999' }]), '211226-1000');
});
