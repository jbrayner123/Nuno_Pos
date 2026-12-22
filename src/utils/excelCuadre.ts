// Arma el libro de Excel de cuadres (hojas, fórmulas y gráficas). El archivo lo
// escribe el proceso principal con electron/excel/xlsx.cjs.
import type { ResultadoCuadre } from './cuadre.ts';
import { calcular } from '../nucleo.ts';

export type Estilo =
  | 'normal' | 'titulo' | 'encabezado' | 'texto' | 'pesos' | 'pesosNegrita' | 'etiqueta' | 'total'
  | 'amarillo' | 'verde' | 'rosado' | 'numero' | 'nota' | 'subtitulo' | 'kpiValor' | 'kpiEtiqueta'
  | 'kpiNumero' | 'etiquetaRosada' | 'etiquetaAmarilla' | 'etiquetaVerde';

export interface Celda {
  v?: string | number | null;
  f?: string;
  s?: Estilo;
}

export interface Grafica {
  tipo: 'columna' | 'barra' | 'linea' | 'torta';
  titulo: string;
  desde: string;
  hasta: string;
  categorias: string;
  series: { nombre: string; valores: string; color: string }[];
  colores?: string[];
  apilada?: boolean;
}

export interface Hoja {
  nombre: string;
  columnas?: number[];
  filas: (Celda | null)[][];
  combinadas?: string[];
  congelar?: string;
  graficas?: Grafica[];
}

export interface Libro {
  nombreArchivo: string;
  hojaActiva?: number;
  hojas: Hoja[];
}

// Paleta categórica (orden fijo) validada para daltonismo
export const COLORES = ['#0c8f86', '#f47230', '#257de0', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

export interface DetalleDia {
  gastos: { detalle: string; valor: number }[];
  proveedores: { proveedor: string; caja: 'menor' | 'mayor'; metodo: string; valor: number }[];
  abonos: { cliente: string; metodo: string; valor: number }[];
  banos: { mascota: string; tipo: string; hora: string; total: number }[];
  conteoApertura?: Record<string, number>; // versiones viejas: se contaba al abrir
  aperturaBilletes?: number;
  aperturaMonedas?: number;
  conteoCierre?: Record<string, number>;
  banosOrigen: 'nuno-banos' | 'manual';
}

export interface EntradaLibro {
  negocio: string;
  dia: ResultadoCuadre;
  detalle: DetalleDia;
  periodoTexto: string;
  historial: ResultadoCuadre[]; // un elemento por día, de más viejo a más nuevo
  categoriasPeriodo: { nombre: string; valor: number; unidades: number }[];
  movimientosPeriodo: { fecha: string; tipo: string; detalle: string; caja: string; metodo: string; valor: number }[];
}

const f = (formula: string, v: number | string | null, s: Estilo = 'pesos'): Celda => ({ f: formula, v, s });

const METODO_TEXTO: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  datafono: 'Datáfono',
  credito: 'Crédito',
};

export const textoMetodo = (m: string) => METODO_TEXTO[m] || m;

// ---------------- Hoja "Historial" ----------------
export const COLUMNAS_HISTORIAL = [
  'Fecha', 'Ventas (#)', 'Corte de caja', 'Baños', 'Gastos', 'Restante', 'Efectivo', 'Transferencias',
  'Datáfono', 'Deben', 'Total', 'Diferencia', 'Abonos', 'Ingreso total',
];

// Pocas categorías se leen bien en torta: después de 7 se juntan en "Otras"
export const agruparCategorias = (lista: { nombre: string; valor: number; unidades: number }[], max = 8): { nombre: string; valor: number; unidades: number }[] => calcular('agrupar', { lista, max });

export const construirLibro = (e: EntradaLibro): Libro => calcular('libro', e);
