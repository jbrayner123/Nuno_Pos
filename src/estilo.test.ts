import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const leer = (r: string) => readFileSync(resolve(r), 'utf8');

test('index.html no carga nada de Google Fonts', () => {
  const html = leer('index.html');
  assert.ok(!html.includes('fonts.googleapis'), 'aún enlaza fonts.googleapis');
  assert.ok(!html.includes('fonts.gstatic'), 'aún enlaza fonts.gstatic');
});

test('las fuentes declaradas en index.css existen', () => {
  const css = leer('src/index.css');
  const urls = [...css.matchAll(/@font-face\s*{[^}]*?url\(['"]?([^'")]+)['"]?\)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 8, `se esperaban 8 fuentes y hay ${urls.length}`);
  for (const u of urls) assert.ok(existsSync(resolve(dirname(resolve('src/index.css')), u)), `falta ${u}`);
});

test('la letra de los íconos trae todos los que se usan', () => {
  const nombres = [...leer('node_modules/material-symbols/index.d.ts').matchAll(/"(\w+)"/g)].map((m) => m[1]);
  const palabras = new Set(['src', 'rust/nucleo/src'].flatMap((c) => (readdirSync(c, { recursive: true }) as string[]).filter((f) => /\.(tsx?|rs|json)$/.test(f) && !/\.test\.|iconos\.json|reciboDibujos/.test(f)).flatMap((f) => leer(`${c}/${f}`).match(/[\p{L}\d_]+/gu) || [])));
  const directos = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx')).flatMap((f) => [...leer(`src/${f}`).matchAll(/material-symbols-outlined[^>]*>\s*([a-z0-9_]+)\s*</g)].map((m) => m[1]));
  const hay = new Set(JSON.parse(leer('src/assets/fonts/iconos.json')));
  assert.deepEqual([...nombres.filter((n) => palabras.has(n)), ...directos].filter((n) => !hay.has(n)), [], 'corre: python scripts/iconos.py');
});

// Cada pantalla, sin restos del estilo anterior. `todo` = tarea que la migra.
import { problemasDeEstilo } from '../scripts/estilo/regla.mjs';
const PANTALLAS: Record<string, string> = {
  'src/App.tsx': 'Tarea 4', 'src/components/login/LoginView.tsx': 'Tarea 4',
  ...Object.fromEntries(['Sidebar', 'Header', 'WindowControls', 'PinGate', 'NeoSelect', 'NeoDatePicker', 'NeoTimePicker', 'MascotBadge', 'AvatarModal', 'AvatarCropper', 'ResizableSplit', 'PetIcons'].map((n) => [`src/components/common/${n}.tsx`, 'Tarea 4'])),
  'src/components/caja/CajaView.tsx': 'Tarea 5', 'src/components/common/TurnoModal.tsx': 'Tarea 5',
  'src/components/inventario/InventarioView.tsx': 'Tarea 6', 'src/components/inventario/NuevoProductoModal.tsx': 'Tarea 6', 'src/components/common/EmailAlertModal.tsx': 'Tarea 6',
  'src/components/agenda/AgendaView.tsx': 'Tarea 7', 'src/components/clientes/ClientesView.tsx': 'Tarea 7',
  'src/components/fiados/FiadosView.tsx': 'Tarea 8', 'src/components/admin/AdminView.tsx': 'Tarea 8',
};
for (const [archivo, tarea] of Object.entries(PANTALLAS)) {
  test(`${archivo} no tiene estilo antiguo`, { todo: tarea }, () => {
    assert.deepEqual(problemasDeEstilo(leer(archivo)), []);
  });
}
