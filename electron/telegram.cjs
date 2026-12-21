// Avisos por Telegram (reemplazan los "correos de aviso").
// Una administradora crea un bot con @BotFather y pega su token en Administración.
// Cada persona que quiera recibir avisos le escribe al bot el código que muestra la
// caja; así nadie más puede conectarse aunque encuentre el bot.
//
// El token se guarda cifrado con la protección de Windows (safeStorage) en
// datos/telegram.json. Ese archivo NO entra en las copias de seguridad.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const API = 'https://api.telegram.org';
const ARCHIVO = 'telegram.json';
const MAX_TEXTO = 3500; // Telegram acepta 4096; se deja margen
const MAX_PENDIENTES = 30;
const VIDA_CODIGO = 15 * 60 * 1000;

const tokenValido = (t) => /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(String(t || '').trim());

const crearTelegram = ({ carpetaDatos, safeStorage, fetchFn = (...a) => globalThis.fetch(...a), api = API, reloj = () => Date.now() }) => {
  const ruta = path.join(carpetaDatos, ARCHIVO);
  // Mensajes que no salieron (sin internet): se reintentan solos
  let pendientes = [];
  let codigo = null; // { valor, vence }

  const cifrar = (texto) => {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return { cifrada: true, valor: safeStorage.encryptString(texto).toString('base64') };
    }
    return { cifrada: false, valor: Buffer.from(texto, 'utf8').toString('base64') };
  };
  const descifrar = ({ cifrada, valor }) =>
    cifrada ? safeStorage.decryptString(Buffer.from(valor, 'base64')) : Buffer.from(valor, 'base64').toString('utf8');

  const leer = () => {
    try {
      const d = JSON.parse(fs.readFileSync(ruta, 'utf8'));
      return {
        token: d.token ? descifrar(d.token) : null,
        bot: typeof d.bot === 'string' ? d.bot : null,
        chats: Array.isArray(d.chats) ? d.chats.filter((c) => c && Number.isFinite(Number(c.id))) : [],
        offset: Number(d.offset) || 0,
      };
    } catch {
      return { token: null, bot: null, chats: [], offset: 0 };
    }
  };
  const guardar = ({ token, bot, chats, offset }) => {
    fs.mkdirSync(carpetaDatos, { recursive: true });
    const tmp = `${ruta}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ token: token ? cifrar(token) : null, bot, chats, offset }, null, 2));
    fs.renameSync(tmp, ruta);
  };

  const llamar = async (token, metodo, cuerpo) => {
    let res;
    try {
      const opciones = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo || {}),
        signal: AbortSignal.timeout(15000),
      };
      res = await fetchFn(`${api}/bot${token}/${metodo}`, opciones);
    } catch {
      const e = new Error('No hay conexión con Telegram. Revisa el internet.');
      e.sinRed = true;
      throw e;
    }
    let datos = null;
    try {
      datos = await res.json();
    } catch {
      datos = null;
    }
    if (!res.ok || !datos || datos.ok !== true) {
      if (res.status === 401 || res.status === 404) throw new Error('Telegram no reconoce ese token. Cópialo otra vez de @BotFather.');
      if (res.status === 403) {
        const e = new Error('Esa persona bloqueó el bot o borró el chat.');
        e.bloqueado = true;
        throw e;
      }
      if (res.status === 409) throw new Error('Este bot está conectado a otro programa (webhook). Usa un bot solo para la caja.');
      throw new Error(`Telegram respondió con un error (${res.status}).`);
    }
    return datos.result;
  };

  const estado = () => {
    const d = leer();
    return {
      configurado: !!d.token,
      bot: d.bot,
      chats: d.chats.map((c) => ({ id: String(c.id), nombre: c.nombre, desde: c.desde })),
      pendientes: pendientes.length,
      codigo: codigo && codigo.vence > reloj() ? codigo.valor : null,
    };
  };

  const guardarToken = async (tokenCrudo) => {
    const token = String(tokenCrudo || '').trim();
    if (!tokenValido(token)) return { ok: false, error: 'Ese no parece un token de bot. Es algo como 123456789:AAH… y lo da @BotFather.' };
    try {
      const yo = await llamar(token, 'getMe');
      const anterior = leer();
      // Mismo bot: se conservan las personas conectadas. Bot nuevo: se empieza de cero.
      const mismo = anterior.bot && yo.username === anterior.bot;
      guardar({ token, bot: yo.username || null, chats: mismo ? anterior.chats : [], offset: mismo ? anterior.offset : 0 });
      pendientes = [];
      return { ok: true, bot: yo.username || null };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  };

  const olvidar = () => {
    try {
      fs.rmSync(ruta, { force: true });
    } catch {
      // nada
    }
    pendientes = [];
    codigo = null;
    return { ok: true };
  };

  const nuevoCodigo = () => {
    codigo = { valor: String(crypto.randomInt(100000, 1000000)), vence: reloj() + VIDA_CODIGO };
    return { ok: true, codigo: codigo.valor, bot: leer().bot };
  };

  // Mensajes que mandaron al bot las personas ya conectadas (textos y audios),
  // esperando a que la caja los lea (por ejemplo, para crear recordatorios).
  let entrantes = [];

  // Lee los mensajes nuevos del bot: conecta a quien mandó el código vigente y
  // guarda en "entrantes" lo que escribieron las personas ya conectadas.
  // Nadie que no esté conectado puede hacer nada con el bot.
  let leyendo = null;
  const leerMensajesNuevos = () => {
    if (!leyendo) leyendo = leerMensajesNuevosYa().finally(() => (leyendo = null));
    return leyendo;
  };
  const leerMensajesNuevosYa = async () => {
    const d = leer();
    if (!d.token) return { ok: false, error: 'Primero pega el token del bot.' };
    let updates;
    try {
      updates = await llamar(d.token, 'getUpdates', { offset: d.offset || undefined, timeout: 0, allowed_updates: ['message'] });
    } catch (e) {
      return { ok: false, error: e.message };
    }
    const vigente = codigo && codigo.vence > reloj() ? codigo.valor : null;
    const nuevas = [];
    let offset = d.offset;
    for (const u of Array.isArray(updates) ? updates : []) {
      offset = Math.max(offset, Number(u.update_id) + 1);
      const m = u.message;
      if (!m || !m.chat || m.chat.type !== 'private') continue;
      const texto = String(m.text || m.caption || '');
      const id = Number(m.chat.id);
      const conectada = d.chats.find((c) => Number(c.id) === id);
      if (conectada) {
        const audio = m.voice || m.audio;
        if (!texto.trim() && !audio) continue;
        entrantes.push({
          chatId: String(id),
          nombre: conectada.nombre,
          texto: texto.slice(0, 1000),
          audio: audio ? { fileId: String(audio.file_id), duracion: Number(audio.duration) || 0, tamano: Number(audio.file_size) || 0 } : null,
          fecha: new Date((Number(m.date) || reloj() / 1000) * 1000).toISOString(),
        });
        if (entrantes.length > 50) entrantes = entrantes.slice(-50);
        continue;
      }
      if (!vigente || !texto.includes(vigente)) continue;
      if (nuevas.some((c) => c.id === id)) continue;
      const nombre = [m.chat.first_name, m.chat.last_name].filter(Boolean).join(' ').slice(0, 60) || m.chat.username || 'Sin nombre';
      nuevas.push({ id, nombre, desde: new Date(reloj()).toISOString() });
    }
    const chats = [...d.chats, ...nuevas];
    guardar({ ...d, chats, offset });
    for (const c of nuevas) {
      try {
        await llamar(d.token, 'sendMessage', {
          chat_id: c.id,
          text:
            '🐾 <b>¡Listo, ya estás conectada!</b>\n\nDesde ahora te llegan aquí los avisos de <b>NUNO Pet Shop</b>:\n📦 productos que se agotan o quedan pocos\n🧾 el resumen cuando se cierra la caja\n💌 clientes habituales que hace rato no vienen\n\n⏰ <b>Recordatorios:</b> mándame un audio o escríbeme, por ejemplo <i>«Recuérdame mañana a las 3 llamar a Agroventa»</i>, y te aviso aquí y en la caja. Escribe <b>ayuda</b> para ver más.',
          parse_mode: 'HTML',
        });
      } catch {
        // no importa: ya quedó conectada
      }
    }
    if (nuevas.length) codigo = null;
    return { ok: true, nuevas: nuevas.map((c) => ({ id: String(c.id), nombre: c.nombre })), chats: chats.length };
  };
  const buscarPersonas = () => leerMensajesNuevos();

  // Lo que escribieron o grabaron las personas conectadas desde la última vez
  const mensajes = async () => {
    const r = await leerMensajesNuevos();
    const lista = entrantes;
    entrantes = [];
    if (!r.ok && !lista.length) return { ok: false, error: r.error, mensajes: [] };
    return { ok: true, mensajes: lista };
  };

  // Baja una nota de voz que mandaron al bot (máximo 2 minutos / 3 MB)
  const bajarAudio = async (fileId) => {
    const d = leer();
    if (!d.token) return { ok: false, error: 'Telegram no está configurado.' };
    try {
      const info = await llamar(d.token, 'getFile', { file_id: String(fileId || '') });
      if (!info || !info.file_path) return { ok: false, error: 'Telegram no entregó el audio.' };
      if (Number(info.file_size) > 3 * 1024 * 1024) return { ok: false, error: 'El audio es muy largo.' };
      let res;
      try {
        res = await fetchFn(`${api}/file/bot${d.token}/${info.file_path}`, { signal: AbortSignal.timeout(30000) });
      } catch {
        return { ok: false, error: 'No hay conexión con Telegram. Revisa el internet.' };
      }
      if (!res.ok) return { ok: false, error: `Telegram respondió con un error (${res.status}).` };
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length > 3 * 1024 * 1024) return { ok: false, error: 'El audio es muy largo.' };
      return { ok: true, base64: bytes.toString('base64'), tipo: /\.mp3$/i.test(info.file_path) ? 'audio/mpeg' : 'audio/ogg' };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  };

  // Responde a una sola persona conectada (nunca a un chat desconocido)
  const responder = async (chatId, textoCrudo) => {
    const d = leer();
    const texto = String(textoCrudo || '').trim().slice(0, MAX_TEXTO);
    if (!d.token || !texto) return { ok: false, error: 'Nada que mandar.' };
    if (!d.chats.some((c) => String(c.id) === String(chatId))) return { ok: false, error: 'Esa persona no está conectada al bot.' };
    try {
      await llamar(d.token, 'sendMessage', { chat_id: Number(chatId), text: texto, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message, sinRed: !!e.sinRed };
    }
  };

  const quitarPersona = (id) => {
    const d = leer();
    guardar({ ...d, chats: d.chats.filter((c) => String(c.id) !== String(id)) });
    return { ok: true };
  };

  // Manda un texto (HTML de Telegram) a todas las personas conectadas.
  // Botones con enlace debajo del mensaje (por ejemplo: abrir WhatsApp). Solo https.
  const limpiarBotones = (botones) =>
    (Array.isArray(botones) ? botones : [])
      .map((b) => ({ text: String((b && b.texto) || '').trim().slice(0, 60), url: String((b && b.url) || '').trim() }))
      .filter((b) => b.text && /^https:\/\/[^\s]{4,2000}$/.test(b.url))
      .slice(0, 10);

  const mandarAhora = async (d, texto, botones = []) => {
    let enviados = 0;
    let error = null;
    let sinRed = false;
    const bloqueados = [];
    for (const c of d.chats) {
      try {
        await llamar(d.token, 'sendMessage', {
          chat_id: Number(c.id),
          text: texto,
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
          ...(botones.length ? { reply_markup: { inline_keyboard: botones.map((b) => [b]) } } : {}),
        });
        enviados++;
      } catch (e) {
        if (e.bloqueado) bloqueados.push(c.nombre);
        if (e.sinRed) sinRed = true;
        error = e.message;
      }
    }
    return { enviados, error, sinRed, bloqueados };
  };

  // Si no hay internet queda guardado y se reintenta.
  const enviar = async (textoCrudo, botonesCrudos) => {
    const texto = String(textoCrudo || '').trim().slice(0, MAX_TEXTO);
    const botones = limpiarBotones(botonesCrudos);
    if (!texto) return { ok: false, error: 'Mensaje vacío.' };
    const d = leer();
    if (!d.token) return { ok: false, error: 'Telegram no está configurado.' };
    if (!d.chats.length) return { ok: false, error: 'Nadie está conectado al bot todavía.' };
    // Primero lo que quedó atrás, en orden
    await reintentar();
    const r = await mandarAhora(d, texto, botones);
    if (r.sinRed) {
      pendientes.push({ texto, botones });
      if (pendientes.length > MAX_PENDIENTES) pendientes = pendientes.slice(-MAX_PENDIENTES);
      return { ok: false, guardado: true, error: r.error };
    }
    return r.enviados > 0
      ? { ok: true, enviados: r.enviados, bloqueados: r.bloqueados }
      : { ok: false, error: r.error, bloqueados: r.bloqueados };
  };

  let reintentando = false;
  const reintentar = async () => {
    if (reintentando || !pendientes.length) return;
    reintentando = true;
    try {
      const d = leer();
      if (!d.token || !d.chats.length) {
        pendientes = [];
        return;
      }
      while (pendientes.length) {
        const r = await mandarAhora(d, pendientes[0].texto, pendientes[0].botones);
        if (r.sinRed) break;
        pendientes.shift();
      }
    } finally {
      reintentando = false;
    }
  };

  return { estado, guardarToken, olvidar, nuevoCodigo, buscarPersonas, quitarPersona, enviar, reintentar, mensajes, bajarAudio, responder };
};

const registrarIpcTelegram = ({ ipcMain, telegram }) => {
  ipcMain.handle('telegram:estado', () => telegram.estado());
  ipcMain.handle('telegram:guardarToken', (_e, token) => telegram.guardarToken(token));
  ipcMain.handle('telegram:olvidar', () => telegram.olvidar());
  ipcMain.handle('telegram:nuevoCodigo', () => telegram.nuevoCodigo());
  ipcMain.handle('telegram:buscarPersonas', () => telegram.buscarPersonas());
  ipcMain.handle('telegram:quitarPersona', (_e, id) => telegram.quitarPersona(String(id)));
  ipcMain.handle('telegram:enviar', (_e, texto, botones) => telegram.enviar(String(texto || ''), botones));
  ipcMain.handle('telegram:mensajes', () => telegram.mensajes());
  ipcMain.handle('telegram:bajarAudio', (_e, fileId) => telegram.bajarAudio(String(fileId || '')));
  ipcMain.handle('telegram:responder', (_e, chatId, texto) => telegram.responder(String(chatId || ''), String(texto || '')));
  // Si se fue el internet, cada minuto se intenta mandar lo que quedó guardado
  const t = setInterval(() => telegram.reintentar().catch(() => {}), 60 * 1000);
  if (t.unref) t.unref();
};

module.exports = { crearTelegram, registrarIpcTelegram, tokenValido };
