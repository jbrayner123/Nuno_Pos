import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Venta } from '../types/index.ts';
import { esDeRecibos, htmlRecibo, descuentoAlTicket, nombreParaSaludar, usuarioInstagram } from './recibo.ts';

const venta: Venta = {
  id: 'v1',
  numero: 'V-0007',
  fecha_hora: '2026-12-14T15:30:00.000Z',
  empleado_id: 'e1',
  turno_id: 't1',
  total: 52000,
  descuento: 6000,
  domicilio: 5000,
  estado: 'completada',
  items: [
    { id: 'i1', venta_id: 'v1', producto_id: 'p1', cantidad: 2, precio_unitario: 20000, subtotal: 36000, nombre_producto: 'Galletas <premium>', descuento: 4000 },
    { id: 'i2', venta_id: 'v1', producto_id: 'p2', cantidad: 1, precio_unitario: 13000, subtotal: 13000, nombre_producto: 'Collar' },
  ],
  pagos: [{ id: 'g1', venta_id: 'v1', metodo: 'efectivo', monto: 52000 }],
};

test('el recibo lleva los datos del negocio, los productos, el total y el vuelto', () => {
  const html = htmlRecibo(venta, { negocio: 'NUNO Pet Shop', nit: '123.456.789-0', recibido: 60000, anchoMm: 58 });
  assert.match(html, /NIT 123\.456\.789-0/);
  assert.match(html, /size: 58mm auto/);
  assert.match(html, /padding: 2mm 5mm/, 'la impresora de 58 mm solo pinta 48');
  assert.match(html, /\$52\.000/);
  assert.match(html, /Efectivo<\/span><span>\$60\.000/);
  assert.match(html, /Cambio<\/b><\/span><span><b>\$8\.000/);
  assert.match(html, /¡Hola!.*\n.*lo que llevas hoy/);
  assert.doesNotMatch(html, /factura electrónica/);
});

test('el recibo no deja pasar HTML escrito en los nombres', () => {
  const html = htmlRecibo(venta, { negocio: 'NUNO' });
  assert.ok(html.includes('Galletas &lt;premium&gt;'));
  assert.ok(!html.includes('<premium>'));
  assert.ok(!html.includes('NIT '));
});

test('descuento al ticket = descuento total menos el de los productos', () => {
  assert.equal(descuentoAlTicket(venta), 2000);
});

test('una venta anulada lo dice en el recibo', () => {
  assert.match(htmlRecibo({ ...venta, estado: 'anulada' }, { negocio: 'NUNO' }), /VENTA ANULADA/);
});

test('reconoce las impresoras de recibos por el nombre que les pone Windows', () => {
  for (const n of ['POS-58', 'POS58 Printer', 'POS-5890C', 'COL-POS', 'XP-58', 'XP-80C', 'EPSON TM-T20II Receipt', 'Impresora térmica']) assert.equal(esDeRecibos(n), true, n);
  for (const n of ['', 'HP LaserJet P1102', 'EPSON L3150 Series', 'Microsoft Print to PDF', 'Canon G3010', 'Fax']) assert.equal(esDeRecibos(n), false, n);
});

test('saluda por el nombre, nombra a la mascota y el QR abre el Instagram', () => {
  const html = htmlRecibo(venta, { negocio: 'NUNO Pet Shop', cliente: 'ANA MARÍA PÉREZ', mascota: 'Max', telefono: '320 701 2126', instagram: '@tienda.nuno' });
  assert.match(html, /¡Hola, Ana!/);
  assert.match(html, /se lleva <b>Max<\/b>/);
  assert.match(html, /Cliente: ANA MARÍA PÉREZ/);
  assert.match(html, /class="qr".*¡Síguenos para saber de más novedades!.*@tienda\.nuno.*WhatsApp 320 701 2126/);
  assert.ok(!htmlRecibo(venta, { negocio: 'NUNO', telefono: '1' }).includes('class="qr"'), 'sin Instagram no hay QR');
  assert.deepEqual(['Doña Carmen Ruiz', 'juan', 'McKay Díaz'].map(nombreParaSaludar), ['Doña Carmen', 'Juan', 'McKay']);
});

test('entiende el Instagram como lo escriban', () => {
  for (const t of ['@nuno.pet_1', 'nuno.pet_1', ' https://www.instagram.com/nuno.pet_1/?igsh=abc ', 'instagram.com/nuno.pet_1']) assert.equal(usuarioInstagram(t), 'nuno.pet_1', t);
  for (const t of ['', 'nuno pet shop', 'https://facebook.com/nuno', '<b>']) assert.equal(usuarioInstagram(t), '', t);
});
