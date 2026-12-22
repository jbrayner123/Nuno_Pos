process.env.TZ = 'America/Bogota';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cuentaDelCierre, diferenciaDelCierre } from './cierre.ts';
import { calcularCuadre } from './cuadre.ts';

const DIA = '2026-12-22';
const h = (n: number) => `${DIA}T${String(n + 5).padStart(2, '0')}:00:00.000Z`;
const turno = (x = {}) => ({ id: 't', empleado_id: 'e', abierto_en: h(8), monto_inicial: 160000, estado: 'abierto', ...x }) as any;
const venta = (id: string, metodo: string, monto: number, x = {}) =>
  ({ id, numero: id, fecha_hora: h(10), turno_id: 't', empleado_id: 'e', total: monto, estado: 'completada', items: [], pagos: [{ id: `p-${id}`, venta_id: id, metodo, monto }], ...x }) as any;
const vacio = { base: 160000, ventas: [], devoluciones: [], movimientosFiado: [], gastos: [], pagosProveedor: [], ahora: h(19) };
const cuadre = (t: any, e: any) =>
  calcularCuadre({ fecha: DIA, categorias: [], productos: [], totalBanos: 0, ventas: [], devoluciones: [], movimientosFiado: [], gastos: [], pagosProveedor: [], ...e, turnos: [t] });
const cerrado = (c: ReturnType<typeof cuentaDelCierre>, sacado: number, quedo: number, x = {}) =>
  turno({ estado: 'cerrado', cerrado_en: h(19), efectivo_esperado: 160000, efectivo_contado: quedo, efectivo_por_sacar: c.porSacar, efectivo_sacado: sacado, diferencia: diferenciaDelCierre(c, sacado, quedo), ...x });

test('si falta plata de las ventas, se nota (antes daba 0)', () => {
  const ventas = [venta('v', 'efectivo', 500000)];
  const c = cuentaDelCierre({ ...vacio, turno: turno(), ventas });
  assert.equal(c.porSacar, 500000);
  assert.equal(diferenciaDelCierre(c, 500000, 160000), 0);
  assert.equal(diferenciaDelCierre(c, 450000, 160000), -50000);
  assert.equal(cuadre(cerrado(c, 450000, 160000), { ventas }).diferencia, -50000);
  assert.equal(cuadre(cerrado(c, 500000, 160000), { ventas }).diferencia, 0);
});

test('fiado pagado en efectivo: se saca, pero no es venta del día', () => {
  const ventas = [venta('v', 'efectivo', 300000), venta('t', 'transferencia', 80000)];
  const movimientosFiado = [{ id: 'm', cliente_id: 'c', tipo: 'abono', monto: 50000, metodo: 'efectivo', creado_en: h(12) }] as any;
  const gastos = [{ id: 'g', fecha: DIA, detalle: 'Hielo', valor: 20000, empleado_id: 'e', creado_en: h(11) }];
  const e = { ventas, movimientosFiado, gastos };
  const c = cuentaDelCierre({ ...vacio, turno: turno(), ...e });
  assert.equal(c.porSacar, 330000); // el ejemplo que se le mostró a la tienda
  const r = cuadre(cerrado(c, 330000, 160000), e);
  assert.equal(r.corte, 380000);
  assert.equal(r.efectivo.valor, 280000);
  assert.equal(r.diferencia, 0);
});

test('baños en efectivo, proveedor de caja menor y abrir con menos de la base', () => {
  const e = {
    ventas: [venta('v', 'efectivo', 100000)],
    pagosProveedor: [
      { id: 'a', fecha: DIA, proveedor: 'X', caja: 'menor', metodo: 'efectivo', valor: 30000, empleado_id: 'e', creado_en: h(9) },
      { id: 'b', fecha: DIA, proveedor: 'Y', caja: 'mayor', metodo: 'efectivo', valor: 900000, empleado_id: 'e', creado_en: h(9) },
    ] as any,
  };
  const c = cuentaDelCierre({ ...vacio, turno: turno({ monto_inicial: 150000 }), ...e, banosEfectivo: 70000 });
  assert.equal(c.porSacar, 130000); // 150 + 100 + 70 − 30 − 160
  const r = cuadre(cerrado(c, 130000, 160000, { monto_inicial: 150000, banos_efectivo: 70000 }), { ...e, totalBanos: 70000, banosEfectivo: 70000 });
  assert.equal(r.diferencia, 0); // los baños no se suman dos veces
});

test('más gastos que ventas: no hay nada que sacar, falta para la base', () => {
  const gastos = [{ id: 'g', fecha: DIA, detalle: 'Arreglo', valor: 40000, empleado_id: 'e', creado_en: h(11) }];
  const c = cuentaDelCierre({ ...vacio, turno: turno(), gastos });
  assert.equal(c.porSacar, -40000);
  assert.equal(diferenciaDelCierre(c, 0, 120000), 0);
});

test('un gasto de otro día anotado hoy no sale del cajón de hoy', () => {
  const gastos = [{ id: 'g', fecha: '2026-12-15', detalle: 'Viejo', valor: 40000, empleado_id: 'e', creado_en: h(11) }];
  assert.equal(cuentaDelCierre({ ...vacio, turno: turno(), gastos }).gastos, 0);
});

test('un gasto que se anota después de cerrar arregla la diferencia en el cuadre', () => {
  const ventas = [venta('v', 'efectivo', 100000)];
  const c = cuentaDelCierre({ ...vacio, turno: turno(), ventas });
  const t = cerrado(c, 80000, 160000);
  assert.equal(cuadre(t, { ventas }).diferencia, -20000);
  assert.equal(cuadre(t, { ventas, gastos: [{ id: 'g', fecha: DIA, detalle: 'Hielo', valor: 20000, empleado_id: 'e', creado_en: h(20) }] }).diferencia, 0);
});

test('devolver y luego anular (ventas viejas): el día queda en 0, no en negativo', () => {
  const ventas = [venta('v', 'efectivo', 50000, { estado: 'anulada' })];
  const devoluciones = [{ id: 'd', venta_id: 'v', turno_id: 't', total: 20000, metodo_reembolso: 'efectivo', fecha_hora: h(11), items: [] }] as any;
  assert.equal(cuentaDelCierre({ ...vacio, turno: turno(), ventas, devoluciones }).porSacar, 0);
  assert.equal(cuadre(turno(), { ventas, devoluciones }).corte, 0);
});

test('los cierres de antes (sin decir cuánto se sacó) dan lo mismo que daban', () => {
  const ventas = [venta('v', 'efectivo', 500000)];
  const r = cuadre(turno({ estado: 'cerrado', cerrado_en: h(19), efectivo_esperado: 160000, efectivo_contado: 160000 }), { ventas });
  assert.equal(r.efectivoSacado, null);
  assert.equal(r.diferencia, 0);
});

test('dos cajas el mismo día: una cerrada como antes y otra con lo sacado', () => {
  const ventas = [venta('a', 'efectivo', 100000), venta('b', 'efectivo', 200000, { turno_id: 't2' })];
  const vieja = turno({ estado: 'cerrado', cerrado_en: h(12), efectivo_esperado: 160000, efectivo_contado: 160000 });
  const t2 = turno({ id: 't2', abierto_en: h(13) });
  const c = cuentaDelCierre({ ...vacio, turno: t2, ventas });
  const nueva = { ...cerrado(c, 190000, 160000), id: 't2', abierto_en: h(13) };
  const r = calcularCuadre({ fecha: DIA, categorias: [], productos: [], totalBanos: 0, ventas, devoluciones: [], movimientosFiado: [], gastos: [], pagosProveedor: [], turnos: [vieja, nueva] });
  assert.equal(r.diferencia, -10000);
});
