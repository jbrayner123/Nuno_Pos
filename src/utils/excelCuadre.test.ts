process.env.TZ = 'America/Bogota';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { calcularCuadre, type EntradaCuadre } from './cuadre.ts';
import { construirLibro, agruparCategorias } from './excelCuadre.ts';

const require = createRequire(import.meta.url);
const { crearXlsx } = require('../../electron/excel/xlsx.cjs');
const AdmZip = require('adm-zip');

const diaDe = (fecha: string, ventas: number, banos: number): EntradaCuadre => ({
  fecha,
  ventas: [
    {
      id: `v-${fecha}`, numero: '1', fecha_hora: `${fecha}T17:00:00.000Z`, empleado_id: 'e', turno_id: `t-${fecha}`,
      total: ventas, estado: 'completada',
      items: [{ id: 'i', venta_id: `v-${fecha}`, producto_id: 'p1', cantidad: 1, precio_unitario: ventas, subtotal: ventas, nombre_producto: 'Comida' }],
      pagos: [{ id: 'pg', venta_id: `v-${fecha}`, metodo: 'efectivo', monto: ventas }],
    },
  ],
  devoluciones: [],
  turnos: [{ id: `t-${fecha}`, empleado_id: 'e', abierto_en: `${fecha}T13:00:00.000Z`, monto_inicial: 160000, efectivo_contado: 160000 + ventas + banos - 5000, estado: 'cerrado' }],
  movimientosFiado: [],
  productos: [{ id: 'p1', categoria_id: 'c1' } as any],
  categorias: [{ id: 'c1', nombre: 'Alimentos', color_etiqueta: '', activa: true }],
  gastos: [{ id: 'g', fecha, detalle: 'Hielo & bolsas <grandes>', valor: 5000, empleado_id: 'e', creado_en: '' }],
  pagosProveedor: [],
  totalBanos: banos,
});

export const libroDeEjemplo = () => {
  const historial = ['2026-12-12', '2026-12-13', '2026-12-14'].map((d, i) => calcularCuadre(diaDe(d, 100000 + i * 20000, 50000)));
  const dia = historial[2];
  return construirLibro({
    negocio: 'NUNO Pet Shop',
    dia,
    detalle: {
      gastos: [{ detalle: 'Hielo & bolsas <grandes>', valor: 5000 }],
      proveedores: [
        { proveedor: 'Italcol', caja: 'menor', metodo: 'credito', valor: 90000 },
        { proveedor: 'Solla', caja: 'mayor', metodo: 'efectivo', valor: 300000 },
      ],
      abonos: [{ cliente: 'Ana', metodo: 'transferencia', valor: 20000 }],
      banos: [{ mascota: 'Toby', tipo: 'Baño completo', hora: '09:00', total: 50000 }],
      conteoApertura: { '100000': 1, '50000': 1, '5000': 2 },
      banosOrigen: 'nuno-banos',
    },
    periodoTexto: 'diciembre 2026',
    historial,
    categoriasPeriodo: [{ nombre: 'Alimentos', valor: 360000, unidades: 3 }],
    movimientosPeriodo: [{ fecha: '2026-12-14', tipo: 'Gasto', detalle: 'Hielo', caja: 'Menor', metodo: 'efectivo', valor: 5000 }],
  });
};

test('el libro tiene las 5 hojas y la diferencia del día es 0', () => {
  const libro = libroDeEjemplo();
  assert.deepEqual(libro.hojas.map((h) => h.nombre), ['Cuadre del día', 'Dashboard', 'Historial', 'Por categoría', 'Gastos y proveedores']);
  assert.equal(libro.hojas[1].graficas?.length, 5);
  const dif = libro.hojas[0].filas.find((f) => f[0]?.v === 'Diferencia');
  assert.equal(dif?.[1]?.v, 0);
});

test('el .xlsx se arma con hojas, fórmulas, gráficas y texto escapado', () => {
  const zip = new AdmZip(crearXlsx(libroDeEjemplo()));
  const nombres = zip.getEntries().map((e: any) => e.entryName);
  for (const n of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/charts/chart5.xml', 'xl/drawings/drawing1.xml']) {
    assert.ok(nombres.includes(n), `falta ${n}`);
  }
  const hoja1 = zip.readAsText('xl/worksheets/sheet1.xml');
  assert.ok(hoja1.includes('Hielo &amp; bolsas &lt;grandes&gt;'));
  assert.ok(hoja1.includes('<f>SUM('));
});

test('más de 8 categorías se juntan en "Otras"', () => {
  const lista = Array.from({ length: 10 }, (_, i) => ({ nombre: `C${i}`, valor: 100 - i, unidades: 1 }));
  const r = agruparCategorias(lista);
  assert.equal(r.length, 8);
  assert.equal(r[7].nombre, 'Otras');
  assert.equal(r[7].valor, 93 + 92 + 91);
});
