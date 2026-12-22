// Lo demás que hace el programa: datos, copias, sesión, Telegram, Nuno-Baños, impresora, Excel y voz.
import AdmZip from 'adm-zip';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { abrir, carpetaTemp, esperar, servidor } from './programa.mjs';

const PIX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PROD = { nombre: 'Collar', categoria_id: 'cat-1', unidad_medida: 'unidad', precio_venta: 10000, stock_actual: 9, stock_minimo: 1, imagen_url: PIX };
const conJefa = async (o) => { const p = await abrir(o); await p.entrar('katheadmin', '1112'); return p; };
const archivos = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String).sort() : []);

test('lo que se guarda sigue ahí al volver a abrir; la sesión dura 20 minutos cerrada', async () => {
  const carpeta = carpetaTemp();
  let p = await conJefa({ carpeta });
  await p.hacer('addProducto', { data: PROD });
  await p.hacer('abrirTurno', { monto: 160000 });
  const x = (await p.todo()).productos[0];
  await p.hacer('registrarVenta', { items: [{ producto_id: x.id, nombre_producto: x.nombre, cantidad: 2, precio_unitario: 10000 }], pagos: [{ metodo: 'efectivo', monto: 5000 }, { metodo: 'fiado', monto: 15000 }], cliente_id: (await p.hacer('addCliente', { data: { nombre_completo: 'Ana', telefono: '300' } })).id });
  const antes = await p.todo();
  await p.cerrar();
  p = await abrir({ carpeta });
  assert.equal((await p.pide('recuperar')).username, 'katheadmin');
  assert.deepEqual(await p.todo(), antes);
  await p.cerrar();
  const s = path.join(carpeta, 'datos', 'sesion.json');
  fs.writeFileSync(s, JSON.stringify({ ...JSON.parse(fs.readFileSync(s)), cerradaEn: new Date(Date.now() - 21 * 60000).toISOString() }));
  p = await abrir({ carpeta });
  assert.equal(await p.pide('recuperar'), null);
  await p.cerrar();
});

test('sin entrar, un PIN malo no entra', async () => {
  const p = await abrir();
  assert.equal(await p.entrar('katheadmin', '0000'), null);
  assert.equal(await p.entrar('nadie', '1112'), null);
  await p.cerrar();
});

test('copia de seguridad: exportar e importar devuelve lo mismo; una copia mala no daña nada', async () => {
  const p = await conJefa();
  await p.hacer('addProducto', { data: PROD });
  const antes = await p.todo();
  const imagenes = archivos(path.join(p.datos, 'imagenes'));
  const { ruta } = await p.pide('db/exportarRespaldo');
  await p.hacer('addProducto', { data: { ...PROD, nombre: 'Después' } });
  p.elegir(ruta);
  assert.equal((await p.pide('db/importarRespaldo')).ok, true);
  const vuelve = await p.todo();
  assert.deepEqual(vuelve.productos, antes.productos);
  assert.equal((await fetch(p.web + vuelve.productos[0].imagen_url)).status, 200);
  const copia = fs.readdirSync(p.datos).find((f) => f.startsWith('antes-de-importar-'));
  assert.ok(fs.existsSync(path.join(p.datos, copia, 'nuno.db')));
  assert.deepEqual(archivos(path.join(p.datos, 'imagenes')), imagenes);

  const mala = async (arma) => { // la base sigue igual y el programa sigue sirviendo
    const z = new AdmZip(arma.base);
    arma.con(z);
    const r = path.join(carpetaTemp(), 'x.zip');
    z.writeZip(r);
    p.elegir(r);
    const res = await p.pide('db/importarRespaldo');
    assert.deepEqual((await p.todo()).productos, antes.productos);
    assert.deepEqual(archivos(path.join(p.datos, 'imagenes')), imagenes);
    return res;
  };
  const sinBase = await mala({ con: (z) => z.addFile('otra.txt', Buffer.from('hola')) });
  assert.match(sinBase.error, /nuno\.db/);
  assert.equal((await mala({ con: (z) => z.addFile('nuno.db', Buffer.from('no soy una base')) })).ok, false);
  await mala({ base: ruta, con: (z) => z.addFile('imagenes/../../fuera.txt', Buffer.from('x')) });
  assert.equal(fs.existsSync(path.join(p.datos, '..', 'fuera.txt')) || fs.existsSync(path.join(p.datos, 'fuera.txt')), false);
  await p.cerrar();
});

test('copias automáticas: quedan las 5 más nuevas y no toca otros archivos', async () => {
  const p = await conJefa();
  const c = carpetaTemp();
  fs.writeFileSync(path.join(c, 'mis-fotos.zip'), 'no tocar');
  for (let i = 1; i < 7; i++) fs.writeFileSync(path.join(c, `nuno-copia-auto-2026-12-0${i}_20-00-00.zip`), 'vieja');
  const r = await p.pide('db/copiaAutomatica', c, 5);
  assert.equal(r.ok, true);
  const quedan = fs.readdirSync(c).filter((f) => f.startsWith('nuno-copia-auto-')).sort();
  assert.equal(quedan.length, 5);
  assert.equal(quedan[0], 'nuno-copia-auto-2026-12-03_20-00-00.zip');
  assert.ok(new AdmZip(r.ruta).getEntry('nuno.db'));
  assert.ok(fs.existsSync(path.join(c, 'mis-fotos.zip')));
  assert.match((await p.pide('db/copiaAutomatica', path.join(c, 'no-existe'), 5)).error, /carpeta/);
  assert.ok((await p.todo()).configuracion.copias_error);
  // Al cerrar la caja se hace otra sola
  await p.hacer('updateConfiguracion', { data: { copias_carpeta: c } });
  await p.hacer('abrirTurno', { monto: 1000 });
  await p.hacer('cerrarTurno', { quedo: 1000, sacado: 0, notas: '' });
  await esperar(async () => (await p.todo()).configuracion.copias_error === '');
  await p.cerrar();
});

test('sin elegir carpeta hay copias en el computador; al cerrar la caja avisa, y sin la USB también queda una', async () => {
  const aqui = path.join(carpetaTemp(), 'NUNO Copias');
  const carpeta = carpetaTemp();
  const env = { NUNO_COPIAS_DIR: aqui };
  let p = await conJefa({ carpeta, env });
  await esperar(async () => (await p.todo()).configuracion.copias_carpeta === aqui);
  assert.equal((await p.todo()).configuracion.telefono_contacto, '320 701 2126');
  assert.equal((await p.todo()).configuracion.instagram, 'nunopetshop');
  const cierre = async () => {
    const n = p.eventos.filter((e) => e[0] === 'copia').length;
    await p.hacer('abrirTurno', { monto: 1000 });
    await p.hacer('cerrarTurno', { quedo: 1000, sacado: 0, notas: '' });
    await esperar(() => p.eventos.filter((e) => e[0] === 'copia').length > n);
    return p.eventos.filter((e) => e[0] === 'copia').at(-1)[1];
  };
  let r = await cierre();
  assert.equal(r.ok, true);
  assert.equal(path.dirname(r.ruta), aqui);
  assert.ok(new AdmZip(r.ruta).getEntry('nuno.db'));
  // La USB elegida no está puesta
  await p.hacer('updateConfiguracion', { data: { copias_carpeta: path.join(carpeta, 'usb'), telefono_contacto: '+57 300 123 4567' } });
  r = await cierre();
  assert.equal(r.ok, true);
  assert.equal(path.dirname(r.ruta), aqui);
  assert.match(r.falla, /carpeta/);
  assert.ok((await p.todo()).configuracion.copias_error);
  // Quien pidió no hacer copias se respeta al volver a abrir; el teléfono de ejemplo se corrige
  await p.hacer('updateConfiguracion', { data: { copias_carpeta: '' } });
  await p.cerrar();
  p = await conJefa({ carpeta, env });
  await new Promise((s) => setTimeout(s, 500));
  assert.equal((await p.todo()).configuracion.copias_carpeta || '', '');
  assert.equal((await p.todo()).configuracion.telefono_contacto, '320 701 2126');
  await p.cerrar();
});

test('Telegram: token cifrado, conectar con código, avisos solos de poco stock y sin internet se guardan', async () => {
  const TOKEN = '123456789:AAHfakeTokenParaPruebas_abcdefghijkl';
  const g = { enviados: [], updates: [], caido: false, bloqueados: new Set() };
  const s = await servidor((url, b) => {
    if (g.caido) return [502, { ok: false }];
    if (url === `/file/bot${TOKEN}/voice/1.oga`) return [200, Buffer.from('OggS-audio')];
    const [, t, m] = /^\/bot([^/]+)\/(\w+)$/.exec(url);
    if (t !== TOKEN) return [401, { ok: false }];
    const texto = b.toString();
    const c = texto.startsWith('{') ? JSON.parse(texto) : { foto: true, chat_id: Number(/name="chat_id"\r\n\r\n(\d+)/.exec(texto)?.[1]), text: /name="caption"\r\n\r\n([^]*?)\r\n--/.exec(texto)?.[1] };
    if (m === 'getMe') return [200, { ok: true, result: { username: 'nuno_caja_bot' } }];
    if (m === 'getUpdates') return [200, { ok: true, result: g.updates.filter((u) => !c.offset || u.update_id >= c.offset) }];
    if (m === 'getFile') return [200, { ok: true, result: { file_size: 9, file_path: 'voice/1.oga' } }];
    if (g.bloqueados.has(c.chat_id)) return [403, { ok: false }];
    g.enviados.push(c);
    return [200, { ok: true, result: {} }];
  });
  const msg = (update_id, id, text, first_name = 'Milena') => ({ update_id, message: { text, chat: { id, type: 'private', first_name } } });
  const carpeta = carpetaTemp();
  let p = await conJefa({ carpeta });
  const x = await p.hacer('addProducto', { data: { ...PROD, imagen_url: undefined, stock_actual: 9, stock_minimo: 3 } });
  await p.cerrar();
  p = await conJefa({ carpeta, env: { NUNO_TELEGRAM_API: s.url } });
  assert.equal((await p.pide('telegram/guardarToken', 'hola')).ok, false);
  assert.match((await p.pide('telegram/guardarToken', '123456789:BBHotroTokenQueNoExisteParaNada_xyz')).error, /no reconoce/);
  assert.deepEqual(await p.pide('telegram/guardarToken', ` ${TOKEN} `), { ok: true, bot: 'nuno_caja_bot' });
  assert.ok(!archivos(p.datos).filter((f) => f.endsWith('.json')).some((f) => fs.readFileSync(path.join(p.datos, f), 'utf8').includes(TOKEN)));
  assert.match((await p.pide('telegram/enviar', 'hola')).error, /Nadie/);
  const { codigo } = await p.pide('telegram/nuevoCodigo');
  g.updates.push(msg(10, 111, 'hola'), msg(11, 222, `/start ${codigo}`, 'Katherin'), msg(12, 333, '999999', 'Extraño'));
  assert.deepEqual((await p.pide('telegram/buscarPersonas')).nuevas.map((c) => c.nombre), ['Katherin']);
  assert.equal(g.enviados[0].chat_id, 222);

  g.enviados.length = 0;
  await p.pide('telegram/enviar', 'Recordar', [{ texto: 'WhatsApp', url: 'https://wa.me/57300?text=Hola' }, { texto: 'Malo', url: 'javascript:alert(1)' }]);
  assert.deepEqual(g.enviados[0].reply_markup, { inline_keyboard: [[{ text: 'WhatsApp', url: 'https://wa.me/57300?text=Hola' }]] });

  // Quedan pocos: el aviso sale solo, sin que la pantalla haga nada
  await p.hacer('updateConfiguracion', { data: { telegram_avisos: { stock_bajo: true, agotado: true } } });
  await p.hacer('ajustarStock', { id: x.id, cantidad: -7, motivo: 'x', tipo: 'ajuste' });
  await esperar(() => g.enviados.some((e) => /Collar/.test(e.text)), 9000);

  // Mensajes y audios: solo de quien está conectado, una sola vez
  g.updates.push(msg(20, 222, 'recuérdame mañana'), { update_id: 21, message: { voice: { file_id: 'v1', duration: 4, file_size: 9 }, chat: { id: 222, type: 'private', first_name: 'K' } } }, msg(22, 999, 'hola', 'Extraño'));
  const { mensajes } = await p.pide('telegram/mensajes');
  assert.deepEqual(mensajes.map((m) => [m.chatId, m.texto || m.audio.fileId]), [['222', 'recuérdame mañana'], ['222', 'v1']]);
  assert.equal((await p.pide('telegram/mensajes')).mensajes.length, 0);
  assert.equal(Buffer.from((await p.pide('telegram/bajarAudio', 'v1')).base64, 'base64').toString(), 'OggS-audio');
  assert.equal((await p.pide('telegram/responder', '222', 'Listo')).ok, true);
  assert.equal((await p.pide('telegram/responder', '999', 'Hola')).ok, false);

  g.caido = true;
  await p.pide('telegram/enviar', 'Guardado');
  assert.equal((await p.pide('telegram/estado')).pendientes, 1);
  await p.pide('telegram/quitarPersona', '222');
  assert.equal((await p.pide('telegram/estado')).chats.length, 0);
  await p.pide('telegram/olvidar');
  assert.equal((await p.pide('telegram/estado')).configurado, false);
  await p.cerrar();
  s.cerrar();
});

test('Nuno-Baños: cuentas de caja y administradora, citas, errores claros, fotos y clientes', async () => {
  const b = { llamadas: [], vencido: false, rpc: {} };
  const s = await servidor((url, cuerpo, q) => {
    const c = q.headers['content-type']?.includes('json') && cuerpo.length ? JSON.parse(cuerpo) : cuerpo;
    if (url.startsWith('/auth/v1/token')) {
      if (c.password && c.password !== 'secreta') return [400, { error_code: 'invalid_credentials' }];
      const admin = /^(milena|milena@.*)$/.test(c.email || '') || c.refresh_token === 'r-admin';
      b.vencido = false;
      return [200, { access_token: admin ? 'tok-admin' : 'tok-caja', refresh_token: admin ? 'r-admin' : 'r-caja', expires_in: 3600 }];
    }
    if (b.vencido) return [401, { message: 'JWT expired' }];
    const quien = q.headers.authorization;
    if (url.includes('/rpc/is_admin')) return [200, quien === 'Bearer tok-admin'];
    b.llamadas.push({ url, c, quien, tipo: q.headers['content-type'] });
    if (url.startsWith('/storage/v1/object/pets/')) return [200, { Key: 'x' }];
    if (url.startsWith('/storage/v1/object/sign/web_uploads/')) return [200, { signedURL: '/object/sign/web_uploads/req1/foto.jpg?token=abc' }];
    if (url.includes('/service_types')) return [200, [{ id: 'a', name: 'Baño' }, { id: 'b', name: 'Corte' }]];
    if (url.includes('/breeds')) return [200, [{ id: 'b1', name: 'Shih tzu', minutes: 120 }]];
    return b.rpc[url.split('/rpc/')[1]] ?? [200, null];
  });
  const p = await conJefa({ env: { NUNO_BANOS_URL: s.url } });
  assert.match((await p.pide('banos/citas', 'a', 'b')).error, /Administración/);
  assert.match((await p.pide('banos/guardarCuenta', 'cajapos', 'otra')).error, /incorrectos/);
  assert.match((await p.pide('banos/guardarCuenta', 'milena', 'secreta', 'caja')).error, /administradora/);
  assert.deepEqual(await p.pide('banos/guardarCuenta', 'milena', 'secreta', ''), { ok: true, cual: 'admin' });
  assert.deepEqual(await p.pide('banos/guardarCuenta', 'cajapos', 'secreta', ''), { ok: true, cual: 'caja' });
  assert.ok(!archivos(p.datos).filter((f) => f.endsWith('.json')).some((f) => fs.readFileSync(path.join(p.datos, f), 'utf8').includes('secreta')));

  b.rpc.get_appointments = [200, [{ id: '1', status: 'done', price: 40000 }]];
  assert.equal((await p.pide('banos/citas', 'a', 'b')).citas.length, 1);
  assert.equal(b.llamadas.at(-1).quien, 'Bearer tok-admin');
  await p.hacer('addEmpleado', { data: { nombre_completo: 'Cajera', email: 'c@x.co', rol: 'cajero', username: 'cajera', password: '4321' } });
  await p.entrar('cajera', '4321');
  await p.pide('banos/citas', 'a', 'b');
  assert.equal(b.llamadas.at(-1).quien, 'Bearer tok-caja');

  const veces = (n) => b.llamadas.filter((l) => l.url.endsWith(n)).length;
  assert.equal((await p.pide('banos/rpc', 'admin_delete_user', {})).ok, false);
  assert.equal(veces('admin_delete_user'), 0);
  b.rpc.create_appointment = [400, { code: 'P0001', message: 'cruce:Luna|1765551600|1765555200' }];
  const cruce = (await p.pide('banos/rpc', 'create_appointment', {})).cruce;
  assert.deepEqual([cruce.mascota, cruce.inicio], ['Luna', new Date(1765551600000).toISOString()]);
  b.rpc.set_appointment_status = [400, { code: 'P0001', message: 'Max está en baño.' }];
  assert.equal((await p.pide('banos/rpc', 'set_appointment_status', {})).error, 'Max está en baño.');
  b.rpc.create_appointment = [500, { message: 'falla' }];
  let antes = veces('create_appointment');
  await p.pide('banos/rpc', 'create_appointment', {});
  assert.equal(veces('create_appointment'), antes + 1, 'un error al crear no se repite');
  b.rpc.create_appointment = [200, 'cita-9'];
  b.vencido = true;
  assert.deepEqual(await p.pide('banos/rpc', 'create_appointment', { p_price: 1 }), { ok: true, datos: 'cita-9' });

  assert.deepEqual((await p.pide('banos/servicios')).servicios, ['Baño', 'Corte']);
  assert.deepEqual((await p.pide('banos/razas')).razas, [{ id: 'b1', nombre: 'Shih tzu', minutos: 120 }]);
  assert.match((await p.pide('banos/enlaceWeb', 'req1/foto.jpg')).url, /\/storage\/v1\/object\/sign\/web_uploads\/req1\/foto\.jpg\?token=abc$/);
  assert.equal((await p.pide('banos/enlaceWeb', '../secreto/x.jpg')).ok, false);
  const id = 'a1b2c3d4-0000-1111-2222-333344445555';
  const foto = await p.crudo(`banos/subirFoto/${id}`, new Uint8Array(2000).fill(7));
  assert.match(foto.url, new RegExp(`/pets/${id}\\.jpg\\?v=\\d+$`));
  const sube = b.llamadas.find((l) => l.url.includes('/object/pets/'));
  assert.deepEqual([sube.tipo, sube.c.length], ['image/jpeg', 2000]);
  assert.equal((await p.crudo(`banos/subirFoto/${id}`, new Uint8Array(10))).ok, false);
  assert.equal((await p.crudo('banos/subirFoto/..%2Fotro', new Uint8Array(2000))).ok, false);

  b.rpc.team_pets = [200, [{ pet_id: 'p1', pet_name: 'Luna', client_id: 'c1', client_name: 'Ana Gómez', client_phone: '3001234567', pet_breed: 'Poodle' }]];
  assert.equal((await p.pide('banos/traerClientes')).ok, true);
  await p.pide('banos/traerClientes');
  const t = await p.todo();
  assert.equal(t.clientes.filter((c) => c.nombre_completo === 'Ana Gómez').length, 1);
  assert.equal(t.mascotas.filter((m) => m.nombre === 'Luna').length, 1);
  await p.pide('banos/olvidarCuenta', 'caja');
  assert.equal((await p.pide('banos/estado')).caja, null);
  await p.cerrar();
  s.cerrar();
});

test('cajón e impresora: los bytes correctos, y la pantalla no puede escribir en archivos', async () => {
  const a = path.join(carpetaTemp(), 'cajon.bin');
  const d = { destino: { tipo: 'archivo', ruta: a }, pin: 0 };
  let p = await conJefa();
  await p.pide('hw/cajon', d);
  assert.equal(fs.existsSync(a), false);
  assert.ok(Array.isArray(await p.pide('impresora/lista')));
  await p.pide('impresora/imprimir', '<p>hola</p>', { anchoMm: 80 });
  assert.match(p.hizo.at(-1), /^imprimir .*hola/);
  await p.cerrar();
  p = await conJefa({ env: { NUNO_HW_PERMITIR_ARCHIVO: '1' } });
  assert.deepEqual(await p.pide('hw/cajon', d), { ok: true });
  assert.deepEqual([...fs.readFileSync(a)], [0x1b, 0x40, 0x1b, 0x74, 2, 0x1b, 0x70, 0, 0x19, 0xfa]);
  await p.cerrar();
});

test('Excel: el libro sale con hojas, fórmulas, gráficas y texto escapado', async () => {
  const p = await conJefa();
  const a = path.join(p.carpeta, 'x.xlsx');
  const grafica = { tipo: 'torta', titulo: 'Ventas', desde: 'D1', hasta: 'H9', categorias: "'Día'!$A$1:$A$2", series: [{ nombre: 'Total', valores: "'Día'!$B$1:$B$2", color: '#0c8f86' }] };
  const r = await p.pide('excel/exportarCuadres', { nombreArchivo: 'x.xlsx', hojas: [{ nombre: 'Día', filas: [[{ v: 'Hielo & bolsas <grandes>' }, { v: 5000, s: 'pesos' }], [null, { f: 'SUM(B1:B1)', v: 5000 }]], graficas: [grafica] }] });
  assert.equal(r.ok, true);
  const z = new AdmZip(a);
  for (const n of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/charts/chart1.xml', 'xl/drawings/drawing1.xml']) assert.ok(z.getEntry(n), `falta ${n}`);
  const h = z.readAsText('xl/worksheets/sheet1.xml');
  assert.ok(h.includes('Hielo &amp; bolsas &lt;grandes&gt;') && h.includes('<f>SUM('));
  await p.cerrar();
});

test('voz: baja cada archivo una vez, lo guarda y luego sirve sin internet; nada fuera del modelo', async () => {
  const cuerpos = { 'config.json': '{"ok":true}' };
  let bajadas = 0;
  const s = await servidor((url) => { const n = url.split('/').pop(); if (!cuerpos[n]) return [404, {}]; bajadas++; return [200, Buffer.from(cuerpos[n])]; });
  const carpeta = carpetaTemp();
  let p = await abrir({ carpeta, env: { NUNO_VOZ_ORIGEN: `${s.url}/` } });
  const ruta = `/voz/modelos/onnx-community/whisper-base/resolve/main/config.json`;
  for (let i = 0; i < 2; i++) assert.equal(await (await fetch(p.web + ruta)).text(), '{"ok":true}');
  assert.equal(bajadas, 1);
  await p.cerrar();
  s.cerrar();
  p = await abrir({ carpeta, env: { NUNO_VOZ_ORIGEN: 'http://127.0.0.1:9/' } });
  assert.equal(await (await fetch(p.web + ruta)).text(), '{"ok":true}');
  const uno = await fetch(p.web + ruta, { headers: { range: 'bytes=0-0' } });
  assert.deepEqual([uno.status, uno.headers.get('content-range'), await uno.text()], [206, 'bytes 0-0/11', '{']);
  assert.ok((await fetch(`${p.web}/voz/modelos/otro/modelo/resolve/main/config.json`)).status >= 400);
  assert.ok((await fetch(`${p.web}/fotos/productos/..%2f..%2fnuno.db`)).status >= 400);
  assert.equal((await p.pide('voz/estado')).modeloListo, false);
  await p.cerrar();
});
