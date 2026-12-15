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

// renderizar(html) → Buffer con la foto (JPG) de la tarjeta. Si falta o falla, se manda solo el texto.
const crearTelegram = ({
  carpetaDatos,
  safeStorage,
  fetchFn = (...a) => globalThis.fetch(...a),
  api = API,
  reloj = () => Date.now(),
  renderizar = null,
}) => {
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

  // foto: Buffer opcional; si viene, se manda como archivo (multipart) en el campo "photo"
  const llamar = async (token, metodo, cuerpo, foto) => {
    let res;
    try {
      let opciones;
      if (foto) {
        const form = new FormData();
        for (const [k, v] of Object.entries(cuerpo || {})) form.append(k, typeof v === 'string' ? v : JSON.stringify(v));
        form.append('photo', new Blob([foto], { type: 'image/jpeg' }), 'nuno.jpg');
        opciones = { method: 'POST', body: form, signal: AbortSignal.timeout(30000) };
      } else {
        opciones = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cuerpo || {}),
          signal: AbortSignal.timeout(15000),
        };
      }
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

  // Lee los mensajes nuevos del bot y conecta a quien mandó el código vigente.
  const buscarPersonas = async () => {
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
      const texto = String(m.text || '');
      if (!vigente || !texto.includes(vigente)) continue;
      const id = Number(m.chat.id);
      if (d.chats.some((c) => Number(c.id) === id) || nuevas.some((c) => c.id === id)) continue;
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
            '🐾 <b>¡Listo, ya estás conectada!</b>\n\nDesde ahora te llegan aquí los avisos de <b>NUNO Pet Shop</b>:\n📦 productos que se agotan o quedan pocos\n🧾 el resumen cuando se cierra la caja',
          parse_mode: 'HTML',
        });
      } catch {
        // no importa: ya quedó conectada
      }
    }
    if (nuevas.length) codigo = null;
    return { ok: true, nuevas: nuevas.map((c) => ({ id: String(c.id), nombre: c.nombre })), chats: chats.length };
  };

  const quitarPersona = (id) => {
    const d = leer();
    guardar({ ...d, chats: d.chats.filter((c) => String(c.id) !== String(id)) });
    return { ok: true };
  };

  // Manda un aviso a todas las personas conectadas. Un aviso es { texto, leyenda?, foto? }:
  // con foto va la tarjeta y la leyenda debajo; sin foto, el texto completo.
  const mandarAhora = async (d, aviso) => {
    let enviados = 0;
    let error = null;
    let sinRed = false;
    const bloqueados = [];
    for (const c of d.chats) {
      try {
        if (aviso.foto) {
          await llamar(d.token, 'sendPhoto', { chat_id: String(c.id), caption: aviso.leyenda || '', parse_mode: 'HTML' }, aviso.foto);
        } else {
          await llamar(d.token, 'sendMessage', {
            chat_id: Number(c.id),
            text: aviso.texto,
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
          });
        }
        enviados++;
      } catch (e) {
        if (e.bloqueado) bloqueados.push(c.nombre);
        if (e.sinRed) sinRed = true;
        error = e.message;
      }
    }
    return { enviados, error, sinRed, bloqueados };
  };

  const prepararAviso = async (entrada) => {
    const e = typeof entrada === 'string' ? { texto: entrada } : entrada || {};
    const aviso = {
      texto: String(e.texto || '').trim().slice(0, MAX_TEXTO),
      leyenda: String(e.leyenda || '').trim().slice(0, 1000),
      foto: null,
    };
    if (e.html && renderizar) {
      try {
        aviso.foto = await renderizar(String(e.html));
      } catch {
        aviso.foto = null; // si no se pudo dibujar, va el texto
      }
    }
    return aviso;
  };

  const enviar = async (entrada) => {
    const d = leer();
    if (!d.token) return { ok: false, error: 'Telegram no está configurado.' };
    if (!d.chats.length) return { ok: false, error: 'Nadie está conectado al bot todavía.' };
    const aviso = await prepararAviso(entrada);
    if (!aviso.texto && !aviso.foto) return { ok: false, error: 'Mensaje vacío.' };
    // Primero lo que quedó atrás, en orden
    await reintentar();
    let r = await mandarAhora(d, aviso);
    // Si Telegram no aceptó la foto (y sí hay internet), se intenta con el texto
    if (aviso.foto && !r.enviados && !r.sinRed && aviso.texto) r = await mandarAhora(d, { ...aviso, foto: null });
    if (r.sinRed) {
      pendientes.push(aviso);
      if (pendientes.length > MAX_PENDIENTES) pendientes = pendientes.slice(-MAX_PENDIENTES);
      return { ok: false, guardado: true, error: r.error };
    }
    return r.enviados > 0
      ? { ok: true, enviados: r.enviados, bloqueados: r.bloqueados, conFoto: !!aviso.foto }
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
        const r = await mandarAhora(d, pendientes[0]);
        if (r.sinRed) break;
        pendientes.shift();
      }
    } finally {
      reintentando = false;
    }
  };

  return { estado, guardarToken, olvidar, nuevoCodigo, buscarPersonas, quitarPersona, enviar, reintentar };
};

const registrarIpcTelegram = ({ ipcMain, telegram }) => {
  ipcMain.handle('telegram:estado', () => telegram.estado());
  ipcMain.handle('telegram:guardarToken', (_e, token) => telegram.guardarToken(token));
  ipcMain.handle('telegram:olvidar', () => telegram.olvidar());
  ipcMain.handle('telegram:nuevoCodigo', () => telegram.nuevoCodigo());
  ipcMain.handle('telegram:buscarPersonas', () => telegram.buscarPersonas());
  ipcMain.handle('telegram:quitarPersona', (_e, id) => telegram.quitarPersona(String(id)));
  ipcMain.handle('telegram:enviar', (_e, aviso) =>
    telegram.enviar(
      typeof aviso === 'string'
        ? aviso
        : { texto: String(aviso?.texto || ''), leyenda: String(aviso?.leyenda || ''), html: aviso?.html ? String(aviso.html).slice(0, 8_000_000) : '' }
    )
  );
  // Si se fue el internet, cada minuto se intenta mandar lo que quedó guardado
  const t = setInterval(() => telegram.reintentar().catch(() => {}), 60 * 1000);
  if (t.unref) t.unref();
};

// Dibuja la tarjeta HTML en una ventana invisible y devuelve la foto (JPG).
const crearRenderizador = ({ BrowserWindow }) => async (html) => {
  const os = require('node:os');
  const archivo = path.join(os.tmpdir(), `nuno-tarjeta-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(archivo, html, 'utf8');
  const ANCHO = 960; // la tarjeta mide 480 y se dibuja al doble para que se vea nítida
  const w = new BrowserWindow({
    show: false,
    width: ANCHO,
    height: 600,
    useContentSize: true,
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  try {
    await w.loadFile(archivo);
    // Espera letras y fotos (máximo 4 segundos)
    const alto = await w.webContents.executeJavaScript(`(async () => {
      const fotos = [...document.images].map((i) => i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }));
      await Promise.race([Promise.all([document.fonts.ready, ...fotos]), new Promise((r) => setTimeout(r, 4000))]);
      return Math.ceil(document.documentElement.getBoundingClientRect().height);
    })()`);
    w.setContentSize(ANCHO, Math.min(4000, Math.max(200, Number(alto) || 600)));
    await new Promise((r) => setTimeout(r, 250));
    const imagen = await w.webContents.capturePage();
    return imagen.toJPEG(90);
  } finally {
    w.destroy();
    fs.rmSync(archivo, { force: true });
  }
};

module.exports = { crearTelegram, registrarIpcTelegram, crearRenderizador, tokenValido };
