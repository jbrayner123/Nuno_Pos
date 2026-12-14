// Arma y guarda el Excel de cuadres desde los datos de la app.
import type { BanoDelDia, Cliente, Cuadre } from '../../types';
import { fechaLocal, type ResultadoCuadre } from '../../utils/cuadre';
import { construirLibro } from '../../utils/excelCuadre';
import { categoriasDelPeriodo, construirHistorial, type DatosHistorial } from '../../utils/historial';
import { exportarExcelCuadres } from '../../services/banos';

const fechaTexto = (f: string) => {
  const [a, m, d] = f.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
};

export const exportarCuadreExcel = async (p: {
  negocio: string;
  fecha: string;
  dia: ResultadoCuadre;
  desde: string;
  hasta: string;
  datos: DatosHistorial;
  clientes: Cliente[];
  banosDelDia: BanoDelDia[];
  banosPorDia: Record<string, number> | null;
  guardado?: Cuadre;
}) => {
  const { datos, fecha } = p;
  const historial = construirHistorial(p.desde, p.hasta, datos, p.banosPorDia);
  const nombreCliente = (id: string) => p.clientes.find((c) => c.id === id)?.nombre_completo || 'Cliente';
  const enPeriodo = (f: string) => f >= p.desde && f <= p.hasta;
  const turnoDelDia = datos.turnos
    .filter((t) => t.conteo_apertura && t.abierto_en && fechaLocal(t.abierto_en) === fecha)
    .sort((a, b) => a.abierto_en.localeCompare(b.abierto_en))[0];

  const libro = construirLibro({
    negocio: p.negocio,
    dia: p.dia,
    detalle: {
      gastos: datos.gastos.filter((g) => g.fecha === fecha).map((g) => ({ detalle: g.detalle, valor: g.valor })),
      proveedores: datos.pagosProveedor
        .filter((x) => x.fecha === fecha)
        .map((x) => ({ proveedor: x.proveedor, caja: x.caja, metodo: x.metodo, valor: x.valor })),
      abonos: datos.movimientosFiado
        .filter((m) => m.tipo === 'abono' && !m.devolucion_id && fechaLocal(m.creado_en) === fecha)
        .map((m) => ({ cliente: nombreCliente(m.cliente_id), metodo: m.metodo || 'efectivo', valor: m.monto })),
      banos:
        p.guardado?.banos_origen === 'manual'
          ? []
          : p.banosDelDia.map((b) => ({ mascota: b.mascota, tipo: b.tipo, hora: b.hora, total: b.total })),
      conteoApertura: turnoDelDia?.conteo_apertura,
      banosOrigen: p.guardado?.banos_origen === 'manual' || !p.banosPorDia ? 'manual' : 'nuno-banos',
    },
    periodoTexto: p.desde === p.hasta ? fechaTexto(p.desde) : `del ${fechaTexto(p.desde)} al ${fechaTexto(p.hasta)}`,
    historial,
    categoriasPeriodo: categoriasDelPeriodo(historial),
    movimientosPeriodo: [
      ...datos.gastos
        .filter((g) => enPeriodo(g.fecha))
        .map((g) => ({ fecha: g.fecha, tipo: 'Gasto', detalle: g.detalle, caja: 'Menor', metodo: 'efectivo', valor: g.valor })),
      ...datos.pagosProveedor
        .filter((x) => enPeriodo(x.fecha))
        .map((x) => ({
          fecha: x.fecha,
          tipo: 'Proveedor',
          detalle: x.proveedor,
          caja: x.caja === 'menor' ? 'Menor' : 'Mayor',
          metodo: x.metodo,
          valor: x.valor,
        })),
    ].sort((a, b) => a.fecha.localeCompare(b.fecha)),
  });
  return exportarExcelCuadres(libro);
};
