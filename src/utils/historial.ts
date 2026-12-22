// Junta los cuadres de varios días (para el dashboard y el Excel).
import type { Categoria, Cuadre, Devolucion, Gasto, MovimientoFiado, PagoProveedor, Producto, TurnoCaja, Venta } from '../types';
import { calcular } from '../nucleo.ts';
import { fechaLocal, type ResultadoCuadre } from './cuadre.ts';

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

export const cuadreDelDia = (fecha: string, datos: DatosHistorial, banosPorDia: Record<string, number> | null): ResultadoCuadre =>
  calcular('cuadreDelDia', { fecha, banosPorDia, ...datos });

interface Departamento {
  nombre: string;
  valor: number;
  unidades: number;
}
const categorias = new WeakMap<ResultadoCuadre[], Departamento[]>();

// Solo los días que tuvieron algo (ventas, caja, baños, gastos o cuadre guardado)
export const construirHistorial = (desde: string, hasta: string, datos: DatosHistorial, banosPorDia: Record<string, number> | null): ResultadoCuadre[] => {
  const r = calcular<{ dias: ResultadoCuadre[]; categorias: Departamento[] }>('historial', { desde, hasta, banosPorDia, ...datos });
  categorias.set(r.dias, r.categorias);
  return r.dias;
};

export const categoriasDelPeriodo = (historial: ResultadoCuadre[]): Departamento[] => categorias.get(historial) ?? calcular('categoriasDelPeriodo', { historial });

// Agrupa citas de Nuno-Baños (ya filtradas como terminadas) por día local
export const totalesBanosPorDia = (banos: { fechaHora: string; total: number }[]) => {
  const r: Record<string, number> = {};
  for (const b of banos) {
    const f = fechaLocal(b.fechaHora);
    r[f] = (r[f] || 0) + b.total;
  }
  return r;
};
