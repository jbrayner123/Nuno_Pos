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

const ARCHIVO = 'banos-cuenta.json';

const MENSAJE_ADMIN =
  'Esa es una cuenta de administradora de Nuno-Baños. En la caja usa una cuenta de trabajadora (no admin).';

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
]);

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
  const ruta = path.join(carpetaDatos, ARCHIVO);
  let sesion = null; // { token, vence }

  const cifrar = (texto) => {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return { cifrada: true, valor: safeStorage.encryptString(texto).toString('base64') };
    }
    // Sin cifrado disponible (no debería pasar en Windows): se guarda solo ofuscada
    return { cifrada: false, valor: Buffer.from(texto, 'utf8').toString('base64') };
  };
  const descifrar = ({ cifrada, valor }) =>
    cifrada ? safeStorage.decryptString(Buffer.from(valor, 'base64')) : Buffer.from(valor, 'base64').toString('utf8');

  const leerCuenta = () => {
    try {
      const datos = JSON.parse(fs.readFileSync(ruta, 'utf8'));
      if (!datos.usuario || !datos.clave) return null;
      return { usuario: datos.usuario, password: descifrar(datos.clave) };
    } catch {
      return null;
    }
  };

  const pedir = async (camino, { metodo = 'POST', token, cuerpo } = {}) => {
    let res;
    try {
      res = await fetchFn(`${url}${camino}`, {
        method: metodo,
        headers: {
          apikey: clave,
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        signal: AbortSignal.timeout(15000),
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
    // La caja solo trabaja con cuentas de trabajadora: nunca con una de administradora
    const esAdmin = await pedir('/rest/v1/rpc/is_admin', { token: datos.access_token, cuerpo: {} });
    if (esAdmin === true) throw errorCon(MENSAJE_ADMIN, { esAdmin: true });
    sesion = { token: datos.access_token, vence: Date.now() + Math.max(60, (datos.expires_in || 3600) - 60) * 1000 };
    return sesion.token;
  };

  const token = async () => {
    if (sesion && sesion.vence > Date.now()) return sesion.token;
    const cuenta = leerCuenta();
    if (!cuenta) throw new Error('Falta conectar la cuenta de Nuno-Baños (en Administración).');
    return entrar(cuenta.usuario, cuenta.password);
  };

  return {
    estado() {
      const cuenta = leerCuenta();
      return { configurado: Boolean(cuenta), usuario: cuenta ? cuenta.usuario : null };
    },

    // Prueba la cuenta y, si entra, la guarda
    async guardarCuenta(usuario, password) {
      const u = String(usuario || '').trim();
      if (!u || !password) return { ok: false, error: 'Escribe el usuario y la contraseña.' };
      try {
        await entrar(u, password);
        fs.mkdirSync(carpetaDatos, { recursive: true });
        fs.writeFileSync(ruta, JSON.stringify({ usuario: u, clave: cifrar(password) }), 'utf8');
        return { ok: true };
      } catch (err) {
        sesion = null;
        return { ok: false, error: err.message };
      }
    },

    olvidarCuenta() {
      sesion = null;
      fs.rmSync(ruta, { force: true });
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
          sesion = null;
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

    // Lista de servicios ("Baño", "Baño y corte"...) que usa Nuno-Baños al agendar
    async servicios() {
      const camino = '/rest/v1/service_types?select=id,name&order=created_at';
      try {
        let datos;
        try {
          datos = await pedir(camino, { metodo: 'GET', token: await token() });
        } catch (err) {
          if (!err.sesionVencida) throw err;
          sesion = null;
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
  ipcMain.handle('banos:guardarCuenta', (_e, usuario, password) => cliente.guardarCuenta(usuario, password));
  ipcMain.handle('banos:olvidarCuenta', () => cliente.olvidarCuenta());
  ipcMain.handle('banos:citas', (_e, desde, hasta) => cliente.citas(desde, hasta));
  ipcMain.handle('banos:rpc', (_e, nombre, params) => cliente.rpc(String(nombre), params && typeof params === 'object' ? params : {}));
  ipcMain.handle('banos:servicios', () => cliente.servicios());
};

module.exports = { crearClienteBanos, registrarIpcBanos, correoDe, leerCruce, RPC_PERMITIDAS };
