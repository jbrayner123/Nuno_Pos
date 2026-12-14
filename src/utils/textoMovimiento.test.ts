import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoMovimiento } from './textoMovimiento.ts';

test('los textos del historial se leen claro', () => {
  assert.equal(textoMovimiento('Apertura de turno turno-103 con base de $160.000'), 'Abrió la caja con $160.000');
  assert.equal(
    textoMovimiento('Cierre de turno turno-103. Base: $160.000 | Esperado: $250.000 | Contado: $245.000 | Diferencia: $-5.000'),
    'Cerró la caja: había que tener $250.000, contó $245.000 (faltaron $5.000). Base $160.000'
  );
  assert.equal(textoMovimiento('Creación de producto nuevo: Collar (Stock inicial: 1)'), 'Producto nuevo: Collar (1 unidad)');
  assert.equal(textoMovimiento('Edición de producto: Collar (Venta: 12000, Compra/Costo: 8000)'), 'Cambió el producto Collar: se vende a $12.000, costó $8.000');
  assert.equal(textoMovimiento('Ajuste de stock (-2) en Collar. Motivo: merma'), 'Sacó 2 unidades de Collar (merma)');
  assert.equal(textoMovimiento('Venta V-0001 a Ana por $10.000'), 'Venta V-0001 a Ana por $10.000');
});
