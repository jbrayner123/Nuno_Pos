import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fusionarConBanos, llaveTel, type MascotaDeBanos } from './clientesBanos.ts';
import type { Cliente, Mascota } from '../types/index.ts';

let n = 0;
const id = (p: string) => `${p}-${++n}`;
const AHORA = '2026-12-14T15:00:00.000Z';
const luna: MascotaDeBanos = { pet_id: 'p1', client_id: 'c1', pet_name: 'Luna', client_name: 'ana  gómez', client_phone: '3001234567', pet_breed: 'Poodle', pet_photo_url: 'https://x/luna.jpg' };
const toby: MascotaDeBanos = { pet_id: 'p2', client_id: 'c1', pet_name: 'Toby', client_name: 'ana  gómez', client_phone: '3001234567' };

test('el teléfono se compara por sus últimos 10 dígitos', () => {
  assert.equal(llaveTel('+57 300 123 4567'), '3001234567');
  assert.equal(llaveTel(null), '');
});

test('un cliente nuevo de Nuno-Baños se crea una sola vez con sus dos mascotas', () => {
  const r = fusionarConBanos([], [], [luna, toby], id, AHORA);
  assert.equal(r.clientes.length, 1);
  assert.equal(r.clientes[0].banos_id, 'c1');
  assert.equal(r.clientes[0].nombre_completo, 'ana gómez');
  assert.equal(r.mascotas.length, 2);
  assert.ok(r.mascotas.every((m) => m.cliente_id === r.clientes[0].id));
  assert.equal(r.mascotas[0].foto_url, 'https://x/luna.jpg');
  assert.equal(r.mascotas[0].raza, 'Poodle');
});

test('un cliente viejo de la POS con el mismo teléfono se enlaza, no se duplica (y conserva su fiado)', () => {
  const viejo: Cliente = { id: 'cli-viejo', nombre_completo: 'Ana', telefono: '+57 300 123 4567', activo: true, creado_en: 'x' };
  const mViejo: Mascota = { id: 'mas-v', cliente_id: 'cli-viejo', nombre: 'luna', especie: 'gato', raza: '' };
  const r = fusionarConBanos([viejo], [mViejo], [luna], id, AHORA);
  assert.equal(r.clientes.length, 1);
  assert.equal(r.clientes[0].id, 'cli-viejo');
  assert.equal(r.clientes[0].banos_id, 'c1');
  assert.equal(r.mascotas.length, 1);
  assert.equal(r.mascotas[0].id, 'mas-v');
  assert.equal(r.mascotas[0].especie, 'gato');
  assert.equal(r.mascotas[0].banos_id, 'p1');
});

test('si todo está igual no hay nada que guardar', () => {
  const r1 = fusionarConBanos([], [], [luna], id, AHORA);
  const r2 = fusionarConBanos(r1.clientes, r1.mascotas, [luna], id, AHORA);
  assert.deepEqual(r2, { clientes: [], mascotas: [] });
});

test('si Nuno-Baños esconde el teléfono (cajeros) se deja el que había', () => {
  const r1 = fusionarConBanos([], [], [luna], id, AHORA);
  const r2 = fusionarConBanos(r1.clientes, r1.mascotas, [{ ...luna, client_phone: null }], id, AHORA);
  assert.deepEqual(r2, { clientes: [], mascotas: [] });
});

test('las mascotas archivadas no se traen', () => {
  const r = fusionarConBanos([], [], [{ ...luna, archived: true }], id, AHORA);
  assert.deepEqual(r, { clientes: [], mascotas: [] });
});
