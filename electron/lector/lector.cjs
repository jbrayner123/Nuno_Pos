// Lector de códigos desde el celular, dentro de la app (reemplaza al NUNO Lector .exe).
//
// El celular (app NUNO Lector o el navegador) lee el código con la cámara y lo manda:
//   - Wi-Fi local:  wss://<ip del PC>:8443/ws
//   - Cable USB:    wss://localhost:8443/ws (con "adb reverse")
//   - Internet:     por el relay de Cloudflare (wss://<relay>/pc/<sala>), sin abrir puertos
// Aquí el código no se "teclea": se entrega directo a la Caja con alLeer().
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { WebSocketServer, WebSocket } = require('ws');

const PUERTO = 8443; // la app del celular solo vincula este puerto
const RELAY_POR_DEFECTO = 'https://nuno-relay.nuno-pos.workers.dev';
const MAX_CODIGO = 128;
const KEEPALIVE_MS = 25000;
const MUERTO_MS = 70000;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

/** IPs v4 de este PC en la red (Wi-Fi, cable, punto de acceso). */
function ipsLocales() {
  const ips = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista || []) {
      if (i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')) ips.push(i.address);
    }
  }
  return [...new Set(ips)];
}

/** La IP que más probablemente es la del Wi-Fi de la tienda. */
function ipPrincipal(ips) {
  return ips.find((ip) => ip.startsWith('192.168.')) || ips.find((ip) => ip.startsWith('10.')) || ips.find((ip) => ip.startsWith('172.')) || ips[0] || '127.0.0.1';
}

/** Código limpio: sin saltos de línea ni caracteres de control, y no muy largo. */
function limpiarCodigo(valor) {
  return String(valor ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_CODIGO);
}

function crearLector({ carpeta, carpetaWeb, alLeer, alCambiar, buscarProducto, pedirCatalogo, registrarVentas, pedirFormulario, registrarProductos, registrarEntrada, validarUsuario, relayUrl, puerto = PUERTO, carpetaViejo }) {
  fs.mkdirSync(carpeta, { recursive: true });
  const archivoConfig = path.join(carpeta, 'lector.json');

  const leerConfig = () => {
    try {
      return JSON.parse(fs.readFileSync(archivoConfig, 'utf8'));
    } catch {
      return {};
    }
  };
  const guardarConfig = (cambios) => {
    const nueva = { ...leerConfig(), ...cambios };
    fs.writeFileSync(archivoConfig, JSON.stringify(nueva, null, 2));
    return nueva;
  };

  // Secreto de la sala del relay. Si en este PC ya estaba el NUNO Lector .exe, se usa el
  // mismo secreto: los celulares que ya estaban vinculados siguen funcionando sin volver a escanear.
  const secreto = () => {
    let { secreto: s } = leerConfig();
    if (!s && carpetaViejo) {
      try {
        const viejo = JSON.parse(fs.readFileSync(path.join(carpetaViejo, 'relay.json'), 'utf8'));
        if (typeof viejo.pc_secret === 'string' && /^[a-f0-9]{64}$/.test(viejo.pc_secret)) {
          s = viejo.pc_secret;
          guardarConfig({ secreto: s, secretoDelExe: true });
        }
      } catch {
        /* no estaba el .exe */
      }
    }
    if (!s) {
      s = crypto.randomBytes(32).toString('hex');
      guardarConfig({ secreto: s });
    }
    return s;
  };
  const sala = () => crypto.createHash('sha256').update(secreto()).digest('hex').slice(0, 32);
  const relay = () => (relayUrl ?? leerConfig().relay ?? RELAY_POR_DEFECTO).trim().replace(/\/+$/, '');
  // Dirección donde está publicada la página web del lector (para iPhone por Internet)
  const paginaWeb = () => String(process.env.NUNO_PAGINA_WEB || leerConfig().paginaWeb || '').trim().replace(/\/+$/, '');

  // ---------------- Estado que ve la pantalla "Lector celular" ----------------
  const estado = {
    encendido: leerConfig().encendido !== false,
    servidor: 'apagado', // apagado | encendiendo | listo | ocupado | error
    error: '',
    puerto,
    ips: [],
    ip: '',
    relay: 'apagado', // apagado | conectando | conectado | sin-conexion
    celulares: { wifi: 0, usb: 0, internet: 0 },
    ultimos: [],
    adb: leerConfig().adb || '',
    usb: '',
    paginaWeb: '',
    sinLlave: 0, // última vez que un celular sin llave (app vieja) quiso mandar algo
  };
  const avisar = () => {
    try {
      alCambiar?.(ver());
    } catch {
      /* ventana cerrada */
    }
  };
  const ver = () => ({
    ...estado, celulares: { ...estado.celulares }, ultimos: [...estado.ultimos], secretoDelExe: !!leerConfig().secretoDelExe, paginaWeb: paginaWeb(),
    dispositivos: dispositivos().map(({ id, equipo, nombre, creado, visto }) => ({ id, equipo, nombre, creado, visto })),
  });

  // Pregunta a la caja qué producto es. Devuelve {nombre, precio}, null (no existe)
  // o undefined (no se sabe: la ventana no contestó a tiempo).
  const buscar = (codigo) =>
    new Promise((listo) => {
      if (typeof buscarProducto !== 'function') return listo(undefined);
      const reloj = setTimeout(() => listo(undefined), 900);
      Promise.resolve()
        .then(() => buscarProducto(codigo))
        .then(
          (p) => {
            clearTimeout(reloj);
            if (p === null) return listo(null);
            if (!p || typeof p !== 'object') return listo(undefined);
            listo({
              nombre: String(p.nombre || '').slice(0, 80),
              precio: Number.isFinite(Number(p.precio)) ? Number(p.precio) : 0,
              ...(Number.isFinite(Number(p.stock)) ? { stock: Number(p.stock) } : {}),
              ...(Number.isFinite(Number(p.costo)) && Number(p.costo) > 0 ? { costo: Number(p.costo) } : {}),
            });
          },
          () => {
            clearTimeout(reloj);
            listo(undefined);
          },
        );
    });

  // Lista de precios para que el celular la guarde y la use con la caja apagada.
  // Cada producto va como [códigos, nombre, precio]. La versión es una huella del
  // contenido: si el celular ya la tiene, no se vuelve a mandar.
  const PRODUCTOS_POR_PARTE = 400;
  const catalogo = () =>
    new Promise((listo) => {
      if (typeof pedirCatalogo !== 'function') return listo(undefined);
      const reloj = setTimeout(() => listo(undefined), 3000);
      Promise.resolve()
        .then(() => pedirCatalogo())
        .then(
          (lista) => {
            clearTimeout(reloj);
            if (!Array.isArray(lista)) return listo(undefined);
            const productos = [];
            for (const p of lista) {
              if (!p || typeof p !== 'object') continue;
              const codigos = [...new Set((Array.isArray(p.codigos) ? p.codigos : []).map((c) => limpiarCodigo(c).toLowerCase()).filter(Boolean))].slice(0, 4);
              if (!codigos.length) continue;
              productos.push([codigos, String(p.nombre || '').slice(0, 80), Number.isFinite(Number(p.precio)) ? Number(p.precio) : 0]);
            }
            const version = crypto.createHash('sha1').update(JSON.stringify(productos)).digest('hex').slice(0, 16);
            listo({ version, productos });
          },
          () => {
            clearTimeout(reloj);
            listo(undefined);
          },
        );
    });

  const mandarCatalogo = async (versionCelular, responder) => {
    const c = await catalogo();
    if (!c) return; // la caja no sabe todavía: el celular se queda con su copia
    const total = c.productos.length;
    if (versionCelular === c.version) return responder({ type: 'CATALOG_OK', version: c.version, total });
    const partes = Math.max(1, Math.ceil(total / PRODUCTOS_POR_PARTE));
    for (let i = 0; i < partes; i++) {
      responder({ type: 'CATALOG', version: c.version, parte: i, partes, total, productos: c.productos.slice(i * PRODUCTOS_POR_PARTE, (i + 1) * PRODUCTOS_POR_PARTE) });
    }
  };

  // Ventas que el celular hizo con la caja apagada. La caja contesta por cada una:
  // registrada (con su número), espera (p. ej. falta abrir la caja) o error.
  const METODOS = ['efectivo', 'transferencia', 'datafono'];
  const limpiarVentas = (lista) =>
    (Array.isArray(lista) ? lista : [])
      .slice(0, 50)
      .map((v) => {
        if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !v.id) return null;
        const code = limpiarCodigo(v.code);
        const cantidad = Math.round(Number(v.cantidad));
        const precio = Math.round(Number(v.precio));
        if (!code || !(cantidad >= 1 && cantidad <= 9999) || !(precio >= 0 && precio <= 100000000)) return null;
        return {
          id: v.id.slice(0, 40),
          code,
          nombre: String(v.nombre || '').slice(0, 80),
          cantidad,
          precio,
          metodo: METODOS.includes(v.metodo) ? v.metodo : 'efectivo',
          ts: Number.isFinite(Number(v.ts)) ? Number(v.ts) : Date.now(),
        };
      })
      .filter(Boolean);
  const pasarVentas = (lista) =>
    new Promise((listo) => {
      const esperar = (motivo) => lista.map((v) => ({ id: v.id, estado: 'espera', motivo }));
      if (!lista.length) return listo([]);
      if (typeof registrarVentas !== 'function') return listo(esperar('La caja no contestó'));
      const reloj = setTimeout(() => listo(esperar('La caja no contestó')), 8000);
      Promise.resolve()
        .then(() => registrarVentas(lista))
        .then(
          (r) => {
            clearTimeout(reloj);
            if (!Array.isArray(r)) return listo(esperar('La caja no contestó'));
            listo(
              r
                .filter((x) => x && typeof x.id === 'string')
                .map((x) => ({
                  id: x.id.slice(0, 40),
                  estado: ['registrada', 'espera', 'error'].includes(x.estado) ? x.estado : 'espera',
                  ...(x.numero ? { numero: String(x.numero).slice(0, 20) } : {}),
                  ...(x.motivo ? { motivo: String(x.motivo).slice(0, 120) } : {}),
                })),
            );
          },
          () => {
            clearTimeout(reloj);
            listo(esperar('La caja no contestó'));
          },
        );
    });

  // Productos nuevos que se crearon en el celular. Uno por mensaje (pueden traer foto).
  // La caja contesta: creado, existe (ese código ya está), espera (no contestó) o error.
  const MAX_FOTO = 120 * 1024; // la foto llega achicada (JPEG ~30 KB)
  const plata = (n) => {
    const v = Math.round(Number(n));
    return Number.isFinite(v) && v >= 0 && v <= 100000000 ? v : null;
  };
  const texto = (t, max) => String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const limpiarProductos = (lista) =>
    (Array.isArray(lista) ? lista : [])
      .slice(0, 5)
      .map((p) => {
        if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id) return null;
        const code = limpiarCodigo(p.code);
        const nombre = texto(p.nombre, 80);
        const precio = plata(p.precio);
        if (!code || !nombre || !precio) return null;
        const foto = typeof p.foto === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.foto) && p.foto.length <= MAX_FOTO ? p.foto : undefined;
        const unidades = Math.round(Number(p.unidades));
        const minimo = Math.round(Number(p.minimo));
        return {
          id: p.id.slice(0, 40),
          code,
          nombre,
          categoria: texto(p.categoria, 40) || 'General',
          unidad: texto(p.unidad, 30).toLowerCase() || 'unidad',
          costo: plata(p.costo) ?? 0,
          precio,
          unidades: unidades >= 0 && unidades <= 99999 ? unidades : 0,
          minimo: minimo >= 0 && minimo <= 9999 ? minimo : 2,
          proveedor: texto(p.proveedor, 80),
          notas: texto(p.notas, 300),
          ...(foto ? { foto } : {}),
          ts: Number.isFinite(Number(p.ts)) ? Number(p.ts) : Date.now(),
        };
      })
      .filter(Boolean);
  const pasarProductos = (lista) =>
    new Promise((listo) => {
      const esperar = (motivo) => lista.map((p) => ({ id: p.id, estado: 'espera', motivo }));
      if (!lista.length) return listo([]);
      if (typeof registrarProductos !== 'function') return listo(esperar('La caja no contestó'));
      const reloj = setTimeout(() => listo(esperar('La caja no contestó')), 8000);
      Promise.resolve()
        .then(() => registrarProductos(lista))
        .then(
          (r) => {
            clearTimeout(reloj);
            if (!Array.isArray(r)) return listo(esperar('La caja no contestó'));
            listo(
              r
                .filter((x) => x && typeof x.id === 'string')
                .map((x) => ({
                  id: x.id.slice(0, 40),
                  estado: ['creado', 'existe', 'espera', 'error'].includes(x.estado) ? x.estado : 'espera',
                  ...(x.nombre ? { nombre: String(x.nombre).slice(0, 80) } : {}),
                  ...(x.motivo ? { motivo: String(x.motivo).slice(0, 120) } : {}),
                })),
            );
          },
          () => {
            clearTimeout(reloj);
            listo(esperar('La caja no contestó'));
          },
        );
    });
  // Mercancía que llegó (apartado "Rellenar inventario" del celular): suma unidades a productos que ya existen.
  // La caja contesta: sumada, repetida (ya se había sumado), espera (no contestó) o error.
  const limpiarEntrada = (e) => {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id) return null;
    const vistos = new Map();
    for (const x of Array.isArray(e.items) ? e.items.slice(0, 80) : []) {
      if (!x || typeof x !== 'object') continue;
      const code = limpiarCodigo(x.code);
      const cantidad = Math.round(Number(x.cantidad));
      if (!code || !(cantidad >= 1 && cantidad <= 9999)) continue;
      const costo = plata(x.costo);
      const ya = vistos.get(code.toLowerCase());
      if (ya) {
        ya.cantidad = Math.min(9999, ya.cantidad + cantidad);
        if (costo) ya.costo = costo;
      } else vistos.set(code.toLowerCase(), { code, cantidad, ...(costo ? { costo } : {}) });
    }
    if (!vistos.size) return null;
    return {
      id: e.id.slice(0, 40),
      proveedor: texto(e.proveedor, 80),
      items: [...vistos.values()],
      ts: Number.isFinite(Number(e.ts)) ? Number(e.ts) : Date.now(),
    };
  };
  const pasarEntrada = (entrada) =>
    new Promise((listo) => {
      const esperar = (motivo) => ({ id: entrada.id, estado: 'espera', motivo });
      if (typeof registrarEntrada !== 'function') return listo(esperar('La caja no contestó'));
      const reloj = setTimeout(() => listo(esperar('La caja no contestó')), 8000);
      Promise.resolve()
        .then(() => registrarEntrada(entrada))
        .then(
          (r) => {
            clearTimeout(reloj);
            if (!r || typeof r !== 'object') return listo(esperar('La caja no contestó'));
            const filas = (Array.isArray(r.filas) ? r.filas : []).slice(0, 80).map((f) => ({
              code: texto(f && f.code, 64),
              ...(f && f.nombre ? { nombre: texto(f.nombre, 80) } : {}),
              ...(f && Number.isFinite(Number(f.antes)) ? { antes: Number(f.antes) } : {}),
              ...(f && Number.isFinite(Number(f.ahora)) ? { ahora: Number(f.ahora) } : {}),
              llegaron: Number(f && f.llegaron) || 0,
              ...(f && f.error ? { error: texto(f.error, 120) } : {}),
            }));
            listo({
              id: entrada.id,
              estado: ['sumada', 'repetida', 'espera', 'error'].includes(r.estado) ? r.estado : 'espera',
              ...(r.motivo ? { motivo: texto(r.motivo, 120) } : {}),
              filas,
            });
          },
          () => {
            clearTimeout(reloj);
            listo(esperar('La caja no contestó'));
          },
        );
    });

  // Tipos (categorías) y presentaciones de la caja, para los botones del formulario del celular
  const formulario = () =>
    new Promise((listo) => {
      if (typeof pedirFormulario !== 'function') return listo(undefined);
      const reloj = setTimeout(() => listo(undefined), 2000);
      Promise.resolve()
        .then(() => pedirFormulario())
        .then(
          (f) => {
            clearTimeout(reloj);
            if (!f || typeof f !== 'object') return listo(undefined);
            const lista = (l, max) => [...new Set((Array.isArray(l) ? l : []).map((x) => texto(x, max)).filter(Boolean))].slice(0, 40);
            listo({ categorias: lista(f.categorias, 40), unidades: lista(f.unidades, 30) });
          },
          () => {
            clearTimeout(reloj);
            listo(undefined);
          },
        );
    });

  // ---------------- Mensajes grandes en trozos ----------------
  // El relay de Internet bota todo mensaje de más de 8 KB (un producto con foto pesa más):
  // los grandes van en partes {type: 'TROZO', id, i, n, d} y se vuelven a juntar al llegar.
  const TROZO_MAX = 6000;
  const partirEnTrozos = (msg) => {
    const texto = JSON.stringify(msg);
    if (texto.length <= 7000) return [msg];
    const id = crypto.randomBytes(8).toString('hex');
    const partes = [];
    for (let i = 0; i < texto.length; ) {
      let largo = TROZO_MAX;
      // Comillas o tildes ocupan más al ir dentro de otro JSON: se achica la parte si hace falta
      while (largo > 500 && JSON.stringify(texto.slice(i, i + largo)).length > 7000) largo = Math.floor(largo / 2);
      partes.push(texto.slice(i, i + largo));
      i += largo;
    }
    return partes.map((d, i) => ({ type: 'TROZO', id, i, n: partes.length, d }));
  };
  const enTrozos = (responder) => (msg) => partirEnTrozos(msg).forEach((m) => responder(m));
  const trozos = new Map(); // id -> {n, partes, largo, hora}
  const juntarTrozo = (data) => {
    const id = typeof data.id === 'string' ? data.id.slice(0, 40) : '';
    const n = Number(data.n);
    const i = Number(data.i);
    if (!id || !Number.isInteger(n) || n < 1 || n > 60 || !Number.isInteger(i) || i < 0 || i >= n || typeof data.d !== 'string' || data.d.length > 8000) return null;
    const ahora = Date.now();
    for (const [k, v] of trozos) if (ahora - v.hora > 60000) trozos.delete(k);
    let t = trozos.get(id);
    if (!t) {
      if (trozos.size >= 20) return null;
      t = { n, partes: Array.from({ length: n }, () => undefined), largo: 0, hora: ahora };
      trozos.set(id, t);
    }
    if (t.n !== n || t.partes[i] !== undefined) return null;
    t.partes[i] = data.d;
    t.largo += data.d.length;
    t.hora = ahora;
    if (t.largo > 200 * 1024) {
      trozos.delete(id);
      return null;
    }
    for (let k = 0; k < n; k++) if (t.partes[k] === undefined) return null;
    trozos.delete(id);
    try {
      const junto = JSON.parse(t.partes.join(''));
      return junto && typeof junto === 'object' && junto.type !== 'TROZO' ? junto : null;
    } catch {
      return null;
    }
  };

  // ---------------- Quién puede hablar con la caja ----------------
  // Nadie puede mandar ni leer nada hasta identificarse, venga por Wi-Fi, cable o Internet:
  //   - La app (APK) entra UNA vez con usuario y PIN y la caja le da su propia llave (LOGIN con
  //     "recordar"). Después se presenta con ella (LLAVE). Cada llave se puede quitar en la caja.
  //   - La página web (iPhone) no guarda llave: usuario y PIN cada vez que se conecta.
  // No se le cree a lo que diga el celular de sí mismo: sin llave ni PIN no hay nada que hacer.
  const SESION_WEB_MS = 10 * 60 * 60 * 1000;
  const MAX_DISPOSITIVOS = 30;
  const conexiones = new Map(); // clave de la conexión -> { nombre, admin, dispositivo?, vence? }
  const olvidarConexion = (clave) => conexiones.delete(clave);
  const huella = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
  const dispositivos = () => {
    const d = leerConfig().dispositivos;
    return Array.isArray(d) ? d : [];
  };
  const quitarDispositivo = (id) => {
    guardarConfig({ dispositivos: dispositivos().filter((d) => d.id !== id) });
    for (const [clave, c] of conexiones) if (c.dispositivo === id) conexiones.delete(clave);
    avisar();
    return ver();
  };

  // Un PIN tiene solo 4 números: hay que frenar a quien los pruebe todos. Se cuentan los fallos
  // de las últimas 24 horas y la espera crece. El Wi-Fi e Internet se cuentan aparte, para que
  // alguien de afuera no pueda dejar bloqueada a la tienda. Quien ya tiene llave no usa PIN.
  const fallos = { internet: [], local: [] };
  const esperaPin = (cuenta, ahora) => {
    while (cuenta.length && ahora - cuenta[0].hora > 24 * 3600000) cuenta.shift();
    const n = cuenta.length;
    if (n < 8) return 0;
    const pausa = n < 12 ? 5 * 60000 : n < 16 ? 30 * 60000 : 2 * 3600000;
    return Math.max(0, cuenta[n - 1].hora + pausa - ahora);
  };
  const entrar = async (data, origen, clave, responder) => {
    const id = typeof data.id === 'string' ? data.id.slice(0, 40) : undefined;
    const ahora = Date.now();
    const cuenta = origen === 'internet' ? fallos.internet : fallos.local;
    const falta = esperaPin(cuenta, ahora);
    if (falta > 0) {
      const min = Math.ceil(falta / 60000);
      responder({ type: 'LOGIN_FAIL', id, motivo: `Demasiados intentos. Espera ${min >= 60 ? `${Math.ceil(min / 60)} h` : `${min} min`}.` });
      return;
    }
    const usuario = texto(data.usuario, 60);
    const pin = typeof data.pin === 'string' ? data.pin.slice(0, 8) : '';
    // El intento se cuenta antes de preguntar: así no sirve mandar muchos a la vez
    const intento = { hora: ahora, clave };
    cuenta.push(intento);
    let quien;
    try {
      if (!usuario || !/^\d{4}$/.test(pin)) quien = { ok: false };
      else quien = typeof validarUsuario === 'function' ? await validarUsuario({ usuario, pin }) : undefined;
    } catch {
      quien = undefined;
    }
    const quitarIntentos = (cual) => {
      for (let k = cuenta.length - 1; k >= 0; k--) if (cual(cuenta[k])) cuenta.splice(k, 1);
    };
    if (!quien || !quien.ok) {
      conexiones.delete(clave);
      if (quien === undefined) quitarIntentos((x) => x === intento); // la caja no contestó: no es un PIN malo
      responder({ type: 'LOGIN_FAIL', id, motivo: quien === undefined ? 'La caja no contestó. Revisa que esté abierta.' : 'Usuario o PIN incorrecto.' });
      return;
    }
    quitarIntentos((x) => x.clave === clave);
    const nombre = texto(quien.nombre, 60);
    const admin = quien.admin === true;
    let llave;
    let dispositivo;
    if (data.recordar === true && data.web !== true) {
      llave = crypto.randomBytes(32).toString('hex');
      dispositivo = crypto.randomBytes(8).toString('hex');
      const nuevo = { id: dispositivo, equipo: texto(data.equipo, 40) || 'Celular', nombre, admin, huella: huella(llave), creado: ahora, visto: ahora };
      guardarConfig({ dispositivos: [nuevo, ...dispositivos()].slice(0, MAX_DISPOSITIVOS) });
    }
    conexiones.set(clave, { nombre, admin, ...(dispositivo ? { dispositivo } : { vence: ahora + SESION_WEB_MS }) });
    estado.sinLlave = 0;
    responder({ type: 'LOGIN_OK', id, nombre, ...(llave ? { llave } : {}) });
    avisar();
  };
  // La app se presenta con la llave que le dio la caja
  const entrarConLlave = (data, clave, responder) => {
    const h = typeof data.llave === 'string' && /^[a-f0-9]{64}$/.test(data.llave) ? huella(data.llave) : '';
    const lista = dispositivos();
    const d = h && lista.find((x) => x.huella === h);
    if (!d) {
      conexiones.delete(clave);
      responder({ type: 'AUTH_REQUIRED', llaveQuitada: true });
      return;
    }
    conexiones.set(clave, { nombre: d.nombre, admin: d.admin === true, dispositivo: d.id });
    if (Date.now() - (d.visto || 0) > 60000) {
      guardarConfig({ dispositivos: lista.map((x) => (x.id === d.id ? { ...x, visto: Date.now() } : x)) });
      avisar();
    }
    responder({ type: 'LOGIN_OK', nombre: d.nombre, conLlave: true });
  };
  const identificada = (clave) => {
    const c = conexiones.get(clave);
    if (!c) return null;
    if (c.vence && c.vence <= Date.now()) {
      conexiones.delete(clave);
      return null;
    }
    return c;
  };

  const recibir = (data, origen, responderDirecto, clave = origen) => {
    if (!data || typeof data !== 'object') return;
    const responder = enTrozos(responderDirecto);
    if (data.type === 'LOGIN') {
      void entrar(data, origen, clave, responder);
      return;
    }
    if (data.type === 'LLAVE') {
      entrarConLlave(data, clave, responder);
      return;
    }
    const quien = identificada(clave);
    if (data.type !== 'PING' && !quien) {
      responder({ type: 'AUTH_REQUIRED', id: typeof data.id === 'string' ? data.id.slice(0, 40) : undefined });
      // Una app vieja no sabe pedir el PIN: la caja avisa que hay que actualizarla
      if (data.web !== true && ['SCAN', 'VENTAS', 'CATALOG_REQUEST', 'TROZO'].includes(data.type)) {
        const antes = estado.sinLlave || 0;
        estado.sinLlave = Date.now();
        if (estado.sinLlave - antes > 5000) avisar();
      }
      return;
    }
    if (data.type === 'TROZO') {
      const junto = juntarTrozo(data);
      if (junto) recibir(junto, origen, responderDirecto, clave);
      return;
    }
    // Lo que costó el producto solo lo ve una administradora
    const paraQuien = (producto) => {
      if (!producto || (quien && quien.admin)) return producto;
      const { costo: _costo, ...resto } = producto;
      return resto;
    };
    if (data.type === 'PING') {
      responder({ type: 'PONG', client_time: data.client_time || 0, server_time: Date.now() });
    } else if (data.type === 'SCAN') {
      const codigo = limpiarCodigo(data.code);
      if (!codigo) return;
      const formato = limpiarCodigo(data.format || 'CODE').slice(0, 24);
      estado.ultimos = [{ codigo, formato, origen, hora: Date.now() }, ...estado.ultimos].slice(0, 12);
      try {
        alLeer?.({ codigo, formato, origen });
      } catch {
        /* la ventana no está lista */
      }
      avisar();
      const id = typeof data.id === 'string' ? data.id.slice(0, 40) : undefined;
      // La caja contesta con el nombre y el precio (si lo conoce) para que el celular lo muestre
      buscar(codigo).then((producto) => {
        responder({ type: 'SCAN_ACK', code: codigo, id, status: 'OK', ...(producto === undefined ? {} : { producto: paraQuien(producto) }) });
      });
    } else if (data.type === 'LOOKUP') {
      const codigo = limpiarCodigo(data.code);
      if (!codigo) return;
      const id = typeof data.id === 'string' ? data.id.slice(0, 40) : undefined;
      buscar(codigo).then((producto) => {
        responder({ type: 'LOOKUP_RESULT', code: codigo, id, ...(producto === undefined ? {} : { producto: paraQuien(producto) }) });
      });
    } else if (data.type === 'VENTAS') {
      const lista = limpiarVentas(data.ventas);
      pasarVentas(lista).then((resultados) => responder({ type: 'VENTAS_ACK', resultados }));
    } else if (data.type === 'PRODUCTOS_NUEVOS') {
      const lista = limpiarProductos(data.productos);
      const malos = (Array.isArray(data.productos) ? data.productos : [])
        .filter((p) => p && typeof p.id === 'string' && !lista.some((x) => x.id === p.id.slice(0, 40)))
        .map((p) => ({ id: p.id.slice(0, 40), estado: 'error', motivo: 'Faltan datos: código, nombre o precio' }));
      pasarProductos(lista).then((resultados) => responder({ type: 'PRODUCTOS_ACK', resultados: [...resultados, ...malos] }));
    } else if (data.type === 'ENTRADA') {
      const entrada = limpiarEntrada(data.entrada);
      if (!entrada) {
        const id = data.entrada && typeof data.entrada.id === 'string' ? data.entrada.id.slice(0, 40) : '';
        if (id) responder({ type: 'ENTRADA_ACK', resultado: { id, estado: 'error', motivo: 'El pedido llegó vacío', filas: [] } });
        return;
      }
      pasarEntrada(entrada).then((resultado) => responder({ type: 'ENTRADA_ACK', resultado }));
    } else if (data.type === 'FORM_REQUEST') {
      formulario().then((f) => {
        // trozos: esta caja junta mensajes grandes (el celular puede mandarle productos con foto)
        if (f) responder({ type: 'FORM_DATA', ...f, trozos: true, entradas: true });
      });
    } else if (data.type === 'CATALOG_REQUEST') {
      mandarCatalogo(typeof data.version === 'string' ? data.version.slice(0, 40) : '', responder);
    } else if (data.type === 'SET_SUFFIX') {
      // La app no "teclea": el código siempre llega completo
      responder({ type: 'CONFIG_SYNC', suffix: 'enter' });
    }
  };

  // ---------------- Certificado propio (el celular lo acepta sin preguntar) ----------------
  const certificado = (ips) => {
    const archivoCert = path.join(carpeta, 'lector-cert.pem');
    const archivoClave = path.join(carpeta, 'lector-clave.pem');
    const cfg = leerConfig();
    const cubre = Array.isArray(cfg.certIps) && ips.every((ip) => cfg.certIps.includes(ip));
    const vigente = typeof cfg.certVence === 'number' && cfg.certVence - Date.now() > 7 * 864e5;
    if (cubre && vigente && fs.existsSync(archivoCert) && fs.existsSync(archivoClave)) {
      return { cert: fs.readFileSync(archivoCert), key: fs.readFileSync(archivoClave) };
    }
    const selfsigned = require('selfsigned');
    const todas = [...new Set([...(cfg.certIps || []), ...ips])];
    const altNames = [
      { type: 2, value: 'localhost' },
      { type: 7, ip: '127.0.0.1' },
      ...todas.map((ip) => ({ type: 7, ip })),
    ];
    const hecho = selfsigned.generate([{ name: 'commonName', value: 'NUNO Pet Shop - Lector' }], {
      days: 825,
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [{ name: 'subjectAltName', altNames }],
    });
    fs.writeFileSync(archivoCert, hecho.cert);
    fs.writeFileSync(archivoClave, hecho.private, { mode: 0o600 });
    guardarConfig({ certIps: todas, certVence: Date.now() + 820 * 864e5 });
    return { cert: hecho.cert, key: hecho.private };
  };

  // ---------------- Servidor para Wi-Fi y cable USB ----------------
  let servidor = null;
  let wss = null;

  const enviarArchivo = (req, res) => {
    const url = new URL(req.url, 'https://x');
    if (url.pathname === '/api/status') {
      res.writeHead(200, { 'content-type': TIPOS['.json'], 'cache-control': 'no-store' });
      res.end(JSON.stringify({ status: 'online', port: puerto, suffix: 'enter', connected_clients: estado.celulares.wifi + estado.celulares.usb + estado.celulares.internet }));
      return;
    }
    let ruta = decodeURIComponent(url.pathname);
    if (ruta === '/' || ruta === '') ruta = '/index.html';
    if (ruta.startsWith('/static/')) ruta = ruta.slice('/static'.length);
    const archivo = path.resolve(carpetaWeb, '.' + ruta);
    if (!archivo.startsWith(path.resolve(carpetaWeb) + path.sep) || !TIPOS[path.extname(archivo)] || !fs.existsSync(archivo)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('No encontrado');
      return;
    }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(archivo)], 'cache-control': 'no-cache' });
    fs.createReadStream(archivo).pipe(res);
  };

  const encenderServidor = () =>
    new Promise((resolver) => {
      estado.servidor = 'encendiendo';
      estado.error = '';
      estado.ips = ipsLocales();
      estado.ip = ipPrincipal(estado.ips);
      avisar();
      let llaves;
      try {
        llaves = certificado(estado.ips);
      } catch (e) {
        estado.servidor = 'error';
        estado.error = `No se pudo preparar el certificado: ${e.message}`;
        avisar();
        return resolver(false);
      }
      const s = https.createServer(llaves, enviarArchivo);
      const w = new WebSocketServer({ server: s, path: '/ws', maxPayload: 160 * 1024 }); // un producto nuevo puede traer su foto
      w.on('error', () => {}); // el error del puerto ya lo atiende s.once('error')
      w.on('connection', (socket, req) => {
        const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
        const origen = ip === '127.0.0.1' || ip === '::1' ? 'usb' : 'wifi';
        estado.celulares[origen] += 1;
        avisar();
        const responder = (msg) => {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
        };
        responder({ type: 'CONFIG_SYNC', suffix: 'enter' });
        socket.on('message', (crudo) => {
          let data;
          try {
            data = JSON.parse(crudo.toString());
          } catch {
            return;
          }
          recibir(data, origen, responder, socket);
        });
        socket.on('close', () => {
          olvidarConexion(socket);
          estado.celulares[origen] = Math.max(0, estado.celulares[origen] - 1);
          avisar();
        });
        socket.on('error', () => {});
      });
      s.once('error', (e) => {
        estado.servidor = e.code === 'EADDRINUSE' ? 'ocupado' : 'error';
        estado.error = e.code === 'EADDRINUSE' ? `El puerto ${puerto} lo está usando otro programa (¿el NUNO Lector .exe sigue abierto?).` : e.message;
        try {
          w.close();
        } catch {
          /* nada */
        }
        avisar();
        resolver(false);
      });
      s.listen(puerto, '0.0.0.0', () => {
        servidor = s;
        wss = w;
        estado.servidor = 'listo';
        avisar();
        resolver(true);
      });
    });

  const apagarServidor = () =>
    new Promise((resolver) => {
      if (wss) for (const c of wss.clients) c.terminate();
      try {
        wss?.close();
      } catch {
        /* nada */
      }
      wss = null;
      const s = servidor;
      servidor = null;
      estado.celulares.wifi = 0;
      estado.celulares.usb = 0;
      estado.servidor = 'apagado';
      if (!s) return resolver();
      s.close(() => resolver());
      setTimeout(resolver, 1500);
    });

  // ---------------- Relay por Internet (Cloudflare) ----------------
  let relaySocket = null;
  let relayActivo = false;
  let relayEspera = null;
  let relayPausa = 2000;
  const telefonosRelay = new Set();

  const conectarRelay = () => {
    if (!relayActivo) return;
    const base = relay();
    if (!base) {
      estado.relay = 'apagado';
      avisar();
      return;
    }
    estado.relay = 'conectando';
    avisar();
    const url = base.replace(/^http/, 'ws') + '/pc/' + sala();
    const inicio = Date.now();
    let ultimoMensaje = Date.now();
    let latido = null;
    const ws = new WebSocket(url, { headers: { 'X-Nuno-Secret': secreto() }, handshakeTimeout: 15000, maxPayload: 160 * 1024 });
    relaySocket = ws;
    const enviar = (to, data) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ to, data }));
    };
    ws.on('open', () => {
      estado.relay = 'conectado';
      telefonosRelay.clear();
      estado.celulares.internet = 0;
      avisar();
      latido = setInterval(() => {
        if (Date.now() - ultimoMensaje > MUERTO_MS) return ws.terminate();
        try {
          ws.send('ping');
        } catch {
          /* se reconecta solo */
        }
      }, KEEPALIVE_MS);
    });
    ws.on('message', (crudo) => {
      ultimoMensaje = Date.now();
      const texto = crudo.toString();
      if (texto === 'pong') return;
      let env;
      try {
        env = JSON.parse(texto);
      } catch {
        return;
      }
      const tel = env && env.from;
      if (typeof tel !== 'string') return;
      if (env.event === 'join') {
        olvidarConexion('relay:' + tel);
        telefonosRelay.add(tel);
        enviar(tel, { type: 'CONFIG_SYNC', suffix: 'enter' });
      } else if (env.event === 'leave') {
        telefonosRelay.delete(tel);
        olvidarConexion('relay:' + tel);
      } else if (env.event === 'msg') {
        telefonosRelay.add(tel);
        recibir(env.data, 'internet', (msg) => enviar(tel, msg), 'relay:' + tel);
      }
      if (estado.celulares.internet !== telefonosRelay.size) {
        estado.celulares.internet = telefonosRelay.size;
        avisar();
      }
    });
    const cerrado = () => {
      if (latido) clearInterval(latido);
      latido = null;
      if (relaySocket !== ws) return;
      relaySocket = null;
      telefonosRelay.clear();
      estado.celulares.internet = 0;
      if (!relayActivo) {
        estado.relay = 'apagado';
        avisar();
        return;
      }
      estado.relay = 'sin-conexion';
      avisar();
      if (Date.now() - inicio > 60000) relayPausa = 2000;
      relayEspera = setTimeout(conectarRelay, relayPausa);
      relayPausa = Math.min(relayPausa * 2, 60000);
    };
    ws.on('close', cerrado);
    ws.on('error', () => {});
  };

  const encenderRelay = () => {
    relayActivo = true;
    relayPausa = 2000;
    if (!relaySocket) conectarRelay();
  };
  const apagarRelay = () => {
    relayActivo = false;
    if (relayEspera) clearTimeout(relayEspera);
    relayEspera = null;
    const ws = relaySocket;
    relaySocket = null;
    telefonosRelay.clear();
    estado.celulares.internet = 0;
    estado.relay = 'apagado';
    try {
      ws?.terminate();
    } catch {
      /* nada */
    }
  };

  // ---------------- Cable USB (adb reverse) ----------------
  const candidatosAdb = () => {
    const lista = [];
    const cfg = leerConfig();
    if (cfg.adb) lista.push(cfg.adb);
    if (process.platform === 'win32') {
      const local = process.env.LOCALAPPDATA || '';
      lista.push(
        'C:\\NUNO Lector\\adb\\adb.exe',
        'C:\\NUNO Lector\\NUNO_Lector_POS_Cliente\\adb\\adb.exe',
        'C:\\adb\\adb.exe',
        'C:\\platform-tools\\adb.exe',
        path.join(local, 'Android', 'Sdk', 'platform-tools', 'adb.exe')
      );
    }
    return lista.filter((r) => r && fs.existsSync(r)).concat(['adb']);
  };
  const correr = (programa, args) =>
    new Promise((resolver) => {
      execFile(programa, args, { timeout: 8000, windowsHide: true }, (err, stdout, stderr) =>
        resolver({ ok: !err, salida: String(stdout || ''), error: String(stderr || (err && err.message) || '') })
      );
    });

  const conectarUsb = async () => {
    for (const adb of candidatosAdb()) {
      const lista = await correr(adb, ['devices']);
      if (!lista.ok) continue;
      const equipos = lista.salida.split(/\r?\n/).slice(1).filter((l) => /\tdevice$/.test(l.trim().replace(/\s+/, '\t')));
      if (!equipos.length) {
        estado.usb = 'No se ve ningún celular por cable. Revisa el cable y que la "Depuración USB" esté activada.';
        avisar();
        return { ok: false, mensaje: estado.usb };
      }
      const r = await correr(adb, ['reverse', `tcp:${puerto}`, `tcp:${puerto}`]);
      estado.usb = r.ok ? 'Celular conectado por cable. Ya puedes escanear.' : `No se pudo conectar por cable: ${r.error.trim()}`;
      avisar();
      return { ok: r.ok, mensaje: estado.usb };
    }
    estado.usb = 'No se encontró "adb" en este computador. Usa el botón "Buscar adb.exe" y elige el archivo (viene en la carpeta del NUNO Lector, dentro de "adb").';
    avisar();
    return { ok: false, mensaje: estado.usb, sinAdb: true };
  };

  // Guarda dónde quedó publicada la página web (solo https). Vacío = quitarla.
  const cambiarPaginaWeb = (url) => {
    let limpia = String(url || '').trim().replace(/\/+$/, '');
    if (limpia && !/^https?:\/\//i.test(limpia)) limpia = 'https://' + limpia;
    if (limpia) {
      try {
        const u = new URL(limpia);
        if (u.protocol !== 'https:' || u.hash || u.search) throw new Error();
        limpia = u.origin + u.pathname.replace(/\/+$/, '');
      } catch (e) {
        return { ok: false, mensaje: 'La dirección no es válida. Debe empezar por https://', estado: ver() };
      }
    }
    guardarConfig({ paginaWeb: limpia });
    avisar();
    return { ok: true, mensaje: limpia ? 'Página guardada.' : 'Página quitada.', estado: ver() };
  };

  const elegirAdb = (ruta) => {
    if (!ruta || !fs.existsSync(ruta)) return ver();
    guardarConfig({ adb: ruta });
    estado.adb = ruta;
    avisar();
    return ver();
  };

  // ---------------- Lo que usa la app ----------------
  const encender = async () => {
    if (servidor || estado.servidor === 'encendiendo') return ver();
    const ok = await encenderServidor();
    // Si el .exe sigue abierto no se conecta al relay: los dos se quitarían la sala uno al otro
    if (ok) encenderRelay();
    if (ok) correr(candidatosAdb()[0], ['reverse', `tcp:${puerto}`, `tcp:${puerto}`]).catch(() => {});
    return ver();
  };

  const apagar = async () => {
    apagarRelay();
    await apagarServidor();
    avisar();
    return ver();
  };

  const cambiarEncendido = async (si) => {
    estado.encendido = !!si;
    guardarConfig({ encendido: estado.encendido });
    return si ? encender() : apagar();
  };

  const qr = async (modo, ip) => {
    let texto;
    if (modo === 'internet') texto = relay() ? `${relay()}/phone/${sala()}?pair=nuno` : '';
    // iPhone (o cualquier celular sin la app): abre la página web ya apuntando al relay de esta caja
    else if (modo === 'iphone') texto = relay() && paginaWeb() ? `${paginaWeb()}/#${relay().replace(/^https?:\/\//, '')}/phone/${sala()}` : '';
    else if (modo === 'usb') texto = `https://localhost:${puerto}?pair=nuno`;
    else texto = `https://${ip && estado.ips.includes(ip) ? ip : estado.ip || ipPrincipal(ipsLocales())}:${puerto}?pair=nuno`;
    if (!texto) return { texto: '', imagen: '' };
    const QR = require('qrcode');
    const imagen = await QR.toDataURL(texto, { margin: 1, width: 520, errorCorrectionLevel: 'M', color: { dark: '#1C1C1E', light: '#FFFFFF' } });
    return { texto, imagen };
  };

  // Un QR nuevo para Internet: los celulares vinculados antes dejan de poder mandar códigos
  const nuevaVinculacion = async () => {
    guardarConfig({ secreto: crypto.randomBytes(32).toString('hex'), secretoDelExe: false, dispositivos: [] });
    conexiones.clear();
    if (relayActivo) {
      apagarRelay();
      encenderRelay();
    }
    avisar();
    return ver();
  };

  const reintentar = async () => {
    await apagar();
    if (estado.encendido) await encender();
    return ver();
  };

  return { encender, apagar, cambiarEncendido, qr, nuevaVinculacion, cambiarPaginaWeb, quitarDispositivo, conectarUsb, elegirAdb, reintentar, estado: ver, sala };
}

/** Conecta el lector con la ventana: avisos a la pantalla y botones de la pantalla "Lector celular". */
function registrarLector({ ipcMain, dialog, app, getVentana, carpeta, carpetaWeb }) {
  const enviar = (canal, dato) => {
    const v = getVentana();
    if (v && !v.isDestroyed()) {
      v.webContents.send(canal, dato);
      return true;
    }
    return false;
  };
  // Preguntas a la ventana (la base de datos vive allá): "¿qué producto es?" y "¿la lista de precios?"
  const esperando = new Map();
  let siguiente = 0;
  const preguntar = (canal, dato, ms) =>
    new Promise((listo) => {
      const id = ++siguiente;
      esperando.set(id, listo);
      if (!enviar(canal, { id, ...dato })) {
        esperando.delete(id);
        return listo(undefined);
      }
      setTimeout(() => {
        if (esperando.delete(id)) listo(undefined);
      }, ms);
    });
  const buscarProducto = async (codigo) => {
    const p = await preguntar('lector:buscar', { codigo }, 1000);
    return p === null ? null : p && typeof p === 'object' ? p : undefined;
  };
  const pedirCatalogo = async () => {
    const lista = await preguntar('lector:catalogo', {}, 2500);
    return Array.isArray(lista) ? lista : undefined;
  };
  const pedirFormulario = async () => {
    const f = await preguntar('lector:formulario', {}, 1800);
    return f && typeof f === 'object' ? f : undefined;
  };
  const registrarProductos = async (productos) => {
    const r = await preguntar('lector:productos', { productos }, 7000);
    return Array.isArray(r) ? r : undefined;
  };
  const registrarEntrada = async (entrada) => {
    const r = await preguntar('lector:entrada', { entrada }, 7000);
    return r && typeof r === 'object' ? r : undefined;
  };
  const registrarVentas = async (ventas) => {
    const r = await preguntar('lector:ventas', { ventas }, 7000);
    return Array.isArray(r) ? r : undefined;
  };
  // Usuario y PIN de la página web: los revisa la ventana de la caja (igual que al entrar)
  const validarUsuario = async (datos) => {
    const r = await preguntar('lector:login', datos, 2500);
    return r && typeof r === 'object' ? r : undefined;
  };
  ipcMain.on('lector:respuesta', (_e, r) => {
    const listo = r && esperando.get(r.id);
    if (!listo) return;
    esperando.delete(r.id);
    listo('resultados' in r ? r.resultados : 'catalogo' in r ? r.catalogo : 'formulario' in r ? r.formulario : 'resultado' in r ? r.resultado : 'login' in r ? r.login : r.producto);
  });
  const lector = crearLector({
    buscarProducto,
    pedirCatalogo,
    registrarVentas,
    pedirFormulario,
    registrarProductos,
    registrarEntrada,
    validarUsuario,
    carpeta,
    carpetaWeb,
    carpetaViejo: process.env.APPDATA ? path.join(process.env.APPDATA, 'NUNO-Lector') : undefined,
    relayUrl: process.env.NUNO_RELAY_URL,
    puerto: Number(process.env.NUNO_LECTOR_PUERTO) || PUERTO,
    alLeer: (lectura) => enviar('lector:codigo', lectura),
    alCambiar: (estado) => enviar('lector:estado', estado),
  });

  ipcMain.handle('lector:estado', () => lector.estado());
  ipcMain.handle('lector:encendido', (_e, si) => lector.cambiarEncendido(si));
  ipcMain.handle('lector:qr', (_e, modo, ip) => lector.qr(String(modo), ip ? String(ip) : undefined));
  ipcMain.handle('lector:nuevaVinculacion', () => lector.nuevaVinculacion());
  ipcMain.handle('lector:paginaWeb', (_e, url) => lector.cambiarPaginaWeb(String(url || '')));
  ipcMain.handle('lector:quitarDispositivo', (_e, id) => lector.quitarDispositivo(String(id || '')));
  ipcMain.handle('lector:usb', () => lector.conectarUsb());
  ipcMain.handle('lector:reintentar', () => lector.reintentar());
  ipcMain.handle('lector:buscarAdb', async () => {
    const r = await dialog.showOpenDialog(getVentana(), {
      title: 'Busca el archivo adb.exe',
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'adb', extensions: ['exe'] }] : [],
    });
    return r.canceled || !r.filePaths[0] ? lector.estado() : lector.elegirAdb(r.filePaths[0]);
  });

  if (lector.estado().encendido) lector.encender();
  app.on('will-quit', () => {
    lector.apagar();
  });
  return lector;
}

module.exports = { crearLector, registrarLector, limpiarCodigo, ipPrincipal, PUERTO, RELAY_POR_DEFECTO };
