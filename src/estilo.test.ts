import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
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

test('los íconos se cargan desde el paquete local', () => {
  const todo = leer('src/main.tsx') + leer('src/index.css');
  assert.match(todo, /material-symbols\/outlined\.css/);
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
