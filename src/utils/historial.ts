// Junta los cuadres de varios días (para el dashboard y el Excel).
import type { Categoria, Cuadre, Devolucion, Gasto, MovimientoFiado, PagoProveedor, Producto, TurnoCaja, Venta } from '../types';
import { calcularCuadre, fechaLocal, type ResultadoCuadre } from './cuadre.ts';

export interface DatosHistorial {
  ventas: Venta[];
  devoluciones: Devolucion[];
  turnos: TurnoCaja[];
  movimientosFiado: MovimientoFiado[];
  productos: Producto[];
  categorias: Categoria[];
  gastos: Gasto[];
  pagosProveedor: PagoProveedor[];
  cuadres: Cuadre[];
}

// Días entre dos fechas (YYYY-MM-DD), ambos incluidos
export const diasEntre = (desde: string, hasta: string): string[] => {
  const [a, m, d] = desde.split('-').map(Number);
  const fin = hasta;
  const dias: string[] = [];
  for (let i = 0; i < 400; i++) {
    const f = fechaLocal(new Date(a, m - 1, d + i));
    if (f > fin) break;
    dias.push(f);
  }
  return dias;
};

export const sumarDias = (fecha: string, n: number) => {
  const [a, m, d] = fecha.split('-').map(Number);
  return fechaLocal(new Date(a, m - 1, d + n));
};

// Total de baños de un día: lo que diga Nuno-Baños; si no hay conexión, lo guardado en el cuadre
export const banosDelDia = (fecha: string, banosEnVivo: Record<string, number> | null, cuadre?: Cuadre): number => {
  if (cuadre && cuadre.banos_origen === 'manual') return cuadre.total_banos;
  if (banosEnVivo) return banosEnVivo[fecha] || 0;
  return cuadre ? cuadre.total_banos : 0;
};

export const cuadreDelDia = (
  fecha: string,
  datos: DatosHistorial,
  banosEnVivo: Record<string, number> | null
): ResultadoCuadre => {
  const guardado = datos.cuadres.find((c) => c.fecha === fecha);
  return calcularCuadre({
    fecha,
    ventas: datos.ventas,
    devoluciones: datos.devoluciones,
    turnos: datos.turnos,
    movimientosFiado: datos.movimientosFiado,
    productos: datos.productos,
    categorias: datos.categorias,
    gastos: datos.gastos,
    pagosProveedor: datos.pagosProveedor,
    totalBanos: banosDelDia(fecha, banosEnVivo, guardado),
    transferenciasManual: guardado?.transferencias,
    datafonoManual: guardado?.datafono,
    banosEfectivo: guardado?.banos_efectivo,
  });
};

// Solo los días que tuvieron algo (ventas, caja, baños, gastos o cuadre guardado)
export const construirHistorial = (
  desde: string,
  hasta: string,
  datos: DatosHistorial,
  banosEnVivo: Record<string, number> | null
): ResultadoCuadre[] =>
  diasEntre(desde, hasta)
    .map((fecha) => cuadreDelDia(fecha, datos, banosEnVivo))
    .filter(
      (r) =>
        r.numeroVentas > 0 ||
        r.hayTurnos ||
        r.totalBanos > 0 ||
        r.totalGastos > 0 ||
        r.proveedoresOtros > 0 ||
        r.abonos.valor > 0 ||
        datos.cuadres.some((c) => c.fecha === r.fecha)
    );

export const categoriasDelPeriodo = (historial: ResultadoCuadre[]) => {
  const mapa = new Map<string, { valor: number; unidades: number }>();
  for (const r of historial) {
    for (const d of r.departamentos) {
      const act = mapa.get(d.nombre) || { valor: 0, unidades: 0 };
      act.valor += d.valor;
      act.unidades += d.unidades;
      mapa.set(d.nombre, act);
    }
  }
  return [...mapa.entries()].map(([nombre, x]) => ({ nombre, ...x })).sort((a, b) => b.valor - a.valor);
};

// Agrupa citas de Nuno-Baños (ya filtradas como terminadas) por día local
export const totalesBanosPorDia = (banos: { fechaHora: string; total: number }[]) => {
  const r: Record<string, number> = {};
  for (const b of banos) {
    const f = fechaLocal(b.fechaHora);
    r[f] = (r[f] || 0) + b.total;
  }
  return r;
};
