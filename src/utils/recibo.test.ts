import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Venta } from '../types/index.ts';
import { htmlRecibo, descuentoAlTicket } from './recibo.ts';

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
  assert.match(html, /\$52\.000/);
  assert.match(html, /Vuelto<\/span><span>\$8\.000/);
  assert.match(html, /3 artículos/);
  assert.match(html, /no es una factura electrónica/);
});

test('el recibo no deja pasar HTML escrito en los nombres', () => {
  const html = htmlRecibo(venta, { negocio: 'NUNO' });
  assert.ok(html.includes('Galletas &lt;premium&gt;'));
  assert.ok(!html.includes('<premium>'));
  assert.ok(!html.includes('NIT'));
});

test('descuento al ticket = descuento total menos el de los productos', () => {
  assert.equal(descuentoAlTicket(venta), 2000);
});

test('una venta anulada lo dice en el recibo', () => {
  assert.match(htmlRecibo({ ...venta, estado: 'anulada' }, { negocio: 'NUNO' }), /VENTA ANULADA/);
});
