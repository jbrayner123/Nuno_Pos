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
import type { Categoria, Devolucion, Gasto, MovimientoFiado, PagoProveedor, Producto, TurnoCaja, Venta } from '../types';
import { calcular } from '../nucleo.ts';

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

export const calcularCuadre = (e: EntradaCuadre): ResultadoCuadre => calcular('cuadre', e);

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
  citas.length ? calcular<{ id: string; mascota: string; cliente?: string; tipo: string; hora: string; fechaHora: string; total: number; base: number }[]>('banosTerminados', { citas }) : [];
