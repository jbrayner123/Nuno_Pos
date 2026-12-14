// Conexión con Nuno-Baños (su base de datos está en Supabase).
// La caja entra con una cuenta de trabajadora de Nuno-Baños (por ejemplo "cajapos")
// y usa las MISMAS funciones que usa esa app: get_appointments para leer, y
// create_appointment / update_appointment / set_appointment_status para que la
// Agenda del POS y Nuno-Baños sean una sola agenda. Solo se permiten las
// funciones de la lista RPC_PERMITIDAS.
//
// La contraseña se guarda cifrada con la protección de Windows (safeStorage) en
// datos/banos-cuenta.json. Ese archivo NO entra en las copias de seguridad.
const fs = require('node:fs');
const path = require('node:path');

// Datos públicos del proyecto de Nuno-Baños (los mismos que trae esa app).
// La clave "publishable" está hecha para ir dentro de las apps: la seguridad
// la ponen las reglas de su base (solo trabajadoras con sesión pueden leer).
const SUPABASE_URL = 'https://nbqnfmannjxbigwmmwij.supabase.co';
const SUPABASE_KEY = 'sb_publishable_6cpqx0IA26Mxlk6j_X3NrQ_fXu4Ly42';
const DOMINIO_CORREO = 'nunopetshop.app';

// Dos cuentas posibles:
//  - "caja": la que usan los cajeros. Tiene que ser una cuenta NORMAL de Nuno-Baños.
//  - "admin": opcional, la usan las administradoras del POS (puede ser de administradora).
const ARCHIVOS = { caja: 'banos-cuenta.json', admin: 'banos-cuenta-admin.json' };
const CUENTAS = Object.keys(ARCHIVOS);

const MENSAJE_CAJA_ADMIN =
  'Esa es una cuenta de administradora de Nuno-Baños. Para la caja (la que usan los cajeros) pon una cuenta normal; ' +
  'la de administradora va en "Cuenta de administradora".';
const MENSAJE_CAJERO_ADMIN =
  'La cuenta de Nuno-Baños de esta caja es de administradora y los cajeros solo pueden usar una cuenta normal. ' +
  'Pide a una administradora que la cambie en Administración.';

const correoDe = (usuario) => {
  const u = String(usuario || '').trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${DOMINIO_CORREO}`;
};

// Funciones de Nuno-Baños que el POS puede llamar (nada más)
const RPC_PERMITIDAS = new Set([
  'get_appointments',
  'search_pets',
  'client_pets',
  'find_client_by_phone',
  'create_client_with_pet',
  'add_pet_to_client',
  'create_appointment',
  'update_appointment',
  'set_appointment_status',
  'breed_minutes',
  // Ficha completa de la cita (igual que en Nuno-Baños)
  'set_pet_breed',
  'set_bath_note',
  'set_appointment_extras',
  'bath_log',
  'team_pets',
  'confirm_web_request',
]);

// Fotos: como máximo 5 MB, y solo nombres seguros (ids de Supabase)
const MAX_FOTO = 5 * 1024 * 1024;
const idSeguro = (id) => /^[0-9a-zA-Z-]{8,64}$/.test(String(id || ''));
// Archivos que manda la página web (audio y foto): carpeta/archivo sin "..".
const rutaWebSegura = (p) => /^[0-9a-zA-Z_\-]+(\/[0-9a-zA-Z_.\-]+)+$/.test(String(p || '')) && !String(p).includes('..');

// Las funciones de Nuno-Baños avisan un cruce de horario así: 'cruce:Luna|inicio|fin'
const leerCruce = (mensaje) => {
  const m = /^cruce:(.*)\|(\d+)\|(\d+)$/.exec(String(mensaje || '').trim());
  if (!m) return null;
  return { mascota: m[1], inicio: new Date(Number(m[2]) * 1000).toISOString(), fin: new Date(Number(m[3]) * 1000).toISOString() };
};

const errorCon = (mensaje, extra = {}) => Object.assign(new Error(mensaje), extra);

const mensajeError = (status, cuerpo, esFuncion) => {
  if (esFuncion && cuerpo && typeof cuerpo.message === 'string') {
    if (leerCruce(cuerpo.message)) return 'Ese horario se cruza con otra cita.';
    // P0001 = mensajes propios de Nuno-Baños, ya escritos en español claro
    if (cuerpo.code === 'P0001') return cuerpo.message;
  }
  const texto = JSON.stringify(cuerpo || {}).toLowerCase();
  if (status === 400 && texto.includes('invalid')) return 'Usuario o contraseña de Nuno-Baños incorrectos.';
  if (texto.includes('not confirmed')) return 'La cuenta de Nuno-Baños no está confirmada.';
  if (status === 401 || status === 403 || texto.includes('permiso') || texto.includes('staff'))
    return 'Esa cuenta no tiene permiso en Nuno-Baños. Revisa que sea una trabajadora activa.';
  return `Nuno-Baños respondió con un error (${status}).`;
};

const crearClienteBanos = ({
  carpetaDatos,
  safeStorage,
  fetchFn = (...args) => globalThis.fetch(...args),
  url = SUPABASE_URL,
  clave = SUPABASE_KEY,
}) => {
  const ruta = (cuenta) => path.join(carpetaDatos, ARCHIVOS[cuenta]);
  const sesiones = { caja: null, admin: null }; // { token, vence, esAdmin }
  // Quién está usando el POS ahora: 'admin' o 'cajero' (por defecto el más limitado)
  let perfil = 'cajero';
  const cuentaValida = (c) => (CUENTAS.includes(c) ? c : 'caja');

  const cifrar = (texto) => {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return { cifrada: true, valor: safeStorage.encryptString(texto).toString('base64') };
    }
    // Sin cifrado disponible (no debería pasar en Windows): se guarda solo ofuscada
    return { cifrada: false, valor: Buffer.from(texto, 'utf8').toString('base64') };
  };
  const descifrar = ({ cifrada, valor }) =>
    cifrada ? safeStorage.decryptString(Buffer.from(valor, 'base64')) : Buffer.from(valor, 'base64').toString('utf8');

  const leerCuenta = (cuenta) => {
    try {
      const datos = JSON.parse(fs.readFileSync(ruta(cuenta), 'utf8'));
      if (!datos.usuario || !datos.clave) return null;
      return { usuario: datos.usuario, password: descifrar(datos.clave) };
    } catch {
      return null;
    }
  };

  const pedir = async (camino, { metodo = 'POST', token, cuerpo, bruto, tipo, cabeceras = {} } = {}) => {
    let res;
    try {
      res = await fetchFn(`${url}${camino}`, {
        method: metodo,
        headers: {
          apikey: clave,
          'Content-Type': bruto ? tipo || 'application/octet-stream' : 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...cabeceras,
        },
        body: bruto ? bruto : cuerpo ? JSON.stringify(cuerpo) : undefined,
        signal: AbortSignal.timeout(bruto ? 60000 : 15000),
      });
    } catch {
      throw errorCon('No hay conexión con Nuno-Baños. Revisa el internet.', { sinRed: true });
    }
    let datos = null;
    try {
      datos = await res.json();
    } catch {
      datos = null;
    }
    if (!res.ok) {
      const esFuncion = camino.startsWith('/rest/');
      throw errorCon(mensajeError(res.status, datos, esFuncion), {
        status: res.status,
        cruce: esFuncion && datos ? leerCruce(datos.message) : null,
        sesionVencida: res.status === 401 || /jwt/i.test(JSON.stringify(datos || {})),
      });
    }
    return datos;
  };

  const entrar = async (usuario, password) => {
    const datos = await pedir('/auth/v1/token?grant_type=password', {
      cuerpo: { email: correoDe(usuario), password },
    });
    if (!datos || !datos.access_token) throw new Error('Nuno-Baños no devolvió una sesión.');
    // ¿Es de administradora? (los cajeros no pueden usar una así)
    const esAdmin = (await pedir('/rest/v1/rpc/is_admin', { token: datos.access_token, cuerpo: {} })) === true;
    return { token: datos.access_token, vence: Date.now() + Math.max(60, (datos.expires_in || 3600) - 60) * 1000, esAdmin };
  };

  // La cuenta que toca según quién usa el POS
  const cuentaActiva = () => (perfil === 'admin' && leerCuenta('admin') ? 'admin' : 'caja');

  const token = async () => {
    const cual = cuentaActiva();
    let s = sesiones[cual];
    if (!s || s.vence <= Date.now()) {
      const cuenta = leerCuenta(cual);
      if (!cuenta) throw new Error('Falta conectar la cuenta de Nuno-Baños de la caja (en Administración).');
      s = sesiones[cual] = await entrar(cuenta.usuario, cuenta.password);
    }
    if (cual === 'caja' && perfil !== 'admin' && s.esAdmin) throw errorCon(MENSAJE_CAJERO_ADMIN, { esAdmin: true });
    return s.token;
  };
  const sesionVencida = () => {
    sesiones[cuentaActiva()] = null;
  };
  // Hace la petición; si la sesión venció, entra de nuevo y la repite una vez
  const conSesion = async (hacer) => {
    try {
      return await hacer(await token());
    } catch (err) {
      if (!err.sesionVencida) throw err;
      sesionVencida();
      return hacer(await token());
    }
  };

  return {
    // configurado/usuario: la cuenta que usará quien está en el POS ahora
    estado() {
      const caja = leerCuenta('caja');
      const admin = leerCuenta('admin');
      const activa = cuentaActiva() === 'admin' ? admin : caja;
      return {
        configurado: Boolean(activa),
        usuario: activa ? activa.usuario : null,
        caja: caja ? caja.usuario : null,
        admin: admin ? admin.usuario : null,
      };
    },

    // Quién usa el POS: 'admin' o 'cajero'
    usarPerfil(rol) {
      perfil = rol === 'admin' ? 'admin' : 'cajero';
      return { ok: true };
    },

    // Prueba la cuenta y, si entra, la guarda. Con cual = 'auto' (lo normal) se decide sola:
    // una de administradora queda como "admin" y una normal como la de la caja.
    // La de la caja nunca puede ser de administradora.
    async guardarCuenta(usuario, password, cual = 'auto') {
      const u = String(usuario || '').trim();
      if (!u || !password) return { ok: false, error: 'Escribe el usuario y la contraseña.' };
      try {
        const s = await entrar(u, password);
        const c = cual === 'auto' ? (s.esAdmin ? 'admin' : 'caja') : cuentaValida(cual);
        if (c === 'caja' && s.esAdmin) return { ok: false, error: MENSAJE_CAJA_ADMIN, esAdmin: true };
        fs.mkdirSync(carpetaDatos, { recursive: true });
        fs.writeFileSync(ruta(c), JSON.stringify({ usuario: u, clave: cifrar(password) }), 'utf8');
        sesiones[c] = s;
        return { ok: true, cual: c };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    olvidarCuenta(cual = 'caja') {
      const c = cuentaValida(cual);
      sesiones[c] = null;
      fs.rmSync(ruta(c), { force: true });
      return { ok: true };
    },

    // Llama una función permitida de Nuno-Baños. Si la sesión venció se entra
    // de nuevo y se repite UNA vez (solo en ese caso, para no crear citas dobles).
    async rpc(nombre, params = {}) {
      if (!RPC_PERMITIDAS.has(nombre)) return { ok: false, error: 'Esa acción no está permitida desde el POS.' };
      const camino = `/rest/v1/rpc/${nombre}`;
      try {
        let datos;
        try {
          datos = await pedir(camino, { token: await token(), cuerpo: params });
        } catch (err) {
          if (!err.sesionVencida) throw err;
          sesionVencida();
          datos = await pedir(camino, { token: await token(), cuerpo: params });
        }
        return { ok: true, datos };
      } catch (err) {
        return { ok: false, error: err.message, cruce: err.cruce || null, sinRed: Boolean(err.sinRed) };
      }
    },

    // Citas de Nuno-Baños entre dos instantes (ISO)
    async citas(desde, hasta) {
      const res = await this.rpc('get_appointments', { p_from: desde, p_to: hasta });
      return res.ok ? { ok: true, citas: Array.isArray(res.datos) ? res.datos : [] } : { ok: false, error: res.error };
    },

    // Razas de Nuno-Baños (con cuánto dura el baño de cada una)
    async razas() {
      try {
        const datos = await conSesion((t) =>
          pedir('/rest/v1/breeds?select=id,name,minutes&active=eq.true&order=sort,name', { metodo: 'GET', token: t })
        );
        return {
          ok: true,
          razas: Array.isArray(datos)
            ? datos.map((r) => ({ id: String(r.id), nombre: String(r.name), minutos: Number(r.minutes) || 60 }))
            : [],
        };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    // Foto de la mascota: se sube al mismo lugar que usa Nuno-Baños (pets/<id>.jpg)
    // y se guarda en la mascota, así se ve también en el celular.
    async subirFotoMascota(petId, bytes) {
      if (!idSeguro(petId)) return { ok: false, error: 'Mascota no válida.' };
      const datos = Buffer.from(bytes || []);
      if (datos.length < 100) return { ok: false, error: 'La foto está vacía.' };
      if (datos.length > MAX_FOTO) return { ok: false, error: 'La foto es muy pesada (máximo 5 MB).' };
      const archivo = `${petId}.jpg`;
      try {
        await conSesion((t) =>
          pedir(`/storage/v1/object/pets/${archivo}`, {
            token: t,
            bruto: datos,
            tipo: 'image/jpeg',
            cabeceras: { 'x-upsert': 'true', 'cache-control': '3600' },
          })
        );
        const enlace = `${url}/storage/v1/object/public/pets/${archivo}?v=${Date.now()}`;
        await conSesion((t) => pedir('/rest/v1/rpc/set_pet_photo', { token: t, cuerpo: { p_pet_id: petId, p_url: enlace } }));
        return { ok: true, url: enlace };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    // Enlace temporal (1 hora) para ver la foto o escuchar el audio que mandó la página web
    async enlaceWeb(ruta) {
      if (!rutaWebSegura(ruta)) return { ok: false, error: 'Archivo no válido.' };
      try {
        const datos = await conSesion((t) =>
          pedir(`/storage/v1/object/sign/web_uploads/${ruta}`, { token: t, cuerpo: { expiresIn: 3600 } })
        );
        const firmado = datos && (datos.signedURL || datos.signedUrl);
        if (!firmado) return { ok: false, error: 'Nuno-Baños no devolvió el archivo.' };
        return { ok: true, url: firmado.startsWith('http') ? firmado : `${url}/storage/v1${firmado}` };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    // Lista de servicios ("Baño", "Baño y corte"...) que usa Nuno-Baños al agendar
    async servicios() {
      const camino = '/rest/v1/service_types?select=id,name&order=created_at';
      try {
        let datos;
        try {
          datos = await pedir(camino, { metodo: 'GET', token: await token() });
        } catch (err) {
          if (!err.sesionVencida) throw err;
          sesionVencida();
          datos = await pedir(camino, { metodo: 'GET', token: await token() });
        }
        return { ok: true, servicios: Array.isArray(datos) ? datos.map((d) => String(d.name)) : [] };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },
  };
};

const registrarIpcBanos = ({ ipcMain, cliente }) => {
  ipcMain.handle('banos:estado', () => cliente.estado());
  ipcMain.handle('banos:guardarCuenta', (_e, usuario, password, cual) => cliente.guardarCuenta(usuario, password, cual));
  ipcMain.handle('banos:olvidarCuenta', (_e, cual) => cliente.olvidarCuenta(cual));
  ipcMain.handle('banos:perfil', (_e, rol) => cliente.usarPerfil(rol));
  ipcMain.handle('banos:citas', (_e, desde, hasta) => cliente.citas(desde, hasta));
  ipcMain.handle('banos:rpc', (_e, nombre, params) => cliente.rpc(String(nombre), params && typeof params === 'object' ? params : {}));
  ipcMain.handle('banos:servicios', () => cliente.servicios());
  ipcMain.handle('banos:razas', () => cliente.razas());
  ipcMain.handle('banos:subirFoto', (_e, petId, bytes) => cliente.subirFotoMascota(String(petId), bytes));
  ipcMain.handle('banos:enlaceWeb', (_e, ruta) => cliente.enlaceWeb(String(ruta)));
};

module.exports = { crearClienteBanos, registrarIpcBanos, correoDe, leerCruce, RPC_PERMITIDAS };
