import test from 'node:test';
import assert from 'node:assert/strict';
import { cambiosDeStock, fotoDeStock, textoStock, textoCierre, plata, avisosPrendidos, barrita } from './avisosTelegram.ts';

const p = (id: string, stock: number, minimo = 5, activo = true) => ({ id, nombre: `Prod ${id}`, stock_actual: stock, stock_minimo: minimo, activo });

test('stock: solo avisa cuando cruza la raya, una vez', () => {
  const antes = fotoDeStock([p('a', 6), p('b', 1), p('c', 3), p('d', 10), p('e', 6, 5, false)]);
  const c = cambiosDeStock(antes, [p('a', 5), p('b', 0), p('c', 2), p('d', 12), p('e', 2, 5, false), p('nuevo', 0)]);
  assert.deepEqual(c.pocos.map((x) => x.id), ['a']); // c ya estaba bajo: no repite
  assert.deepEqual(c.agotados.map((x) => x.id), ['b']);
  // De 6 directo a 0 es "agotado", no "pocos"
  const c2 = cambiosDeStock(fotoDeStock([p('a', 6)]), [p('a', 0)]);
  assert.deepEqual([c2.pocos.length, c2.agotados.length], [0, 1]);
});

test('texto de stock: título, detalle del producto y avisos apagados', () => {
  const c = {
    pocos: [{ ...p('a', 2), categoria: 'Perros', precio: 42500, proveedor: 'Purina' }],
    agotados: [p('b', 0)],
  };
  const todo = textoStock(c, avisosPrendidos(), '2026-12-14T20:27:00Z')!;
  assert.match(todo, /📦 <b>HAY QUE REPONER<\/b>\n<i>Lunes, 14 de diciembre · 3:27\sp\.\s?m\.<\/i>/);
  assert.match(todo, /🔴 <b>Se agotó<\/b>\n<blockquote>▸ <b>Prod b<\/b>\n   Quedan <b>0<\/b> · mínimo 5<\/blockquote>/);
  assert.match(todo, /▸ <b>Prod a<\/b>\n   ▰▰▱▱▱  quedan <b>2<\/b> · mínimo 5\n   Perros · \$42\.500 · 🚚 Purina/);
  // Un nombre con < o & no rompe el mensaje
  assert.match(textoStock({ pocos: [], agotados: [{ ...p('x', 0), nombre: 'Gato <3 & Co' }] }, avisosPrendidos())!, /Gato &lt;3 &amp; Co/);
  const soloPocos = textoStock(c, avisosPrendidos({ agotado: false }))!;
  assert.match(soloPocos, /QUEDAN POCAS UNIDADES/);
  assert.doesNotMatch(soloPocos, /agotó/);
  assert.equal(textoStock(c, avisosPrendidos({ agotado: false, stock_bajo: false })), null);
  assert.equal(textoStock({ pocos: [], agotados: [] }, avisosPrendidos()), null);
  assert.equal(barrita(0, 5), '▰▱▱▱▱');
  assert.equal(barrita(5, 5), '▰▰▰▰▰');
});

test('resumen de cierre con plata en puntos de miles', () => {
  assert.equal(plata(1234567), '$1.234.567');
  assert.equal(plata(-500), '-$500');
  const t = textoCierre({
    empleado: 'Milena',
    abierto_en: '2026-12-14T13:00:00.000Z',
    cerrado_en: '2026-12-14T23:30:00.000Z',
    ventas: 8,
    porMetodo: { efectivo: 150000, transferencia: 40000, datafono: 0, fiado: 10000 },
    deudasSaldadas: 20000,
    devoluciones: 0,
    base: 100000,
    esperado: 270000,
    contado: 265000,
    diferencia: -5000,
    transferenciasPorRevisar: { cuantas: 2, total: 40000 },
    masVendidos: [{ nombre: 'Dog Chow', cantidad: 4 }, { nombre: 'Arena', cantidad: 2 }],
  });
  assert.match(t, /💰 <b>VENDIERON \$200\.000<\/b>\n8 ventas · promedio \$25\.000/);
  assert.match(t, /📲 Transferencia: <b>\$40\.000<\/b> <i>\(20%\)<\/i>/);
  assert.doesNotMatch(t, /Datáfono/);
  assert.match(t, /🥇 Dog Chow <i>× 4<\/i>\n🥈 Arena <i>× 2<\/i>/);
  assert.match(t, /Faltó \$5\.000/);
  assert.match(t, /2 transferencias sin confirmar<\/b> · \$40\.000/);
  assert.match(t, /<i>Lunes, 14 de diciembre · 10 h 30 min abierta<\/i>\n👤 Milena  ·  🕗 8:00\sa\.\s?m\. → 6:30\sp\.\s?m\./);
  assert.doesNotMatch(t, /Deudas saldadas: <b>\$0/);
});
