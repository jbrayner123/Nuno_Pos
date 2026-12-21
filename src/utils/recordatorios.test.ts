import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entenderRecordatorio, textoCuando } from './recordatorios.ts';

// Lunes 21 de diciembre de 2026, 10:00 a. m.
const ahora = new Date(2026, 11, 21, 10, 0);
const f = (d: number, h: number, m = 0, mes = 11, a = 2026) => new Date(a, mes, d, h, m).getTime();
const ver = (texto: string) => {
  const r = entenderRecordatorio(texto, ahora);
  assert.ok(r, `no entendió: ${texto}`);
  return { cuando: r.cuando.getTime(), que: r.que };
};

test('mañana a las 3 (sin decir tarde) es por la tarde', () => {
  assert.deepEqual(ver('Recuérdame mañana a las 3 llamar a Agroventa'), { cuando: f(22, 15), que: 'Llamar a Agroventa' });
});

test('hora con "de la mañana", "de la tarde" y "de la noche"', () => {
  assert.equal(ver('mañana a las 10 de la mañana pagar el arriendo').cuando, f(22, 10));
  assert.equal(ver('el viernes a las 4 de la tarde recoger el pedido').cuando, f(25, 16));
  assert.equal(ver('hoy a las 8 de la noche cerrar el portón').cuando, f(21, 20));
  assert.equal(ver('mañana a las 9 de la mañana abrir temprano').que, 'Abrir temprano');
});

test('horas con minutos, media y cuarto, y am/pm', () => {
  assert.equal(ver('hoy a las 3:30 llamar al veterinario').cuando, f(21, 15, 30));
  assert.equal(ver('mañana a las 2 y media fumigar').cuando, f(22, 14, 30));
  assert.equal(ver('mañana a las 11 y cuarto revisar la nevera').cuando, f(22, 11, 15));
  assert.equal(ver('hoy 5 pm pedir arena').cuando, f(21, 17));
  assert.equal(ver('mañana 7 a. m. abrir').cuando, f(22, 7));
});

test('números dichos en palabras (como los escribe el audio)', () => {
  assert.deepEqual(ver('recuérdame mañana a las tres de la tarde llamar a Karen'), { cuando: f(22, 15), que: 'Llamar a Karen' });
  assert.equal(ver('a la una revisar el correo').cuando, f(21, 13));
  assert.equal(ver('en dos horas sacar los perros').cuando, f(21, 12));
});

test('en un rato: minutos, horas, media hora, días', () => {
  assert.deepEqual(ver('en 20 minutos sacar la ropa de la secadora'), { cuando: f(21, 10, 20), que: 'Sacar la ropa de la secadora' });
  assert.equal(ver('en media hora llamar a Juan').cuando, f(21, 10, 30));
  assert.equal(ver('dentro de 3 días pagar la luz').cuando, f(24, 10));
});

test('días de la semana, pasado mañana y fechas', () => {
  assert.equal(ver('el viernes pagar a los proveedores').cuando, f(25, 9));
  assert.equal(ver('el lunes hacer inventario').cuando, f(28, 9)); // hoy es lunes: el próximo
  assert.equal(ver('pasado mañana a las 10 vacunar a Toby').cuando, f(23, 10));
  assert.equal(ver('el 24 de diciembre a las 6 de la tarde cerrar temprano').cuando, f(24, 18));
  assert.equal(ver('el 5 de enero renovar la cámara de comercio').cuando, f(5, 9, 0, 0, 2027));
  assert.equal(ver('el 30/12 a las 9 hacer el cierre del año').cuando, f(30, 9));
  assert.equal(ver('el 15 pagar el arriendo').cuando, f(15, 9, 0, 0, 2027));
});

test('solo la hora: hoy si todavía no pasa, si no mañana', () => {
  assert.equal(ver('a las 4 llamar a Agroventa').cuando, f(21, 16));
  assert.equal(ver('a las 8 de la mañana abrir').cuando, f(22, 8));
  assert.equal(ver('esta tarde comprar bolsas').cuando, f(21, 15));
  assert.equal(ver('al mediodía almorzar').cuando, f(21, 12));
});

test('lo que hay que recordar queda limpio', () => {
  assert.equal(ver('Oye, recuérdame que tengo que llamar a la señora Rosa mañana a las 3.').que, 'Llamar a la señora Rosa');
  assert.equal(ver('avísame mañana de pagar el internet').que, 'Pagar el internet');
  assert.equal(ver('Mañana a las 10, pedir concentrado, por favor').que, 'Pedir concentrado');
  // Así lo escribió el reconocedor de voz con un audio real
  assert.deepEqual(ver('Recuerda mi mañana las tres de la tarde llamar a Agroventa.'), { cuando: f(22, 15), que: 'Llamar a Agroventa' });
  assert.equal(ver('Avisa me en 2 minutos sacar la ropa').que, 'Sacar la ropa');
});

test('si no dice cuándo o no dice qué, no se inventa nada', () => {
  assert.equal(entenderRecordatorio('llamar a Agroventa', ahora), null);
  assert.equal(entenderRecordatorio('recuérdame mañana a las 3', ahora), null);
  assert.equal(entenderRecordatorio('', ahora), null);
  // Dos bultos no es una hora
  assert.equal(entenderRecordatorio('comprar dos bultos de arena', ahora), null);
});

test('texto de cuándo para la respuesta', () => {
  assert.equal(textoCuando(new Date(f(21, 15)), ahora).replace(/\s/g, ' '), 'hoy a las 3:00 p. m.');
  assert.equal(textoCuando(new Date(f(22, 13)), ahora).replace(/\s/g, ' '), 'mañana a la 1:00 p. m.');
  assert.match(textoCuando(new Date(f(25, 10)), ahora), /^viernes, 25 de diciembre a las 10:00/);
});

import { accionDelBot, pendientesEnOrden, mensajeAlSonar } from './recordatorios.ts';

test('el bot crea el recordatorio y responde con la fecha', () => {
  const a = accionDelBot('Recuérdame mañana a las 3 llamar a Agroventa', ahora, []);
  assert.equal(a.tipo, 'crear');
  if (a.tipo !== 'crear') return;
  assert.equal(a.texto, 'Llamar a Agroventa');
  assert.equal(a.cuando.getTime(), f(22, 15));
  assert.match(a.respuesta, /te aviso mañana a las 3:00/);
  // Por audio, también dice lo que escuchó
  const b = accionDelBot('recuérdame mañana a las 3 llamar a <Agroventa>', ahora, [], true);
  assert.match(b.tipo === 'crear' ? b.respuesta : '', /Escuché: <i>«recuérdame mañana a las 3 llamar a &lt;Agroventa&gt;»/);
});

test('el bot pide un ejemplo si no entiende', () => {
  const a = accionDelBot('llamar a Agroventa', ahora, [], true);
  assert.equal(a.tipo, 'responder');
  assert.match(a.tipo === 'responder' ? a.respuesta : '', /No entendí bien cuándo/);
});

test('lista y borrar usan el mismo número', () => {
  const lista = [
    { id: 'b', texto: 'Pagar luz', cuando: new Date(f(25, 9)).toISOString(), estado: 'pendiente' },
    { id: 'a', texto: 'Llamar a Karen', cuando: new Date(f(22, 15)).toISOString(), estado: 'pendiente' },
    { id: 'c', texto: 'Ya sonó', cuando: new Date(f(21, 9)).toISOString(), estado: 'avisado' },
  ];
  assert.deepEqual(pendientesEnOrden(lista).map((r) => r.id), ['a', 'b']);
  const l = accionDelBot('lista', ahora, lista);
  assert.match(l.tipo === 'responder' ? l.respuesta : '', /1\.<\/b> Llamar a Karen[\s\S]*2\.<\/b> Pagar luz/);
  assert.deepEqual(accionDelBot('borrar 2', ahora, lista), { tipo: 'borrar', id: 'b', respuesta: '🗑️ Listo, quité: <b>Pagar luz</b>' });
  assert.equal(accionDelBot('Borra el dos', ahora, lista).tipo, 'borrar');
  assert.equal(accionDelBot('borrar 5', ahora, lista).tipo, 'responder');
  assert.match((accionDelBot('lista', ahora, []) as { respuesta: string }).respuesta, /No tienes recordatorios/);
});

test('el código para conectarse, /start y mensajes vacíos no hacen nada; hola muestra la ayuda', () => {
  assert.equal(accionDelBot('482913', ahora, []).tipo, 'nada');
  assert.equal(accionDelBot('/start', ahora, []).tipo, 'nada');
  assert.equal(accionDelBot('  ', ahora, []).tipo, 'nada');
  assert.equal(accionDelBot('Hola', ahora, []).tipo, 'responder');
  assert.equal(accionDelBot('/ayuda', ahora, []).tipo, 'responder');
});

test('al sonar tarde (computador apagado) lo dice', () => {
  assert.equal(mensajeAlSonar('Pagar luz', new Date(f(21, 9, 55)), ahora), '⏰ <b>Recordatorio</b>\n\nPagar luz');
  assert.match(mensajeAlSonar('Pagar luz', new Date(f(21, 8)), ahora), /Era para hoy a las 8:00/);
});
