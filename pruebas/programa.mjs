// Abre el programa de verdad (Rust, sin ventana) para las pruebas.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import { WebSocket } from 'ws';

const BIN = process.env.NUNO_NUCLEO || 'rust/target/debug/nuno-pruebas';
export const carpetaTemp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-prueba-'));
export const esperar = async (cond, ms = 6000) => {
  for (const fin = Date.now() + ms; Date.now() < fin; await new Promise((l) => setTimeout(l, 20))) {
    const r = await cond();
    if (r) return r;
  }
  throw new Error('tiempo agotado: ' + cond);
};
const abiertos = new Set();
export const servidores = new Set();
after(() => {
  abiertos.forEach((h) => h.kill());
  servidores.forEach((s) => { s.closeAllConnections(); s.close(); s.unref(); });
});
let puerto = 21000 + ((process.pid * 37) % 500) * 20;

export const abrir = async ({ carpeta = carpetaTemp(), env = {} } = {}) => {
  const lector = ++puerto;
  const h = spawn(BIN, ['servir', carpeta, '0'], {
    env: { ...process.env, TZ: 'America/Bogota', NUNO_DATOS_DIR: path.join(carpeta, 'datos'), NUNO_LECTOR_DIR: path.join(carpeta, 'lector'), NUNO_VOZ_DIR: path.join(carpeta, 'voz'), NUNO_LECTOR_PUERTO: String(lector), NUNO_RELAY_URL: 'http://127.0.0.1:9', NUNO_BANOS_URL: 'http://127.0.0.1:9', NUNO_TELEGRAM_API: 'http://127.0.0.1:9', ...env },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  abiertos.add(h);
  h.on('exit', () => abiertos.delete(h));
  const hizo = [];
  const web = await new Promise((ok, mal) => {
    h.stdout.on('data', (d) => String(d).split('\n').filter(Boolean).forEach((x) => (x.startsWith('listo ') ? ok(`http://${x.slice(6)}`) : hizo.push(x))));
    h.on('exit', (c) => mal(new Error(`el programa salió con ${c}`)));
  });
  const eventos = [];
  const oye = http.get(`${web}/eventos`, (r) => r.on('data', (d) => String(d).split('\n\n').filter(Boolean).forEach((x) => eventos.push(JSON.parse(x.slice(6))))));
  oye.on('error', () => {});
  const crudo = async (ruta, cuerpo) => {
    const r = await (await fetch(`${web}/api/${ruta}`, { method: 'POST', body: cuerpo })).json();
    if ('error' in r) throw new Error(r.error);
    return r.ok;
  };
  return {
    web, carpeta, datos: path.join(carpeta, 'datos'), puerto: lector, eventos, hizo, crudo,
    pide: (ruta, ...a) => crudo(ruta, JSON.stringify(a)),
    hacer: async (accion, args = {}) => (await crudo(`hacer/${accion}`, JSON.stringify(args))).r,
    entrar: (usuario, pin) => crudo('entrar', JSON.stringify({ usuario, pin })),
    todo: () => crudo('todo', '[]'),
    /** Lo que la "ventana" elige cuando se abre un archivo o una carpeta */
    elegir: (ruta) => fs.writeFileSync(path.join(carpeta, 'elegir.txt'), ruta),
    cerrar: () => new Promise((ok) => { h.removeAllListeners('exit'); h.on('exit', () => { abiertos.delete(h); ok(); }); oye.destroy(); h.stdin.end(); }),
  };
};

/** Junta los mensajes que llegan en trozos, como hace el celular */
export const juntador = (r) => {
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
export const celular = async (p) => {
  const ws = new WebSocket(`wss://127.0.0.1:${p.puerto}/ws`, { rejectUnauthorized: false });
  const r = [];
  const crudos = [];
  const junta = juntador(r);
  ws.on('message', (m) => { crudos.push(m.toString().length); junta(m); });
  await new Promise((ok, mal) => { ws.on('open', ok); ws.on('error', mal); });
  let n = 0;
  return {
    r, crudos, ws, cerrar: () => ws.close(), manda: (m) => ws.send(JSON.stringify(m)),
    /** Lo que se manda por lotes (ventas, productos, entradas) se contesta sin repetir el id */
    lote: async (m) => { const tipo = `${m.type === 'PRODUCTOS_NUEVOS' ? 'PRODUCTOS' : m.type}_ACK`; const antes = r.filter((x) => x.type === tipo).length; ws.send(JSON.stringify(m)); return esperar(() => r.filter((x) => x.type === tipo)[antes]); },
    pide: async (m) => { const id = m.id || `m${++n}`; ws.send(JSON.stringify({ ...m, id })); return esperar(() => r.find((x) => x.id === id)); },
  };
};
/** Servidor http de mentira: contesta(ruta, cuerpo, pedido) → [estado, json | Buffer] */
export const servidor = async (contesta) => {
  const s = http.createServer(async (q, p) => {
    const b = [];
    for await (const c of q) b.push(c);
    const [estado, d, tipo, mas] = await contesta(q.url, Buffer.concat(b), q);
    p.writeHead(estado, { 'content-type': tipo || (Buffer.isBuffer(d) ? 'application/octet-stream' : 'application/json'), ...mas });
    p.end(Buffer.isBuffer(d) ? d : JSON.stringify(d));
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  servidores.add(s);
  return { url: `http://127.0.0.1:${s.address().port}`, s, cerrar: () => { s.closeAllConnections(); s.close(); } };
};
