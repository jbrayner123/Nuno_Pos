import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCOP, plural } from '../../utils/formatters';
import { fechaLocal, hoyLocal } from '../../utils/cuadre';
import { categoriasDelPeriodo, construirHistorial, cuadreDelDia, sumarDias } from '../../utils/historial';
import { usarBanos } from './usarBanos';
import { usarTransferencias } from '../../hooks/usarTransferencias';
import { sinConfirmarPorDia, sinConfirmarPorVenta } from '../../utils/transferencias';
import { gananciaDe } from '../../utils/ganancia';
import { exportarCuadreExcel } from './exportar';
import { BarrasHorizontales, COLORES_SERIE, ColumnasPorDia, Leyenda } from './Graficas';

import { Chip, Destacado, tarjeta } from './piezasVisuales';

type Periodo = '7' | '30' | 'mes' | 'mesAnterior';
const PERIODOS: { id: Periodo; texto: string }[] = [
  { id: '7', texto: 'Últimos 7 días' },
  { id: '30', texto: 'Últimos 30 días' },
  { id: 'mes', texto: 'Este mes' },
  { id: 'mesAnterior', texto: 'Mes anterior' },
];

const rangoDe = (p: Periodo): { desde: string; hasta: string } => {
  const hoy = hoyLocal();
  if (p === '7') return { desde: sumarDias(hoy, -6), hasta: hoy };
  if (p === '30') return { desde: sumarDias(hoy, -29), hasta: hoy };
  const inicioMes = `${hoy.slice(0, 8)}01`;
  if (p === 'mes') return { desde: inicioMes, hasta: hoy };
  const finAnterior = sumarDias(inicioMes, -1);
  return { desde: `${finAnterior.slice(0, 8)}01`, hasta: finAnterior };
};

/** Título de una tarjeta: icono en círculo de color, nombre y una nota. */
const Encabezado: React.FC<{ icono: string; color: string; titulo: string; nota?: React.ReactNode; extra?: React.ReactNode }> = ({ icono, color, titulo, nota, extra }) => (
  <div className="flex items-start justify-between gap-3 mb-4">
    <div className="flex items-center gap-3 min-w-0">
      <Chip icono={icono} color={color} tam="md" />
      <div className="min-w-0">
        <h3 className="font-display font-bold text-[17px] text-[#1c1c1e] leading-tight">{titulo}</h3>
        {nota && <p className="text-xs text-gray-500 mt-0.5">{nota}</p>}
      </div>
    </div>
    {extra}
  </div>
);

/** Diferencia de un día: pastilla con icono y texto (no solo color). */
const PastillaDiferencia: React.FC<{ d: number | null }> = ({ d }) => {
  const t =
    d === null
      ? { fondo: '#eef0f5', icono: 'schedule', texto: 'sin cerrar' }
      : d === 0
        ? { fondo: '#d8f5ef', icono: 'check_circle', texto: 'Cuadró' }
        : d > 0
          ? { fondo: '#fff1c2', icono: 'arrow_upward', texto: `Sobró ${formatCOP(d)}` }
          : { fondo: '#fde1e3', icono: 'arrow_downward', texto: `Faltó ${formatCOP(-d)}` };
  return (
    <span className="inline-flex items-center gap-1 h-7 pl-1.5 pr-2.5 rounded-full text-xs font-semibold font-body text-[#1c1c1e] whitespace-nowrap" style={{ backgroundColor: t.fondo }}>
      <span className="material-symbols-outlined leading-none text-[15px]">{t.icono}</span>
      {t.texto}
    </span>
  );
};

export const DashboardView: React.FC = () => {
  const app = useApp();
  const { ventas, devoluciones, turnos, movimientosFiado, productos, categorias, gastos, pagosProveedor, cuadres, clientes, configuracion, setActiveTab } = app;
  // Transferencias: solo se suman las confirmadas (las pendientes o que no llegaron se restan)
  const transferencias = usarTransferencias();
  const sinConfirmar = useMemo(() => sinConfirmarPorDia(transferencias.lista), [transferencias.lista]);
  const [periodo, setPeriodo] = useState<Periodo>('30');
  const { desde, hasta } = rangoDe(periodo);
  const banos = usarBanos(desde, hasta);
  const [aviso, setAviso] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);

  const datos = { ventas, devoluciones, turnos, movimientosFiado, productos, categorias, gastos, pagosProveedor, cuadres };
  const historial = useMemo(
    () => construirHistorial(desde, hasta, datos, banos.porDia),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [desde, hasta, ventas, devoluciones, turnos, movimientosFiado, productos, categorias, gastos, pagosProveedor, cuadres, banos.porDia]
  );

  const dias = historial.map((r) => r.fecha);
  const suma = (fn: (r: (typeof historial)[number]) => number) => historial.reduce((a, r) => a + fn(r), 0);
  const ventasDe = (r: (typeof historial)[number]) => Math.max(0, r.corte - (sinConfirmar[r.fecha] || 0));
  const ventasTotal = suma(ventasDe);
  const enRango = transferencias.lista.filter((t) => t.dia >= desde && t.dia <= hasta && t.origen === 'venta');
  const pendRango = enRango.filter((t) => t.estado === 'pendiente');
  const noLlegoRango = enRango.filter((t) => t.estado === 'no_llego');
  const pendientesPorVenta = useMemo(() => sinConfirmarPorVenta(transferencias.lista), [transferencias.lista]);
  const ganancia = useMemo(
    () => gananciaDe(ventas, productos, desde, hasta, devoluciones, pendientesPorVenta),
    [ventas, productos, desde, hasta, devoluciones, pendientesPorVenta]
  );
  // En el Dashboard los baños cuentan solo el precio del baño, sin los adicionales
  // (el Cuadre del día sí los suma, porque esa plata entra a la caja).
  const soloBano = (r: (typeof historial)[number]) => {
    const g = cuadres.find((c) => c.fecha === r.fecha);
    if (g && g.banos_origen === 'manual') return r.totalBanos;
    if (banos.porDiaSoloBano) return banos.porDiaSoloBano[r.fecha] || 0;
    if (g && g.banos_detalle && g.banos_detalle.some((b) => b.base !== undefined)) return g.banos_detalle.reduce((a, b) => a + (b.base ?? b.total), 0);
    return r.totalBanos;
  };
  const banosTotal = suma(soloBano);
  const gastosTotal = suma((r) => r.totalGastos);
  const ingreso = ventasTotal + banosTotal;
  const conDiferencia = historial.filter((r) => r.diferencia !== null);
  const descuadrados = conDiferencia.filter((r) => r.diferencia !== 0);
  const metodos = [
    { nombre: 'Efectivo', valor: suma((r) => r.efectivo.valor) },
    { nombre: 'Transferencias', valor: Math.max(0, suma((r) => r.transferencias.valor - (sinConfirmar[r.fecha] || 0))) },
    { nombre: 'Datáfono', valor: suma((r) => r.datafono.valor) },
    { nombre: 'Deben (fiado)', valor: suma((r) => r.deben.valor) },
  ];

  const descargar = async () => {
    setExportando(true);
    try {
      const dia = cuadreDelDia(hasta, datos, banos.porDia);
      const res = await exportarCuadreExcel({
        negocio: configuracion.nombre_negocio || 'NUNO Pet Shop',
        fecha: hasta,
        dia,
        desde,
        hasta,
        datos,
        clientes,
        banosDelDia: banos.banos.filter((b) => fechaLocal(b.fechaHora || '') === hasta),
        banosPorDia: banos.porDia,
        guardado: cuadres.find((c) => c.fecha === hasta),
      });
      if (res.ok) setAviso(`Excel guardado${res.ruta ? ` en ${res.ruta}` : ''}.`);
      else if (!res.cancelado) setAviso(res.error || 'No se pudo guardar el Excel.');
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className={`${tarjeta} p-2.5 pl-3 flex flex-wrap items-center justify-between gap-2`}>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Periodo">
          <Chip icono="date_range" color="#b8b5e1" />
          {PERIODOS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={periodo === p.id}
              onClick={() => setPeriodo(p.id)}
              className={`h-9 px-4 rounded-full text-sm font-headline font-bold cursor-pointer transition-colors ${
                periodo === p.id ? 'bg-[#1c1c1e] text-white shadow-[0_6px_14px_-6px_rgba(28,28,30,0.45)]' : 'bg-[#f2f3f8] text-[#1c1c1e] hover:bg-[#e2e8fb]'
              }`}
            >
              {p.texto}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {banos.cargando && !banos.porDia && <span className="text-xs text-gray-500">Trayendo baños…</span>}
          {!banos.cargando && !banos.porDia && (
            <span className="text-xs text-gray-500" title={banos.error || ''}>
              Baños: solo los de cuadres guardados
            </span>
          )}
          <button
            type="button"
            onClick={descargar}
            disabled={exportando}
            className="h-9 px-4 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white text-sm font-headline font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-lg">download</span>
            {exportando ? 'Preparando…' : 'Descargar Excel'}
          </button>
        </div>
      </div>

      {aviso && (
        <div role="status" className="rounded-2xl px-4 py-3 text-sm font-semibold bg-[#f2f3f8] text-[#1c1c1e] flex items-center gap-2">
          <span className="break-all">{aviso}</span>
          <button type="button" className="ml-auto cursor-pointer" aria-label="Cerrar aviso" onClick={() => setAviso(null)}>
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
      )}

      {(pendRango.length > 0 || noLlegoRango.length > 0) && (
        <div role="status" className="rounded-[26px] pl-1.5 pr-2 py-1.5 text-sm bg-[#fff4cc] text-[#5c4300] flex flex-wrap items-center gap-2.5">
          <Chip icono="account_balance" color="#ffffff" />
          <span>
            {pendRango.length > 0 && (
              <>
                Faltan por confirmar <strong>{plural(pendRango.length, 'transferencia')}</strong> ({formatCOP(pendRango.reduce((a, t) => a + t.monto, 0))})
              </>
            )}
            {pendRango.length > 0 && noLlegoRango.length > 0 && ' · '}
            {noLlegoRango.length > 0 && (
              <>
                <strong>{plural(noLlegoRango.length, 'transferencia')}</strong> no {noLlegoRango.length === 1 ? 'llegó' : 'llegaron'} ({formatCOP(noLlegoRango.reduce((a, t) => a + t.monto, 0))})
              </>
            )}
            . No están sumadas en las ventas.
          </span>
          {pendRango.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('transferencias')}
              className="ml-auto h-8 px-4 rounded-full bg-[#5c4300] hover:bg-[#3d2e00] text-white text-xs font-headline font-bold cursor-pointer"
            >
              Revisar ahora
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <Destacado fondo="#1c1c1e" tinta="#ffffff" chip="#a6dcd4" icono="storefront" titulo="Ventas de la tienda" valor={formatCOP(ventasTotal)} nota={plural(suma((r) => r.numeroVentas), 'venta')} />
        <Destacado
          fondo="#f6d066"
          chip="#ffffff"
          icono="savings"
          titulo="Ganancia de la tienda"
          valor={formatCOP(ganancia.ganancia)}
          nota={
            ganancia.sinCosto > 0
              ? `Sin contar ${formatCOP(ganancia.sinCosto)} de productos sin costo (${ganancia.nombresSinCosto.slice(0, 2).join(', ')}${ganancia.nombresSinCosto.length > 2 ? '…' : ''})`
              : ganancia.vendidoConCosto > 0
                ? `${Math.round((ganancia.ganancia / ganancia.vendidoConCosto) * 100)}% de lo vendido`
                : 'Lo cobrado menos lo que costó'
          }
        />
        <Destacado fondo="#a6dcd4" chip="#ffffff" icono="shower" titulo="Baños" valor={formatCOP(banosTotal)} nota="Solo el precio del baño, sin adicionales" />
        <Destacado
          fondo="#b8b5e1"
          chip="#ffffff"
          icono="trending_up"
          titulo="Ingreso total"
          valor={formatCOP(ingreso)}
          nota={dias.length ? `Promedio ${formatCOP(Math.round(ingreso / dias.length))} por día` : 'Ventas + baños'}
        />
        <Destacado
          fondo={descuadrados.length ? '#fadadd' : '#d8f5ef'}
          chip="#ffffff"
          icono={descuadrados.length ? 'rule' : 'verified'}
          titulo="Días que no cuadraron"
          valor={`${descuadrados.length} de ${conDiferencia.length}`}
          nota={descuadrados.length ? `Suma de diferencias: ${formatCOP(descuadrados.reduce((a, r) => a + (r.diferencia || 0), 0))}` : 'Todo cuadró'}
        />
      </div>

      <div className={`${tarjeta} p-5`}>
        <Encabezado icono="bar_chart" color="#a6dcd4" titulo="Ingresos por día" nota="Ventas de la tienda y baños, día por día" />
        <Leyenda
          series={[
            { nombre: 'Ventas de la tienda', color: COLORES_SERIE[0] },
            { nombre: 'Baños', color: COLORES_SERIE[1] },
          ]}
        />
        <ColumnasPorDia
          titulo="Ingresos por día"
          dias={dias}
          series={[
            { nombre: 'Ventas de la tienda', color: COLORES_SERIE[0], valores: historial.map(ventasDe) },
            { nombre: 'Baños', color: COLORES_SERIE[1], valores: historial.map(soloBano) },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${tarjeta} p-5`}>
          <Encabezado icono="payments" color="#b8b5e1" titulo="Cómo pagaron" />
          <BarrasHorizontales datos={metodos.filter((m) => m.valor > 0).sort((a, b) => b.valor - a.valor)} />
        </div>
        <div className={`${tarjeta} p-5`}>
          <Encabezado icono="category" color="#f6d066" titulo="Ventas por categoría" />
          <BarrasHorizontales datos={categoriasDelPeriodo(historial)} color={COLORES_SERIE[2]} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${tarjeta} p-5`}>
          <Encabezado icono="receipt_long" color="#fadadd" titulo="Gastos y proveedores por día" nota={<>Total: <b className="text-[#1c1c1e]">{formatCOP(gastosTotal)}</b> (lo que salió del cajón)</>} />
          <ColumnasPorDia
            titulo="Gastos por día"
            alto={200}
            dias={dias}
            series={[{ nombre: 'Gastos', color: COLORES_SERIE[6], valores: historial.map((r) => r.totalGastos) }]}
          />
        </div>
        <div className={`${tarjeta} p-5`}>
          <Encabezado icono="balance" color="#d8f5ef" titulo="Diferencia del cuadre por día" nota="Debe ser 0. Arriba: sobró plata · abajo: faltó." />
          <ColumnasPorDia
            titulo="Diferencia por día"
            alto={200}
            dias={conDiferencia.map((r) => r.fecha)}
            colorPorSigno={{ positivo: COLORES_SERIE[3], negativo: COLORES_SERIE[7] }}
            series={[{ nombre: 'Diferencia', color: COLORES_SERIE[7], valores: conDiferencia.map((r) => r.diferencia || 0) }]}
          />
        </div>
      </div>

      {/* Tabla: los mismos números de las gráficas */}
      <div className={`${tarjeta} p-5 overflow-x-auto`}>
        <Encabezado icono="table_rows" color="#e8e9ef" titulo="Día por día" nota="Los mismos números de las gráficas" />
        {historial.length === 0 ? (
          <p className="text-sm text-gray-500">No hay movimiento en este periodo.</p>
        ) : (
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-left text-xs font-semibold text-[#1c1c1e]/70 [&>th]:bg-[#f3f4f8] [&>th:first-child]:rounded-l-full [&>th:last-child]:rounded-r-full">
                <th className="py-2.5 pl-4 pr-2">Fecha</th>
                <th className="py-2.5 pr-2 text-right">Ventas</th>
                <th className="py-2.5 pr-2 text-right">Baños</th>
                <th className="py-2.5 pr-2 text-right">Gastos</th>
                <th className="py-2.5 pr-2 text-right">Restante</th>
                <th className="py-2.5 pr-2 text-right">Total</th>
                <th className="py-2.5 pr-4 text-right">Diferencia</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {[...historial].reverse().map((r) => (
                <tr key={r.fecha} className="border-b border-[#f0f1f5] last:border-0 hover:bg-[#f8f9fc] transition-colors">
                  <td className="py-2.5 pl-4 pr-2 font-body font-semibold">{r.fecha}</td>
                  <td className="py-2 pr-2 text-right">{formatCOP(ventasDe(r))}</td>
                  <td className="py-2 pr-2 text-right">{formatCOP(soloBano(r))}</td>
                  <td className="py-2 pr-2 text-right">{formatCOP(r.totalGastos)}</td>
                  <td className="py-2 pr-2 text-right">{formatCOP(r.restante)}</td>
                  <td className="py-2 pr-2 text-right">{formatCOP(r.total)}</td>
                  <td className="py-2 pr-2 text-right">
                    <PastillaDiferencia d={r.diferencia} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
