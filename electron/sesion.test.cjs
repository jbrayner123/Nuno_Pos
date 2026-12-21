const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sesionVigente, crearSesion } = require('./sesion.cjs');

const base = Date.parse('2026-12-21T20:00:00.000Z');
const min = (m) => base + m * 60000;

test('dentro de los 20 minutos sigue la sesión; después no', () => {
  const dato = { empleadoId: 'emp-katherin', cerradaEn: new Date(base).toISOString() };
  assert.equal(sesionVigente(dato, min(5)), 'emp-katherin');
  assert.equal(sesionVigente(dato, min(20)), 'emp-katherin');
  assert.equal(sesionVigente(dato, min(21)), null);
});

test('sin hora de cierre (se apagó el PC) o sin persona no hay sesión', () => {
  assert.equal(sesionVigente({ empleadoId: 'emp-katherin' }, min(1)), null);
  assert.equal(sesionVigente({ empleadoId: null, cerradaEn: new Date(base).toISOString() }, min(1)), null);
  assert.equal(sesionVigente(null, min(1)), null);
});

test('guardar, cerrar y recuperar una sola vez', () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'sesion-'));
  const s = crearSesion(carpeta);
  s.guardar('emp-milena');
  s.alCerrar(base);
  const otra = crearSesion(carpeta);
  assert.equal(otra.recuperar(min(10)), 'emp-milena');
  assert.equal(otra.recuperar(min(10)), null); // ya se usó
  s.guardar('emp-milena');
  s.guardar(null); // salió con "Salir"
  s.alCerrar(base);
  assert.equal(crearSesion(carpeta).recuperar(min(1)), null);
  fs.rmSync(carpeta, { recursive: true, force: true });
});
