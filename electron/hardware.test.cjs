// Pruebas del puente con nuno-hw. Usa el programa real (compilado con cargo) si está;
// si no, esas pruebas se saltan. El resto usa un programa falso hecho con node.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crearHardware, buscarPrograma, destinoSeguro } = require('./hardware.cjs');

const real = buscarPrograma({ raiz: path.join(__dirname, '..') });
const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-hw-'));

test('con el programa real: versión, cajón a un archivo y error claro', { skip: !real && 'falta compilar native/nuno-hw' }, async () => {
  const hw = crearHardware({ programa: real });
  const v = await hw.pedir({ cmd: 'version' });
  assert.strictEqual(v.ok, true);
  assert.match(v.version, /^\d+\.\d+\.\d+$/);
  const archivo = path.join(carpeta(), 'cajon.bin');
  const r = await hw.pedir({ cmd: 'cajon', destino: { tipo: 'archivo', ruta: archivo }, pin: 0 });
  assert.deepStrictEqual(r, { ok: true });
  assert.deepStrictEqual([...fs.readFileSync(archivo)], [0x1b, 0x40, 0x1b, 0x74, 2, 0x1b, 0x70, 0, 0x19, 0xfa]);
  // Varios pedidos a la vez no se cruzan
  const [a, b] = await Promise.all([hw.pedir({ cmd: 'version' }), hw.pedir({ cmd: 'volar' })]);
  assert.strictEqual(a.ok, true);
  assert.strictEqual(b.ok, false);
  hw.cerrar();
});

test('sin programa responde con un error, sin romper nada', async () => {
  const hw = crearHardware({ programa: null });
  assert.deepStrictEqual(await hw.pedir({ cmd: 'version' }), {
    ok: false,
    sinPrograma: true,
    error: 'Falta el programa de la impresora (nuno-hw).',
  });
});

test('si el programa se cuelga o se cae, se corta y se vuelve a abrir', async () => {
  const dir = carpeta();
  const colgado = path.join(dir, 'colgado.cjs');
  fs.writeFileSync(colgado, 'process.stdin.on("data", () => {}); setInterval(() => {}, 1000);');
  const cae = path.join(dir, 'cae.cjs');
  fs.writeFileSync(cae, 'process.stdin.on("data", () => process.exit(3));');
  const conNode = (archivo) => (_p, _a, op) => require('child_process').spawn(process.execPath, [archivo], op);

  const hw = crearHardware({ programa: 'x', spawnFn: conNode(colgado), esperaMs: 300 });
  const r = await hw.pedir({ cmd: 'version' });
  assert.match(r.error, /no contestó/);

  const hw2 = crearHardware({ programa: 'x', spawnFn: conNode(cae) });
  const r2 = await hw2.pedir({ cmd: 'version' });
  assert.match(r2.error, /se cerró/);
  // La siguiente vez abre otro proceso (y vuelve a fallar igual, sin quedarse pegado)
  assert.match((await hw2.pedir({ cmd: 'version' })).error, /se cerró/);
});

test('la ventana solo puede pedir impresoras de Windows o de red', () => {
  assert.deepStrictEqual(destinoSeguro({ tipo: 'red', host: '192.168.1.50' }), { tipo: 'red', host: '192.168.1.50', puerto: 9100 });
  assert.strictEqual(destinoSeguro({ tipo: 'red', host: 'a b;rm' }), null);
  assert.deepStrictEqual(destinoSeguro({ tipo: 'archivo', ruta: 'C:/Windows/x' }), { tipo: 'windows', nombre: undefined });
  assert.deepStrictEqual(destinoSeguro({ tipo: 'windows', nombre: 'POS-80' }), { tipo: 'windows', nombre: 'POS-80' });
  assert.deepStrictEqual(destinoSeguro(null), { tipo: 'windows' });
});
