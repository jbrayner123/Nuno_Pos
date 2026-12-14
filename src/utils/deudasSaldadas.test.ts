import test from 'node:test';
import assert from 'node:assert/strict';
import { deudasSaldadasDelTurno } from './deudasSaldadas.ts';
import type { MovimientoFiado } from '../types/index.ts';

const mov = (id: string, hora: string, monto: number, extra: Partial<MovimientoFiado> = {}): MovimientoFiado => ({
  id, cliente_id: 'c', tipo: 'abono', monto, nota: '', empleado_id: 'e', creado_en: `2026-12-14T${hora}:00.000Z`, ...extra,
});

test('deudas saldadas: solo los pagos hechos con la caja abierta, separados por forma de pago', () => {
  const r = deudasSaldadasDelTurno(
    [
      mov('a', '14:00', 20000, { metodo: 'efectivo' }),
      mov('b', '15:00', 10000, { metodo: 'transferencia' }),
      mov('c', '15:30', 5000), // antiguo sin método: efectivo
      mov('d', '16:00', 7000, { metodo: 'datafono' }),
      mov('e', '11:00', 9000, { metodo: 'efectivo' }), // antes de abrir
      mov('f', '15:00', 4000, { tipo: 'cargo' }), // un fiado nuevo no es pago
      mov('g', '15:00', 3000, { devolucion_id: 'dv' }), // devolución que baja la deuda: no es plata que entra
    ],
    { abierto_en: '2026-12-14T13:00:00.000Z' },
  );
  assert.deepEqual(r.lista.map((m) => m.id), ['a', 'b', 'c', 'd']);
  assert.equal(r.total, 42000);
  assert.equal(r.efectivo, 25000);
  assert.equal(r.transferencia, 10000);
  assert.equal(r.datafono, 7000);
});

test('deudas saldadas: lo que se pagó después de cerrar no entra a esa caja', () => {
  const r = deudasSaldadasDelTurno([mov('a', '14:00', 20000), mov('b', '23:00', 8000)], {
    abierto_en: '2026-12-14T13:00:00.000Z',
    cerrado_en: '2026-12-14T22:00:00.000Z',
  });
  assert.equal(r.total, 20000);
});
