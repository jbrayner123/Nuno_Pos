// Fotos de productos y avatares guardadas como archivos en datos/imagenes/.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PREFIJO = 'nuno-img://';
const SUBCARPETAS = ['productos', 'avatares'];
const EXTENSIONES = { jpeg: 'jpg', jpg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };

const carpetaImagenes = (carpetaDatos) => path.join(carpetaDatos, 'imagenes');

// Guarda un dataURL como archivo y devuelve su URL nuno-img://.
// Cualquier otro valor (URL externa, ruta de asset) se devuelve tal cual.
const guardarDataUrl = (carpetaDatos, sub, dataUrl) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
  if (!SUBCARPETAS.includes(sub)) throw new Error(`Carpeta de imágenes no válida: ${sub}`);
  const coincide = /^data:image\/([a-z0-9.+-]+);base64,(.*)$/is.exec(dataUrl);
  if (!coincide) throw new Error('Imagen con formato no válido');
  const ext = EXTENSIONES[coincide[1].toLowerCase()] || 'png';
  const nombre = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  const carpeta = path.join(carpetaImagenes(carpetaDatos), sub);
  fs.mkdirSync(carpeta, { recursive: true });
  fs.writeFileSync(path.join(carpeta, nombre), Buffer.from(coincide[2], 'base64'));
  return `${PREFIJO}${sub}/${nombre}`;
};

// Convierte nuno-img://sub/archivo en una ruta absoluta dentro de datos/imagenes/,
// o null si no es una URL nuestra o intenta salir de esa carpeta.
const rutaDesdeUrl = (carpetaDatos, url) => {
  if (typeof url !== 'string' || !url.startsWith(PREFIJO)) return null;
  let relativa;
  try {
    relativa = decodeURIComponent(url.slice(PREFIJO.length).split(/[?#]/)[0]);
  } catch {
    return null;
  }
  const base = path.resolve(carpetaImagenes(carpetaDatos));
  const ruta = path.resolve(base, relativa);
  if (!ruta.startsWith(base + path.sep)) return null;
  return ruta;
};

module.exports = { guardarDataUrl, rutaDesdeUrl, carpetaImagenes, PREFIJO };
