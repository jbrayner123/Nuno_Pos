// Pruebas del servidor nuno-voz:// (modelo de voz guardado en el computador)
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crearManejadorVoz, rutaModeloSegura, modeloListo, MODELO } = require('./voz.cjs');

const carpetaNueva = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-voz-'));
const RUTA = `${MODELO}/resolve/main/config.json`;
const URL_MODELO = `nuno-voz://modelos/${RUTA}`;

test('solo acepta archivos del modelo, sin salirse de la carpeta', () => {
  assert.ok(rutaModeloSegura(RUTA));
  assert.ok(rutaModeloSegura(`${MODELO}/resolve/main/onnx/encoder_model_quantized.onnx`));
  assert.ok(!rutaModeloSegura(`${MODELO}/resolve/main/../../secreto.json`));
  assert.ok(!rutaModeloSegura(`${MODELO}/resolve/main//x.json`));
  assert.ok(!rutaModeloSegura('otro/modelo/resolve/main/config.json'));
  assert.ok(!rutaModeloSegura(`${MODELO}/resolve/main/a b.json`));
});

test('baja el archivo una vez, lo guarda y luego lo sirve sin internet', async () => {
  const carpeta = carpetaNueva();
  let bajadas = 0;
  const descargar = async (url) => {
    bajadas++;
    assert.strictEqual(url, 'https://huggingface.co/' + RUTA);
    return new Response('{"ok":true}', { status: 200, headers: { 'content-length': '11' } });
  };
  const manejar = crearManejadorVoz({ carpeta, carpetaWasm: carpeta, descargar });
  const r1 = await manejar(URL_MODELO);
  assert.strictEqual(r1.status, 200);
  assert.strictEqual(await r1.text(), '{"ok":true}');
  // espera a que termine de guardarse
  const archivo = path.join(carpeta, ...RUTA.split('/'));
  for (let i = 0; i < 50 && !fs.existsSync(archivo); i++) await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(fs.readFileSync(archivo, 'utf8'), '{"ok":true}');

  const sinInternet = crearManejadorVoz({ carpeta, carpetaWasm: carpeta, descargar: async () => { throw new Error('sin red'); } });
  const r2 = await sinInternet(URL_MODELO);
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(await r2.text(), '{"ok":true}');
  assert.strictEqual(bajadas, 1);
  // sin restos de archivos a medias
  assert.deepStrictEqual(fs.readdirSync(path.dirname(archivo)).filter((f) => f.endsWith('.parcial')), []);
});

test('una descarga incompleta no queda guardada', async () => {
  const carpeta = carpetaNueva();
  const manejar = crearManejadorVoz({
    carpeta,
    carpetaWasm: carpeta,
    descargar: async () => new Response('corto', { status: 200, headers: { 'content-length': '999' } }),
  });
  const r = await manejar(URL_MODELO);
  await r.text();
  await new Promise((ok) => setTimeout(ok, 100));
  const dir = path.join(carpeta, ...RUTA.split('/').slice(0, -1));
  assert.deepStrictEqual(fs.existsSync(dir) ? fs.readdirSync(dir) : [], []);
});

test('"¿existe?" (primer byte) responde 206 con el tamaño, guardado o no', async () => {
  const carpeta = carpetaNueva();
  const archivo = path.join(carpeta, ...RUTA.split('/'));
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(archivo, 'abcdef');
  const manejar = crearManejadorVoz({ carpeta, carpetaWasm: carpeta, descargar: async () => { throw new Error('no debía bajar'); } });
  const r = await manejar(URL_MODELO, { rango: 'bytes=0-0' });
  assert.strictEqual(r.status, 206);
  assert.strictEqual(r.headers.get('content-range'), 'bytes 0-0/6');
  assert.strictEqual(await r.text(), 'a');

  let pidio = null;
  const otro = crearManejadorVoz({
    carpeta: carpetaNueva(),
    carpetaWasm: carpeta,
    descargar: async (_u, init) => {
      pidio = init && init.headers && init.headers.Range;
      return new Response('x', { status: 206, headers: { 'content-range': 'bytes 0-0/42' } });
    },
  });
  const r2 = await otro(URL_MODELO, { rango: 'bytes=0-0' });
  assert.strictEqual(pidio, 'bytes=0-0');
  assert.strictEqual(r2.status, 206);
  assert.strictEqual(r2.headers.get('content-range'), 'bytes 0-0/42');
});

test('rechaza lo que no es del modelo ni del motor', async () => {
  const carpeta = carpetaNueva();
  const manejar = crearManejadorVoz({ carpeta, carpetaWasm: carpeta, descargar: async () => { throw new Error('no'); } });
  assert.strictEqual((await manejar('nuno-voz://modelos/otro/x.json')).status, 404);
  assert.strictEqual((await manejar('nuno-voz://wasm/main.cjs')).status, 404);
  assert.strictEqual((await manejar('nuno-voz://wasm/ort-wasm-simd-threaded.asyncify.mjs')).status, 404); // no está en esta carpeta
  assert.strictEqual((await manejar(URL_MODELO)).status, 503); // sin internet y sin guardar
});

test('modeloListo solo cuando están los dos archivos .onnx', () => {
  const carpeta = carpetaNueva();
  assert.strictEqual(modeloListo(carpeta), false);
  const base = path.join(carpeta, ...MODELO.split('/'), 'resolve', 'main', 'onnx');
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, 'a.onnx'), '1');
  assert.strictEqual(modeloListo(carpeta), false);
  fs.writeFileSync(path.join(base, 'b.onnx'), '1');
  assert.strictEqual(modeloListo(carpeta), true);
});
