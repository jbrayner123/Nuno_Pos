import test from 'node:test';
import assert from 'node:assert/strict';
import { clientesParaRecordar, enlaceWhatsApp, mensajesRecordatorio, celularLegible, POR_MENSAJE, type CitaParaRecordar } from './clientesInactivos.ts';
import type { Cliente, Mascota, Venta } from '../types/index.ts';

const HOY = '2026-12-18';
const cli = (id: string, extra: Partial<Cliente> = {}): Cliente => ({
  id,
  nombre_completo: `Cliente ${id}`,
  telefono: '+57 300 123 4567',
  activo: true,
  creado_en: '2025-01-01T00:00:00Z',
  ...extra,
});
// Venta a las 10 a. m. de Colombia de ese día
const venta = (cliente_id: string | undefined, dia: string, extra: Partial<Venta> = {}): Venta => ({
  id: `v-${cliente_id}-${dia}`,
  numero: 'V-1',
  fecha_hora: `${dia}T15:00:00Z`,
  empleado_id: 'e',
  cliente_id,
  turno_id: 't',
  total: 50000,
  estado: 'completada',
  items: [],
  pagos: [],
  ...extra,
});
const bano = (dia: string, extra: Partial<CitaParaRecordar> = {}): CitaParaRecordar => ({
  origen: 'banos',
  cliente_id: 'b-1',
  mascota_id: 'bp-1',
  fecha: dia,
  estado: 'completada',
  ...extra,
});

test('habitual con 40 días o más sin venir: sí; con menos, o con una sola visita: no', () => {
  const r = clientesParaRecordar({
    clientes: [cli('jose', { nombre_completo: 'José Brayner' }), cli('reciente'), cli('una-vez'), cli('justo')],
    mascotas: [],
    ventas: [
      venta('jose', '2026-09-01', { domicilio: 5000 }),
      venta('jose', '2026-10-20', { domicilio: 5000 }), // hace 59 días
      venta('reciente', '2026-10-01'),
      venta('reciente', '2026-12-01'),
      venta('una-vez', '2026-09-01'),
      venta('justo', '2026-10-01'),
      venta('justo', '2026-11-08'), // hace 40 días justos
    ],
    citas: [],
    hoy: HOY,
  });
  assert.deepEqual(r.map((c) => [c.id, c.dias, c.ultimoQue]), [
    ['justo', 40, 'compra'],
    ['jose', 59, 'domicilio'],
  ]);
  assert.equal(r[1].telefono, '3001234567');
  assert.equal(r[1].nombre, 'José Brayner');
});

test('los baños de Nuno-Baños cuentan (por cliente, mascota o celular) y una cita por venir lo saca', () => {
  const clientes = [cli('a', { banos_id: 'b-1' }), cli('b', { telefono: '+57 311 222 3344' }), cli('c')];
  const mascotas: Mascota[] = [{ id: 'm-c', cliente_id: 'c', nombre: 'Tommy', especie: 'perro', raza: '', banos_id: 'bp-9' }];
  const citas: CitaParaRecordar[] = [
    bano('2026-08-01'),
    bano('2026-09-15'), // a: por su id de Nuno-Baños
    bano('2026-08-01', { cliente_id: 'x', mascota_id: 'x', remoto: { telefono: '3112223344' } }),
    bano('2026-11-30', { cliente_id: 'x', mascota_id: 'x', remoto: { telefono: '3112223344' } }), // b: vino hace 18 días
    bano('2026-08-01', { cliente_id: 'otro', mascota_id: 'bp-9' }),
    bano('2026-09-01', { cliente_id: 'otro', mascota_id: 'bp-9' }),
    bano('2026-12-22', { cliente_id: 'otro', mascota_id: 'bp-9', estado: 'programada' }), // c: ya tiene cita
    bano('2026-10-01', { estado: 'cancelada' }), // una cancelada no cuenta como visita
  ];
  const r = clientesParaRecordar({ clientes, mascotas, ventas: [], citas, hoy: HOY });
  assert.deepEqual(r.map((c) => [c.id, c.ultima, c.ultimoQue]), [['a', '2026-09-15', 'baño']]);
});

test('se avisa una vez por ausencia; si volvió y se perdió otra vez, se avisa de nuevo', () => {
  const base = {
    clientes: [cli('a'), cli('sin-cel', { telefono: '' }), cli('inactivo', { activo: false })],
    mascotas: [],
    citas: [],
    hoy: HOY,
  };
  const ventas = ['a', 'sin-cel', 'inactivo'].flatMap((id) => [venta(id, '2026-09-01'), venta(id, '2026-10-01')]);
  assert.deepEqual(clientesParaRecordar({ ...base, ventas }).map((c) => c.id), ['a']);
  assert.equal(clientesParaRecordar({ ...base, ventas, avisados: { a: '2026-10-01' } }).length, 0);
  const volvio = [...ventas, venta('a', '2026-10-25')];
  assert.deepEqual(clientesParaRecordar({ ...base, ventas: volvio, avisados: { a: '2026-10-01' } }).map((c) => c.ultima), ['2026-10-25']);
  // Ventas anuladas no cuentan; perdido hace más de 120 días tampoco avisa
  assert.equal(clientesParaRecordar({ ...base, ventas: ventas.map((v) => ({ ...v, estado: 'anulada' as const })) }).length, 0);
  assert.equal(clientesParaRecordar({ ...base, ventas: [venta('a', '2026-03-01'), venta('a', '2026-04-01')] }).length, 0);
});

test('mensaje: nombre, celular y un botón de WhatsApp por cliente; de a 8 por mensaje', () => {
  const uno = clientesParaRecordar({
    clientes: [cli('jose', { nombre_completo: 'José <Brayner>' })],
    mascotas: [],
    ventas: [venta('jose', '2026-09-01'), venta('jose', '2026-10-20', { domicilio: 4000 })],
    citas: [],
    hoy: HOY,
  });
  const [m] = mensajesRecordatorio(uno);
  assert.match(m.texto, /💌 <b>CLIENTE PARA RECORDAR<\/b>/);
  assert.match(m.texto, /▸ <b>José &lt;Brayner&gt;<\/b>\n   📱 300 123 4567\n   ⏳ <b>59 días<\/b> sin venir · último 🛵 domicilio el 20 de octubre/);
  assert.deepEqual(m.botones.map((b) => b.texto), ['💬 WhatsApp a José']);
  assert.match(m.botones[0].url, /^https:\/\/wa\.me\/573001234567\?text=%C2%A1Hola%20Jos%C3%A9!/);

  const muchos = Array.from({ length: POR_MENSAJE + 3 }, (_, i) => ({ ...uno[0], id: `c${i}` }));
  const ms = mensajesRecordatorio(muchos);
  assert.deepEqual(ms.map((x) => x.botones.length), [POR_MENSAJE, 3]);
  assert.match(ms[0].texto, /CLIENTES PARA RECORDAR \(11\)/);
  assert.equal(enlaceWhatsApp('+57 311 222 3344', 'Lina').startsWith('https://wa.me/573112223344?text='), true);
  assert.equal(celularLegible('+573112223344'), '311 222 3344');
});
