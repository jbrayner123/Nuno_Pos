const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { carpetaTemporal } = require('./ayuda.cjs');
const { guardarDataUrl, rutaDesdeUrl } = require('../imagenes.cjs');

// PNG de 1x1 píxel
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('guarda un PNG base64 y el archivo existe con los mismos bytes', () => {
  const dir = carpetaTemporal();
  const url = guardarDataUrl(dir, 'productos', `data:image/png;base64,${PNG_BASE64}`);
  assert.match(url, /^nuno-img:\/\/productos\/[\w-]+\.png$/);
  const ruta = rutaDesdeUrl(dir, url);
  assert.ok(ruta.startsWith(path.join(dir, 'imagenes', 'productos')));
  assert.deepEqual(fs.readFileSync(ruta), Buffer.from(PNG_BASE64, 'base64'));
});

test('un JPEG queda con extensión .jpg', () => {
  const url = guardarDataUrl(carpetaTemporal(), 'avatares', `data:image/jpeg;base64,${PNG_BASE64}`);
  assert.match(url, /^nuno-img:\/\/avatares\/[\w-]+\.jpg$/);
});

test('deja intacta una URL https y una ruta ./assets/...', () => {
  const dir = carpetaTemporal();
  assert.equal(guardarDataUrl(dir, 'productos', 'https://ejemplo.com/foto.jpg'), 'https://ejemplo.com/foto.jpg');
  assert.equal(guardarDataUrl(dir, 'avatares', './assets/avatar-milena-x.png'), './assets/avatar-milena-x.png');
});

test('rutaDesdeUrl rechaza salir de la carpeta de imágenes', () => {
  const dir = carpetaTemporal();
  assert.equal(rutaDesdeUrl(dir, 'nuno-img://productos/../../nuno.db'), null);
  assert.equal(rutaDesdeUrl(dir, 'nuno-img://productos/%2e%2e/%2e%2e/nuno.db'), null);
  assert.equal(rutaDesdeUrl(dir, 'https://ejemplo.com/x.png'), null);
});
