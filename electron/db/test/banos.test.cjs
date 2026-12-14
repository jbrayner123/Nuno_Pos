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
const servidorFalso = ({ password = 'secreta', citas = [], fallarRed = false, admins = [] } = {}) => {
  const llamadas = [];
  const fetchFn = async (url, opciones) => {
    llamadas.push({ url, opciones });
    if (fallarRed) throw new Error('ECONNREFUSED');
    const cuerpo = JSON.parse(opciones.body || '{}');
    const responder = (status, datos) => ({ ok: status < 400, status, json: async () => datos });
    if (url.includes('/auth/v1/token')) {
      if (cuerpo.password !== password) return responder(400, { error_description: 'Invalid login credentials' });
      const esAdmin = admins.includes(cuerpo.email.split('@')[0]);
      return responder(200, { access_token: esAdmin ? 'tok-admin' : 'tok-1', expires_in: 3600 });
    }
    if (url.includes('/rest/v1/rpc/is_admin')) return responder(200, opciones.headers.Authorization === 'Bearer tok-admin');
    if (url.includes('/rest/v1/rpc/get_appointments')) {
      if (!['Bearer tok-1', 'Bearer tok-admin'].includes(opciones.headers.Authorization)) return responder(401, { message: 'JWT' });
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

  assert.deepEqual(await c.guardarCuenta('cajapos', 'secreta'), { ok: true, cual: 'caja' });
  assert.equal(c.estado().configurado, true);
  assert.equal(c.estado().usuario, 'cajapos');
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

// Servidor falso con funciones de escritura
const servidorCitas = ({ responderRpc }) => {
  const llamadas = [];
  let tokenVigente = 'tok-1';
  const fetchFn = async (url, opciones) => {
    llamadas.push({ url, opciones });
    const cuerpo = typeof opciones.body === 'string' ? JSON.parse(opciones.body || '{}') : {};
    const responder = (status, datos) => ({ ok: status < 400, status, json: async () => datos });
    if (url.includes('/auth/v1/token')) return responder(200, { access_token: tokenVigente, expires_in: 3600 });
    if (opciones.headers.Authorization !== `Bearer ${tokenVigente}`) return responder(401, { message: 'JWT expired' });
    if (url.includes('/storage/v1/object/pets/')) return responder(200, { Key: 'pets/x.jpg' });
    if (url.includes('/rest/v1/service_types')) return responder(200, [{ id: 'a', name: 'Baño' }, { id: 'b', name: 'Corte' }]);
    const nombre = url.split('/rpc/')[1];
    if (nombre === 'is_admin') {
      llamadas.pop(); // revisión de la cuenta al entrar: no cuenta como llamada
      return responder(200, false);
    }
    return responderRpc(nombre, cuerpo, responder);
  };
  return { fetchFn, llamadas, vencerSesion: () => (tokenVigente = 'tok-2') };
};

const conectado = async (servidor) => {
  const c = crearClienteBanos({ carpetaDatos: carpetaTemporal(), safeStorage, fetchFn: servidor.fetchFn });
  await c.guardarCuenta('cajapos', 'secreta');
  return c;
};

test('crear cita: llama create_appointment y devuelve el id', async () => {
  const s = servidorCitas({ responderRpc: (n, _c, r) => (n === 'create_appointment' ? r(200, 'cita-9') : r(404, {})) });
  const c = await conectado(s);
  const res = await c.rpc('create_appointment', { p_pet_id: 'p1', p_price: 40000 });
  assert.deepEqual(res, { ok: true, datos: 'cita-9' });
});

test('solo se permiten las funciones de la lista', async () => {
  const s = servidorCitas({ responderRpc: (_n, _c, r) => r(200, null) });
  const c = await conectado(s);
  const res = await c.rpc('admin_delete_user', { p_user_id: 'x' });
  assert.equal(res.ok, false);
  assert.ok(!s.llamadas.some((l) => l.url.includes('admin_delete_user')));
});

test('cruce de horario: se avisa con la mascota y la hora', async () => {
  const s = servidorCitas({
    responderRpc: (_n, _c, r) => r(400, { code: 'P0001', message: 'cruce:Luna|1765551600|1765555200' }),
  });
  const c = await conectado(s);
  const res = await c.rpc('create_appointment', {});
  assert.equal(res.ok, false);
  assert.equal(res.cruce.mascota, 'Luna');
  assert.equal(res.cruce.inicio, new Date(1765551600 * 1000).toISOString());
});

test('los mensajes propios de Nuno-Baños se muestran tal cual', async () => {
  const s = servidorCitas({
    responderRpc: (_n, _c, r) => r(400, { code: 'P0001', message: 'Max está en baño. Pásala a "Listo" antes.' }),
  });
  const c = await conectado(s);
  const res = await c.rpc('set_appointment_status', { p_id: '1', p_status: 'in_bath' });
  assert.equal(res.error, 'Max está en baño. Pásala a "Listo" antes.');
});

test('un error al crear NO se repite (para no duplicar citas); la sesión vencida sí', async () => {
  let intentos = 0;
  const s = servidorCitas({
    responderRpc: (_n, _c, r) => {
      intentos += 1;
      return r(500, { message: 'falla' });
    },
  });
  const c = await conectado(s);
  await c.rpc('create_appointment', {});
  assert.equal(intentos, 1);

  intentos = 0;
  const s2 = servidorCitas({ responderRpc: (_n, _c, r) => (intentos++, r(200, 'ok')) });
  const c2 = await conectado(s2);
  s2.vencerSesion();
  const res = await c2.rpc('create_appointment', {});
  assert.deepEqual(res, { ok: true, datos: 'ok' });
  assert.equal(intentos, 1);
});

test('trae la lista de servicios de Nuno-Baños', async () => {
  const s = servidorCitas({ responderRpc: (_n, _c, r) => r(404, {}) });
  const c = await conectado(s);
  assert.deepEqual(await c.servicios(), { ok: true, servicios: ['Baño', 'Corte'] });
});

test('la cuenta de la caja no puede ser de administradora', async () => {
  const { fetchFn } = servidorFalso({ admins: ['milena'] });
  const c = crearClienteBanos({ carpetaDatos: carpetaTemporal(), safeStorage, fetchFn });
  const res = await c.guardarCuenta('milena', 'secreta', 'caja');
  assert.equal(res.ok, false);
  assert.match(res.error, /administradora/);
  assert.equal(c.estado().caja, null);
});

test('administradoras usan su cuenta de administradora; cajeros la de la caja', async () => {
  const { fetchFn, llamadas } = servidorFalso({ admins: ['milena'], citas: [{ id: '1', status: 'done' }] });
  const c = crearClienteBanos({ carpetaDatos: carpetaTemporal(), safeStorage, fetchFn });
  assert.deepEqual(await c.guardarCuenta('milena', 'secreta', 'admin'), { ok: true, cual: 'admin' });
  assert.deepEqual(await c.guardarCuenta('cajapos', 'secreta', 'caja'), { ok: true, cual: 'caja' });
  const tokenDeLaUltima = () => llamadas.filter((l) => l.url.includes('get_appointments')).pop().opciones.headers.Authorization;

  c.usarPerfil('admin');
  assert.equal(c.estado().usuario, 'milena');
  assert.equal((await c.citas('a', 'b')).ok, true);
  assert.equal(tokenDeLaUltima(), 'Bearer tok-admin');

  c.usarPerfil('cajero');
  assert.equal(c.estado().usuario, 'cajapos');
  assert.equal((await c.citas('a', 'b')).ok, true);
  assert.equal(tokenDeLaUltima(), 'Bearer tok-1');
});

test('una cuenta de administradora guardada antes en la caja no sirve para cajeros', async () => {
  const carpeta = carpetaTemporal();
  const { fetchFn } = servidorFalso({ admins: ['milena'] });
  // Así quedaba guardada en versiones anteriores
  fs.writeFileSync(
    path.join(carpeta, 'banos-cuenta.json'),
    JSON.stringify({ usuario: 'milena', clave: { cifrada: true, valor: Buffer.from('x:secreta').toString('base64') } })
  );
  const c = crearClienteBanos({ carpetaDatos: carpeta, safeStorage, fetchFn });
  c.usarPerfil('cajero');
  const res = await c.citas('a', 'b');
  assert.equal(res.ok, false);
  assert.match(res.error, /cajeros solo pueden usar una cuenta normal/);
  c.usarPerfil('admin');
  assert.equal((await c.citas('a', 'b')).ok, true, 'una administradora sí puede seguir usándola');
});

test('al conectar sin decir cuál, la cuenta se ubica sola (Milena como administradora)', async () => {
  const { fetchFn } = servidorFalso({ admins: ['milena'] });
  const c = crearClienteBanos({ carpetaDatos: carpetaTemporal(), safeStorage, fetchFn });
  assert.deepEqual(await c.guardarCuenta('milena', 'secreta'), { ok: true, cual: 'admin' });
  assert.deepEqual(await c.guardarCuenta('cajapos', 'secreta'), { ok: true, cual: 'caja' });
  const e = c.estado();
  assert.equal(e.admin, 'milena');
  assert.equal(e.caja, 'cajapos');
});

test('foto de mascota: sube a pets/<id>.jpg y la guarda en la mascota', async () => {
  const s = servidorCitas({ responderRpc: (n, c, r) => (n === 'set_pet_photo' ? r(200, null) : r(404, {})) });
  const c = await conectado(s);
  const foto = new Uint8Array(2000).fill(7);
  const res = await c.subirFotoMascota('a1b2c3d4-0000-1111-2222-333344445555', foto);
  assert.equal(res.ok, true, res.error);
  const subida = s.llamadas.find((l) => l.url.includes('/storage/v1/object/pets/'));
  assert.ok(subida.url.endsWith('/storage/v1/object/pets/a1b2c3d4-0000-1111-2222-333344445555.jpg'));
  assert.equal(subida.opciones.headers['Content-Type'], 'image/jpeg');
  assert.equal(subida.opciones.headers['x-upsert'], 'true');
  const guardada = s.llamadas.find((l) => l.url.includes('/rpc/set_pet_photo'));
  assert.equal(JSON.parse(guardada.opciones.body).p_url, res.url);
  assert.match(res.url, /\/storage\/v1\/object\/public\/pets\/a1b2c3d4-0000-1111-2222-333344445555\.jpg\?v=\d+$/);
});

test('foto de mascota: rechaza ids raros y fotos vacías o muy pesadas', async () => {
  const s = servidorCitas({ responderRpc: (_n, _c, r) => r(200, null) });
  const c = await conectado(s);
  assert.equal((await c.subirFotoMascota('../otro', new Uint8Array(2000))).ok, false);
  assert.equal((await c.subirFotoMascota('a1b2c3d4-0000', new Uint8Array(10))).ok, false);
  assert.equal((await c.subirFotoMascota('a1b2c3d4-0000', new Uint8Array(6 * 1024 * 1024))).ok, false);
  assert.equal(s.llamadas.filter((l) => l.url.includes('/storage/')).length, 0);
});

test('archivos de la web: enlace temporal, sin rutas raras', async () => {
  const s = servidorCitas({ responderRpc: (_n, _c, r) => r(404, {}) });
  const fetchBase = s.fetchFn;
  s.fetchFn = async (url, op) =>
    url.includes('/storage/v1/object/sign/web_uploads/')
      ? { ok: true, status: 200, json: async () => ({ signedURL: '/object/sign/web_uploads/req1/foto.jpg?token=abc' }) }
      : fetchBase(url, op);
  const c = await conectado(s);
  const ok = await c.enlaceWeb('req1/foto.jpg');
  assert.equal(ok.ok, true);
  assert.match(ok.url, /\/storage\/v1\/object\/sign\/web_uploads\/req1\/foto\.jpg\?token=abc$/);
  assert.equal((await c.enlaceWeb('../secreto/x.jpg')).ok, false);
  assert.equal((await c.enlaceWeb('sinCarpeta')).ok, false);
});

test('razas de Nuno-Baños', async () => {
  const s = servidorCitas({ responderRpc: (_n, _c, r) => r(404, {}) });
  const fetchBase = s.fetchFn;
  s.fetchFn = async (url, op) =>
    url.includes('/rest/v1/breeds')
      ? { ok: true, status: 200, json: async () => [{ id: 'b1', name: 'Shih tzu', minutes: 120 }] }
      : fetchBase(url, op);
  const c = await conectado(s);
  assert.deepEqual(await c.razas(), { ok: true, razas: [{ id: 'b1', nombre: 'Shih tzu', minutos: 120 }] });
});
