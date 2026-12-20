import test from 'node:test';
import assert from 'node:assert/strict';
import { deudaDe, fiadosParaAvisar, mensajesFiados, enlaceCobro, POR_MENSAJE } from './fiadosVencidos.ts';
import type { Cliente, MovimientoFiado } from '../types/index.ts';

const HOY = '2026-12-18';
const cli = (id: string, extra: Partial<Cliente> = {}): Cliente => ({
  id,
  nombre_completo: `Cliente ${id}`,
  telefono: '+57 300 123 4567',
  activo: true,
  creado_en: '2025-01-01T00:00:00Z',
  ...extra,
});
let n = 0;
// Movimiento a las 10 a. m. de Colombia de ese día
const mov = (cliente_id: string, tipo: MovimientoFiado['tipo'], monto: number, dia: string): MovimientoFiado => ({
  id: `m${++n}`,
  cliente_id,
  tipo,
  monto,
  nota: '',
  empleado_id: 'e',
  creado_en: `${dia}T15:00:00Z`,
});

test('deudaDe: los abonos pagan primero el fiado más viejo', () => {
  const d = deudaDe([mov('a', 'cargo', 20000, '2026-11-01'), mov('a', 'cargo', 30000, '2026-11-20'), mov('a', 'abono', 25000, '2026-12-01')]);
  assert.equal(d.debe, 25000);
  assert.equal(d.desde, '2026-11-20'); // el del 1 de noviembre ya quedó pagado
  assert.equal(d.ultimoAbono, '2026-12-01');
});

test('deudaDe: si pagó todo no debe nada ni tiene fecha', () => {
  const d = deudaDe([mov('a', 'cargo', 20000, '2026-11-01'), mov('a', 'devolucion', 5000, '2026-11-02'), mov('a', 'abono', 15000, '2026-11-03')]);
  assert.equal(d.debe, 0);
  assert.equal(d.desde, undefined);
});

test('fiadosParaAvisar: solo quien lleva 15 días o más sin pagar', () => {
  const movimientos = [
    mov('viejo', 'cargo', 40000, '2026-11-20'), // 28 días
    mov('justo', 'cargo', 10000, '2026-12-03'), // 15 días
    mov('nuevo', 'cargo', 10000, '2026-12-10'), // 8 días
    mov('pagado', 'cargo', 10000, '2026-10-01'),
    mov('pagado', 'abono', 10000, '2026-10-05'),
  ];
  const l = fiadosParaAvisar({ clientes: ['viejo', 'justo', 'nuevo', 'pagado'].map((id) => cli(id)), movimientos, hoy: HOY });
  assert.deepEqual(l.map((c) => c.id), ['viejo', 'justo']);
  assert.equal(l[0].dias, 28);
  assert.equal(l[0].debe, 40000);
  assert.equal(l[0].telefono, '3001234567');
});

test('fiadosParaAvisar: ya avisado se repite a los 15 días', () => {
  const base = { clientes: [cli('a')], movimientos: [mov('a', 'cargo', 40000, '2026-10-01')], hoy: HOY };
  assert.equal(fiadosParaAvisar({ ...base, avisados: { a: '2026-12-10' } }).length, 0);
  assert.equal(fiadosParaAvisar({ ...base, avisados: { a: '2026-12-03' } }).length, 1);
  // "Revisar ahora" con todos = true muestra a todos
  assert.equal(fiadosParaAvisar({ ...base, avisados: { a: '2026-12-17' } }, true).length, 1);
});

test('mensajesFiados: textos, total y botones solo para quien tiene celular', () => {
  const lista = fiadosParaAvisar({
    clientes: [cli('a', { nombre_completo: 'Ana <Gómez>' }), cli('b', { telefono: '' })],
    movimientos: [mov('a', 'cargo', 45000, '2026-11-01'), mov('b', 'cargo', 5000, '2026-11-02')],
    hoy: HOY,
  });
  const [m] = mensajesFiados(lista);
  assert.match(m.texto, /FIADOS SIN PAGAR \(2\)/);
  assert.match(m.texto, /\$50\.000/);
  assert.match(m.texto, /Ana &lt;Gómez&gt;/);
  assert.match(m.texto, /No ha abonado nada/);
  assert.equal(m.botones.length, 1);
  assert.match(m.botones[0].url, /^https:\/\/wa\.me\/573001234567\?text=/);
});

test('mensajesFiados: se parte en varios mensajes', () => {
  const ids = Array.from({ length: POR_MENSAJE + 2 }, (_, i) => `c${i}`);
  const lista = fiadosParaAvisar({ clientes: ids.map((id) => cli(id)), movimientos: ids.map((id) => mov(id, 'cargo', 1000, '2026-11-01')), hoy: HOY });
  assert.equal(mensajesFiados(lista).length, 2);
});

test('enlaceCobro lleva el saldo con puntos de miles', () => {
  assert.match(decodeURIComponent(enlaceCobro('3001234567', 'Ana María', 125000)), /\$125\.000/);
});
