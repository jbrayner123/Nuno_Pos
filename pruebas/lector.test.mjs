// El celular que lee códigos: por Wi-Fi y por Internet (con un relay de mentira igual al de Cloudflare).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import test from 'node:test';
import { WebSocketServer } from 'ws';
import { abrir, celular, esperar, servidores } from './programa.mjs';

const MAX = 8 * 1024; // el relay bota sin avisar lo que pase de aquí
const relayFalso = async () => {
  const s = http.createServer();
  servidores.add(s);
  const w = new WebSocketServer({ server: s });
  const x = { pc: null, ruta: '', secreto: '', llegan: [], botados: 0 };
  w.on('connection', (c, q) => {
    Object.assign(x, { pc: c, ruta: q.url, secreto: q.headers['x-nuno-secret'] });
    c.on('message', (m) => {
      const t = m.toString();
      if (t === 'ping') return c.send('pong');
      if (t.length > MAX) return x.botados++;
      x.llegan.push(JSON.parse(t));
    });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  let n = 0;
  return Object.assign(x, {
    url: `http://127.0.0.1:${s.address().port}`,
    manda: (event, from, data) => x.pc.send(JSON.stringify({ event, from, data })),
    pide: async (from, data) => { const id = `r${++n}`; x.manda('msg', from, { ...data, id }); return (await esperar(() => x.llegan.find((e) => e.data?.id === id))).data; },
    cerrar: () => { w.clients.forEach((c) => c.terminate()); s.close(); },
  });
};
const PRODUCTO = { nombre: 'Dog Chow 2kg', codigo_barras: '7701', sku: 'DC-2', categoria_id: 'cat-1', unidad_medida: 'unidad', precio_venta: 32000, precio_compra: 25000, stock_actual: 5, stock_minimo: 1 };
/** El programa abierto, con una administradora adentro y, si se pide, la caja abierta */
const listo = async (o = {}) => {
  const p = await abrir(o);
  await p.entrar('katheadmin', '1112');
  if (o.caja) await p.hacer('abrirTurno', { monto: 160000 });
  await esperar(async () => (await p.pide('lector/estado')).servidor === 'listo');
  return p;
};
const ENTRA = { type: 'LOGIN', usuario: 'katheadmin', pin: '1112' };
const codigos = (p) => p.eventos.filter(([n]) => n === 'lector:codigo').map(([, d]) => d);

test('Wi-Fi: sirve la página del celular y solo eso; el código llega y se confirma con nombre y precio', async () => {
  const p = await listo();
  await p.hacer('addProducto', { data: PRODUCTO });
  const pedir = (ruta) => new Promise((ok) => https.get({ host: '127.0.0.1', port: p.puerto, path: ruta, rejectUnauthorized: false }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(await pedir('/'), 200);
  assert.equal(await pedir('/libs/html5-qrcode.min.js'), 200);
  assert.equal(await pedir('/../lector.cjs'), 404);
  assert.equal(await pedir('/%2e%2e/lector.cjs'), 404);
  const c = await celular(p);
  await c.pide(ENTRA);
  const a = await c.pide({ type: 'SCAN', code: '7701\n', format: 'EAN_13' });
  assert.equal(a.type, 'SCAN_ACK');
  assert.deepEqual([a.producto.nombre, a.producto.precio, a.producto.stock], ['Dog Chow 2kg', 32000, 5]);
  assert.deepEqual(codigos(p), [{ codigo: '7701', formato: 'EAN_13', origen: 'usb' }]); // 127.0.0.1 = cable
  assert.equal((await c.pide({ type: 'SCAN', code: '999' })).producto, null);
  assert.equal((await c.pide({ type: 'LOOKUP', code: 'dc-2' })).producto.nombre, 'Dog Chow 2kg');
  const e = await p.pide('lector/estado');
  assert.equal(e.ultimos.length, 2);
  assert.equal(e.celulares.usb, 1);
  c.cerrar();
  await p.cerrar();
});

test('si el puerto está ocupado lo dice', async () => {
  const otro = http.createServer().listen(20987, '0.0.0.0');
  const p = await abrir({ env: { NUNO_LECTOR_PUERTO: '20987' } });
  const e = await esperar(async () => { const e = await p.pide('lector/estado'); return e.servidor === 'ocupado' && e; });
  assert.match(e.error, /otro programa/);
  await p.cerrar();
  otro.close();
});

test('lista de precios: por partes, sin pasar de 8 KB, y no se repite si no cambió', async () => {
  const p = await listo();
  for (let i = 0; i < 450; i++) await p.hacer('addProducto', { data: { ...PRODUCTO, nombre: `Producto ${i}`, codigo_barras: `77${i}`, sku: `SKU-${i}` } });
  const c = await celular(p);
  await c.pide(ENTRA);
  c.manda({ type: 'CATALOG_REQUEST', version: '' });
  const partes = await esperar(() => { const x = c.r.filter((x) => x.type === 'CATALOG'); return x.length && x.length === x[0].partes && x; });
  const total = (await p.todo()).productos.filter((x) => x.activo).length;
  assert.equal(partes.flatMap((x) => x.productos).length, total);
  const uno = partes.flatMap((x) => x.productos).find((x) => x[0].includes('770'));
  assert.deepEqual([uno[0].slice(0, 2), ...uno.slice(1)], [['770', 'sku-0'], 'Producto 0', 32000]);
  assert.ok(Math.max(...c.crudos) <= 7100, `mensaje de ${Math.max(...c.crudos)}`);
  c.manda({ type: 'CATALOG_REQUEST', version: partes[0].version });
  await esperar(() => c.r.some((x) => x.type === 'CATALOG_OK'));
  c.cerrar();
  await p.cerrar();
});

test('ventas hechas sin luz: entran una sola vez, descuentan, y sin caja abierta quedan en espera', async () => {
  const p = await listo();
  await p.hacer('addProducto', { data: PRODUCTO });
  const c = await celular(p);
  await c.pide(ENTRA);
  const ventas = [
    { id: 'a', code: ' 7701 ', cantidad: 2, precio: 32000, metodo: 'transferencia', ts: Date.now() - 60000 },
    { id: 'b', code: '7701', cantidad: 1, precio: 32000, metodo: 'fiado', ts: Date.now() }, // fiado no: queda en efectivo
    { id: 'c', code: '', cantidad: 1, precio: 1 },
    { id: 'd', code: '1', cantidad: 0, precio: 1 },
  ];
  assert.deepEqual((await c.lote({ type: 'VENTAS', ventas })).resultados.map((x) => [x.id, x.estado]), [['a', 'espera'], ['b', 'espera']]);
  await p.hacer('abrirTurno', { monto: 160000 });
  const r = (await c.lote({ type: 'VENTAS', ventas })).resultados;
  assert.deepEqual(r.map((x) => [x.id, x.estado]), [['a', 'registrada'], ['b', 'registrada']]);
  assert.match(r[0].numero, /^\d{6}-\d{3}$/);
  await c.lote({ type: 'VENTAS', ventas }); // la manda otra vez: no se repite
  const t = await p.todo();
  assert.deepEqual(t.ventas.map((v) => [v.total, v.pagos[0].metodo]).sort(), [[32000, 'efectivo'], [64000, 'transferencia']]);
  assert.equal(t.productos.find((x) => x.codigo_barras === '7701').stock_actual, 2);
  assert.deepEqual(p.eventos.filter(([n]) => n === 'lector:ventas').map(([, d]) => d), [{ cuantas: 2, total: 96000 }]);
  c.cerrar();
  await p.cerrar();
});

test('productos nuevos y entradas de inventario desde el celular', async () => {
  const p = await listo();
  await p.hacer('addProducto', { data: PRODUCTO });
  const c = await celular(p);
  await c.pide(ENTRA);
  c.manda({ type: 'FORM_REQUEST' });
  const f = await esperar(() => c.r.find((x) => x.type === 'FORM_DATA'));
  assert.ok(f.categorias.length && f.unidades.length && f.trozos && f.entradas);
  const foto = 'data:image/jpeg;base64,' + Buffer.alloc(30 * 1024, 7).toString('base64');
  const a = await c.lote({ type: 'PRODUCTOS_NUEVOS', productos: [
    { id: 'p1', code: ' 7707123456789\n', nombre: '  Pechera talla M ', categoria: 'Accesorios nuevos', unidad: 'Unidad', costo: 21000, precio: 35000, unidades: 8, minimo: 2, proveedor: 'Pets', notas: 'azul', foto },
    { id: 'p2', code: '7701', nombre: 'Repetido', precio: 8500 },
    { id: 'p3', code: '1', nombre: 'Sin precio', precio: 0 },
  ] });
  assert.deepEqual(a.resultados.map((x) => [x.id, x.estado]), [['p1', 'creado'], ['p2', 'existe'], ['p3', 'error']]);
  const x = (await p.todo()).productos.find((x) => x.codigo_barras === '7707123456789');
  assert.deepEqual([x.nombre, x.precio_venta, x.precio_compra, x.stock_actual, x.stock_minimo, x.proveedor], ['Pechera talla M', 35000, 21000, 8, 2, 'Pets']);
  assert.match(x.imagen_url, /^\/fotos\/productos\/.*\.jpg$/);
  assert.equal((await (await fetch(p.web + x.imagen_url)).arrayBuffer()).byteLength, 30 * 1024);

  const e = (await c.lote({ type: 'ENTRADA', entrada: { id: 'e1', proveedor: ' Distribuidora\nPet ', ts: 1, items: [
    { code: '7701', cantidad: 12, costo: 24000 }, { code: '7701 ', cantidad: 3 }, { code: '7702', cantidad: 0 }, { code: '', cantidad: 5 },
  ] } })).resultado;
  assert.deepEqual([e.estado, e.filas[0].antes, e.filas[0].ahora, e.filas[0].llegaron], ['sumada', 5, 20, 15]);
  const [entrada] = (await p.todo()).configuracion.lector_entradas;
  assert.equal(entrada.proveedor, 'Distribuidora Pet');
  await p.hacer('deshacerEntradaCelular', { id: entrada.id });
  assert.equal((await p.todo()).productos.find((x) => x.codigo_barras === '7701').stock_actual, 5);
  assert.equal((await c.lote({ type: 'ENTRADA', entrada: { id: 'e2', items: [{ code: 'x', cantidad: 0 }] } })).resultado.estado, 'error');
  c.cerrar();
  await p.cerrar();
});

test('nadie hace nada sin entrar, y cada conexión de la página web entra otra vez', async () => {
  const p = await listo();
  let c = await celular(p);
  for (const m of [
    { type: 'SCAN', code: '7702' }, { type: 'SCAN', code: '7702', web: true }, { type: 'VENTAS', ventas: [{ id: 'v', code: '7702', cantidad: 1, precio: 1 }] },
    { type: 'ENTRADA', entrada: { id: 'e', items: [{ code: '7702', cantidad: 500 }] } }, { type: 'CATALOG_REQUEST' }, { type: 'LOOKUP', code: '7702' },
    { type: 'PRODUCTOS_NUEVOS', productos: [{ id: 'z', code: '1', nombre: 'x', precio: 1 }] }, { type: 'TROZO', i: 0, n: 1, d: JSON.stringify({ type: 'SCAN', code: '7702' }) },
  ]) assert.equal((await c.pide(m)).type, 'AUTH_REQUIRED', m.type);
  assert.ok((await p.pide('lector/estado')).sinLlave > 0); // avisa que hay una app vieja
  assert.equal((await c.pide({ ...ENTRA, pin: '0000' })).type, 'LOGIN_FAIL');
  const si = await c.pide({ ...ENTRA, web: true, recordar: true });
  assert.equal(si.type, 'LOGIN_OK');
  assert.equal(si.llave, undefined); // la página web nunca recibe llave
  assert.equal((await c.pide({ type: 'SCAN', code: '7701' })).type, 'SCAN_ACK');
  c.cerrar();
  c = await celular(p);
  assert.equal((await c.pide({ type: 'SCAN', code: '7701', web: true })).type, 'AUTH_REQUIRED');
  assert.equal(codigos(p).length, 1);
  c.cerrar();
  await p.cerrar();
});

test('la app entra una vez, recibe su llave y la caja se la puede quitar; el costo solo lo ve administración', async () => {
  const p = await listo();
  await p.hacer('addProducto', { data: PRODUCTO });
  await p.hacer('addEmpleado', { data: { nombre_completo: 'Cajera', email: 'cajera@x.co', rol: 'cajero', username: 'cajera', password: '4321' } });
  let c = await celular(p);
  const { llave } = await c.pide({ type: 'LOGIN', usuario: 'Cajera', pin: '4321', recordar: true, equipo: 'SM-A15' });
  assert.match(llave, /^[a-f0-9]{64}$/);
  assert.ok(!fs.readFileSync(path.join(p.carpeta, 'lector', 'lector.json'), 'utf8').includes(llave)); // solo queda su huella
  const [d] = (await p.pide('lector/estado')).dispositivos;
  assert.deepEqual(Object.keys(d).sort(), ['creado', 'equipo', 'id', 'nombre', 'visto']);
  assert.equal('costo' in (await c.pide({ type: 'LOOKUP', code: '7701' })).producto, false);
  c.cerrar();
  c = await celular(p);
  c.manda({ type: 'LLAVE', llave });
  await esperar(() => c.r.some((x) => x.type === 'LOGIN_OK' && x.conLlave));
  assert.equal((await c.pide({ type: 'SCAN', code: '9' })).type, 'SCAN_ACK');
  await p.pide('lector/quitarDispositivo', d.id);
  assert.equal((await c.pide({ type: 'SCAN', code: '9' })).type, 'AUTH_REQUIRED');
  c.manda({ type: 'LLAVE', llave });
  await esperar(() => c.r.some((x) => x.llaveQuitada));
  await c.pide(ENTRA);
  assert.equal((await c.pide({ type: 'LOOKUP', code: '7701' })).producto.costo, 25000);
  c.cerrar();
  await p.cerrar();
});

test('probar muchos PIN: se bloquea aunque lleguen todos a la vez, y el PIN bueno tampoco entra', async () => {
  const p = await listo();
  const c = await celular(p);
  for (let i = 0; i < 40; i++) c.manda({ ...ENTRA, pin: String(5000 + i), id: 'p' + i });
  await esperar(() => c.r.filter((x) => x.type === 'LOGIN_FAIL').length === 40);
  assert.equal(c.r.filter((x) => /Demasiados intentos/.test(x.motivo)).length >= 32, true);
  assert.equal((await c.pide(ENTRA)).type, 'LOGIN_FAIL');
  c.cerrar();
  await p.cerrar();
});

test('por Internet: sala, QR, producto con foto en trozos desordenados, iPhone y volver a entrar', async () => {
  const relay = await relayFalso();
  const p = await listo({ env: { NUNO_RELAY_URL: relay.url } });
  await esperar(async () => (await p.pide('lector/estado')).relay === 'conectado');
  const sala = crypto.createHash('sha256').update(relay.secreto).digest('hex').slice(0, 32);
  assert.equal(relay.ruta, `/pc/${sala}`);
  const qr = await p.pide('lector/qr', 'internet');
  assert.equal(qr.texto, `${relay.url}/phone/${sala}?pair=nuno`);
  assert.match(qr.imagen, /^data:image\//);

  relay.manda('join', 'tel-1');
  assert.equal((await relay.pide('tel-1', { type: 'SCAN', code: '5', web: true })).type, 'AUTH_REQUIRED');
  assert.equal((await relay.pide('tel-1', { ...ENTRA, usuario: 'KatheAdmin' })).type, 'LOGIN_OK'); // sin importar mayúsculas
  assert.equal((await relay.pide('tel-1', { type: 'SCAN', code: '12345', format: 'CODE_128' })).type, 'SCAN_ACK');
  assert.equal(relay.llegan.at(-1).to, 'tel-1');
  assert.deepEqual(codigos(p), [{ codigo: '12345', formato: 'CODE_128', origen: 'internet' }]);
  assert.equal((await p.pide('lector/estado')).celulares.internet, 1);

  const foto = 'data:image/jpeg;base64,' + Buffer.alloc(50 * 1024, 9).toString('base64');
  const m = JSON.stringify({ type: 'PRODUCTOS_NUEVOS', id: 'grande', productos: [{ id: 'g1', code: '7700001', nombre: 'Collar "grande" ñ', precio: 25000, foto }] });
  const trozos = Array.from({ length: Math.ceil(m.length / 6000) }, (_, i, l) => ({ type: 'TROZO', id: 't1', i, n: Math.ceil(m.length / 6000), d: m.slice(i * 6000, i * 6000 + 6000) })).reverse();
  for (const t of [...trozos, trozos[0]]) relay.manda('msg', 'tel-1', t);
  await esperar(async () => (await p.todo()).productos.some((x) => x.nombre === 'Collar "grande" ñ'));
  // Trozos dañados no hacen nada
  relay.manda('msg', 'tel-1', { type: 'TROZO', id: 'x', i: 5, n: 2, d: 'a' });
  relay.manda('msg', 'tel-1', { type: 'TROZO', id: 'y', i: 0, n: 1, d: '{no es json' });
  relay.manda('leave', 'tel-1');
  relay.manda('join', 'tel-1');
  assert.equal((await relay.pide('tel-1', { type: 'SCAN', code: '6' })).type, 'AUTH_REQUIRED');
  assert.equal(relay.botados, 0);

  assert.equal((await p.pide('lector/qr', 'iphone')).texto, '');
  assert.equal((await p.pide('lector/paginaWeb', 'http://inseguro.com')).ok, false);
  assert.equal((await p.pide('lector/paginaWeb', 'nuno-lector.pages.dev/')).ok, true);
  assert.equal((await p.pide('lector/qr', 'iphone')).texto, `https://nuno-lector.pages.dev/#${relay.url.slice(7)}/phone/${sala}`);

  await p.pide('lector/nuevaVinculacion');
  await esperar(() => relay.ruta !== `/pc/${sala}`);
  assert.notEqual((await p.pide('lector/qr', 'internet')).texto, qr.texto);
  await p.pide('lector/encendido', false);
  assert.equal((await p.pide('lector/estado')).servidor, 'apagado');
  await p.cerrar();
  relay.cerrar();
});
