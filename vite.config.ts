import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import {defineConfig, type Plugin} from 'vite';

// El motor del dictado por voz va dentro de la app (dist/voz), así no depende
// de internet para funcionar.
const motorVoz = (): Plugin => ({
  name: 'nuno-motor-voz',
  apply: 'build',
  generateBundle(_opciones, paquete) {
    // La librería trae su propia copia en assets/; no se usa (se carga por
    // nuno-voz://), así que se quita para no pesar el doble.
    for (const nombre of Object.keys(paquete)) {
      if (/^assets\/ort-wasm.*\.(wasm|mjs)$/.test(nombre)) delete paquete[nombre];
    }
    for (const archivo of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
      this.emitFile({
        type: 'asset',
        fileName: `voz/${archivo}`,
        source: fs.readFileSync(path.resolve(__dirname, 'node_modules/onnxruntime-web/dist', archivo)),
      });
    }
  },
});

export default defineConfig(() => {
  return {
    base: './',
    plugins: [react(), tailwindcss(), motorVoz()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
