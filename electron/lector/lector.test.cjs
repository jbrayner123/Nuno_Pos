// Pruebas del lector del celular: Wi-Fi local y relay por Internet (con un relay de prueba).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');
const lectorReal = require('./lector.cjs');
const { limpiarCodigo, ipPrincipal } = lectorReal;
// En las pruebas siempre hay una persona que puede entrar: "prueba" con PIN 1234
const crearLector = (o) => lectorReal.crearLector({ validarUsuario: ({ usuario, pin }) => ({ ok: usuario === 'prueba' && pin === '1234', nombre: 'Prueba', admin: true }), ...o });

const web = path.join(__dirname, 'web');
// Junta los mensajes que la caja manda en trozos (como hace el celular)
const juntador = (r) => {
  const partes = new Map();
  return (m) => {
    const x = JSON.parse(m.toString());
    if (x.type !== 'TROZO') return r.push(x);
    const p = partes.get(x.id) || [];
    p[x.i] = x.d;
    partes.set(x.id, p);
    if (p.filter((d) => d !== undefined).length === x.n) r.push(JSON.parse(p.join('')));
  };
};
const carpetaTemp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-lector-'));
const esperar = (cond, ms = 4000) =>
  new Promise((ok, mal) => {
    const inicio = Date.now();
    const t = setInterval(() => {
      if (cond()) {
        clearInterval(t);
        ok();
      } else if (Date.now() - inicio > ms) {
        clearInterval(t);
        mal(new Error('tiempo agotado'));
      }
    }, 20);
  });

// Nadie puede hablar con la caja sin identificarse: se entra y se espera la respuesta
const entrar = async (ws, r) => {
  ws.send(JSON.stringify({ type: 'LOGIN', usuario: 'prueba', pin: '1234' }));
  await esperar(() => r.some((x) => x.type === 'LOGIN_OK'));
};

test('limpiarCodigo quita saltos de línea y controles', () => {
  assert.strictEqual(limpiarCodigo('  7702\r\n001\t '), '7702001');
  assert.strictEqual(limpiarCodigo(null), '');
  assert.strictEqual(limpiarCodigo('x'.repeat(500)).length, 128);
});

test('ipPrincipal prefiere la red de la casa/tienda', () => {
  assert.strictEqual(ipPrincipal(['172.17.0.1', '192.168.1.40']), '192.168.1.40');
  assert.strictEqual(ipPrincipal([]), '127.0.0.1');
});

test('Wi-Fi local: el código llega a la caja y el celular recibe confirmación', async () => {
  const lecturas = [];
  const lector = crearLector({ carpeta: carpetaTemp(), carpetaWeb: web, puerto: 18443, relayUrl: '', alLeer: (l) => lecturas.push(l) });
  const est = await lector.encender();
  assert.strictEqual(est.servidor, 'listo');

  // La página del celular se sirve, pero no archivos de fuera de la carpeta
  const pedir = (ruta) =>
    new Promise((ok) => https.get({ host: '127.0.0.1', port: 18443, path: ruta, rejectUnauthorized: false }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.strictEqual(await pedir('/'), 200);
  assert.strictEqual(await pedir('/libs/html5-qrcode.min.js'), 200);
  assert.strictEqual(await pedir('/../lector.cjs'), 404);
  assert.strictEqual(await pedir('/%2e%2e/lector.cjs'), 404);

  const ws = new WebSocket('wss://127.0.0.1:18443/ws', { rejectUnauthorized: false });
  const respuestas = [];
  ws.on('message', (m) => respuestas.push(JSON.parse(m.toString())));
  await new Promise((ok) => ws.on('open', ok));
  await entrar(ws, respuestas);
  ws.send(JSON.stringify({ type: 'SCAN', code: '7702001\n', format: 'EAN_13' }));
  await esperar(() => lecturas.length === 1 && respuestas.some((r) => r.type === 'SCAN_ACK'));
  assert.deepStrictEqual(lecturas[0], { codigo: '7702001', formato: 'EAN_13', origen: 'usb' }); // 127.0.0.1 = cable
  assert.strictEqual(lector.estado().ultimos[0].codigo, '7702001');
  assert.strictEqual(lector.estado().celulares.usb, 1);
  ws.close();
  await lector.apagar();
});

test('si el puerto está ocupado lo dice (p. ej. el .exe sigue abierto)', async () => {
  const otro = http.createServer().listen(18444, '0.0.0.0');
  await new Promise((ok) => otro.on('listening', ok));
  const lector = crearLector({ carpeta: carpetaTemp(), carpetaWeb: web, puerto: 18444, relayUrl: '' });
  const est = await lector.encender();
  assert.strictEqual(est.servidor, 'ocupado');
  assert.match(est.error, /otro programa/);
  otro.close();
});

test('Internet: el relay entrega el código y el PC responde al celular', async () => {
  const relay = http.createServer();
  const wssRelay = new WebSocketServer({ server: relay });
  let pc = null;
  let secretoRecibido = '';
  let ruta = '';
  const alCelular = [];
  wssRelay.on('connection', (s, req) => {
    pc = s;
    ruta = req.url;
    secretoRecibido = req.headers['x-nuno-secret'];
    s.on('message', (m) => {
      const t = m.toString();
      if (t === 'ping') return s.send('pong');
      alCelular.push(JSON.parse(t));
    });
  });
  await new Promise((ok) => relay.listen(18445, '127.0.0.1', ok));

  const lecturas = [];
  const carpeta = carpetaTemp();
  const lector = crearLector({ carpeta, carpetaWeb: web, puerto: 18446, relayUrl: 'http://127.0.0.1:18445', alLeer: (l) => lecturas.push(l) });
  await lector.encender();
  await esperar(() => lector.estado().relay === 'conectado');

  // La sala es el SHA-256 del secreto (igual que el .exe y el Worker)
  const sala = crypto.createHash('sha256').update(secretoRecibido).digest('hex').slice(0, 32);
  assert.strictEqual(ruta, `/pc/${sala}`);
  const qr = await lector.qr('internet');
  assert.strictEqual(qr.texto, `http://127.0.0.1:18445/phone/${sala}?pair=nuno`);
  assert.match(qr.imagen, /^data:image\/png;base64,/);

  pc.send(JSON.stringify({ event: 'join', from: 'tel-1' }));
  pc.send(JSON.stringify({ event: 'msg', from: 'tel-1', data: { type: 'LOGIN', usuario: 'prueba', pin: '1234' } }));
  await esperar(() => alCelular.some((e) => (e.data || e).type === 'LOGIN_OK'));
  pc.send(JSON.stringify({ event: 'msg', from: 'tel-1', data: { type: 'SCAN', code: '12345', format: 'CODE_128' } }));
  await esperar(() => lecturas.length === 1 && alCelular.some((e) => e.data && e.data.type === 'SCAN_ACK'));
  assert.deepStrictEqual(lecturas[0], { codigo: '12345', formato: 'CODE_128', origen: 'internet' });
  assert.strictEqual(alCelular.find((e) => e.data.type === 'SCAN_ACK').to, 'tel-1');
  assert.strictEqual(lector.estado().celulares.internet, 1);

  // Nuevo QR: cambia la sala
  await lector.nuevaVinculacion();
  await esperar(() => lector.estado().relay === 'conectado' && ruta !== `/pc/${sala}`);
  assert.notStrictEqual((await lector.qr('internet')).texto, qr.texto);

  await lector.apagar();
  wssRelay.close();
  relay.close();
});

test('usa el secreto del NUNO Lector .exe si ya estaba en el PC', async () => {
  const viejo = carpetaTemp();
  const secreto = 'ab'.repeat(32);
  fs.writeFileSync(path.join(viejo, 'relay.json'), JSON.stringify({ pc_secret: secreto }));
  const lector = crearLector({ carpeta: carpetaTemp(), carpetaWeb: web, carpetaViejo: viejo, relayUrl: 'https://relay.prueba' });
  const sala = crypto.createHash('sha256').update(secreto).digest('hex').slice(0, 32);
  assert.strictEqual((await lector.qr('internet')).texto, `https://relay.prueba/phone/${sala}?pair=nuno`);
  assert.strictEqual(lector.estado().secretoDelExe, true);
});

test('la caja le dice al celular el nombre y el precio (o que no existe)', async () => {
  const catalogo = { 7701: { nombre: 'Dog Chow 2kg', precio: 32000, stock: 5 } };
  let lenta = false;
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18447,
    relayUrl: '',
    buscarProducto: (c) => (lenta ? new Promise(() => {}) : catalogo[c] ?? null),
  });
  await lector.encender();
  const ws = new WebSocket('wss://127.0.0.1:18447/ws', { rejectUnauthorized: false });
  const r = [];
  ws.on('message', (m) => r.push(JSON.parse(m.toString())));
  await new Promise((ok) => ws.on('open', ok));
  await entrar(ws, r);

  ws.send(JSON.stringify({ type: 'SCAN', code: '7701', format: 'EAN_13', id: 'a1' }));
  ws.send(JSON.stringify({ type: 'SCAN', code: '999', format: 'EAN_13', id: 'a2' }));
  ws.send(JSON.stringify({ type: 'LOOKUP', code: '7701', id: 'b1' }));
  await esperar(() => r.filter((x) => x.type === 'SCAN_ACK' || x.type === 'LOOKUP_RESULT').length === 3);
  const ack1 = r.find((x) => x.id === 'a1');
  assert.deepStrictEqual(ack1.producto, { nombre: 'Dog Chow 2kg', precio: 32000, stock: 5 });
  assert.strictEqual(r.find((x) => x.id === 'a2').producto, null);
  assert.strictEqual(r.find((x) => x.id === 'b1').type, 'LOOKUP_RESULT');
  assert.strictEqual(r.find((x) => x.id === 'b1').producto.nombre, 'Dog Chow 2kg');

  // Si la ventana no contesta, igual confirma (sin producto) para no dejar al celular esperando
  lenta = true;
  ws.send(JSON.stringify({ type: 'SCAN', code: '7701', format: 'EAN_13', id: 'a3' }));
  await esperar(() => r.some((x) => x.id === 'a3'), 3000);
  assert.strictEqual('producto' in r.find((x) => x.id === 'a3'), false);
  ws.close();
  await lector.apagar();
});

test('lista de precios para el celular: llega por partes y no se repite si no cambió', async () => {
  const lista = Array.from({ length: 950 }, (_, i) => ({ codigos: [`77${i}`, `SKU-${i}`], nombre: `Producto ${i}`, precio: 1000 + i }));
  lista.push({ codigos: [], nombre: 'sin código', precio: 5 });
  let lista2 = null;
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18448,
    relayUrl: '',
    pedirCatalogo: () => lista2 ?? lista,
  });
  await lector.encender();
  const ws = new WebSocket('wss://127.0.0.1:18448/ws', { rejectUnauthorized: false });
  const r = [];
  const crudos = [];
  const juntar = juntador(r);
  ws.on('message', (m) => {
    crudos.push(m.toString().length);
    juntar(m);
  });
  await new Promise((ok) => ws.on('open', ok));
  await entrar(ws, r);

  ws.send(JSON.stringify({ type: 'CATALOG_REQUEST', version: '' }));
  await esperar(() => r.filter((x) => x.type === 'CATALOG').length === 3);
  const partes = r.filter((x) => x.type === 'CATALOG');
  assert.strictEqual(partes[0].partes, 3);
  assert.strictEqual(partes[0].total, 950); // el que no tiene código no va
  const todos = partes.flatMap((x) => x.productos);
  assert.strictEqual(todos.length, 950);
  assert.deepStrictEqual(todos[0], [['770', 'sku-0'], 'Producto 0', 1000]);
  // Ningún mensaje pasa de 8 KB (el relay de Internet los botaría)
  assert.ok(Math.max(...crudos) <= 7100, `mensaje de ${Math.max(...crudos)}`);
  const version = partes[0].version;

  // Ya la tiene: solo se confirma
  ws.send(JSON.stringify({ type: 'CATALOG_REQUEST', version }));
  await esperar(() => r.some((x) => x.type === 'CATALOG_OK'));
  assert.strictEqual(r.find((x) => x.type === 'CATALOG_OK').version, version);

  // Cambió un precio: llega otra versión
  lista2 = lista.map((p, i) => (i === 0 ? { ...p, precio: 999 } : p));
  ws.send(JSON.stringify({ type: 'CATALOG_REQUEST', version }));
  await esperar(() => r.filter((x) => x.type === 'CATALOG').length === 6);
  assert.notStrictEqual(r.filter((x) => x.type === 'CATALOG')[3].version, version);
  ws.close();
  await lector.apagar();
});

test('ventas hechas sin luz: se limpian, la caja contesta por cada una y sin caja quedan en espera', async () => {
  let recibidas = null;
  let contestar = true;
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18449,
    relayUrl: '',
    registrarVentas: (lista) => {
      recibidas = lista;
      return contestar ? lista.map((v, i) => ({ id: v.id, estado: 'registrada', numero: `V-${i}` })) : undefined;
    },
  });
  await lector.encender();
  const ws = new WebSocket('wss://127.0.0.1:18449/ws', { rejectUnauthorized: false });
  const r = [];
  ws.on('message', (m) => r.push(JSON.parse(m.toString())));
  await new Promise((ok) => ws.on('open', ok));
  await entrar(ws, r);

  ws.send(JSON.stringify({
    type: 'VENTAS',
    ventas: [
      { id: 'a', code: ' 770000 ', cantidad: 2, precio: 8500, metodo: 'transferencia', ts: 1 },
      { id: 'b', code: '770001', cantidad: 1, precio: 100, metodo: 'fiado', ts: 2 }, // fiado no: queda en efectivo
      { id: 'c', code: '', cantidad: 1, precio: 1 }, // sin código: no va
      { id: 'd', code: '1', cantidad: 0, precio: 1 }, // cantidad mala: no va
    ],
  }));
  await esperar(() => r.some((x) => x.type === 'VENTAS_ACK'));
  assert.deepStrictEqual(recibidas.map((v) => [v.id, v.code, v.cantidad, v.metodo]), [['a', '770000', 2, 'transferencia'], ['b', '770001', 1, 'efectivo']]);
  assert.deepStrictEqual(r.find((x) => x.type === 'VENTAS_ACK').resultados, [
    { id: 'a', estado: 'registrada', numero: 'V-0' },
    { id: 'b', estado: 'registrada', numero: 'V-1' },
  ]);

  // La ventana no contesta: el celular las guarda para otra vez
  contestar = false;
  ws.send(JSON.stringify({ type: 'VENTAS', ventas: [{ id: 'e', code: '770000', cantidad: 1, precio: 1 }] }));
  await esperar(() => r.filter((x) => x.type === 'VENTAS_ACK').length === 2);
  assert.strictEqual(r.filter((x) => x.type === 'VENTAS_ACK')[1].resultados[0].estado, 'espera');
  ws.close();
  await lector.apagar();
});

test('productos nuevos desde el celular: se limpian, la caja contesta por cada uno, y llegan tipos y presentaciones', async () => {
  const recibidos = [];
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18446,
    relayUrl: '',
    pedirFormulario: () => ({ categorias: ['Snacks', 'Accesorios', 'Snacks', ''], unidades: ['unidad', 'bolsa'] }),
    registrarProductos: (lista) => {
      recibidos.push(...lista);
      return lista.map((p) => (p.code === '770000' ? { id: p.id, estado: 'existe', nombre: 'Galletas' } : { id: p.id, estado: 'creado', nombre: p.nombre }));
    },
  });
  await lector.encender();
  const ws = new WebSocket('wss://127.0.0.1:18446/ws', { rejectUnauthorized: false });
  const r = [];
  ws.on('message', (m) => r.push(JSON.parse(m.toString())));
  await new Promise((ok) => ws.on('open', ok));
  await entrar(ws, r);

  ws.send(JSON.stringify({ type: 'FORM_REQUEST' }));
  await esperar(() => r.some((x) => x.type === 'FORM_DATA'));
  assert.deepStrictEqual(r.find((x) => x.type === 'FORM_DATA'), { type: 'FORM_DATA', categorias: ['Snacks', 'Accesorios'], unidades: ['unidad', 'bolsa'], trozos: true, entradas: true });

  // Una foto pequeña (JPEG) pasa; un "data:" raro no
  const foto = 'data:image/jpeg;base64,' + Buffer.alloc(30 * 1024, 7).toString('base64');
  ws.send(JSON.stringify({
    type: 'PRODUCTOS_NUEVOS',
    productos: [
      { id: 'p1', code: ' 7707123456789\n', nombre: '  Pechera talla M ', categoria: 'Accesorios', unidad: 'Unidad', costo: 21000, precio: 35000, unidades: 8, minimo: 2, proveedor: 'Pets', notas: 'azul', foto },
      { id: 'p2', code: '770000', nombre: 'Galletas', precio: 8500, foto: 'data:text/html;base64,PHNjcmlwdD4=' },
      { id: 'p3', code: '1', nombre: 'Sin precio', precio: 0 },
    ],
  }));
  await esperar(() => r.some((x) => x.type === 'PRODUCTOS_ACK'));
  const p1 = recibidos[0];
  assert.deepStrictEqual(
    [p1.code, p1.nombre, p1.categoria, p1.unidad, p1.costo, p1.precio, p1.unidades, p1.minimo, p1.proveedor, p1.notas, p1.foto === foto],
    ['7707123456789', 'Pechera talla M', 'Accesorios', 'unidad', 21000, 35000, 8, 2, 'Pets', 'azul', true],
  );
  assert.strictEqual(recibidos[1].foto, undefined);
  assert.strictEqual(recibidos[1].categoria, 'General');
  assert.deepStrictEqual(r.find((x) => x.type === 'PRODUCTOS_ACK').resultados, [
    { id: 'p1', estado: 'creado', nombre: 'Pechera talla M' },
    { id: 'p2', estado: 'existe', nombre: 'Galletas' },
    { id: 'p3', estado: 'error', motivo: 'Faltan datos: código, nombre o precio' },
  ]);
  ws.close();
  await lector.apagar();
});

test('por Internet (relay que bota lo de más de 8 KB): el producto con foto llega en trozos', async () => {
  // Relay de prueba igual al de Cloudflare: mensajes > 8 KB se botan sin avisar
  const MAX = 8 * 1024;
  const relay = http.createServer();
  const wssRelay = new WebSocketServer({ server: relay });
  let pc = null;
  const alCelular = [];
  let botados = 0;
  wssRelay.on('connection', (s) => {
    pc = s;
    s.on('message', (m) => {
      const t = m.toString();
      if (t === 'ping') return s.send('pong');
      if (t.length > MAX) return botados++;
      alCelular.push(JSON.parse(t).data);
    });
  });
  await new Promise((ok) => relay.listen(18449, '127.0.0.1', ok));
  const recibidos = [];
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18450,
    relayUrl: 'http://127.0.0.1:18449',
    registrarProductos: (lista) => {
      recibidos.push(...lista);
      return lista.map((p) => ({ id: p.id, estado: 'creado', nombre: p.nombre }));
    },
  });
  await lector.encender();
  await esperar(() => lector.estado().relay === 'conectado');

  // El celular parte el mensaje como lo hace app.js (misma regla: <= 7000 por parte)
  const foto = 'data:image/jpeg;base64,' + Buffer.alloc(50 * 1024, 9).toString('base64');
  const msg = JSON.stringify({ type: 'PRODUCTOS_NUEVOS', productos: [{ id: 'g1', code: '7700001', nombre: 'Collar "grande"', categoria: 'Accesorios', precio: 25000, foto }] });
  assert.ok(msg.length > MAX);
  const partes = [];
  for (let i = 0; i < msg.length; i += 6000) partes.push(msg.slice(i, i + 6000));
  // Llegan en desorden y con uno repetido: igual se juntan bien
  const orden = partes.map((d, i) => ({ type: 'TROZO', id: 't1', i, n: partes.length, d })).reverse();
  orden.push(orden[0]);
  pc.send(JSON.stringify({ event: 'msg', from: 'tel-1', data: { type: 'LOGIN', usuario: 'prueba', pin: '1234' } }));
  await esperar(() => alCelular.some((e) => (e.data || e).type === 'LOGIN_OK'));
  for (const data of orden) {
    const envuelto = JSON.stringify({ event: 'msg', from: 'tel-1', data });
    assert.ok(envuelto.length <= MAX);
    pc.send(envuelto);
  }
  await esperar(() => recibidos.length === 1);
  assert.strictEqual(recibidos[0].foto, foto);
  assert.strictEqual(recibidos[0].nombre, 'Collar "grande"');

  // La respuesta llega al celular y nada se botó en el relay
  await esperar(() => alCelular.some((x) => x.type === 'PRODUCTOS_ACK'));
  assert.strictEqual(botados, 0);
  assert.strictEqual(alCelular.find((x) => x.type === 'PRODUCTOS_ACK').resultados[0].estado, 'creado');

  // Trozos dañados no hacen nada
  pc.send(JSON.stringify({ event: 'msg', from: 'tel-1', data: { type: 'TROZO', id: 'x', i: 5, n: 2, d: 'a' } }));
  pc.send(JSON.stringify({ event: 'msg', from: 'tel-1', data: { type: 'TROZO', id: 'y', i: 0, n: 1, d: '{no es json' } }));
  await new Promise((ok) => setTimeout(ok, 200));
  assert.strictEqual(recibidos.length, 1);

  await lector.apagar();
  wssRelay.close();
  relay.close();
});

test('rellenar inventario: la entrada se limpia (códigos repetidos se juntan) y la caja contesta', async () => {
  const recibidas = [];
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18451,
    relayUrl: '',
    registrarEntrada: (e) => {
      recibidas.push(e);
      return { estado: 'sumada', filas: e.items.map((x) => ({ code: x.code, nombre: 'P ' + x.code, antes: 4, ahora: 4 + x.cantidad, llegaron: x.cantidad })) };
    },
  });
  await lector.encender();
  const ws = new WebSocket('wss://127.0.0.1:18451/ws', { rejectUnauthorized: false });
  const r = [];
  ws.on('message', juntador(r));
  await new Promise((ok) => ws.on('open', ok));
  await entrar(ws, r);
  ws.send(JSON.stringify({
    type: 'ENTRADA',
    entrada: {
      id: 'e1',
      proveedor: ' Distribuidora\nPet ',
      ts: 1,
      items: [
        { code: '770111', cantidad: 12, costo: 24000 },
        { code: '770111 ', cantidad: 3 },
        { code: '770222', cantidad: 0 },
        { code: '', cantidad: 5 },
        { code: '770333', cantidad: 10, costo: -5 },
      ],
    },
  }));
  await esperar(() => r.some((x) => x.type === 'ENTRADA_ACK'));
  assert.deepStrictEqual(recibidas[0], {
    id: 'e1',
    proveedor: 'Distribuidora Pet',
    ts: 1,
    items: [{ code: '770111', cantidad: 15, costo: 24000 }, { code: '770333', cantidad: 10 }],
  });
  const ack = r.find((x) => x.type === 'ENTRADA_ACK').resultado;
  assert.strictEqual(ack.estado, 'sumada');
  assert.deepStrictEqual(ack.filas[0], { code: '770111', nombre: 'P 770111', antes: 4, ahora: 19, llegaron: 15 });

  // Vacía: error claro
  ws.send(JSON.stringify({ type: 'ENTRADA', entrada: { id: 'e2', items: [{ code: 'x', cantidad: 0 }] } }));
  await esperar(() => r.filter((x) => x.type === 'ENTRADA_ACK').length === 2);
  assert.strictEqual(r.filter((x) => x.type === 'ENTRADA_ACK')[1].resultado.estado, 'error');
  ws.close();
  await lector.apagar();
});

test('página web: no hace nada hasta entrar con usuario y PIN; cada conexión pide entrar otra vez', async () => {
  const lecturas = [];
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18471,
    relayUrl: '',
    alLeer: (l) => lecturas.push(l),
    buscarProducto: () => null,
    validarUsuario: ({ usuario, pin }) => (usuario === 'katheadmin' && pin === '1112' ? { ok: true, nombre: 'Katherin' } : { ok: false }),
  });
  await lector.encender();
  const conectar = async () => {
    const ws = new WebSocket('wss://127.0.0.1:18471/ws', { rejectUnauthorized: false });
    const r = [];
    ws.on('message', juntador(r));
    await new Promise((ok) => ws.on('open', ok));
    return { ws, r };
  };
  let { ws, r } = await conectar();
  // Sin entrar: la caja no lee el código
  ws.send(JSON.stringify({ type: 'SCAN', code: '7701', id: 's1', web: true }));
  await esperar(() => r.some((x) => x.type === 'AUTH_REQUIRED' && x.id === 's1'));
  assert.strictEqual(lecturas.length, 0);
  // PIN malo
  ws.send(JSON.stringify({ type: 'LOGIN', usuario: 'katheadmin', pin: '0000', id: 'l1', web: true }));
  await esperar(() => r.some((x) => x.id === 'l1'));
  assert.strictEqual(r.find((x) => x.id === 'l1').type, 'LOGIN_FAIL');
  // Ya sin la marca "web", sigue pidiendo entrar (la conexión quedó marcada)
  ws.send(JSON.stringify({ type: 'SCAN', code: '7701', id: 's2' }));
  await esperar(() => r.some((x) => x.type === 'AUTH_REQUIRED' && x.id === 's2'));
  // PIN bueno: ahora sí
  ws.send(JSON.stringify({ type: 'LOGIN', usuario: 'katheadmin', pin: '1112', id: 'l2', web: true }));
  await esperar(() => r.some((x) => x.id === 'l2'));
  assert.deepStrictEqual(r.find((x) => x.id === 'l2'), { type: 'LOGIN_OK', id: 'l2', nombre: 'Katherin' });
  ws.send(JSON.stringify({ type: 'SCAN', code: '7701', id: 's3', web: true }));
  await esperar(() => r.some((x) => x.type === 'SCAN_ACK' && x.id === 's3'));
  assert.strictEqual(lecturas.length, 1);
  ws.close();
  // Conexión nueva: hay que entrar otra vez
  ({ ws, r } = await conectar());
  ws.send(JSON.stringify({ type: 'SCAN', code: '7701', id: 's4', web: true }));
  await esperar(() => r.some((x) => x.type === 'AUTH_REQUIRED' && x.id === 's4'));
  assert.strictEqual(lecturas.length, 1);
  ws.close();
  // Quitar la marca "web" no sirve para saltarse el PIN (así se podía antes)
  ({ ws, r } = await conectar());
  for (const m of [
    { type: 'SCAN', code: '7702', id: 'a1' },
    { type: 'VENTAS', id: 'a2', ventas: [{ id: 'v', code: '7702', cantidad: 1, precio: 1 }] },
    { type: 'ENTRADA', id: 'a3', entrada: { id: 'e', items: [{ code: '7702', cantidad: 500 }] } },
    { type: 'CATALOG_REQUEST', id: 'a4' },
    { type: 'LOOKUP', code: '7702', id: 'a5' },
    { type: 'TROZO', id: 'a6', i: 0, n: 1, d: JSON.stringify({ type: 'SCAN', code: '7702', id: 'a7' }) },
  ]) ws.send(JSON.stringify(m));
  await esperar(() => r.filter((x) => x.type === 'AUTH_REQUIRED').length === 6);
  assert.deepStrictEqual(r.filter((x) => !['AUTH_REQUIRED', 'CONFIG_SYNC'].includes(x.type)), []);
  assert.strictEqual(lecturas.length, 1);
  assert.ok(lector.estado().sinLlave > 0); // la caja avisa que hay una app vieja
  ws.close();
  await lector.apagar();
});

test('iPhone por Internet: QR a la página web publicada y usuario y PIN por el relay', async () => {
  const relay = http.createServer();
  const wssRelay = new WebSocketServer({ server: relay });
  let pc = null;
  const alCelular = [];
  wssRelay.on('connection', (s) => {
    pc = s;
    s.on('message', (m) => {
      const t = m.toString();
      if (t === 'ping') return s.send('pong');
      alCelular.push(JSON.parse(t));
    });
  });
  await new Promise((ok) => relay.listen(18472, '127.0.0.1', ok));
  const lecturas = [];
  const lector = crearLector({
    carpeta: carpetaTemp(),
    carpetaWeb: web,
    puerto: 18473,
    relayUrl: 'http://127.0.0.1:18472',
    alLeer: (l) => lecturas.push(l),
    validarUsuario: ({ usuario, pin }) => (usuario === 'katheadmin' && pin === '1112' ? { ok: true, nombre: 'Katherin' } : { ok: false }),
  });
  await lector.encender();
  await esperar(() => lector.estado().relay === 'conectado');

  // Sin dirección guardada no hay QR de iPhone
  assert.strictEqual((await lector.qr('iphone')).texto, '');
  assert.strictEqual(lector.cambiarPaginaWeb('http://inseguro.com').ok, false);
  assert.strictEqual(lector.cambiarPaginaWeb('nuno-lector.pages.dev/').ok, true);
  assert.strictEqual(lector.estado().paginaWeb, 'https://nuno-lector.pages.dev');
  const qr = await lector.qr('iphone');
  assert.strictEqual(qr.texto, `https://nuno-lector.pages.dev/#127.0.0.1:18472/phone/${lector.sala()}`);

  const de = (id) => alCelular.find((e) => e.data && e.data.id === id);
  pc.send(JSON.stringify({ event: 'join', from: 'ip-1' }));
  pc.send(JSON.stringify({ event: 'msg', from: 'ip-1', data: { type: 'SCAN', code: '555', id: 'x1', web: true } }));
  await esperar(() => de('x1'));
  assert.strictEqual(de('x1').data.type, 'AUTH_REQUIRED');
  pc.send(JSON.stringify({ event: 'msg', from: 'ip-1', data: { type: 'LOGIN', usuario: 'KatheAdmin', pin: '1112', id: 'x2', web: true } }));
  await esperar(() => de('x2'));
  // el usuario distingue mayúsculas en esta prueba: con la caja real no (empleadoQueEntra)
  assert.strictEqual(de('x2').data.type, 'LOGIN_FAIL');
  pc.send(JSON.stringify({ event: 'msg', from: 'ip-1', data: { type: 'LOGIN', usuario: 'katheadmin', pin: '1112', id: 'x3', web: true } }));
  await esperar(() => de('x3'));
  assert.strictEqual(de('x3').data.type, 'LOGIN_OK');
  assert.strictEqual(de('x3').to, 'ip-1');
  pc.send(JSON.stringify({ event: 'msg', from: 'ip-1', data: { type: 'SCAN', code: '555', id: 'x4', web: true } }));
  await esperar(() => lecturas.length === 1);
  // Si el iPhone se va y vuelve, pide entrar otra vez
  pc.send(JSON.stringify({ event: 'leave', from: 'ip-1' }));
  pc.send(JSON.stringify({ event: 'join', from: 'ip-1' }));
  pc.send(JSON.stringify({ event: 'msg', from: 'ip-1', data: { type: 'SCAN', code: '556', id: 'x5', web: true } }));
  await esperar(() => de('x5'));
  assert.strictEqual(de('x5').data.type, 'AUTH_REQUIRED');
  assert.strictEqual(lecturas.length, 1);

  await lector.apagar();
  wssRelay.close();
  relay.close();
});

test('la app entra una vez con PIN, recibe su llave, y la caja se la puede quitar', async () => {
  const carpeta = carpetaTemp();
  const lecturas = [];
  const lector = crearLector({
    carpeta, carpetaWeb: web, puerto: 18474, relayUrl: '',
    alLeer: (l) => lecturas.push(l),
    buscarProducto: () => ({ nombre: 'Dog Chow', precio: 32000, costo: 25000 }),
    validarUsuario: ({ usuario, pin }) => (pin === '1234' ? { ok: true, nombre: usuario, admin: usuario === 'jefa' } : { ok: false }),
  });
  await lector.encender();
  const conectar = async () => {
    const ws = new WebSocket('wss://127.0.0.1:18474/ws', { rejectUnauthorized: false });
    const r = [];
    ws.on('message', juntador(r));
    await new Promise((ok) => ws.on('open', ok));
    return { ws, r };
  };
  let { ws, r } = await conectar();
  ws.send(JSON.stringify({ type: 'LOGIN', usuario: 'cajera', pin: '1234', id: 'l', recordar: true, equipo: 'SM-A15' }));
  await esperar(() => r.some((x) => x.type === 'LOGIN_OK'));
  const { llave } = r.find((x) => x.type === 'LOGIN_OK');
  assert.match(llave, /^[a-f0-9]{64}$/);
  // En el computador no queda la llave, solo su huella; y a la pantalla no le llega ninguna de las dos
  assert.ok(!fs.readFileSync(path.join(carpeta, 'lector.json'), 'utf8').includes(llave));
  assert.deepStrictEqual(Object.keys(lector.estado().dispositivos[0]).sort(), ['creado', 'equipo', 'id', 'nombre', 'visto']);
  // Una cajera no recibe lo que costó el producto
  ws.send(JSON.stringify({ type: 'LOOKUP', code: '1', id: 'c1' }));
  await esperar(() => r.some((x) => x.id === 'c1'));
  assert.deepStrictEqual(r.find((x) => x.id === 'c1').producto, { nombre: 'Dog Chow', precio: 32000 });
  ws.close();

  // Otra conexión: con la llave basta
  ({ ws, r } = await conectar());
  ws.send(JSON.stringify({ type: 'LLAVE', llave }));
  await esperar(() => r.some((x) => x.type === 'LOGIN_OK' && x.conLlave));
  ws.send(JSON.stringify({ type: 'SCAN', code: '9', id: 's' }));
  await esperar(() => lecturas.length === 1);
  // La quitan en la caja: deja de servir de una vez, y la llave ya no entra
  lector.quitarDispositivo(lector.estado().dispositivos[0].id);
  ws.send(JSON.stringify({ type: 'SCAN', code: '9', id: 's2' }));
  await esperar(() => r.some((x) => x.type === 'AUTH_REQUIRED' && x.id === 's2'));
  ws.send(JSON.stringify({ type: 'LLAVE', llave }));
  await esperar(() => r.some((x) => x.llaveQuitada));
  assert.strictEqual(lecturas.length, 1);

  // La administradora sí ve el costo. La página web nunca recibe llave
  ws.send(JSON.stringify({ type: 'LOGIN', usuario: 'jefa', pin: '1234', id: 'j', recordar: true, web: true }));
  await esperar(() => r.some((x) => x.id === 'j'));
  assert.deepStrictEqual(r.find((x) => x.id === 'j'), { type: 'LOGIN_OK', id: 'j', nombre: 'jefa' });
  ws.send(JSON.stringify({ type: 'LOOKUP', code: '1', id: 'c2' }));
  await esperar(() => r.some((x) => x.id === 'c2'));
  assert.strictEqual(r.find((x) => x.id === 'c2').producto.costo, 25000);
  ws.close();
  await lector.apagar();
});

test('probar muchos PIN: se bloquea aunque lleguen todos a la vez', async () => {
  let revisados = 0;
  const lector = crearLector({ carpeta: carpetaTemp(), carpetaWeb: web, puerto: 18475, relayUrl: '', validarUsuario: () => { revisados++; return { ok: false }; } });
  await lector.encender();
  const ws = new WebSocket('wss://127.0.0.1:18475/ws', { rejectUnauthorized: false });
  const r = [];
  ws.on('message', juntador(r));
  await new Promise((ok) => ws.on('open', ok));
  for (let i = 0; i < 40; i++) ws.send(JSON.stringify({ type: 'LOGIN', usuario: 'katheadmin', pin: String(1000 + i), id: 'p' + i }));
  await esperar(() => r.filter((x) => x.type === 'LOGIN_FAIL').length === 40);
  assert.strictEqual(revisados, 8);
  assert.match(r.find((x) => x.id === 'p39').motivo, /Demasiados intentos/);
  ws.close();
  await lector.apagar();
});
