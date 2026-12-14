const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { carpetaTemporal } = require('./ayuda.cjs');
const { crearClienteBanos, correoDe } = require('../../banos.cjs');

// Cifrado de mentiras para las pruebas (en Windows lo hace safeStorage)
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (t) => Buffer.from(`x:${t}`, 'utf8'),
  decryptString: (b) => b.toString('utf8').slice(2),
};

// Servidor falso de Supabase
const servidorFalso = ({ password = 'secreta', citas = [], fallarRed = false } = {}) => {
  const llamadas = [];
  const fetchFn = async (url, opciones) => {
    llamadas.push({ url, opciones });
    if (fallarRed) throw new Error('ECONNREFUSED');
    const cuerpo = JSON.parse(opciones.body || '{}');
    const responder = (status, datos) => ({ ok: status < 400, status, json: async () => datos });
    if (url.includes('/auth/v1/token')) {
      if (cuerpo.password !== password) return responder(400, { error_description: 'Invalid login credentials' });
      return responder(200, { access_token: 'tok-1', expires_in: 3600 });
    }
    if (url.includes('/rest/v1/rpc/get_appointments')) {
      if (opciones.headers.Authorization !== 'Bearer tok-1') return responder(401, { message: 'JWT' });
      return responder(200, citas);
    }
    return responder(404, {});
  };
  return { fetchFn, llamadas };
};

test('el usuario sin @ se convierte en el correo de Nuno-Baños', () => {
  assert.equal(correoDe('CajaPOS '), 'cajapos@nunopetshop.app');
  assert.equal(correoDe('alguien@otro.com'), 'alguien@otro.com');
});

test('guardar cuenta: prueba la contraseña y la guarda cifrada', async () => {
  const carpeta = carpetaTemporal();
  const { fetchFn } = servidorFalso();
  const c = crearClienteBanos({ carpetaDatos: carpeta, safeStorage, fetchFn });

  const malo = await c.guardarCuenta('cajapos', 'otra');
  assert.equal(malo.ok, false);
  assert.match(malo.error, /incorrectos/);
  assert.equal(c.estado().configurado, false);

  assert.deepEqual(await c.guardarCuenta('cajapos', 'secreta'), { ok: true });
  assert.deepEqual(c.estado(), { configurado: true, usuario: 'cajapos' });
  const enDisco = fs.readFileSync(path.join(carpeta, 'banos-cuenta.json'), 'utf8');
  assert.ok(!enDisco.includes('secreta'), 'la contraseña no debe quedar en texto plano');
});

test('pide las citas del día con la sesión', async () => {
  const carpeta = carpetaTemporal();
  const citas = [{ id: '1', status: 'done', price: 40000 }];
  const { fetchFn, llamadas } = servidorFalso({ citas });
  const c = crearClienteBanos({ carpetaDatos: carpeta, safeStorage, fetchFn });
  await c.guardarCuenta('cajapos', 'secreta');
  const r = await c.citas('2026-12-14T05:00:00.000Z', '2026-12-15T05:00:00.000Z');
  assert.deepEqual(r, { ok: true, citas });
  const rpc = llamadas.find((l) => l.url.includes('get_appointments'));
  assert.deepEqual(JSON.parse(rpc.opciones.body), { p_from: '2026-12-14T05:00:00.000Z', p_to: '2026-12-15T05:00:00.000Z' });
  assert.equal(rpc.opciones.method, 'POST');
});

test('sin cuenta o sin internet devuelve un mensaje claro', async () => {
  const sinCuenta = crearClienteBanos({ carpetaDatos: carpetaTemporal(), safeStorage, fetchFn: servidorFalso().fetchFn });
  const r1 = await sinCuenta.citas('a', 'b');
  assert.equal(r1.ok, false);
  assert.match(r1.error, /Administración/);

  const carpeta = carpetaTemporal();
  const ok = crearClienteBanos({ carpetaDatos: carpeta, safeStorage, fetchFn: servidorFalso().fetchFn });
  await ok.guardarCuenta('cajapos', 'secreta');
  const sinRed = crearClienteBanos({ carpetaDatos: carpeta, safeStorage, fetchFn: servidorFalso({ fallarRed: true }).fetchFn });
  const r2 = await sinRed.citas('a', 'b');
  assert.equal(r2.ok, false);
  assert.match(r2.error, /internet/);
});

test('olvidar la cuenta borra el archivo', async () => {
  const carpeta = carpetaTemporal();
  const c = crearClienteBanos({ carpetaDatos: carpeta, safeStorage, fetchFn: servidorFalso().fetchFn });
  await c.guardarCuenta('cajapos', 'secreta');
  c.olvidarCuenta();
  assert.equal(c.estado().configurado, false);
});
