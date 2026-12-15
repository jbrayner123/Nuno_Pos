import test from 'node:test';
import assert from 'node:assert/strict';
import { tarjetaStock, tarjetaCierre, leyendaStock, leyendaCierre, MAX_PRODUCTOS_TARJETA } from './tarjetasTelegram.ts';

const prod = (nombre: string, stock: number, extra = {}) => ({ nombre, stock, minimo: 5, precio: 42500, ...extra });

test('tarjeta de inventario: fotos, nombres escapados y URLs peligrosas fuera', () => {
  const html = tarjetaStock(
    {
      agotados: [prod('Arena <b>Michu</b>', 0, { imagen: 'nuno-img://productos/a.jpg' })],
      pocos: [prod('Dog Chow', 2, { imagen: 'javascript:alert(1)', color: 'red;x:1' })],
    },
    '2026-12-14T20:27:00Z'
  )!;
  assert.match(html, /Arena &lt;b&gt;Michu&lt;\/b&gt;/);
  assert.match(html, /<img src="nuno-img:\/\/productos\/a\.jpg"/);
  assert.doesNotMatch(html, /javascript:/);
  assert.doesNotMatch(html, /red;x:1/);
  assert.match(html, /Hay que reponer/);
  assert.match(html, /QUEDAN 2/);
  assert.match(html, /\$42\.500/);
  assert.equal(tarjetaStock({ agotados: [], pocos: [] }, '2026-12-14T20:27:00Z'), null);
});

test('tarjeta de inventario: muestra máximo 6 y dice cuántos faltan', () => {
  const muchos = Array.from({ length: 9 }, (_, i) => prod(`P${i}`, 1));
  const html = tarjetaStock({ agotados: [], pocos: muchos }, '2026-12-14T20:27:00Z')!;
  assert.equal((html.match(/class="prod"/g) || []).length, MAX_PRODUCTOS_TARJETA);
  assert.match(html, /y 3 productos más/);
});

test('tarjeta de cierre y leyendas cortas', () => {
  const d = {
    empleado: 'Milena', abierto_en: '2026-12-14T13:00:00Z', cerrado_en: '2026-12-14T23:30:00Z', ventas: 3,
    porMetodo: { efectivo: 50000, transferencia: 0, datafono: 20000, fiado: 0 },
    deudasSaldadas: 0, devoluciones: 0, base: 100000, esperado: 150000, contado: 150000, diferencia: 0,
  };
  const html = tarjetaCierre(d);
  assert.match(html, /\$70\.000/);
  assert.match(html, /Cuadró exacto/);
  assert.doesNotMatch(html, /Transferencia</);
  assert.doesNotMatch(html, /Deudas saldadas/);
  assert.equal(leyendaCierre(d), '🧾 <b>Cierre de caja</b> · Milena\n💰 Vendieron <b>$70.000</b> · ✅ Cuadró exacto');
  assert.equal(
    leyendaStock({ agotados: [{ nombre: 'A&B' }], pocos: [{ nombre: 'C', stock_actual: 2 }] }),
    '🔴 <b>Se agotó:</b> A&amp;B\n🟡 <b>Quedan pocos:</b> C (2)'
  );
});
