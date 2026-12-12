const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Carpeta temporal nueva para cada prueba
const carpetaTemporal = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nuno-test-'));

module.exports = { carpetaTemporal };
