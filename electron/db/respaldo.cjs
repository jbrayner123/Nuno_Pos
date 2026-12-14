// Respaldo completo en .zip: nuno.db + carpeta imagenes/.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { DatabaseSync } = require('node:sqlite');
const { MIGRACIONES } = require('./esquema.cjs');
const { importarRespaldoJson } = require('./legado.cjs');

const ARCHIVO_DB = 'nuno.db';
const sello = () => new Date().toISOString().replace(/[:.]/g, '-').replace('T', '-').slice(0, 19);

const exportarZip = (db, carpetaDatos, destinoZip) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-export-'));
  try {
    const copia = path.join(tmp, ARCHIVO_DB);
    // Copia consistente aunque la base esté abierta y en modo WAL
    db.prepare('VACUUM INTO ?').run(copia);
    const zip = new AdmZip();
    zip.addLocalFile(copia);
    const imagenes = path.join(carpetaDatos, 'imagenes');
    if (fs.existsSync(imagenes)) zip.addLocalFolder(imagenes, 'imagenes');
    zip.writeZip(destinoZip);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

const validarZip = (origenZip) => {
  let tmp;
  try {
    const zip = new AdmZip(origenZip);
    const entrada = zip.getEntry(ARCHIVO_DB);
    if (!entrada) return { ok: false, error: 'El respaldo no contiene nuno.db.' };
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-validar-'));
    const ruta = path.join(tmp, ARCHIVO_DB);
    fs.writeFileSync(ruta, entrada.getData());
    const db = new DatabaseSync(ruta, { readOnly: true });
    try {
      const version = db.prepare('PRAGMA user_version').get().user_version;
      if (version < 1 || version > MIGRACIONES.length) {
        return { ok: false, error: 'El respaldo es de una versión de la app no compatible con esta.' };
      }
    } finally {
      db.close();
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `El archivo no es un respaldo válido: ${err && err.message ? err.message : err}` };
  } finally {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  }
};

const NOMBRES = [ARCHIVO_DB, `${ARCHIVO_DB}-wal`, `${ARCHIVO_DB}-shm`, 'imagenes'];
const mensaje = (err) => (err && err.message ? err.message : String(err));

// Escribe en "destino" solo nuno.db y lo que esté dentro de imagenes/, sin salir de esa carpeta
const extraerSeguro = (zip, destino) => {
  for (const entrada of zip.getEntries()) {
    if (entrada.isDirectory) continue;
    const nombre = entrada.entryName.replace(/\\/g, '/');
    if (nombre !== ARCHIVO_DB && !nombre.startsWith('imagenes/')) continue;
    const ruta = path.resolve(destino, nombre);
    if (ruta !== path.join(destino, ARCHIVO_DB) && !ruta.startsWith(path.join(destino, 'imagenes') + path.sep)) continue;
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta, entrada.getData());
  }
};

// Reemplaza los datos actuales por los del zip. La base debe estar cerrada.
// Primero se extrae todo aparte; solo si eso sale bien se cambian las carpetas.
// Si algo falla a mitad del cambio, se devuelve todo a como estaba.
const importarZip = (origenZip, carpetaDatos) => {
  const validacion = validarZip(origenZip);
  if (!validacion.ok) return validacion;
  const base = path.resolve(carpetaDatos);
  const s = sello();
  const temporal = path.join(base, `.importando-${s}`);
  const copia = path.join(base, `antes-de-importar-${s}`);

  try {
    fs.mkdirSync(temporal, { recursive: true });
    extraerSeguro(new AdmZip(origenZip), temporal);
  } catch (err) {
    fs.rmSync(temporal, { recursive: true, force: true });
    return { ok: false, error: `No se pudo leer el respaldo. Tus datos no cambiaron. (${mensaje(err)})` };
  }

  const movidos = [];
  const puestos = [];
  try {
    fs.mkdirSync(copia, { recursive: true });
    for (const nombre of NOMBRES) {
      if (!fs.existsSync(path.join(base, nombre))) continue;
      fs.renameSync(path.join(base, nombre), path.join(copia, nombre));
      movidos.push(nombre);
    }
    for (const nombre of [ARCHIVO_DB, 'imagenes']) {
      if (!fs.existsSync(path.join(temporal, nombre))) continue;
      fs.renameSync(path.join(temporal, nombre), path.join(base, nombre));
      puestos.push(nombre);
    }
    fs.rmSync(temporal, { recursive: true, force: true });
    return { ok: true };
  } catch (err) {
    let deshecho = true;
    try {
      for (const nombre of puestos) fs.rmSync(path.join(base, nombre), { recursive: true, force: true });
      for (const nombre of movidos) fs.renameSync(path.join(copia, nombre), path.join(base, nombre));
      fs.rmSync(copia, { recursive: true, force: true });
    } catch {
      deshecho = false;
    }
    fs.rmSync(temporal, { recursive: true, force: true });
    return {
      ok: false,
      error: deshecho
        ? `No se pudo recuperar la copia. Tus datos no cambiaron. (${mensaje(err)})`
        : `No se pudo recuperar la copia y tus datos quedaron guardados en ${copia}. Cierra la aplicación y pide ayuda. (${mensaje(err)})`,
    };
  }
};

// Antes de reemplazar con un .json antiguo, guarda una copia de la base y las imágenes actuales.
const importarJsonConCopia = (db, carpetaDatos, json) => {
  try {
    const base = path.resolve(carpetaDatos);
    const copia = path.join(base, `antes-de-importar-${sello()}`);
    fs.mkdirSync(copia, { recursive: true });
    db.prepare('VACUUM INTO ?').run(path.join(copia, ARCHIVO_DB));
    const imagenes = path.join(base, 'imagenes');
    if (fs.existsSync(imagenes)) fs.cpSync(imagenes, path.join(copia, 'imagenes'), { recursive: true });
  } catch (err) {
    return { ok: false, error: `No se pudo guardar la copia de los datos actuales; no se importó nada. (${mensaje(err)})` };
  }
  return importarRespaldoJson(db, carpetaDatos, json);
};

// Copia automática: guarda un .zip en "carpeta" y deja solo las "guardar" más nuevas.
// Solo borra copias automáticas (las que empiezan por PREFIJO_AUTO), nunca otros archivos.
const PREFIJO_AUTO = 'nuno-copia-auto-';
const copiaAutomatica = (db, carpetaDatos, carpeta, guardar = 5, ahora = new Date()) => {
  if (!carpeta || !fs.existsSync(carpeta) || !fs.statSync(carpeta).isDirectory()) {
    return { ok: false, error: 'No se encuentra la carpeta para las copias. Elígela de nuevo en Administración.' };
  }
  const p2 = (n) => String(n).padStart(2, '0');
  const nombre = `${PREFIJO_AUTO}${ahora.getFullYear()}-${p2(ahora.getMonth() + 1)}-${p2(ahora.getDate())}_${p2(ahora.getHours())}-${p2(ahora.getMinutes())}-${p2(ahora.getSeconds())}.zip`;
  const destino = path.join(carpeta, nombre);
  // Se escribe con otro nombre y luego se renombra: si se corta a la mitad no queda una copia rota
  const temporal = `${destino}.parcial`;
  try {
    exportarZip(db, carpetaDatos, temporal);
    fs.renameSync(temporal, destino);
  } catch (err) {
    fs.rmSync(temporal, { force: true });
    return { ok: false, error: mensaje(err) };
  }
  const copias = fs
    .readdirSync(carpeta)
    .filter((f) => f.startsWith(PREFIJO_AUTO) && f.endsWith('.zip'))
    .sort(); // el nombre lleva la fecha, así que el orden alfabético es el de antigüedad
  const borradas = [];
  for (const viejo of copias.slice(0, Math.max(0, copias.length - guardar))) {
    try {
      fs.rmSync(path.join(carpeta, viejo), { force: true });
      borradas.push(viejo);
    } catch {
      // si Drive la tiene abierta se intenta la próxima vez
    }
  }
  return { ok: true, ruta: destino, bytes: fs.statSync(destino).size, borradas, quedan: copias.length - borradas.length };
};

module.exports = { exportarZip, importarZip, validarZip, importarJsonConCopia, copiaAutomatica, PREFIJO_AUTO };
