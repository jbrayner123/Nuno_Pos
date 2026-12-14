process.env.TZ = 'America/Bogota';
import test from 'node:test';
import assert from 'node:assert/strict';
import { aCitaVista, instanteDe, partesDe, horasSeguidas, textoCruce, idBanos, textoEdad, sumarMinutos } from './agendaBanos.ts';

test('fecha y hora de Colombia van y vuelven igual', () => {
  const iso = instanteDe('2026-12-14', '10:30');
  assert.equal(iso, '2026-12-14T15:30:00.000Z');
  assert.deepEqual(partesDe(iso), { fecha: '2026-12-14', hora: '10:30' });
  // De noche en Colombia ya es el día siguiente en UTC
  assert.deepEqual(partesDe('2026-12-15T01:00:00.000Z'), { fecha: '2026-12-14', hora: '20:00' });
});

test('una cita de Nuno-Baños se ve en la Agenda con su estado, precio y adicionales', () => {
  const v = aCitaVista({
    id: 'abc',
    scheduled_at: '2026-12-14T14:00:00.000Z',
    status: 'in_bath',
    price: '40000',
    bath_type: 'Baño y corte',
    pet_id: 'p1',
    pet_name: 'Luna',
    pet_breed: 'Poodle',
    client_id: 'c1',
    client_name: 'Ana',
    client_phone: null,
    duration_min: 90,
    extras: [{ name: 'Moño', amount: 5000 }, { name: '', amount: 9 }],
    observations: ' Muerde ',
  });
  assert.equal(v.id, 'banos-abc');
  assert.equal(idBanos(v), 'abc');
  assert.equal(v.origen, 'banos');
  assert.equal(v.fecha, '2026-12-14');
  assert.equal(v.hora, '09:00');
  assert.equal(v.estado, 'en_curso');
  assert.equal(v.duracion_min, 90);
  assert.equal(v.notas, 'Muerde');
  assert.equal(v.remoto?.mascota, 'Luna');
  assert.deepEqual(v.remoto?.extras, [{ nombre: 'Moño', valor: 5000 }]);
  assert.equal(v.remoto?.total, 45000);
});

test('sin duración se asume 1 hora y un estado raro queda pendiente', () => {
  const v = aCitaVista({ id: '1', scheduled_at: '2026-12-14T14:00:00.000Z', status: 'otro', price: null });
  assert.equal(v.duracion_min, 60);
  assert.equal(v.estado, 'programada');
  assert.equal(v.remoto?.total, 0);
});

test('varias mascotas quedan una detrás de la otra', () => {
  assert.deepEqual(horasSeguidas('10:00', [60, 90, 45]), ['10:00', '11:00', '12:30']);
  assert.equal(sumarMinutos('23:30', 60), '23:59');
});

test('textos para el equipo', () => {
  assert.equal(
    textoCruce({ mascota: 'Max', inicio: '2026-12-14T15:00:00.000Z', fin: '2026-12-14T16:00:00.000Z' }),
    'Se cruza con el baño de Max (10:00 a 11:00).'
  );
  assert.equal(textoEdad(8), '8 meses');
  assert.equal(textoEdad(30), '2 años');
  assert.equal(textoEdad(null), '');
});
