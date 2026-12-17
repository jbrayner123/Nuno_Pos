// Puente con nuno-hw (native/nuno-hw, en Rust): impresora térmica directa y cajón monedero.
// nuno-hw se abre como proceso hijo y se le habla con una línea JSON por pedido.
// Si no está o se cae, la caja sigue funcionando: el pedido responde con un error claro
// y la próxima vez se vuelve a abrir.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ESPERA_MS = 10000;

// Dónde está nuno-hw: dentro de la app instalada, o el compilado en desarrollo.
const buscarPrograma = ({ resourcesPath, raiz }) => {
  const nombre = process.platform === 'win32' ? 'nuno-hw.exe' : 'nuno-hw';
  const opciones = [
    process.env.NUNO_HW_BIN,
    resourcesPath && path.join(resourcesPath, nombre),
    path.join(raiz, 'native', 'nuno-hw', 'target', 'release', nombre),
  ].filter(Boolean);
  return opciones.find((p) => fs.existsSync(p)) || null;
};

const crearHardware = ({ programa, spawnFn = spawn, esperaMs = ESPERA_MS }) => {
  let hijo = null;
  let resto = '';
  let siguiente = 1;
  const pendientes = new Map(); // id -> { resolver, reloj }

  const terminarTodos = (error) => {
    for (const [, p] of pendientes) {
      clearTimeout(p.reloj);
      p.resolver({ ok: false, error });
    }
    pendientes.clear();
  };

  const abrir = () => {
    if (hijo) return hijo;
    if (!programa) return null;
    const h = spawnFn(programa, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    h.stdout.setEncoding('utf8');
    h.stdout.on('data', (trozo) => {
      resto += trozo;
      let i;
      while ((i = resto.indexOf('\n')) >= 0) {
        const linea = resto.slice(0, i).trim();
        resto = resto.slice(i + 1);
        if (!linea) continue;
        let r;
        try {
          r = JSON.parse(linea);
        } catch {
          continue;
        }
        const p = pendientes.get(String(r.id));
        if (!p) continue;
        pendientes.delete(String(r.id));
        clearTimeout(p.reloj);
        delete r.id;
        p.resolver(r);
      }
    });
    const caido = () => {
      if (hijo !== h) return;
      hijo = null;
      resto = '';
      terminarTodos('El programa de la impresora se cerró. Intenta otra vez.');
    };
    h.on('exit', caido);
    h.on('error', caido);
    h.stdin.on('error', () => {});
    hijo = h;
    return h;
  };

  const pedir = (pedido) =>
    new Promise((resolver) => {
      const h = abrir();
      if (!h) return resolver({ ok: false, sinPrograma: true, error: 'Falta el programa de la impresora (nuno-hw).' });
      const id = String(siguiente++);
      const reloj = setTimeout(() => {
        pendientes.delete(id);
        resolver({ ok: false, error: 'La impresora no contestó a tiempo.' });
        // Si se quedó pegado, se cierra y la próxima vez se abre de nuevo
        try {
          h.kill();
        } catch {
          // nada
        }
      }, esperaMs);
      pendientes.set(id, { resolver, reloj });
      try {
        h.stdin.write(`${JSON.stringify({ ...pedido, id })}\n`);
      } catch {
        pendientes.delete(id);
        clearTimeout(reloj);
        resolver({ ok: false, error: 'No se pudo hablar con el programa de la impresora.' });
      }
    });

  const cerrar = () => {
    if (!hijo) return;
    const h = hijo;
    hijo = null;
    terminarTodos('Se cerró la caja.');
    try {
      h.stdin.end();
    } catch {
      // nada
    }
  };

  return { pedir, cerrar, hayPrograma: () => !!programa };
};

// Lo que llega de la ventana se revisa: solo impresoras de Windows o de red.
// Escribir a un archivo solo se permite en las pruebas.
const destinoSeguro = (d) => {
  if (!d || typeof d !== 'object') return { tipo: 'windows' };
  if (d.tipo === 'red') {
    const host = String(d.host || '').trim();
    if (!/^[a-zA-Z0-9.\-:]{1,253}$/.test(host)) return null;
    const puerto = Number(d.puerto) || 9100;
    if (puerto < 1 || puerto > 65535) return null;
    return { tipo: 'red', host, puerto };
  }
  if (d.tipo === 'archivo' && process.env.NUNO_HW_PERMITIR_ARCHIVO === '1') return { tipo: 'archivo', ruta: String(d.ruta || '') };
  const nombre = String(d.nombre || '').slice(0, 200);
  return { tipo: 'windows', nombre: nombre || undefined };
};

const registrarHardware = ({ ipcMain, app, hardware }) => {
  const pin = (p) => (Number(p) === 1 ? 1 : 0);
  ipcMain.handle('hw:estado', async () => {
    if (!hardware.hayPrograma()) return { ok: false, sinPrograma: true };
    return hardware.pedir({ cmd: 'version' });
  });
  ipcMain.handle('hw:impresoras', () => hardware.pedir({ cmd: 'impresoras' }));
  ipcMain.handle('hw:cajon', (_e, opciones = {}) => {
    const destino = destinoSeguro(opciones.destino);
    if (!destino) return { ok: false, error: 'La dirección de la impresora no es válida.' };
    return hardware.pedir({ cmd: 'cajon', destino, pin: pin(opciones.pin) });
  });
  ipcMain.handle('hw:prueba', (_e, opciones = {}) => {
    const destino = destinoSeguro(opciones.destino);
    if (!destino) return { ok: false, error: 'La dirección de la impresora no es válida.' };
    return hardware.pedir({
      cmd: 'prueba',
      destino,
      ancho: Number(opciones.ancho) === 58 ? 58 : 80,
      pie: opciones.pie ? String(opciones.pie).slice(0, 100) : undefined,
      abrir_cajon: !!opciones.abrirCajon,
      pin: pin(opciones.pin),
    });
  });
  app.on('will-quit', () => hardware.cerrar());
};

module.exports = { crearHardware, registrarHardware, buscarPrograma, destinoSeguro };
