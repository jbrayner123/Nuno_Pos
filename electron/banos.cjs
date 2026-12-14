// Conexión de SOLO LECTURA con Nuno-Baños (su base de datos está en Supabase).
// La caja entra con una cuenta de trabajadora de Nuno-Baños (por ejemplo "cajapos")
// y pide los baños de un día con la misma función que usa esa app: get_appointments.
// No escribe nada en Nuno-Baños.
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

const correoDe = (usuario) => {
  const u = String(usuario || '').trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${DOMINIO_CORREO}`;
};

const mensajeError = (status, cuerpo) => {
  const texto = JSON.stringify(cuerpo || {}).toLowerCase();
  if (status === 400 && texto.includes('invalid')) return 'Usuario o contraseña de Nuno-Baños incorrectos.';
  if (texto.includes('not confirmed')) return 'La cuenta de Nuno-Baños no está confirmada.';
  if (status === 401 || status === 403 || texto.includes('permiso') || texto.includes('staff'))
    return 'Esa cuenta no tiene permiso para ver los baños. Revisa que sea una trabajadora activa en Nuno-Baños.';
  return `Nuno-Baños respondió con un error (${status}).`;
};

const crearClienteBanos = ({ carpetaDatos, safeStorage, fetchFn = globalThis.fetch, url = SUPABASE_URL, clave = SUPABASE_KEY }) => {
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
      throw new Error('No hay conexión con Nuno-Baños. Revisa el internet o escribe el total de baños a mano.');
    }
    let datos = null;
    try {
      datos = await res.json();
    } catch {
      datos = null;
    }
    if (!res.ok) throw new Error(mensajeError(res.status, datos));
    return datos;
  };

  const entrar = async (usuario, password) => {
    const datos = await pedir('/auth/v1/token?grant_type=password', {
      cuerpo: { email: correoDe(usuario), password },
    });
    if (!datos || !datos.access_token) throw new Error('Nuno-Baños no devolvió una sesión.');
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

    // Citas de Nuno-Baños entre dos instantes (ISO)
    async citas(desde, hasta) {
      try {
        let t = await token();
        let datos;
        try {
          datos = await pedir('/rest/v1/rpc/get_appointments', { token: t, cuerpo: { p_from: desde, p_to: hasta } });
        } catch (err) {
          // La sesión pudo vencer: se intenta una vez más con sesión nueva
          sesion = null;
          t = await token();
          datos = await pedir('/rest/v1/rpc/get_appointments', { token: t, cuerpo: { p_from: desde, p_to: hasta } });
        }
        return { ok: true, citas: Array.isArray(datos) ? datos : [] };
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
};

module.exports = { crearClienteBanos, registrarIpcBanos, correoDe };
