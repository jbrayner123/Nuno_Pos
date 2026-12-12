const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { carpetaTemporal } = require('./ayuda.cjs');
const { abrirBase, cargarTodo, ejecutar } = require('../conexion.cjs');
const { rutaDesdeUrl } = require('../imagenes.cjs');
const { importarLegado } = require('../legado.cjs');
const { exportarZip, importarZip, validarZip, importarJsonConCopia } = require('../respaldo.cjs');
const { crudo } = require('./fixtures/localstorage-tienda.cjs');

const baseConDatos = () => {
  const dir = carpetaTemporal();
  const db = abrirBase(path.join(dir, 'nuno.db'));
  importarLegado(db, dir, crudo(), { reemplazar: false, respaldoJson: false });
  return { dir, db };
};

test('exportar e importar devuelve exactamente los mismos datos e imágenes', () => {
  const { dir, db } = baseConDatos();
  const antes = cargarTodo(db);
  const zip = path.join(carpetaTemporal(), 'respaldo.zip');
  exportarZip(db, dir, zip);

  ejecutar(db, [{ tipo: 'upsert', tabla: 'productos', fila: { id: 'prod-nuevo', nombre: 'Después del respaldo' } }]);
  db.close();

  assert.deepEqual(importarZip(zip, dir), { ok: true });
  const db2 = abrirBase(path.join(dir, 'nuno.db'));
  const despues = cargarTodo(db2);
  assert.deepEqual(despues, antes);
  const foto = despues.productos.find((p) => p.id === 'prod-1').imagen_url;
  assert.ok(fs.existsSync(rutaDesdeUrl(dir, foto)));
  db2.close();
});

test('un zip sin nuno.db se rechaza y los datos actuales quedan intactos', () => {
  const { dir, db } = baseConDatos();
  const antes = cargarTodo(db);
  db.close();
  const malo = new AdmZip();
  malo.addFile('otra-cosa.txt', Buffer.from('hola'));
  const zip = path.join(carpetaTemporal(), 'malo.zip');
  malo.writeZip(zip);

  assert.equal(validarZip(zip).ok, false);
  const res = importarZip(zip, dir);
  assert.equal(res.ok, false);
  assert.match(res.error, /nuno\.db/);
  const db2 = abrirBase(path.join(dir, 'nuno.db'));
  assert.deepEqual(cargarTodo(db2), antes);
  db2.close();
});

test('importar deja copia en antes-de-importar-*', () => {
  const { dir, db } = baseConDatos();
  const zip = path.join(carpetaTemporal(), 'respaldo.zip');
  exportarZip(db, dir, zip);
  db.close();
  importarZip(zip, dir);
  const copia = fs.readdirSync(dir).find((f) => f.startsWith('antes-de-importar-'));
  assert.ok(copia, 'no se guardó la copia de los datos anteriores');
  assert.ok(fs.existsSync(path.join(dir, copia, 'nuno.db')));
});

test('las entradas del zip no pueden escribir fuera de la carpeta de datos', () => {
  const { dir, db } = baseConDatos();
  const zipBueno = path.join(carpetaTemporal(), 'bueno.zip');
  exportarZip(db, dir, zipBueno);
  db.close();
  const z = new AdmZip(zipBueno);
  z.addFile('imagenes/../../fuera.txt', Buffer.from('x'));
  const zip = path.join(carpetaTemporal(), 'trampa.zip');
  z.writeZip(zip);
  importarZip(zip, dir);
  assert.equal(fs.existsSync(path.join(dir, '..', 'fuera.txt')), false);
});

const listarImagenes = (dir) => {
  const base = path.join(dir, 'imagenes');
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { recursive: true }).map(String).sort();
};

test('si la extracción del zip falla a medias, los datos e imágenes actuales quedan intactos', () => {
  const { dir, db } = baseConDatos();
  const antes = cargarTodo(db);
  const imagenesAntes = listarImagenes(dir);
  db.close();

  // Zip válido (otra base, vacía) con dos entradas de imagen incompatibles: la segunda no se puede escribir
  const otra = carpetaTemporal();
  const dbOtra = abrirBase(path.join(otra, 'nuno.db'));
  const zipRuta = path.join(carpetaTemporal(), 'roto.zip');
  exportarZip(dbOtra, otra, zipRuta);
  dbOtra.close();
  const zip = new AdmZip(zipRuta);
  zip.addFile('imagenes/productos/choque', Buffer.from('soy un archivo'));
  zip.addFile('imagenes/productos/choque/foto.png', Buffer.from('no cabe'));
  zip.writeZip(zipRuta);

  const res = importarZip(zipRuta, dir);
  assert.equal(res.ok, false);
  const db2 = abrirBase(path.join(dir, 'nuno.db'));
  assert.deepEqual(cargarTodo(db2), antes);
  db2.close();
  assert.deepEqual(listarImagenes(dir), imagenesAntes);
});

test('importar un .json antiguo deja antes una copia de los datos actuales', () => {
  const { dir, db } = baseConDatos();
  const antes = cargarTodo(db);
  const res = importarJsonConCopia(db, dir, { datos: { empleados: [], productos: [{ id: 'p-json', nombre: 'Del json' }] } });
  assert.equal(res.ok, true);
  const copias = fs.readdirSync(dir).filter((n) => n.startsWith('antes-de-importar-'));
  assert.equal(copias.length, 1);
  const dbCopia = abrirBase(path.join(dir, copias[0], 'nuno.db'));
  assert.deepEqual(cargarTodo(dbCopia), antes);
  dbCopia.close();
  assert.deepEqual(listarImagenes(path.join(dir, copias[0])), listarImagenes(dir));
  db.close();
});
