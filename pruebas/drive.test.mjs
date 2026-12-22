// Copias en Google Drive con un Google de mentira: permiso, subida por partes, cortes, viejas y recuperar.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { abrir, carpetaTemp, esperar, servidor } from './programa.mjs';

const ID = '123-abc.apps.googleusercontent.com';
const CLAVE = 'GOCSPX-clave-secreta';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

const google = async () => {
  const g = { archivos: new Map(), cortar: 0, falla: null, refresco: 'refresco-1', refrescos: 0, dañar: false, borradas: [], puts: [] };
  let n = 0;
  const subidas = new Map();
  const ver = (id, f) => ({ id, name: f.name, size: f.b && String(f.b.length), createdTime: f.t, sha256Checksum: f.b && sha(f.b), appProperties: f.appProperties });
  const s = await servidor(async (url, cuerpo, q) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/token') {
      const p = new URLSearchParams(cuerpo.toString());
      if (p.get('client_id') !== ID || p.get('client_secret') !== CLAVE) return [401, { error: 'invalid_client' }];
      if (p.get('grant_type') === 'authorization_code') {
        assert.equal(p.get('code'), 'codigo/1');
        assert.equal(crypto.createHash('sha256').update(p.get('code_verifier')).digest('base64url'), g.reto);
        assert.equal(p.get('redirect_uri'), g.vuelta);
        return [200, { access_token: `t${g.refrescos}`, expires_in: 3600, refresh_token: g.refresco, scope: g.permiso ?? 'https://www.googleapis.com/auth/drive.file' }];
      }
      if (p.get('refresh_token') !== g.refresco) return [400, { error: 'invalid_grant' }];
      return [200, { access_token: `t${++g.refrescos}`, expires_in: 3600 }];
    }
    if (q.headers.authorization !== `Bearer t${g.refrescos}`) return [401, { error: { code: 401 } }];
    if (g.falla) return g.falla;
    if (u.pathname.endsWith('/about')) return [200, { user: { emailAddress: 'tienda@gmail.com' } }];
    if (u.pathname === '/upload/drive/v3/files' && q.method === 'POST') {
      subidas.set(String(++n), { datos: JSON.parse(cuerpo), b: Buffer.alloc(0), total: Number(q.headers['x-upload-content-length']) });
      return [200, {}, undefined, { location: `${s.url}/upload/drive/v3/files?upload_id=${n}` }];
    }
    if (q.method === 'PUT') {
      const x = subidas.get(u.searchParams.get('upload_id'));
      const r = q.headers['content-range'];
      g.puts.push(r);
      if (!r.startsWith('bytes */')) {
        const desde = Number(r.match(/bytes (\d+)-/)[1]);
        assert.equal(desde, x.b.length, 'sigue justo donde iba');
        // Se corta: solo llegó la mitad de esa parte
        if (g.cortar > 0) { g.cortar--; x.b = Buffer.concat([x.b, cuerpo.subarray(0, 256 * 1024)]); q.socket.destroy(); return [500, {}]; }
        x.b = Buffer.concat([x.b, cuerpo]);
      }
      if (x.b.length < x.total) return [308, {}, undefined, x.b.length ? { range: `bytes=0-${x.b.length - 1}` } : {}];
      const id = `archivo-${n}`;
      const f = { ...x.datos, mimeType: 'application/zip', t: new Date().toISOString(), b: x.b };
      g.archivos.set(id, f);
      return [200, g.dañar ? { ...ver(id, f), sha256Checksum: '00' } : ver(id, f)];
    }
    const id = u.pathname.split('/files/')[1];
    if (q.method === 'POST') { const f = { ...JSON.parse(cuerpo) }; g.archivos.set(`carpeta-${++n}`, f); return [200, { id: `carpeta-${n}` }]; }
    if (q.method === 'DELETE') { g.borradas.push(g.archivos.get(id).name); g.archivos.delete(id); return [204, Buffer.alloc(0)]; }
    if (id) { const f = g.archivos.get(id); return f ? [200, u.searchParams.get('alt') === 'media' ? f.b : ver(id, f)] : [404, {}]; }
    const tipo = u.searchParams.get('q').match(/mimeType='([^']+)'/)[1];
    return [200, { files: [...g.archivos].filter(([, f]) => f.mimeType === tipo).map(([i, f]) => ver(i, f)) }];
  });
  g.url = s.url;
  g.copias = () => [...g.archivos.values()].filter((f) => f.b);
  return g;
};
const conJefa = async (g, o = {}) => { const p = await abrir({ ...o, env: { NUNO_GOOGLE_URL: g.url } }); await p.entrar('katheadmin', '1112'); return p; };
/** Hace de navegador: devuelve la dirección que NUNO abrió */
const permiso = async (g, p) => {
  const antes = p.hizo.length;
  assert.equal((await p.pide('drive/conectar')).ok, true);
  const linea = await esperar(() => p.hizo.slice(antes).find((x) => x.startsWith('abrirEnlace ')));
  const u = new URL(JSON.parse(linea.slice(12))[0]);
  g.reto = u.searchParams.get('code_challenge');
  g.vuelta = u.searchParams.get('redirect_uri');
  return u;
};
const conectar = async (g, p) => {
  assert.deepEqual(await p.pide('drive/guardarAcceso', ` ${ID} `, CLAVE), { ok: true });
  const u = await permiso(g, p);
  const r = await (await fetch(`${g.vuelta}/?state=${u.searchParams.get('state')}&code=codigo%2F1`)).text();
  assert.match(r, /¡Listo!.*tienda@gmail\.com/s);
};
const conf = async (p) => (await p.todo()).configuracion;

test('Drive: dar permiso, primera copia sola, clave cifrada y solo administradoras', async () => {
  const g = await google();
  const p = await conJefa(g);
  assert.match((await p.pide('drive/conectar')).error, /guía/);
  assert.match((await p.pide('drive/guardarAcceso', 'hola', CLAVE)).error, /apps\.googleusercontent/);
  assert.match((await p.pide('drive/guardarAcceso', ID, ID)).error, /secreto/);
  await p.pide('drive/guardarAcceso', ID, CLAVE);
  const u = await permiso(g, p);
  assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file');
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.match(g.vuelta, /^http:\/\/127\.0\.0\.1:\d+$/);
  // Una página cualquiera no puede colar su propio permiso
  assert.equal((await fetch(`${g.vuelta}/?state=otro&code=codigo%2F1`)).status, 404);
  assert.equal((await p.pide('drive/estado')).correo, null);
  await fetch(`${g.vuelta}/?state=${u.searchParams.get('state')}&error=access_denied`);
  assert.match((await esperar(async () => (await p.pide('drive/estado')).aviso)).texto, /Permitir/);

  await conectar(g, p);
  await esperar(() => g.copias().length === 1);
  await esperar(async () => (await conf(p)).drive_ultima);
  const e = await p.pide('drive/estado');
  assert.deepEqual([e.correo, e.pendiente, e.esperando, e.aviso.ok], ['tienda@gmail.com', false, null, true]);
  assert.equal((await conf(p)).drive_correo, 'tienda@gmail.com');
  assert.deepEqual(g.copias()[0].parents, ['carpeta-1']);
  const guardado = fs.readFileSync(path.join(p.datos, 'drive-cuenta.json'), 'utf8');
  assert.ok(!guardado.includes(CLAVE) && !guardado.includes(g.refresco) && !guardado.includes(Buffer.from(g.refresco).toString('base64')));
  assert.ok(!JSON.stringify([await p.todo(), e]).includes(CLAVE));

  await p.pide('salir');
  await assert.rejects(p.pide('drive/lista'), /administradora/);
  await assert.rejects(p.pide('drive/desconectar'), /administradora/);
  await p.entrar('katheadmin', '1112');
  assert.equal((await p.pide('drive/desconectar')).ok, true);
  assert.equal((await conf(p)).drive_correo, '');
  assert.equal((await p.pide('drive/estado')).configurado, true);
  await p.cerrar();
});

test('Drive: si se corta sigue donde iba, borra solo sus viejas y se recupera en otro computador', async () => {
  const g = await google();
  const p = await conJefa(g);
  await p.hacer('updateConfiguracion', { data: { copias_guardar: 3 } });
  await conectar(g, p);
  await esperar(async () => (await conf(p)).drive_ultima);
  // Una foto grande para que vaya en varias partes
  fs.mkdirSync(path.join(p.datos, 'imagenes'), { recursive: true });
  const foto = crypto.randomBytes(9 * 1024 * 1024);
  fs.writeFileSync(path.join(p.datos, 'imagenes', 'grande.jpg'), foto);
  g.archivos.set('ajena-1', { name: 'nuno-copia-auto-2020-01-01_00-00-00.zip', mimeType: 'application/zip', b: Buffer.from('x'), appProperties: { equipo: 'otro', nombre: 'VIEJO' } });
  [g.cortar, g.puts] = [2, []];
  await p.hacer('addCliente', { data: { nombre_completo: 'Ana de Drive', telefono: '300' } });
  const antes = await p.todo();
  const r = await p.pide('drive/copiar');
  assert.equal(r.ok, true, r.error);
  assert.equal(g.puts.filter((x) => x.startsWith('bytes */')).length, 2);
  assert.ok(g.puts.length >= 6);
  // El permiso de una hora venció: saca otro solo
  g.refrescos++;
  for (let i = 0; i < 3; i++) { await new Promise((l) => setTimeout(l, 1000)); assert.equal((await p.pide('drive/copiar')).ok, true); }
  assert.equal(g.copias().filter((f) => f.appProperties.equipo !== 'otro').length, 3);
  assert.ok(g.archivos.has('ajena-1'), 'la de otro computador no se borra');
  const lista = await p.pide('drive/lista');
  assert.deepEqual(lista.copias.map((c) => c.aqui), [true, true, true, false]);
  await p.cerrar();

  // Otro computador, vacío, con la misma cuenta
  const o = await conJefa(g);
  await conectar(g, o);
  await esperar(async () => (await conf(o)).drive_ultima);
  const buena = (await o.pide('drive/lista')).copias.find((c) => !c.aqui && c.nombre > 'nuno-copia-auto-2021');
  assert.equal((await o.pide('drive/recuperar', '../x')).ok, false);
  const v = await o.pide('drive/recuperar', buena.id);
  assert.deepEqual([v.ok, v.recargar], [true, true], v.error);
  assert.deepEqual((await o.todo()).clientes, antes.clientes);
  assert.deepEqual(fs.readFileSync(path.join(o.datos, 'imagenes', 'grande.jpg')), foto);
  assert.equal((await conf(o)).drive_correo, 'tienda@gmail.com');
  await o.cerrar();
});

test('Drive: sin internet la copia espera y sube al volver a abrir; los errores se dicen claro', async () => {
  const g = await google();
  const carpeta = carpetaTemp();
  let p = await conJefa(g, { carpeta });
  await conectar(g, p);
  await esperar(async () => (await conf(p)).drive_ultima);
  g.falla = [503, {}];
  // Al cerrar la caja se hace la copia sola, también con carpeta
  const usb = carpetaTemp();
  await p.hacer('updateConfiguracion', { data: { copias_carpeta: usb } });
  await p.hacer('abrirTurno', { monto: 1000 });
  await p.hacer('cerrarTurno', { quedo: 1000, sacado: 0, notas: '' });
  await esperar(async () => (await p.pide('drive/estado')).pendiente);
  assert.equal(fs.readdirSync(usb).length, 1);
  assert.equal((await conf(p)).drive_error, '');
  await p.cerrar();
  const cuantas = g.copias().length;
  g.falla = null;
  p = await conJefa(g, { carpeta });
  assert.equal((await p.pide('drive/estado')).pendiente, true);
  await esperar(() => g.copias().length === cuantas + 1, 30000);
  await esperar(async () => !(await p.pide('drive/estado')).pendiente);

  g.falla = [403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }];
  assert.match((await p.pide('drive/copiar')).error, /lleno/);
  assert.match((await conf(p)).drive_error, /lleno/);
  g.falla = [403, { error: { errors: [{ reason: 'accessNotConfigured' }] } }];
  assert.match((await p.pide('drive/copiar')).error, /Drive API/);
  g.falla = null;
  g.dañar = true;
  const n = g.copias().length;
  assert.match((await p.pide('drive/copiar')).error, /completa/);
  assert.equal(g.copias().length, n);
  g.dañar = false;
  assert.equal((await p.pide('drive/copiar')).ok, true);
  assert.equal((await conf(p)).drive_error, '');
  // Quitaron el permiso desde Google
  g.refresco = 'otro';
  g.refrescos++;
  assert.match((await p.pide('drive/copiar')).error, /permiso/);
  await conectar(g, p);
  await esperar(async () => (await conf(p)).drive_error === '');
  await p.cerrar();
});
