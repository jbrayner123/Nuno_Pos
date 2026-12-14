// Pasar a texto el audio que manda el cliente por la web: el reconocedor
// (Whisper) corre dentro de la app, sin mandar el audio a ningún lado. Este archivo le sirve a la pantalla, con el
// esquema nuno-voz://, lo que el reconocedor necesita:
//   nuno-voz://wasm/<archivo>     el motor de cálculo (viene dentro de la app)
//   nuno-voz://modelos/<ruta>     el modelo de voz: se baja de Hugging Face la
//                                 primera vez y queda guardado en el computador.
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

const MODELO = 'onnx-community/whisper-base';
const ORIGEN = 'https://huggingface.co/';
const ARCHIVOS_WASM = ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'];

const TIPOS = {
  '.json': 'application/json',
  '.onnx': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript',
  '.txt': 'text/plain',
};
const tipoDe = (archivo) => TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream';

/** Solo archivos del modelo de voz, sin salirse de la carpeta. */
const rutaModeloSegura = (ruta) =>
  typeof ruta === 'string' &&
  ruta.startsWith(`${MODELO}/resolve/main/`) &&
  /^[A-Za-z0-9_./-]+$/.test(ruta) &&
  !ruta.split('/').some((p) => p === '..' || p === '.' || p === '');

const servirArchivo = (archivo, tamano) =>
  new Response(Readable.toWeb(fs.createReadStream(archivo)), {
    status: 200,
    headers: { 'content-type': tipoDe(archivo), 'content-length': String(tamano), 'access-control-allow-origin': '*' },
  });

/**
 * Crea el manejador de nuno-voz://.
 * @param {{ carpeta: string, carpetaWasm: string, descargar?: (url: string, init?: RequestInit) => Promise<Response> }} op
 */
const crearManejadorVoz = ({ carpeta, carpetaWasm, descargar = (u, i) => fetch(u, i) }) => {
  const enCamino = new Map(); // archivos que se están bajando (no bajarlos dos veces)

  /** @param {string} url @param {{ rango?: string | null }} [op] */
  return async (url, { rango = null } = {}) => {
    let u;
    try {
      u = new URL(url);
    } catch {
      return new Response('Dirección no válida', { status: 400 });
    }
    const ruta = decodeURIComponent(u.pathname.replace(/^\/+/, ''));

    if (u.hostname === 'wasm') {
      if (!ARCHIVOS_WASM.includes(ruta)) return new Response('No encontrado', { status: 404 });
      const archivo = path.join(carpetaWasm, ruta);
      try {
        return servirArchivo(archivo, fs.statSync(archivo).size);
      } catch {
        return new Response('No encontrado', { status: 404 });
      }
    }

    if (u.hostname !== 'modelos' || !rutaModeloSegura(ruta)) return new Response('No encontrado', { status: 404 });

    const archivo = path.join(carpeta, ...ruta.split('/'));
    // "¿Existe y cuánto pesa?": el reconocedor pide solo el primer byte
    const soloRevisar = rango === 'bytes=0-0';
    try {
      const st = fs.statSync(archivo);
      if (st.isFile()) {
        if (!soloRevisar) return servirArchivo(archivo, st.size);
        const primero = Buffer.alloc(1);
        const fd = fs.openSync(archivo, 'r');
        try {
          fs.readSync(fd, primero, 0, 1, 0);
        } finally {
          fs.closeSync(fd);
        }
        return new Response(primero, {
          status: 206,
          headers: { 'content-type': tipoDe(archivo), 'content-length': '1', 'content-range': `bytes 0-0/${st.size}` },
        });
      }
    } catch {
      // no está: se baja
    }
    if (soloRevisar) {
      try {
        const r = await descargar(ORIGEN + ruta, { headers: { Range: 'bytes=0-0' } });
        const cab = { 'content-type': tipoDe(archivo) };
        const cr = r.headers.get('content-range');
        if (cr) cab['content-range'] = cr;
        return new Response(r.ok ? await r.arrayBuffer() : null, { status: r.status, headers: cab });
      } catch {
        return new Response('Sin internet', { status: 503 });
      }
    }

    // Si otro pedido ya lo está bajando, se espera a que termine
    if (enCamino.has(archivo)) {
      try {
        await enCamino.get(archivo);
        return servirArchivo(archivo, fs.statSync(archivo).size);
      } catch {
        // siguió fallando: se intenta de nuevo abajo
      }
    }

    let res;
    try {
      res = await descargar(ORIGEN + ruta);
    } catch {
      return new Response('Sin internet', { status: 503 });
    }
    if (!res.ok || !res.body) return new Response(null, { status: res.status === 404 ? 404 : 502 });

    // Se guarda mientras se le entrega a la pantalla (así se ve el avance)
    const [paraGuardar, paraPantalla] = res.body.tee();
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    const temporal = `${archivo}.${process.pid}.${Date.now()}.parcial`;
    const listo = new Promise((resolver, rechazar) => {
      const salida = fs.createWriteStream(temporal);
      Readable.fromWeb(paraGuardar)
        .on('error', rechazar)
        .pipe(salida)
        .on('error', rechazar)
        .on('finish', () => {
          try {
            const largo = Number(res.headers.get('content-length'));
            if (largo && fs.statSync(temporal).size !== largo) throw new Error('Descarga incompleta');
            fs.renameSync(temporal, archivo);
            resolver();
          } catch (err) {
            rechazar(err);
          }
        });
    }).catch((err) => {
      fs.rmSync(temporal, { force: true });
      throw err;
    });
    enCamino.set(archivo, listo);
    listo.catch(() => {}).finally(() => enCamino.delete(archivo));

    const cabeceras = { 'content-type': tipoDe(archivo), 'access-control-allow-origin': '*' };
    const largo = res.headers.get('content-length');
    if (largo) cabeceras['content-length'] = largo;
    return new Response(paraPantalla, { status: 200, headers: cabeceras });
  };
};

/** ¿Ya está bajado el modelo? (para decir "la primera vez tarda un poco") */
const modeloListo = (carpeta) => {
  const base = path.join(carpeta, ...MODELO.split('/'), 'resolve', 'main', 'onnx');
  try {
    return fs.readdirSync(base).filter((f) => f.endsWith('.onnx')).length >= 2;
  } catch {
    return false;
  }
};

const registrarVoz = ({ protocol, ipcMain, net, carpeta, carpetaWasm }) => {
  const manejar = crearManejadorVoz({ carpeta, carpetaWasm, descargar: (u, i) => net.fetch(u, i) });
  protocol.handle('nuno-voz', (request) => manejar(request.url, { rango: request.headers.get('range') }));
  ipcMain.handle('voz:estado', () => ({ modeloListo: modeloListo(carpeta) }));
};

module.exports = { crearManejadorVoz, registrarVoz, rutaModeloSegura, modeloListo, MODELO, ARCHIVOS_WASM };
