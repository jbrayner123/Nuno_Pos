// Ventana con todo el detalle de un cierre de caja (ventas, pagos, diferencia).
import React from 'react';
import { useApp } from '../../context/AppContext';
import type { TurnoCaja } from '../../types';
import { formatCOP, formatDateConHora, formatDuracionTurno, formatDateCorto } from '../../utils/formatters';

export const DetalleCierre: React.FC<{ turno: TurnoCaja; onCerrar: () => void }> = ({ turno, onCerrar }) => {
  const { ventas, clientes, empleados } = useApp();
  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/75 backdrop-blur-sm p-3 md:p-6 font-body cursor-pointer overflow-y-auto animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border-[3px] border-[#1c1c1e] neo-shadow-2xl max-w-5xl xl:max-w-6xl w-full my-auto max-h-[92vh] overflow-y-auto cursor-default flex flex-col"
      >
        {/* Header - Limpio, profesional y sobrio (sin texto robótico) */}
        <div className="bg-[#1c1c1e] text-white px-5 py-4 border-b-[3px] border-[#1c1c1e] flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 bg-[#a6dcd4] border-2 border-white text-[#1c1c1e] flex items-center justify-center flex-shrink-0 font-bold">
              <span className="material-symbols-outlined text-xl">point_of_sale</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display font-black text-base md:text-lg uppercase tracking-tight truncate">
                  Cierre de caja del {formatDateCorto(turno.abierto_en)}
                </h3>
                <span className={`text-[10px] font-mono font-bold px-2 py-0.5 border ${
                  turno.estado === 'abierto'
                    ? 'bg-[#eff6ff] text-[#1e40af] border-[#3b82f6]'
                    : 'bg-[#dcfce7] text-[#14532d] border-[#16a34a]'
                }`}>
                  {turno.estado === 'abierto' ? 'En Curso' : 'Cerrado'}
                </span>
              </div>
              <p className="font-mono text-[11px] text-gray-300 truncate">
                {formatDateConHora(turno.abierto_en)}
                {turno.cerrado_en && ` — ${formatDateConHora(turno.cerrado_en)}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#1c1c1e] hover:bg-gray-100 border-2 border-white font-headline font-bold text-xs uppercase cursor-pointer transition-colors"
              title="Imprimir comprobante"
            >
              <span className="material-symbols-outlined text-base">print</span>
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              onClick={() => onCerrar()}
              className="w-8 h-8 bg-white text-[#1c1c1e] border-2 border-white font-black text-sm hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer transition-colors"
              title="Cerrar ventana"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 md:p-8 flex flex-col gap-5 text-xs">
          {(() => {
            const shiftSales = ventas.filter((v) => v.turno_id === turno.id);
            const completedSales = shiftSales.filter((v) => v.estado === 'completada');
            const totalVentasTurno = completedSales.reduce((sum, v) => sum + v.total, 0);

            // Flatten all individual payments
            const allPagos = completedSales.flatMap((v) =>
              v.pagos.map((p) => ({
                ...p,
                ventaNumero: v.numero,
                ventaHora: v.fecha_hora,
                clienteId: v.cliente_id,
              }))
            );

            const pagosEfectivo = allPagos.filter((p) => p.metodo === 'efectivo');
            const pagosTransferencia = allPagos.filter((p) => p.metodo === 'transferencia' || p.metodo === 'datafono');
            const pagosFiado = allPagos.filter((p) => p.metodo === 'fiado');

            const cobrosEfectivo = pagosEfectivo.reduce((sum, p) => sum + p.monto, 0);
            const cobrosTransferencia = pagosTransferencia.reduce((sum, p) => sum + p.monto, 0);
            const cobrosFiado = pagosFiado.reduce((sum, p) => sum + p.monto, 0);

            const baseInicial = turno.monto_inicial;
            const efectivoEsperado = turno.efectivo_esperado !== undefined
              ? turno.efectivo_esperado
              : (baseInicial + cobrosEfectivo);

            const efectivoContado = turno.efectivo_contado;
            const diferencia = efectivoContado !== undefined
              ? (efectivoContado - efectivoEsperado)
              : (turno.diferencia ?? 0);

            const emp = empleados.find((e) => e.id === turno.empleado_id);
            const cajeroNombre = emp?.nombre_completo || 'Cajero';
            const totalItemsVendidos = completedSales.reduce((sum, s) => sum + s.items.reduce((acc, i) => acc + i.cantidad, 0), 0);

            return (
              <>
                {/* 1. Resumen de Recaudo por Medios de Pago (Las 3 formas de ingreso + Total) */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {/* Efectivo */}
                  <div className="p-3.5 bg-white border-2 border-[#1c1c1e] neo-shadow-xs">
                    <div className="flex items-center justify-between text-gray-500 mb-1">
                      <span className="font-headline font-bold text-[11px] uppercase tracking-wider">En efectivo</span>
                      <span className="material-symbols-outlined text-base text-[#15803d]">payments</span>
                    </div>
                    <div className="font-mono font-black text-lg text-[#1c1c1e]">
                      {formatCOP(cobrosEfectivo)}
                    </div>
                    <span className="text-[10px] text-gray-500 font-mono">
                      {pagosEfectivo.length} {pagosEfectivo.length === 1 ? 'pago en gaveta' : 'pagos en gaveta'}
                    </span>
                  </div>

                  {/* Transferencias */}
                  <div className="p-3.5 bg-white border-2 border-[#1c1c1e] neo-shadow-xs">
                    <div className="flex items-center justify-between text-gray-500 mb-1">
                      <span className="font-headline font-bold text-[11px] uppercase tracking-wider">Transferencias y datáfono</span>
                      <span className="material-symbols-outlined text-base text-[#0284c7]">account_balance</span>
                    </div>
                    <div className="font-mono font-black text-lg text-[#0284c7]">
                      {formatCOP(cobrosTransferencia)}
                    </div>
                    <span className="text-[10px] text-gray-500 font-mono">
                      {pagosTransferencia.length} {pagosTransferencia.length === 1 ? 'pago' : 'pagos'} (bancos, Nequi o datáfono)
                    </span>
                  </div>

                  {/* Fiados */}
                  <div className="p-3.5 bg-white border-2 border-[#1c1c1e] neo-shadow-xs">
                    <div className="flex items-center justify-between text-gray-500 mb-1">
                      <span className="font-headline font-bold text-[11px] uppercase tracking-wider">Fiado</span>
                      <span className="material-symbols-outlined text-base text-[#b45309]">assignment_late</span>
                    </div>
                    <div className="font-mono font-black text-lg text-[#b45309]">
                      {formatCOP(cobrosFiado)}
                    </div>
                    <span className="text-[10px] text-gray-500 font-mono">
                      {pagosFiado.length} {pagosFiado.length === 1 ? 'crédito otorgado' : 'créditos otorgados'}
                    </span>
                  </div>

                  {/* Gran Total */}
                  <div className="p-3.5 bg-[#f2f3f8] border-2 border-[#1c1c1e] neo-shadow-xs">
                    <div className="flex items-center justify-between text-[#2f7d7d] mb-1">
                      <span className="font-headline font-bold text-[11px] uppercase tracking-wider">Total vendido</span>
                      <span className="material-symbols-outlined text-base">receipt_long</span>
                    </div>
                    <div className="font-mono font-black text-lg text-[#2f7d7d]">
                      {formatCOP(totalVentasTurno)}
                    </div>
                    <span className="text-[10px] text-gray-600 font-mono">
                      {completedSales.length} {completedSales.length === 1 ? 'factura completada' : 'facturas completadas'}
                    </span>
                  </div>
                </div>

                {/* 2. Cuadre de Gaveta de Efectivo + Datos del Cajero y Observaciones */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Cuadre de Efectivo Físico (2 columnas) */}
                  <div className="lg:col-span-2 bg-white border-2 border-[#1c1c1e] p-4 neo-shadow-xs">
                    <div className="flex items-center justify-between border-b-2 border-[#1c1c1e] pb-2 mb-3">
                      <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#1c1c1e]">
                        <span className="material-symbols-outlined text-base text-[#2f7d7d]">point_of_sale</span>
                        <span>¿Cuadró el efectivo?</span>
                      </div>
                      <span className="text-[10px] font-mono text-gray-500 font-bold">
                        Lo que debía haber vs lo contado
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                      <div className="p-2.5 bg-[#f5f6fa] border border-[#1c1c1e]">
                        <span className="text-[10px] text-gray-500 uppercase font-bold block">Empezó con</span>
                        <strong className="text-sm text-[#1c1c1e] block mt-0.5">{formatCOP(baseInicial)}</strong>
                      </div>

                      <div className="p-2.5 bg-[#f0fdf4] border border-[#16a34a]">
                        <span className="text-[10px] text-[#166534] uppercase font-bold block">+ Ventas en efectivo</span>
                        <strong className="text-sm text-[#15803d] block mt-0.5">+{formatCOP(cobrosEfectivo)}</strong>
                      </div>

                      <div className="p-2.5 bg-[#eff6ff] border border-[#2563eb]">
                        <span className="text-[10px] text-[#1e40af] uppercase font-bold block">= Debía haber</span>
                        <strong className="text-sm text-[#1d4ed8] block mt-0.5">{formatCOP(efectivoEsperado)}</strong>
                      </div>

                      <div className="p-2.5 bg-[#fefce8] border border-[#ca8a04]">
                        <span className="text-[10px] text-[#854d0e] uppercase font-bold block">Se contó</span>
                        <strong className="text-sm text-[#713f12] block mt-0.5">
                          {efectivoContado !== undefined ? formatCOP(efectivoContado) : 'En curso'}
                        </strong>
                      </div>
                    </div>

                    {/* Resultado del Cuadre */}
                    <div className="mt-3 p-2.5 bg-[#f5f6fa] border border-[#1c1c1e] flex items-center justify-between flex-wrap gap-2">
                      <span className="font-headline font-bold text-xs uppercase text-[#1c1c1e]">
                        Resultado:
                      </span>
                      {turno.estado === 'abierto' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#eff6ff] border border-[#3b82f6] text-[#1e40af] font-mono text-xs font-bold">
                          <span className="material-symbols-outlined text-sm animate-spin">sync</span>
                          Caja abierta
                        </span>
                      ) : diferencia === 0 ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#dcfce7] border border-[#16a34a] text-[#14532d] font-mono text-xs font-black">
                          <span className="material-symbols-outlined text-sm font-bold">check_circle</span>
                          ¡Cuadró exacto!
                        </span>
                      ) : diferencia > 0 ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#fef9c3] border border-[#ca8a04] text-[#713f12] font-mono text-xs font-black">
                          <span className="material-symbols-outlined text-sm font-bold">arrow_upward</span>
                          Sobró: +{formatCOP(diferencia)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#fee2e2] border border-[#dc2626] text-[#7f1d1d] font-mono text-xs font-black">
                          <span className="material-symbols-outlined text-sm font-bold">arrow_downward</span>
                          Faltó: {formatCOP(diferencia)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Cajero y Observaciones (1 columna) */}
                  <div className="bg-white border-2 border-[#1c1c1e] p-4 neo-shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2.5 border-b-2 border-[#1c1c1e] pb-2 mb-3">
                        <div className="w-8 h-8 bg-[#a6dcd4] border border-[#1c1c1e] rounded-full flex items-center justify-center font-display font-black text-xs text-[#1c1c1e]">
                          {cajeroNombre.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-500 font-bold block uppercase leading-none">Quién cerró</span>
                          <strong className="text-xs text-[#1c1c1e]">{cajeroNombre}</strong>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] text-gray-500 font-bold uppercase block mb-1">
                          Notas:
                        </span>
                        {turno.notas_cierre ? (
                          <p className="bg-[#fffbeb] border border-[#ca8a04] p-2.5 text-xs text-[#713f12] font-body italic leading-relaxed">
                            "{turno.notas_cierre}"
                          </p>
                        ) : (
                          <p className="bg-gray-50 border border-gray-300 p-2 text-xs text-gray-500 italic">
                            Sin notas.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 pt-2 border-t border-gray-200 font-mono text-[11px] text-gray-500 flex justify-between">
                      <span>Estuvo abierta:</span>
                      <strong className="text-[#1c1c1e]">
                        {formatDuracionTurno(turno.abierto_en, turno.cerrado_en)}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* 3. SECCIÓN DEDICADA: Transferencias y Fiados de ese día */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Panel 1: Transferencias Bancarias (Nequi / Daviplata / Bancos) */}
                  <div className="bg-white border-2 border-[#1c1c1e] p-4 neo-shadow-xs">
                    <div className="flex items-center justify-between border-b-2 border-[#1c1c1e] pb-2 mb-3">
                      <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#0284c7]">
                        <span className="material-symbols-outlined text-base">account_balance</span>
                        <span>Transferencias ({pagosTransferencia.length})</span>
                      </div>
                      <span className="font-mono text-xs font-black text-[#0284c7] bg-[#e0f2fe] px-2 py-0.5 border border-[#0284c7]">
                        Total: {formatCOP(cobrosTransferencia)}
                      </span>
                    </div>

                    {pagosTransferencia.length === 0 ? (
                      <div className="p-4 bg-gray-50 border border-dashed border-gray-300 text-center text-gray-500 font-mono text-xs">
                        No se recibieron pagos por transferencia en este turno.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-[#1c1c1e]">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-[#f2f3f8] font-headline uppercase text-[10px] border-b border-[#1c1c1e]">
                              <th className="p-2 border-r border-[#1c1c1e]">Factura</th>
                              <th className="p-2 border-r border-[#1c1c1e]">Cliente</th>
                              <th className="p-2 border-r border-[#1c1c1e]">Comprobante / Ref</th>
                              <th className="p-2 text-right">Monto</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagosTransferencia.map((p) => {
                              const cli = clientes.find((c) => c.id === p.clienteId);
                              return (
                                <tr key={p.id} className="border-b border-gray-200 hover:bg-gray-50">
                                  <td className="p-2 border-r border-gray-200 font-mono font-bold text-[#1c1c1e]">
                                    {p.ventaNumero}
                                  </td>
                                  <td className="p-2 border-r border-gray-200">
                                    {cli?.nombre_completo || 'Venta Mostrador'}
                                  </td>
                                  <td className="p-2 border-r border-gray-200 font-mono text-[11px] text-gray-600">
                                    {p.referencia || 'Nequi / Bancolombia'}
                                  </td>
                                  <td className="p-2 text-right font-mono font-bold text-[#0284c7]">
                                    {formatCOP(p.monto)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Panel 2: Fiados / Créditos Otorgados en el Turno */}
                  <div className="bg-white border-2 border-[#1c1c1e] p-4 neo-shadow-xs">
                    <div className="flex items-center justify-between border-b-2 border-[#1c1c1e] pb-2 mb-3">
                      <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#b45309]">
                        <span className="material-symbols-outlined text-base">assignment_late</span>
                        <span>Fiados ({pagosFiado.length})</span>
                      </div>
                      <span className="font-mono text-xs font-black text-[#b45309] bg-[#fef3c7] px-2 py-0.5 border border-[#ca8a04]">
                        Total Fiado: {formatCOP(cobrosFiado)}
                      </span>
                    </div>

                    {pagosFiado.length === 0 ? (
                      <div className="p-4 bg-gray-50 border border-dashed border-gray-300 text-center text-gray-500 font-mono text-xs">
                        No se registraron ventas fiadas en este turno.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-[#1c1c1e]">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-[#fef9c3] font-headline uppercase text-[10px] border-b border-[#1c1c1e]">
                              <th className="p-2 border-r border-[#1c1c1e]">Factura</th>
                              <th className="p-2 border-r border-[#1c1c1e]">Cliente con Deuda</th>
                              <th className="p-2 border-r border-[#1c1c1e]">Teléfono</th>
                              <th className="p-2 text-right">Saldo Fiado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagosFiado.map((p) => {
                              const cli = clientes.find((c) => c.id === p.clienteId);
                              return (
                                <tr key={p.id} className="border-b border-gray-200 hover:bg-gray-50">
                                  <td className="p-2 border-r border-gray-200 font-mono font-bold text-[#1c1c1e]">
                                    {p.ventaNumero}
                                  </td>
                                  <td className="p-2 border-r border-gray-200 font-semibold text-[#1c1c1e]">
                                    {cli?.nombre_completo || 'Cliente'}
                                  </td>
                                  <td className="p-2 border-r border-gray-200 font-mono text-[11px] text-gray-600">
                                    {cli?.telefono || '—'}
                                  </td>
                                  <td className="p-2 text-right font-mono font-bold text-[#b45309]">
                                    {formatCOP(p.monto)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Tabla Detallada de Facturación del Turno */}
                <div className="bg-white border-2 border-[#1c1c1e] p-4 neo-shadow-xs flex flex-col gap-2.5">
                  <div className="flex items-center justify-between border-b-2 border-[#1c1c1e] pb-2 flex-wrap gap-2">
                    <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#1c1c1e]">
                      <span className="material-symbols-outlined text-base text-[#2f7d7d]">receipt</span>
                      <span>Ventas de esta caja ({completedSales.length})</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-gray-600">
                      Productos vendidos: <strong>{totalItemsVendidos}</strong>
                    </span>
                  </div>

                  {shiftSales.length === 0 ? (
                    <div className="p-6 bg-gray-50 border border-dashed border-gray-300 text-center font-mono text-xs text-gray-500">
                      No se registraron ventas durante este turno.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-[#1c1c1e]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#1c1c1e] text-white font-headline uppercase text-[10px] tracking-wider border-b border-[#1c1c1e]">
                            <th className="p-2.5 border-r border-white/20">Factura</th>
                            <th className="p-2.5 border-r border-white/20">Hora</th>
                            <th className="p-2.5 border-r border-white/20">Cliente</th>
                            <th className="p-2.5 border-r border-white/20 text-center">Ítems</th>
                            <th className="p-2.5 border-r border-white/20">Medios de Pago</th>
                            <th className="p-2.5 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {shiftSales.map((s) => {
                            const cli = clientes.find((c) => c.id === s.cliente_id);
                            const d = new Date(s.fecha_hora);
                            let horaDisplay = s.fecha_hora.substring(11, 16);
                            if (!isNaN(d.getTime())) {
                              let h = d.getHours();
                              const m = d.getMinutes().toString().padStart(2, '0');
                              const ampm = h >= 12 ? 'p. m.' : 'a. m.';
                              h = h % 12 || 12;
                              horaDisplay = `${h}:${m} ${ampm}`;
                            }
                            const totalItems = s.items.reduce((sum, item) => sum + item.cantidad, 0);

                            return (
                              <tr key={s.id} className="border-b border-gray-200 hover:bg-[#f2f3f8]/40 transition-colors">
                                <td className="p-2 border-r border-gray-200 font-mono font-bold">
                                  {s.numero}
                                  {s.estado === 'anulada' && (
                                    <span className="ml-1 text-[9px] bg-red-100 text-red-700 px-1 border border-red-300 font-bold">
                                      ANULADA
                                    </span>
                                  )}
                                </td>
                                <td className="p-2 border-r border-gray-200 font-mono whitespace-nowrap text-gray-600">
                                  {horaDisplay}
                                </td>
                                <td className="p-2 border-r border-gray-200 font-semibold text-[#1c1c1e]">
                                  {cli ? cli.nombre_completo : 'Venta Mostrador'}
                                </td>
                                <td className="p-2 border-r border-gray-200 text-center font-mono">
                                  {totalItems}
                                </td>
                                <td className="p-2 border-r border-gray-200 font-mono">
                                  <div className="flex items-center gap-1 flex-wrap">
                                    {s.pagos.map((p) => (
                                      <span
                                        key={p.id}
                                        className={`inline-block px-1.5 py-0.2 text-[10px] font-bold uppercase border ${
                                          p.metodo === 'efectivo'
                                            ? 'bg-[#dcfce7] text-[#14532d] border-[#16a34a]'
                                            : p.metodo === 'transferencia'
                                            ? 'bg-[#e0f2fe] text-[#0369a1] border-[#0284c7]'
                                            : p.metodo === 'datafono'
                                            ? 'bg-[#ede9fe] text-[#5b21b6] border-[#7c3aed]'
                                            : 'bg-[#fef9c3] text-[#713f12] border-[#ca8a04]'
                                        }`}
                                      >
                                        {p.metodo === 'datafono' ? 'datáfono' : p.metodo} ({formatCOP(p.monto)})
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td className="p-2 text-right font-mono font-bold text-[#2f7d7d]">
                                  {formatCOP(s.total)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#f2f3f8] font-headline font-bold border-t-2 border-[#1c1c1e]">
                            <td colSpan={3} className="p-2.5 border-r border-[#1c1c1e] uppercase text-[11px]">
                              Total
                            </td>
                            <td className="p-2.5 border-r border-[#1c1c1e] text-center font-mono font-bold">
                              {totalItemsVendidos} ítems
                            </td>
                            <td className="p-2.5 border-r border-[#1c1c1e] font-mono text-[11px] text-gray-600">
                              {completedSales.length} facturas
                            </td>
                            <td className="p-2.5 text-right font-mono font-black text-sm text-[#2f7d7d]">
                              {formatCOP(totalVentasTurno)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t-2 border-[#1c1c1e]">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 bg-white hover:bg-gray-100 text-[#1c1c1e] border-2 border-[#1c1c1e] neo-shadow-xs font-headline font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5"
                  >
                    <span className="material-symbols-outlined text-base">print</span>
                    <span>Imprimir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCerrar()}
                    className="px-5 py-2 bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white border-2 border-[#1c1c1e] neo-shadow-xs font-headline font-bold text-xs uppercase cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5"
                  >
                    Cerrar
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
