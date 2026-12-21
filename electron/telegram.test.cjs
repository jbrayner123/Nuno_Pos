// Pruebas de los avisos por Telegram con un Telegram falso (sin internet).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crearTelegram, tokenValido } = require('./telegram.cjs');

const TOKEN = '123456789:AAHfakeTokenParaPruebas_abcdefghijkl';
const carpetaNueva = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-tg-'));

// Telegram falso: guarda lo que se manda y deja simular mensajes y caídas de internet
const falso = () => {
  const s = { enviados: [], updates: [], sinRed: false, bloqueados: new Set(), offsets: [] };
  s.fetch = async (url, op) => {
    if (s.sinRed) throw new TypeError('fetch failed');
    const m = /\/bot([^/]+)\/(\w+)$/.exec(url);
    let cuerpo;
    if (op.body instanceof FormData) {
      cuerpo = Object.fromEntries([...op.body.entries()].filter(([k]) => k !== 'photo'));
      const foto = op.body.get('photo');
      cuerpo.foto = foto ? Buffer.from(await foto.arrayBuffer()).toString() : null;
    } else cuerpo = JSON.parse(op.body);
    const r = (status, datos) => ({ ok: status === 200, status, json: async () => datos });
    if (m[1] !== TOKEN) return r(401, { ok: false, description: 'Unauthorized' });
    if (m[2] === 'getMe') return r(200, { ok: true, result: { username: 'nuno_caja_bot' } });
    if (m[2] === 'getUpdates') {
      s.offsets.push(cuerpo.offset);
      return r(200, { ok: true, result: s.updates.filter((u) => !cuerpo.offset || u.update_id >= cuerpo.offset) });
    }
    if (m[2] === 'sendPhoto') {
      if (s.fotoMala) return r(400, { ok: false });
      s.enviados.push({ ...cuerpo, tipo: 'foto' });
      return r(200, { ok: true, result: {} });
    }
    if (m[2] === 'sendMessage') {
      if (s.bloqueados.has(cuerpo.chat_id)) return r(403, { ok: false });
      s.enviados.push(cuerpo);
      return r(200, { ok: true, result: {} });
    }
    return r(404, { ok: false });
  };
  return s;
};
const msg = (update_id, chatId, texto, nombre = 'Milena') => ({
  update_id,
  message: { text: texto, chat: { id: chatId, type: 'private', first_name: nombre } },
});

test('el token se revisa con Telegram y se guarda cifrado', async () => {
  const carpeta = carpetaNueva();
  const tg = falso();
  const cifrado = { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from(`X${t}`), decryptString: (b) => b.toString().slice(1) };
  const t = crearTelegram({ carpetaDatos: carpeta, safeStorage: cifrado, fetchFn: tg.fetch });
  assert.strictEqual(tokenValido('hola'), false);
  assert.strictEqual((await t.guardarToken('hola')).ok, false);
  const malo = await t.guardarToken('123456789:BBHotroTokenQueNoExisteParaNada_xyz');
  assert.strictEqual(malo.ok, false);
  assert.match(malo.error, /no reconoce/);
  const bien = await t.guardarToken(`  ${TOKEN} `);
  assert.deepStrictEqual(bien, { ok: true, bot: 'nuno_caja_bot' });
  const guardado = fs.readFileSync(path.join(carpeta, 'telegram.json'), 'utf8');
  assert.ok(!guardado.includes(TOKEN), 'el token no queda en texto plano');
  assert.strictEqual(t.estado().configurado, true);
  assert.strictEqual(t.estado().bot, 'nuno_caja_bot');
});

test('solo se conecta quien manda el código vigente', async () => {
  const tg = falso();
  let ahora = 1_000_000;
  const t = crearTelegram({ carpetaDatos: carpetaNueva(), fetchFn: tg.fetch, reloj: () => ahora });
  await t.guardarToken(TOKEN);
  const { codigo } = t.nuevoCodigo();
  assert.match(codigo, /^\d{6}$/);
  tg.updates.push(msg(10, 111, 'hola'), msg(11, 222, `/start ${codigo}`, 'Katherin'), msg(12, 333, '999999', 'Extraño'));
  const r = await t.buscarPersonas();
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.nuevas.map((c) => c.nombre), ['Katherin']);
  assert.strictEqual(tg.enviados[0].chat_id, 222, 'le llega el mensaje de bienvenida');
  // Los mensajes ya leídos no se vuelven a pedir
  await t.buscarPersonas();
  assert.strictEqual(tg.offsets.at(-1), 13);
  // El código vence
  const otro = t.nuevoCodigo().codigo;
  ahora += 16 * 60 * 1000;
  tg.updates.push(msg(13, 444, otro, 'Tarde'));
  assert.deepStrictEqual((await t.buscarPersonas()).nuevas, []);
  assert.strictEqual(t.estado().chats.length, 1);
});

test('enviar llega a todas; sin internet se guarda y se reintenta', async () => {
  const tg = falso();
  const t = crearTelegram({ carpetaDatos: carpetaNueva(), fetchFn: tg.fetch });
  await t.guardarToken(TOKEN);
  assert.match((await t.enviar('hola')).error, /Nadie/);
  const c1 = t.nuevoCodigo().codigo;
  tg.updates.push(msg(1, 111, c1, 'Milena'));
  await t.buscarPersonas();
  const c2 = t.nuevoCodigo().codigo;
  tg.updates.push(msg(2, 222, c2, 'Katherin'));
  await t.buscarPersonas();
  tg.enviados.length = 0;

  const r = await t.enviar('⚠️ Quedan pocos: Dog Chow');
  assert.deepStrictEqual(r, { ok: true, enviados: 2, bloqueados: [] });

  tg.sinRed = true;
  const caido = await t.enviar('Se agotó: Arena');
  assert.strictEqual(caido.guardado, true);
  assert.strictEqual(t.estado().pendientes, 1);
  tg.sinRed = false;
  await t.reintentar();
  assert.strictEqual(t.estado().pendientes, 0);
  assert.deepStrictEqual(tg.enviados.slice(-2).map((m) => m.text), ['Se agotó: Arena', 'Se agotó: Arena']);

  // Si una bloquea el bot, a la otra igual le llega
  tg.bloqueados.add(111);
  const r2 = await t.enviar('Resumen');
  assert.strictEqual(r2.ok, true);
  assert.deepStrictEqual(r2.bloqueados, ['Milena']);

  t.quitarPersona('111');
  assert.deepStrictEqual(t.estado().chats.map((c) => c.nombre), ['Katherin']);
  t.olvidar();
  assert.strictEqual(t.estado().configurado, false);
});


test('enviar con botones de enlace (WhatsApp): solo https, también al reintentar', async () => {
  const tg = falso();
  const t = crearTelegram({ carpetaDatos: carpetaNueva(), fetchFn: tg.fetch });
  await t.guardarToken(TOKEN);
  const c1 = t.nuevoCodigo().codigo;
  tg.updates.push(msg(1, 111, c1, 'Milena'));
  await t.buscarPersonas();
  tg.enviados.length = 0;

  await t.enviar('Clientes para recordar', [
    { texto: '💬 WhatsApp a José', url: 'https://wa.me/573001234567?text=Hola' },
    { texto: 'Malo', url: 'javascript:alert(1)' },
    { texto: '', url: 'https://wa.me/573000000000' },
  ]);
  assert.deepStrictEqual(tg.enviados[0].reply_markup, {
    inline_keyboard: [[{ text: '💬 WhatsApp a José', url: 'https://wa.me/573001234567?text=Hola' }]],
  });
  // Sin botones no se manda teclado
  await t.enviar('Sin botones');
  assert.strictEqual(tg.enviados[1].reply_markup, undefined);
  // Sin internet queda guardado con su botón
  tg.sinRed = true;
  await t.enviar('Guardado', [{ texto: 'WA', url: 'https://wa.me/573001112233' }]);
  tg.sinRed = false;
  await t.reintentar();
  assert.strictEqual(tg.enviados.at(-1).text, 'Guardado');
  assert.deepStrictEqual(tg.enviados.at(-1).reply_markup.inline_keyboard, [[{ text: 'WA', url: 'https://wa.me/573001112233' }]]);
});

test('mensajes y audios de las personas conectadas; los desconocidos no cuentan', async () => {
  const carpeta = carpetaNueva();
  const tg = falso();
  const fetchFn = async (url, op) => {
    if (url.endsWith('/getFile')) {
      const { file_id } = JSON.parse(op.body);
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { file_id, file_size: 9, file_path: 'voice/file_1.oga' } }) };
    }
    if (url.includes('/file/bot')) {
      assert.ok(url.endsWith(`/file/bot${TOKEN}/voice/file_1.oga`));
      return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('OggS-audio').buffer };
    }
    return tg.fetch(url, op);
  };
  const t = crearTelegram({ carpetaDatos: carpeta, safeStorage: null, fetchFn });
  await t.guardarToken(TOKEN);
  const { codigo } = t.nuevoCodigo();
  tg.updates.push(msg(1, 111, `hola ${codigo}`));
  await t.buscarPersonas();
  tg.updates.push(msg(2, 111, 'recuérdame mañana a las 3 llamar a Agroventa'));
  tg.updates.push({ update_id: 3, message: { voice: { file_id: 'voz-1', duration: 4, file_size: 9 }, date: 1766300000, chat: { id: 111, type: 'private', first_name: 'Milena' } } });
  tg.updates.push(msg(4, 999, 'recuérdame algo', 'Extraño'));
  const r = await t.mensajes();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.mensajes.length, 2);
  assert.deepStrictEqual(r.mensajes.map((m) => m.chatId), ['111', '111']);
  assert.strictEqual(r.mensajes[0].texto, 'recuérdame mañana a las 3 llamar a Agroventa');
  assert.deepStrictEqual(r.mensajes[1].audio, { fileId: 'voz-1', duracion: 4, tamano: 9 });
  // Ya se entregaron: no se repiten
  assert.strictEqual((await t.mensajes()).mensajes.length, 0);
  const a = await t.bajarAudio('voz-1');
  assert.strictEqual(a.ok, true);
  assert.strictEqual(Buffer.from(a.base64, 'base64').toString(), 'OggS-audio');
  assert.strictEqual(a.tipo, 'audio/ogg');
  // Solo se le responde a quien está conectado
  assert.strictEqual((await t.responder('111', 'Listo')).ok, true);
  assert.strictEqual((await t.responder('999', 'Hola')).ok, false);
  assert.deepStrictEqual(tg.enviados.filter((e) => e.text === 'Listo').map((e) => e.chat_id), [111]);
  assert.strictEqual(tg.enviados.some((e) => e.chat_id === 999), false);
});
