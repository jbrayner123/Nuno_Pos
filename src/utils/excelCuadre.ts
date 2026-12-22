// Arma el libro de Excel de cuadres (hojas, fórmulas y gráficas). El archivo lo
// escribe el proceso principal con electron/excel/xlsx.cjs.
import type { ResultadoCuadre } from './cuadre.ts';
import { DENOMINACIONES } from './billetes.ts';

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

const t = (v: string, s: Estilo = 'texto'): Celda => ({ v, s });
const p = (v: number, s: Estilo = 'pesos'): Celda => ({ v, s });
const f = (formula: string, v: number | string | null, s: Estilo = 'pesos'): Celda => ({ f: formula, v, s });

const METODO_TEXTO: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  datafono: 'Datáfono',
  credito: 'Crédito',
};
export const textoMetodo = (m: string) => METODO_TEXTO[m] || m;

const fechaLarga = (fecha: string) => {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

// ---------------- Hoja "Cuadre del día" ----------------
const hojaCuadre = (e: EntradaLibro): Hoja => {
  const { dia: r, detalle } = e;
  const filas: (Celda | null)[][] = [];
  const combinadas: string[] = [];
  const fila = (...celdas: (Celda | null)[]) => {
    filas.push(celdas);
    return filas.length; // número de fila (1-based)
  };
  const vacia = () => fila();
  const titulo = (texto: string) => {
    const n = fila(t(texto, 'subtitulo'));
    return n;
  };

  fila(t(`Cuadre de caja — ${e.negocio}`, 'titulo'));
  fila(t(fechaLarga(r.fecha), 'nota'));
  vacia();

  // 1. Gastos
  titulo('Gastos');
  fila(t('Detalle', 'encabezado'), t('Valor', 'encabezado'));
  const iniG = filas.length + 1;
  detalle.gastos.forEach((g) => fila(t(g.detalle), p(g.valor)));
  if (detalle.gastos.length === 0) fila(t('Sin gastos'), p(0));
  const finG = filas.length;
  const filaTotalGastos = fila(t('Total al día', 'etiquetaRosada'), f(`SUM(B${iniG}:B${finG})`, r.gastosDelDia, 'rosado'));
  vacia();

  // 2. Pagos a proveedores
  titulo('Pagos a proveedores');
  fila(
    t('Proveedor', 'encabezado'),
    t('Caja menor o mayor', 'encabezado'),
    t('Efectivo, crédito, transferencia', 'encabezado'),
    t('Valor menor', 'encabezado'),
    t('Valor mayor', 'encabezado')
  );
  const iniP = filas.length + 1;
  detalle.proveedores.forEach((x) =>
    fila(
      t(x.proveedor),
      t(x.caja === 'menor' ? 'Menor' : 'Mayor'),
      t(textoMetodo(x.metodo)),
      x.caja === 'menor' ? p(x.valor) : p(0),
      x.caja === 'mayor' ? p(x.valor) : p(0)
    )
  );
  if (detalle.proveedores.length === 0) fila(t('Sin pagos'), t(''), t(''), p(0), p(0));
  const finP = filas.length;
  const menorTotal = detalle.proveedores.filter((x) => x.caja === 'menor').reduce((a, x) => a + x.valor, 0);
  const mayorTotal = detalle.proveedores.filter((x) => x.caja === 'mayor').reduce((a, x) => a + x.valor, 0);
  fila(t(''), t(''), t('Total', 'etiqueta'), f(`SUM(D${iniP}:D${finP})`, menorTotal, 'pesosNegrita'), f(`SUM(E${iniP}:E${finP})`, mayorTotal, 'pesosNegrita'));
  const filaSaleCajon = fila(
    t('Sale del cajón (caja menor en efectivo)', 'etiquetaAmarilla'),
    t(''),
    t(''),
    f(`SUMIFS(D${iniP}:D${finP},B${iniP}:B${finP},"Menor",C${iniP}:C${finP},"Efectivo")`, r.proveedoresCajaMenorEfectivo, 'amarillo')
  );
  fila(t('La caja mayor, lo pagado a crédito o por transferencia solo se anota: no sale del cajón.', 'nota'));
  vacia();

  // 3. El cuadre
  titulo('Cuadre');
  const filaCorte = fila(t('Total del corte de caja', 'etiqueta'), p(r.corte));
  const filaBanos = fila(
    t(`Total baños${detalle.banosOrigen === 'nuno-banos' ? ' (Nuno-Baños)' : ' (escrito a mano)'}`, 'etiqueta'),
    p(r.totalBanos)
  );
  const filaGastosTot = fila(t('Total de gastos', 'etiqueta'), f(`B${filaTotalGastos}+D${filaSaleCajon}`, r.totalGastos));
  const filaRestante = fila(
    t('Restante o entrada', 'etiquetaAmarilla'),
    f(`B${filaCorte}+B${filaBanos}-B${filaGastosTot}`, r.restante, 'amarillo')
  );
  vacia();

  // 4. Efectivo del día
  titulo('Efectivo del cajón');
  const filaContado = fila(t(r.efectivoSacado !== null ? 'Efectivo que se sacó + lo que quedó' : 'Efectivo contado al cerrar'), r.efectivoContado === null ? t('Caja abierta') : p(r.efectivoContado));
  const filaBase = fila(t('Menos: base de la caja'), p(r.base));
  const filaAbonosEf = fila(t('Menos: abonos de deudas viejas en efectivo'), p(r.abonos.efectivo));
  vacia();

  // 5. Totales
  titulo('Totales');
  fila(t('Medio', 'encabezado'), t('Valor', 'encabezado'), t('#', 'encabezado'));
  const filaEf = fila(
    t('Efectivo'),
    // Con la base fija de antes no se contaba todo el cajón: esa resta no da el efectivo del día, va el valor
    r.efectivo.calculado && !r.efectivo.baseFija
      ? f(`B${filaContado}-B${filaBase}-B${filaAbonosEf}`, r.efectivo.valor)
      : p(r.efectivo.valor),
    { v: r.efectivo.operaciones, s: 'numero' }
  );
  fila(t('Transferencias'), p(r.transferencias.valor), { v: r.transferencias.operaciones, s: 'numero' });
  fila(t('Datáfono'), p(r.datafono.valor), { v: r.datafono.operaciones, s: 'numero' });
  const filaDeben = fila(t('Deben (fiado de hoy)'), p(r.deben.valor), { v: r.deben.operaciones, s: 'numero' });
  const filaTotal = fila(t('Total', 'etiquetaVerde'), f(`SUM(B${filaEf}:B${filaDeben})`, r.total, 'verde'));
  const filaDif = fila(
    t('Diferencia', 'etiquetaRosada'),
    r.diferencia === null ? t('Falta cerrar la caja', 'rosado') : f(`B${filaTotal}-B${filaRestante}`, r.diferencia, 'rosado')
  );
  fila(t('Debe dar 0: lo que hay (total) igual a lo que debería haber (restante).', 'nota'));
  void filaDif;
  vacia();

  // 6. Ventas por departamento
  titulo('Ventas por departamento');
  fila(t('Categoría', 'encabezado'), t('Valor', 'encabezado'), t('Unidades', 'encabezado'));
  const iniD = filas.length + 1;
  r.departamentos.forEach((d) => fila(t(d.nombre), p(d.valor), { v: d.unidades, s: 'numero' }));
  if (r.departamentos.length === 0) fila(t('Sin ventas'), p(0), { v: 0, s: 'numero' });
  const finD = filas.length;
  fila(t('Total', 'etiqueta'), f(`SUM(B${iniD}:B${finD})`, r.departamentos.reduce((a, d) => a + d.valor, 0), 'pesosNegrita'));
  if (r.domicilios > 0) fila(t('Domicilios cobrados'), p(r.domicilios));
  vacia();

  // 7. Baños
  titulo('Baños terminados');
  fila(t('Mascota', 'encabezado'), t('Tipo', 'encabezado'), t('Hora', 'encabezado'), t('Valor', 'encabezado'));
  const iniB = filas.length + 1;
  detalle.banos.forEach((b) => fila(t(b.mascota), t(b.tipo), t(b.hora), p(b.total)));
  if (detalle.banos.length === 0) fila(t(detalle.banosOrigen === 'manual' ? 'Total escrito a mano' : 'Sin baños'), t(''), t(''), p(detalle.banosOrigen === 'manual' ? r.totalBanos : 0));
  const finB = filas.length;
  fila(t(''), t(''), t('Total', 'etiqueta'), f(`SUM(D${iniB}:D${finB})`, r.totalBanos, 'pesosNegrita'));
  vacia();

  // 8. Apertura de caja
  titulo('Apertura de caja');
  if (detalle.aperturaBilletes !== undefined || detalle.aperturaMonedas !== undefined) {
    fila(t('En billetes'), p(detalle.aperturaBilletes || 0));
    fila(t('En monedas'), p(detalle.aperturaMonedas || 0));
  }
  fila(t('Total', 'etiqueta'), { v: r.base, s: 'pesosNegrita' });
  vacia();

  // 8b. Cierre de caja: billetes y monedas contados (antes se contaban al abrir)
  const conteo = detalle.conteoCierre || detalle.conteoApertura;
  titulo(detalle.conteoCierre || !detalle.conteoApertura ? 'Cierre de caja: billetes y monedas' : 'Apertura de caja: billetes y monedas');
  fila(t('Billete / moneda', 'encabezado'), t('Cantidad', 'encabezado'), t('Total', 'encabezado'));
  const iniA = filas.length + 1;
  DENOMINACIONES.forEach((d) => {
    const n = filas.length + 1;
    const cant = conteo?.[String(d)] || 0;
    fila(p(d), { v: cant, s: 'numero' }, f(`A${n}*B${n}`, d * cant));
  });
  const finA = filas.length;
  const totalConteo = DENOMINACIONES.reduce((a, d) => a + d * (conteo?.[String(d)] || 0), 0);
  fila(t('Total', 'etiqueta'), t(''), f(`SUM(C${iniA}:C${finA})`, totalConteo, 'pesosNegrita'));
  vacia();

  // 9. Pagos anteriores (abonos de fiados)
  titulo('Pagos anteriores (abonos de deudas)');
  fila(t('Cliente', 'encabezado'), t('Método de pago', 'encabezado'), t('Valor', 'encabezado'));
  const iniAb = filas.length + 1;
  detalle.abonos.forEach((a) => fila(t(a.cliente), t(textoMetodo(a.metodo)), p(a.valor)));
  if (detalle.abonos.length === 0) fila(t('Sin abonos'), t(''), p(0));
  const finAb = filas.length;
  fila(t(''), t('Total', 'etiqueta'), f(`SUM(C${iniAb}:C${finAb})`, r.abonos.valor, 'pesosNegrita'));
  fila(t('Los abonos no cuentan como venta del día.', 'nota'));

  combinadas.push('A1:E1');
  return { nombre: 'Cuadre del día', columnas: [40, 18, 30, 16, 16], filas, combinadas };
};

// ---------------- Hoja "Historial" ----------------
export const COLUMNAS_HISTORIAL = [
  'Fecha', 'Ventas (#)', 'Corte de caja', 'Baños', 'Gastos', 'Restante', 'Efectivo', 'Transferencias',
  'Datáfono', 'Deben', 'Total', 'Diferencia', 'Abonos', 'Ingreso total',
];

const hojaHistorial = (e: EntradaLibro): Hoja => {
  const filas: (Celda | null)[][] = [COLUMNAS_HISTORIAL.map((c) => t(c, 'encabezado'))];
  e.historial.forEach((r, i) => {
    const n = i + 2;
    filas.push([
      t(r.fecha),
      { v: r.numeroVentas, s: 'numero' },
      p(r.corte),
      p(r.totalBanos),
      p(r.totalGastos),
      f(`C${n}+D${n}-E${n}`, r.restante),
      p(r.efectivo.valor),
      p(r.transferencias.valor),
      p(r.datafono.valor),
      p(r.deben.valor),
      f(`SUM(G${n}:J${n})`, r.total),
      r.diferencia === null ? t('') : f(`K${n}-F${n}`, r.diferencia),
      p(r.abonos.valor),
      f(`C${n}+D${n}`, r.corte + r.totalBanos),
    ]);
  });
  const ultima = e.historial.length + 1;
  if (e.historial.length > 0) {
    filas.push([]);
    const suma = (col: string, valor: number, s: Estilo = 'total'): Celda => f(`SUM(${col}2:${col}${ultima})`, valor, s);
    const h = e.historial;
    const tot = (fn: (r: ResultadoCuadre) => number) => h.reduce((a, r) => a + fn(r), 0);
    filas.push([
      t('Totales', 'etiqueta'),
      { f: `SUM(B2:B${ultima})`, v: tot((r) => r.numeroVentas), s: 'numero' },
      suma('C', tot((r) => r.corte)),
      suma('D', tot((r) => r.totalBanos)),
      suma('E', tot((r) => r.totalGastos)),
      suma('F', tot((r) => r.restante)),
      suma('G', tot((r) => r.efectivo.valor)),
      suma('H', tot((r) => r.transferencias.valor)),
      suma('I', tot((r) => r.datafono.valor)),
      suma('J', tot((r) => r.deben.valor)),
      suma('K', tot((r) => r.total)),
      suma('L', tot((r) => r.diferencia || 0)),
      suma('M', tot((r) => r.abonos.valor)),
      suma('N', tot((r) => r.corte + r.totalBanos)),
    ]);
  }
  return {
    nombre: 'Historial',
    columnas: [12, 10, 15, 13, 13, 15, 14, 15, 13, 13, 15, 13, 13, 15],
    filas,
    congelar: 'B2',
  };
};

const hojaCategorias = (e: EntradaLibro): Hoja => {
  const filas: (Celda | null)[][] = [[t('Categoría', 'encabezado'), t('Valor', 'encabezado'), t('Unidades', 'encabezado'), t('Participación', 'encabezado')]];
  const ultima = e.categoriasPeriodo.length + 1;
  e.categoriasPeriodo.forEach((c, i) => {
    const n = i + 2;
    const total = e.categoriasPeriodo.reduce((a, x) => a + x.valor, 0);
    filas.push([
      t(c.nombre),
      p(c.valor),
      { v: c.unidades, s: 'numero' },
      { f: `IF(SUM($B$2:$B$${ultima})=0,0,ROUND(B${n}/SUM($B$2:$B$${ultima})*100,1))&"%"`, v: total ? `${Math.round((c.valor / total) * 1000) / 10}%` : '0%', s: 'numero' },
    ]);
  });
  return { nombre: 'Por categoría', columnas: [28, 16, 12, 14], filas, congelar: 'A2' };
};

const hojaMovimientos = (e: EntradaLibro): Hoja => {
  const filas: (Celda | null)[][] = [
    ['Fecha', 'Tipo', 'Detalle o proveedor', 'Caja', 'Método', 'Valor'].map((c) => t(c, 'encabezado')),
  ];
  e.movimientosPeriodo.forEach((m) => filas.push([t(m.fecha), t(m.tipo), t(m.detalle), t(m.caja), t(textoMetodo(m.metodo)), p(m.valor)]));
  if (e.movimientosPeriodo.length > 0) {
    const ultima = e.movimientosPeriodo.length + 1;
    filas.push([]);
    filas.push([t(''), t(''), t(''), t(''), t('Total', 'etiqueta'), f(`SUM(F2:F${ultima})`, e.movimientosPeriodo.reduce((a, m) => a + m.valor, 0), 'total')]);
  }
  return { nombre: 'Gastos y proveedores', columnas: [12, 12, 34, 10, 14, 15], filas, congelar: 'A2' };
};

// ---------------- Hoja "Dashboard" ----------------
const hojaDashboard = (e: EntradaLibro): Hoja => {
  const n = e.historial.length;
  const u = n + 1;
  const H = (col: string) => `'Historial'!$${col}$2:$${col}$${u}`;
  const h = e.historial;
  const tot = (fn: (r: ResultadoCuadre) => number) => h.reduce((a, r) => a + fn(r), 0);
  const diasConDiferencia = h.filter((r) => r.diferencia !== null && r.diferencia !== 0).length;
  const ingreso = tot((r) => r.corte + r.totalBanos);

  const filas: (Celda | null)[][] = [
    [t(`Dashboard de cuadres — ${e.negocio}`, 'titulo')],
    [t(`Periodo: ${e.periodoTexto} · ${n} ${n === 1 ? 'día' : 'días'} con movimiento`, 'nota')],
    [],
    [
      t('Ventas de la tienda', 'kpiEtiqueta'), t('Baños', 'kpiEtiqueta'), t('Ingreso total', 'kpiEtiqueta'),
      t('Promedio por día', 'kpiEtiqueta'), t('Gastos y proveedores', 'kpiEtiqueta'), t('Quedó fiado', 'kpiEtiqueta'),
      t('Días que no cuadraron', 'kpiEtiqueta'),
    ],
    n === 0
      ? [t('Sin datos en este periodo')]
      : [
          f(`SUM(${H('C')})`, tot((r) => r.corte), 'kpiValor'),
          f(`SUM(${H('D')})`, tot((r) => r.totalBanos), 'kpiValor'),
          f(`SUM(${H('N')})`, ingreso, 'kpiValor'),
          f(`ROUND(AVERAGE(${H('N')}),0)`, Math.round(ingreso / n), 'kpiValor'),
          f(`SUM(${H('E')})`, tot((r) => r.totalGastos), 'kpiValor'),
          f(`SUM(${H('J')})`, tot((r) => r.deben.valor), 'kpiValor'),
          { f: `SUMPRODUCT((${H('L')}<>"")*(${H('L')}<>0))`, v: diasConDiferencia, s: 'kpiNumero' },
        ],
    [],
    [t('Los números se calculan desde la hoja Historial. Las gráficas se pueden mover y cambiar de tamaño.', 'nota')],
  ];

  const graficas: Grafica[] = [];
  if (n > 0) {
    const cats = H('A');
    graficas.push(
      {
        tipo: 'columna',
        titulo: 'Ingresos por día',
        desde: 'A9',
        hasta: 'E27',
        categorias: cats,
        apilada: true,
        series: [
          { nombre: 'Ventas de la tienda', valores: H('C'), color: COLORES[0] },
          { nombre: 'Baños', valores: H('D'), color: COLORES[1] },
        ],
      },
      {
        tipo: 'columna',
        titulo: 'Cómo pagaron',
        desde: 'F9',
        hasta: 'K27',
        categorias: cats,
        apilada: true,
        series: [
          { nombre: 'Efectivo', valores: H('G'), color: COLORES[0] },
          { nombre: 'Transferencias', valores: H('H'), color: COLORES[1] },
          { nombre: 'Datáfono', valores: H('I'), color: COLORES[2] },
          { nombre: 'Deben', valores: H('J'), color: COLORES[3] },
        ],
      },
      {
        tipo: 'linea',
        titulo: 'Gastos y proveedores por día',
        desde: 'F28',
        hasta: 'K46',
        categorias: cats,
        series: [{ nombre: 'Gastos', valores: H('E'), color: COLORES[6] }],
      },
      {
        tipo: 'columna',
        titulo: 'Diferencia del cuadre por día (debe ser 0)',
        desde: 'A47',
        hasta: 'K64',
        categorias: cats,
        series: [{ nombre: 'Diferencia', valores: H('L'), color: COLORES[7] }],
      }
    );
    if (e.categoriasPeriodo.length > 0) {
      const uc = e.categoriasPeriodo.length + 1;
      graficas.push({
        tipo: 'torta',
        titulo: 'Ventas por categoría',
        desde: 'A28',
        hasta: 'E46',
        categorias: `'Por categoría'!$A$2:$A$${uc}`,
        series: [{ nombre: 'Ventas', valores: `'Por categoría'!$B$2:$B$${uc}`, color: COLORES[0] }],
        colores: e.categoriasPeriodo.map((_, i) => COLORES[i % COLORES.length]),
      });
    }
  }
  return {
    nombre: 'Dashboard',
    columnas: [20, 16, 18, 16, 20, 16, 18, 12, 12, 12, 12],
    filas,
    combinadas: ['A1:G1', 'A2:G2'],
    graficas,
  };
};

// Pocas categorías se leen bien en torta: después de 7 se juntan en "Otras"
export const agruparCategorias = (lista: { nombre: string; valor: number; unidades: number }[], max = 8) => {
  const orden = [...lista].sort((a, b) => b.valor - a.valor);
  if (orden.length <= max) return orden;
  const resto = orden.slice(max - 1);
  return [
    ...orden.slice(0, max - 1),
    { nombre: 'Otras', valor: resto.reduce((a, x) => a + x.valor, 0), unidades: resto.reduce((a, x) => a + x.unidades, 0) },
  ];
};

export const construirLibro = (e: EntradaLibro): Libro => {
  const entrada = { ...e, categoriasPeriodo: agruparCategorias(e.categoriasPeriodo) };
  return {
    nombreArchivo: `cuadre-${e.dia.fecha}.xlsx`,
    hojaActiva: 0,
    hojas: [hojaCuadre(entrada), hojaDashboard(entrada), hojaHistorial(entrada), hojaCategorias(entrada), hojaMovimientos(entrada)],
  };
};
