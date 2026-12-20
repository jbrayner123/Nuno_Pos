process.env.TZ = 'America/Bogota';
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularCuadre, banosTerminados, fechaLocal, rangoDelDia, type EntradaCuadre } from './cuadre.ts';
import { totalConteo, limpiarConteo } from './billetes.ts';

const DIA = '2026-12-14';
// 10:00 a. m. en Colombia = 15:00 UTC
const hora = (h: number) => `2026-12-14T${String(h + 5).padStart(2, '0')}:00:00.000Z`;

const venta = (id: string, total: number, pagos: [string, number][], items: [string, number, number][] = [], h = 10) => ({
  id,
  numero: id,
  fecha_hora: hora(h),
  empleado_id: 'e',
  turno_id: 't-1',
  total,
  estado: 'completada' as const,
  items: items.map(([producto_id, cantidad, subtotal], i) => ({
    id: `${id}-i${i}`,
    venta_id: id,
    producto_id,
    cantidad,
    precio_unitario: subtotal / cantidad,
    subtotal,
    nombre_producto: producto_id,
  })),
  pagos: pagos.map(([metodo, monto], i) => ({ id: `${id}-p${i}`, venta_id: id, metodo: metodo as any, monto })),
});

const base = (): EntradaCuadre => ({
  fecha: DIA,
  ventas: [
    venta('v1', 50000, [['efectivo', 50000]], [['prod-comida', 2, 50000]]),
    venta('v2', 30000, [['transferencia', 30000]], [['prod-snack', 3, 30000]]),
    venta('v3', 20000, [['datafono', 20000]], [['comun-1', 1, 20000]]),
    venta('v4', 15000, [['fiado', 15000]], [['prod-snack', 1, 15000]]),
    venta('v5', 40000, [['efectivo', 10000], ['datafono', 30000]], [['prod-comida', 1, 40000]]),
    // Otro día y una anulada: no cuentan
    { ...venta('v6', 99000, [['efectivo', 99000]]), fecha_hora: '2026-12-13T20:00:00.000Z' },
    { ...venta('v7', 88000, [['efectivo', 88000]]), estado: 'anulada' as const },
  ],
  devoluciones: [],
  turnos: [
    {
      id: 't-1',
      empleado_id: 'e',
      abierto_en: hora(8),
      cerrado_en: hora(19),
      monto_inicial: 160000,
      efectivo_contado: 160000 + 60000 + 70000 - 25000, // base + ventas ef + baños ef - gastos ef
      estado: 'cerrado' as const,
    },
  ],
  movimientosFiado: [],
  productos: [
    { id: 'prod-comida', categoria_id: 'cat-ali' } as any,
    { id: 'prod-snack', categoria_id: 'cat-snack' } as any,
  ],
  categorias: [
    { id: 'cat-ali', nombre: 'Alimentos', color_etiqueta: '', activa: true },
    { id: 'cat-snack', nombre: 'Snacks', color_etiqueta: '', activa: true },
  ],
  gastos: [{ id: 'g1', fecha: DIA, detalle: 'Hielo', valor: 5000, empleado_id: 'e', creado_en: hora(11) }],
  pagosProveedor: [
    { id: 'p1', fecha: DIA, proveedor: 'Italcol', caja: 'menor', metodo: 'efectivo', valor: 20000, empleado_id: 'e', creado_en: hora(12) },
    { id: 'p2', fecha: DIA, proveedor: 'Solla', caja: 'mayor', metodo: 'efectivo', valor: 500000, empleado_id: 'e', creado_en: hora(12) },
    { id: 'p3', fecha: DIA, proveedor: 'Agrocampo', caja: 'menor', metodo: 'credito', valor: 90000, empleado_id: 'e', creado_en: hora(12) },
  ],
  totalBanos: 70000,
});

test('el cuadre de un día normal da diferencia 0 (como el Excel)', () => {
  const r = calcularCuadre(base());
  assert.equal(r.numeroVentas, 5);
  assert.equal(r.corte, 155000);
  assert.equal(r.totalGastos, 25000); // 5.000 de gasto + 20.000 proveedor caja menor en efectivo
  assert.equal(r.proveedoresOtros, 590000); // caja mayor y crédito solo se anotan
  assert.equal(r.restante, 155000 + 70000 - 25000);
  assert.equal(r.base, 160000);
  assert.equal(r.efectivo.valor, 60000 + 70000 - 25000);
  assert.equal(r.transferencias.valor, 30000);
  assert.equal(r.datafono.valor, 50000);
  assert.equal(r.datafono.operaciones, 2);
  assert.equal(r.deben.valor, 15000);
  assert.equal(r.total, r.restante);
  assert.equal(r.diferencia, 0);
});

test('ventas por departamento salen de las categorías; producto común aparte', () => {
  const r = calcularCuadre(base());
  const d = Object.fromEntries(r.departamentos.map((x) => [x.nombre, x.valor]));
  assert.deepEqual(d, { Alimentos: 90000, Snacks: 45000, 'Producto común': 20000 });
  assert.equal(r.departamentos[0].nombre, 'Alimentos');
});

test('si falta plata en el cajón la diferencia sale negativa', () => {
  const e = base();
  e.turnos = [{ ...e.turnos[0], efectivo_contado: (e.turnos[0].efectivo_contado as number) - 3000 }];
  assert.equal(calcularCuadre(e).diferencia, -3000);
});

test('con la caja abierta no hay diferencia todavía', () => {
  const e = base();
  e.turnos = [{ ...e.turnos[0], estado: 'abierto', efectivo_contado: undefined, cerrado_en: undefined }];
  const r = calcularCuadre(e);
  assert.equal(r.cajaAbierta, true);
  assert.equal(r.efectivoContado, null);
  assert.equal(r.diferencia, null);
  assert.equal(r.efectivo.valor, 60000); // muestra lo del sistema mientras tanto
});

test('un abono en efectivo de una deuda vieja no es venta de hoy y no descuadra', () => {
  const e = base();
  e.movimientosFiado = [
    { id: 'm1', cliente_id: 'c', tipo: 'abono', monto: 12000, nota: '', empleado_id: 'e', creado_en: hora(15), metodo: 'efectivo' },
    { id: 'm2', cliente_id: 'c', tipo: 'abono', monto: 8000, nota: '', empleado_id: 'e', creado_en: hora(16), metodo: 'transferencia' },
  ];
  e.turnos = [{ ...e.turnos[0], efectivo_contado: (e.turnos[0].efectivo_contado as number) + 12000 }];
  const r = calcularCuadre(e);
  assert.equal(r.abonos.valor, 20000);
  assert.equal(r.abonos.efectivo, 12000);
  assert.equal(r.corte, 155000);
  assert.equal(r.diferencia, 0);
});

test('abonos antiguos sin método se toman como efectivo', () => {
  const e = base();
  e.movimientosFiado = [{ id: 'm1', cliente_id: 'c', tipo: 'abono', monto: 5000, nota: '', empleado_id: 'e', creado_en: hora(15) }];
  assert.equal(calcularCuadre(e).abonos.efectivo, 5000);
});

test('las devoluciones en efectivo bajan el corte y el efectivo esperado', () => {
  const e = base();
  e.devoluciones = [
    { id: 'd1', venta_id: 'v1', turno_id: 't-1', empleado_id: 'e', motivo: 'otro', total: 10000, metodo_reembolso: 'efectivo', fecha_hora: hora(17), items: [] },
  ];
  e.turnos = [{ ...e.turnos[0], efectivo_contado: (e.turnos[0].efectivo_contado as number) - 10000 }];
  const r = calcularCuadre(e);
  assert.equal(r.corte, 145000);
  assert.equal(r.diferencia, 0);
});

test('transferencias y datáfono se pueden corregir a mano (baños pagados así)', () => {
  const e = base();
  // 20.000 de los baños llegaron por transferencia: no están en el cajón
  e.turnos = [{ ...e.turnos[0], efectivo_contado: (e.turnos[0].efectivo_contado as number) - 20000 }];
  assert.equal(calcularCuadre(e).diferencia, -20000);
  const r = calcularCuadre({ ...e, transferenciasManual: 50000 });
  assert.equal(r.transferencias.sistema, 30000);
  assert.equal(r.transferencias.valor, 50000);
  assert.equal(r.diferencia, 0);
});

test('baños: solo los terminados, precio + adicionales', () => {
  const lista = banosTerminados([
    { id: '1', scheduled_at: hora(9), status: 'done', price: 40000, extras: [{ name: 'Uñas', amount: 8000 }], pet_name: 'Toby' },
    { id: '2', scheduled_at: hora(10), status: 'done', price: '35000', extras: null, pet_name: 'Luna' },
    { id: '3', scheduled_at: hora(11), status: 'pending', price: 50000 },
    { id: '4', scheduled_at: hora(12), status: 'cancelled', price: 50000 },
    { id: '5', scheduled_at: hora(13), status: 'in_bath', price: 50000 },
  ]);
  assert.deepEqual(lista.map((b) => b.total), [48000, 35000]);
  // El Dashboard usa solo el precio del baño, sin adicionales
  assert.deepEqual(lista.map((b) => b.base), [40000, 35000]);
  assert.equal(lista[0].hora, '09:00');
});

test('fechas: el día es el de Colombia, no el de UTC', () => {
  assert.equal(fechaLocal('2026-12-15T03:00:00.000Z'), '2026-12-14'); // 10 p. m. del 14
  const r = rangoDelDia('2026-12-14');
  assert.equal(r.desde, '2026-12-14T05:00:00.000Z');
  assert.equal(r.hasta, '2026-12-15T05:00:00.000Z');
});

test('conteo de billetes y monedas', () => {
  assert.equal(totalConteo({ '100000': 1, '50000': 1, '5000': 1, '1000': 4, '500': 2 }), 160000);
  assert.equal(totalConteo({ '7': 3, '1000': -2 }), 0);
  assert.deepEqual(limpiarConteo({ '100000': 1, '50': 0, '7': 2 }), { '100000': 1 });
});

test('historial: solo días con movimiento; baños en vivo o del cuadre guardado', async () => {
  const { construirHistorial, diasEntre, sumarDias, totalesBanosPorDia, categoriasDelPeriodo } = await import('./historial.ts');
  assert.deepEqual(diasEntre('2026-11-29', '2026-12-02'), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  const e = base();
  const datos = { ...e, cuadres: [{ id: '2026-12-12', fecha: '2026-12-12', total_banos: 30000, banos_origen: 'manual' as const, empleado_id: 'e', creado_en: '' }] };
  const h = construirHistorial('2026-12-10', '2026-12-14', datos, { '2026-12-14': 70000 });
  assert.deepEqual(h.map((r) => r.fecha), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.equal(h[0].totalBanos, 30000); // escrito a mano ese día
  assert.equal(h[2].diferencia, 0);
  assert.equal(categoriasDelPeriodo(h)[0].nombre, 'Alimentos');
  assert.deepEqual(totalesBanosPorDia([{ fechaHora: hora(9), total: 5 }, { fechaHora: '2026-12-15T03:00:00.000Z', total: 7 }]), { '2026-12-14': 12 });
});

test('día real (4 de diciembre, Excel): cierre con base fija da diferencia 0', () => {
  // Excel: corte 1.123.400, baños 240.000, gasto Karen 90.000; efectivo 34.700,
  // transferencias 782.600 (incluye los baños), datáfono 160.700, deben 295.400
  const turno = {
    id: 't-1',
    empleado_id: 'e',
    abierto_en: hora(8),
    cerrado_en: hora(19),
    monto_inicial: 141500, // apertura contada en el Excel
    efectivo_esperado: 160000, // al cerrar siempre queda la base fija
    efectivo_contado: 160000,
    diferencia: 0,
    estado: 'cerrado' as const,
  };
  const e: EntradaCuadre = {
    ...base(),
    ventas: [
      venta('a', 124700, [['efectivo', 124700]]),
      venta('b', 542600, [['transferencia', 542600]]),
      venta('c', 160700, [['datafono', 160700]]),
      venta('d', 295400, [['fiado', 295400]]),
    ],
    turnos: [turno],
    gastos: [{ id: 'g', fecha: DIA, detalle: 'Karen', valor: 90000, empleado_id: 'e', creado_en: hora(11) }],
    pagosProveedor: [
      { id: 'p1', fecha: DIA, proveedor: 'Agroventa', caja: 'mayor', metodo: 'credito', valor: 143967, empleado_id: 'e', creado_en: hora(12) },
      { id: 'p2', fecha: DIA, proveedor: 'cadaya', caja: 'mayor', metodo: 'credito', valor: 352740, empleado_id: 'e', creado_en: hora(12) },
      { id: 'p3', fecha: DIA, proveedor: 'cadaya', caja: 'mayor', metodo: 'credito', valor: 376624, empleado_id: 'e', creado_en: hora(12) },
    ],
    totalBanos: 240000,
    transferenciasManual: 782600,
  };
  const r = calcularCuadre(e);
  assert.equal(r.corte, 1123400);
  assert.equal(r.totalGastos, 90000);
  assert.equal(r.proveedoresOtros, 873331);
  assert.equal(r.restante, 1273400);
  assert.equal(r.efectivo.valor, 34700);
  assert.equal(r.efectivo.baseFija, true);
  assert.equal(r.total, 1273400);
  assert.equal(r.diferencia, 0);
  // Si al contar la base faltaron 2.000, el cuadre lo muestra
  const r2 = calcularCuadre({ ...e, turnos: [{ ...turno, efectivo_contado: 158000, diferencia: -2000 }] });
  assert.equal(r2.diferencia, -2000);
});

test('baños pagados en efectivo: con base fija se suman al efectivo; con el conteo de antes ya venían', () => {
  // Mismo 4 de diciembre, pero de los 240.000 de baños 100.000 fueron en efectivo y 140.000 por transferencia
  const turno = {
    id: 't-1', empleado_id: 'e', abierto_en: hora(8), cerrado_en: hora(19), monto_inicial: 141500,
    efectivo_esperado: 160000, efectivo_contado: 160000, diferencia: 0, estado: 'cerrado' as const,
  };
  const e: EntradaCuadre = {
    ...base(),
    ventas: [
      venta('a', 124700, [['efectivo', 124700]]),
      venta('b', 542600, [['transferencia', 542600]]),
      venta('c', 160700, [['datafono', 160700]]),
      venta('d', 295400, [['fiado', 295400]]),
    ],
    turnos: [turno],
    gastos: [{ id: 'g', fecha: DIA, detalle: 'Karen', valor: 90000, empleado_id: 'e', creado_en: hora(11) }],
    pagosProveedor: [],
    totalBanos: 240000,
    transferenciasManual: 542600 + 140000,
    banosEfectivo: 100000,
  };
  const r = calcularCuadre(e);
  assert.equal(r.efectivo.valor, 124700 + 100000 - 90000);
  assert.equal(r.banosEfectivo, 100000);
  assert.equal(r.diferencia, 0);
  // No se puede sumar más efectivo de baños que el total de baños
  assert.equal(calcularCuadre({ ...e, banosEfectivo: 999999 }).banosEfectivo, 240000);
  // Caja todavía abierta: se ve lo del sistema más los baños en efectivo
  const abierta = calcularCuadre({ ...e, turnos: [{ ...turno, estado: 'abierto', cerrado_en: undefined, efectivo_contado: undefined }] });
  assert.equal(abierta.efectivo.valor, 124700 + 100000);
  // Cierre de antes (se contaba todo el cajón): el conteo ya trae los baños, no se suman otra vez
  const viejo = calcularCuadre({
    ...e,
    turnos: [{ ...turno, efectivo_esperado: undefined, diferencia: undefined, efectivo_contado: 141500 + 124700 + 100000 - 90000 }],
  });
  assert.equal(viejo.banosEfectivo, 0);
  assert.equal(viejo.efectivo.valor, 124700 + 100000 - 90000);
  assert.equal(viejo.diferencia, 0);
});
