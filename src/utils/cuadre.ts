// Cálculo del cuadre del día, igual que el Excel "cuadres" de la tienda:
//   Restante  = corte de caja + baños - gastos
//   Total     = efectivo del día + transferencias + datáfono + lo que quedó debiendo (fiado)
//   Diferencia = Total - Restante   (debe dar 0)
// Reglas acordadas con la tienda:
//   - La base de la caja (160.000) no es venta: se resta del efectivo contado.
//   - Lo fiado hoy cuenta como venta de hoy ("Deben").
//   - Los abonos de deudas viejas NO son venta de hoy: si fueron en efectivo, esa plata
//     está en el cajón, así que se resta del efectivo contado y se muestra aparte.
//   - Los pagos a proveedores de caja menor en efectivo salen del cajón (son gastos).
//     Los de caja mayor, o a crédito o por transferencia, solo se anotan.
//   - Los baños (Nuno-Baños) suman como un solo total, sin importar cómo se pagaron.
import type {
  Categoria,
  Devolucion,
  Gasto,
  MovimientoFiado,
  PagoProveedor,
  Producto,
  TurnoCaja,
  Venta,
} from '../types';

const dos = (n: number) => String(n).padStart(2, '0');

// Día (YYYY-MM-DD) en la hora del computador de la tienda
export const fechaLocal = (iso: string | Date): string => {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};

export const hoyLocal = () => fechaLocal(new Date());

// Inicio y fin del día local en ISO (para pedir los baños de ese día)
export const rangoDelDia = (fecha: string): { desde: string; hasta: string } => {
  const [a, m, d] = fecha.split('-').map(Number);
  const desde = new Date(a, m - 1, d, 0, 0, 0, 0);
  const hasta = new Date(a, m - 1, d + 1, 0, 0, 0, 0);
  return { desde: desde.toISOString(), hasta: hasta.toISOString() };
};

export const CATEGORIA_COMUN = 'Producto común';
export const SIN_CATEGORIA = 'Sin categoría';

export interface EntradaCuadre {
  fecha: string;
  ventas: Venta[];
  devoluciones: Devolucion[];
  turnos: TurnoCaja[];
  movimientosFiado: MovimientoFiado[];
  productos: Producto[];
  categorias: Categoria[];
  gastos: Gasto[];
  pagosProveedor: PagoProveedor[];
  totalBanos: number;
  // Correcciones a mano (por ejemplo, transferencias que llegaron por baños)
  transferenciasManual?: number;
  // Cuánto de los baños se pagó en efectivo: con la base fija la caja no ve esa plata
  banosEfectivo?: number;
  datafonoManual?: number;
}

export interface MetodoResumen {
  valor: number;
  operaciones: number;
}

export interface ResultadoCuadre {
  fecha: string;
  numeroVentas: number;
  corte: number; // ventas del día - devoluciones del día
  totalBanos: number;
  gastosDelDia: number;
  proveedoresCajaMenorEfectivo: number;
  proveedoresOtros: number; // caja mayor, crédito o transferencia: solo informativo
  totalGastos: number; // gastos + proveedores de caja menor en efectivo
  restante: number; // corte + baños - gastos

  base: number;
  efectivoContado: number | null; // null mientras la caja siga abierta (lo que se sacó + lo que quedó)
  efectivoSacado: number | null; // null si en algún cierre no se dijo cuánto se sacó
  banosDelCierre: number; // baños en efectivo que se dijeron al cerrar
  cajaAbierta: boolean;
  hayTurnos: boolean;
  abonos: { valor: number; efectivo: number; otros: number; operaciones: number };

  efectivo: MetodoResumen & { calculado: boolean; baseFija: boolean }; // contado - base - abonos en efectivo (o, con base fija: ventas ef − gastos ± lo que sobró/faltó)
  efectivoVentas: number; // lo que el sistema registró en efectivo (referencia)
  banosEfectivo: number; // baños pagados en efectivo que se sumaron al efectivo
  transferencias: MetodoResumen & { sistema: number };
  datafono: MetodoResumen & { sistema: number };
  deben: MetodoResumen;
  total: number;
  diferencia: number | null; // null si aún no se ha contado el efectivo

  departamentos: { nombre: string; valor: number; unidades: number }[];
  domicilios: number;
}

const suma = (xs: number[]) => xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

export const calcularCuadre = (e: EntradaCuadre): ResultadoCuadre => {
  const delDia = (iso: string) => fechaLocal(iso) === e.fecha;

  const ventas = e.ventas.filter((v) => v.estado === 'completada' && delDia(v.fecha_hora));
  // Lo devuelto de una venta que después se anuló no cuenta: la venta entera ya salió del día
  const anuladas = new Set(e.ventas.filter((v) => v.estado === 'anulada').map((v) => v.id));
  const devoluciones = e.devoluciones.filter((d) => delDia(d.fecha_hora) && !anuladas.has(d.venta_id));

  const pagosDe = (metodo: string) => {
    const pagos = ventas.flatMap((v) => v.pagos.filter((p) => p.metodo === metodo));
    return { valor: suma(pagos.map((p) => p.monto)), operaciones: new Set(pagos.map((p) => p.venta_id)).size };
  };
  const devPor = (metodo: Devolucion['metodo_reembolso']) =>
    suma(devoluciones.filter((d) => d.metodo_reembolso === metodo).map((d) => d.total));

  const pagEf = pagosDe('efectivo');
  const pagTr = pagosDe('transferencia');
  const pagDa = pagosDe('datafono');
  const pagFi = pagosDe('fiado');

  const corte = suma(ventas.map((v) => v.total)) - suma(devoluciones.map((d) => d.total));

  // Gastos y proveedores
  const gastosDelDia = suma(e.gastos.filter((g) => g.fecha === e.fecha).map((g) => g.valor));
  const proveedores = e.pagosProveedor.filter((p) => p.fecha === e.fecha);
  const salenDelCajon = (p: PagoProveedor) => p.caja === 'menor' && p.metodo === 'efectivo';
  const proveedoresCajaMenorEfectivo = suma(proveedores.filter(salenDelCajon).map((p) => p.valor));
  const proveedoresOtros = suma(proveedores.filter((p) => !salenDelCajon(p)).map((p) => p.valor));
  const totalGastos = gastosDelDia + proveedoresCajaMenorEfectivo;

  const totalBanos = Math.max(0, Math.round(e.totalBanos || 0));
  const restante = corte + totalBanos - totalGastos;

  // Caja: base y efectivo contado de los turnos abiertos ese día
  const turnos = e.turnos.filter((t) => delDia(t.abierto_en));
  const cajaAbierta = turnos.some((t) => t.estado === 'abierto');
  const base = suma(turnos.map((t) => t.monto_inicial || 0));
  const efectivoContado =
    turnos.length > 0 && !cajaAbierta && turnos.every((t) => typeof t.efectivo_contado === 'number')
      ? suma(turnos.map((t) => (t.efectivo_contado as number) + (t.efectivo_sacado || 0)))
      : null;

  // Abonos de deudas viejas: no son venta del día
  const abonosLista = e.movimientosFiado.filter((m) => m.tipo === 'abono' && !m.devolucion_id && delDia(m.creado_en));
  const abonosEfectivo = suma(abonosLista.filter((m) => !m.metodo || m.metodo === 'efectivo').map((m) => m.monto));
  const abonosValor = suma(abonosLista.map((m) => m.monto));

  const efectivoVentas = pagEf.valor - devPor('efectivo');
  const efectivoCalculado = efectivoContado !== null;

  // Hay tres formas de cerrar la caja:
  //  - Antes: se contaba TODO el cajón. Efectivo del día = contado − base − deudas saldadas en efectivo
  //    (los gastos ya salieron del cajón, así que el conteo ya los descuenta).
  //  - Ahora (base fija): se saca el efectivo del día y se cuenta solo lo que se queda (la base, 160.000).
  //    Efectivo del día = ventas en efectivo − gastos que salieron del cajón + lo que sobró o faltó al contar.
  //  - Desde la versión 1.1: además se dice cuánto se SACÓ. Sacado + lo que quedó es todo el cajón, así que
  //    vuelve a servir la cuenta de "antes" (y los baños en efectivo ya vienen adentro).
  const dijoCuantoSaco = (t: TurnoCaja) => typeof t.efectivo_sacado === 'number';
  const efectivoDeTurno = (t: TurnoCaja) => {
    const vt = e.ventas.filter((v) => v.turno_id === t.id && v.estado === 'completada');
    const ef = suma(vt.flatMap((v) => v.pagos.filter((p) => p.metodo === 'efectivo').map((p) => p.monto)));
    const devEf = suma(e.devoluciones.filter((d) => d.turno_id === t.id && d.metodo_reembolso === 'efectivo' && !anuladas.has(d.venta_id)).map((d) => d.total));
    const desde = t.abierto_en;
    const hasta = t.cerrado_en || '9999';
    const abEf = suma(
      e.movimientosFiado
        .filter((m) => m.tipo === 'abono' && !m.devolucion_id && (!m.metodo || m.metodo === 'efectivo') && m.creado_en >= desde && m.creado_en <= hasta)
        .map((m) => m.monto)
    );
    return { ef, devEf, abEf };
  };
  const esBaseFija = (t: TurnoCaja) => {
    if (dijoCuantoSaco(t) || typeof t.efectivo_esperado !== 'number') return false;
    const x = efectivoDeTurno(t);
    const antes = (t.monto_inicial || 0) + x.ef - x.devEf;
    // Con el cierre de antes, lo esperado era base + efectivo del turno (con o sin las deudas saldadas)
    return t.efectivo_esperado !== antes && t.efectivo_esperado !== antes + x.abEf;
  };
  const conBaseFija = efectivoCalculado && turnos.some(esBaseFija);
  // Los baños en efectivo: con el conteo de todo el cajón ya venían adentro; con la base fija (o con
  // la caja aún abierta) hay que sumarlos aparte
  const banosDelCierre = suma(turnos.map((t) => t.banos_efectivo || 0));
  const banosEfectivo = Math.max(0, Math.min(Math.round(Math.max(e.banosEfectivo || 0, banosDelCierre)), Math.round(e.totalBanos || 0)));
  const sumaBanosEf = !efectivoCalculado || conBaseFija ? banosEfectivo : 0;
  const efectivoValor = sumaBanosEf + (!efectivoCalculado
    ? efectivoVentas
    : conBaseFija
      ? efectivoVentas -
        totalGastos +
        suma(turnos.map((t) => {
            if (esBaseFija(t)) return (t.efectivo_contado as number) - (t.efectivo_esperado as number);
            if (dijoCuantoSaco(t)) return t.diferencia || 0;
            // Un cierre de antes el mismo día: solo cuenta lo que sobró o faltó en su conteo
            const x = efectivoDeTurno(t);
            return (t.efectivo_contado as number) - ((t.monto_inicial || 0) + x.ef - x.devEf + x.abEf);
          }))
      : (efectivoContado as number) - base - abonosEfectivo);

  const transfSistema = pagTr.valor - devPor('transferencia');
  const datafonoSistema = pagDa.valor;
  const transferencias = typeof e.transferenciasManual === 'number' ? e.transferenciasManual : transfSistema;
  const datafono = typeof e.datafonoManual === 'number' ? e.datafonoManual : datafonoSistema;
  const deben = pagFi.valor - devPor('descuento_fiado');

  const total = efectivoValor + transferencias + datafono + deben;

  // Ventas por departamento (categoría de cada producto)
  const nombreCategoria = new Map(e.categorias.map((c) => [c.id, c.nombre]));
  const categoriaDeProducto = new Map(e.productos.map((p) => [p.id, p.categoria_id]));
  const deptos = new Map<string, { valor: number; unidades: number }>();
  for (const v of ventas) {
    for (const it of v.items) {
      const esComun = it.producto_id.startsWith('comun-');
      const catId = esComun ? 'comun' : categoriaDeProducto.get(it.producto_id);
      const nombre = esComun || catId === 'comun' ? CATEGORIA_COMUN : (catId && nombreCategoria.get(catId)) || SIN_CATEGORIA;
      const act = deptos.get(nombre) || { valor: 0, unidades: 0 };
      act.valor += it.subtotal;
      act.unidades += it.cantidad;
      deptos.set(nombre, act);
    }
  }
  const departamentos = [...deptos.entries()]
    .map(([nombre, d]) => ({ nombre, ...d }))
    .sort((a, b) => b.valor - a.valor);

  return {
    fecha: e.fecha,
    numeroVentas: ventas.length,
    corte,
    totalBanos,
    gastosDelDia,
    proveedoresCajaMenorEfectivo,
    proveedoresOtros,
    totalGastos,
    restante,
    base,
    efectivoContado,
    efectivoSacado: efectivoCalculado && turnos.every(dijoCuantoSaco) ? suma(turnos.map((t) => t.efectivo_sacado as number)) : null,
    banosDelCierre,
    cajaAbierta,
    hayTurnos: turnos.length > 0,
    abonos: { valor: abonosValor, efectivo: abonosEfectivo, otros: abonosValor - abonosEfectivo, operaciones: abonosLista.length },
    efectivo: { valor: efectivoValor, operaciones: pagEf.operaciones, calculado: efectivoCalculado, baseFija: conBaseFija },
    efectivoVentas,
    banosEfectivo: sumaBanosEf,
    transferencias: { valor: transferencias, operaciones: pagTr.operaciones, sistema: transfSistema },
    datafono: { valor: datafono, operaciones: pagDa.operaciones, sistema: datafonoSistema },
    deben: { valor: deben, operaciones: pagFi.operaciones },
    total,
    diferencia: efectivoCalculado ? total - restante : null,
    departamentos,
    domicilios: suma(ventas.map((v) => v.domicilio || 0)),
  };
};

// Suma precio base + adicionales de los baños TERMINADOS (formato de Nuno-Baños)
export interface CitaNunoBanos {
  id: string;
  scheduled_at: string;
  status: string;
  price: number | string | null;
  bath_type?: string | null;
  pet_name?: string | null;
  client_name?: string | null;
  extras?: { name?: string; amount?: number | string }[] | null;
}

export const banosTerminados = (citas: CitaNunoBanos[]) =>
  citas
    .filter((c) => c.status === 'done')
    .map((c) => {
      const extras = Array.isArray(c.extras) ? c.extras : [];
      const base = Math.max(0, Number(c.price) || 0);
      const total = base + suma(extras.map((x) => Math.max(0, Number(x?.amount) || 0)));
      const d = new Date(c.scheduled_at);
      return {
        id: String(c.id),
        mascota: c.pet_name || 'Mascota',
        cliente: c.client_name || undefined,
        tipo: c.bath_type || 'Baño',
        hora: Number.isNaN(d.getTime()) ? '' : `${dos(d.getHours())}:${dos(d.getMinutes())}`,
        fechaHora: c.scheduled_at,
        total: Math.round(total),
        base: Math.round(base),
      };
    });
