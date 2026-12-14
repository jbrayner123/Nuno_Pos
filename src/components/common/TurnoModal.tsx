import React, { useState, useEffect } from 'react';
import { conPuntos, soloDigitos } from './formulario';
import { useApp } from '../../context/AppContext';
import { formatCOP, formatFechaLargaCaja, formatDateConHora, plural } from '../../utils/formatters';
import { deudasSaldadasDelTurno } from '../../utils/deudasSaldadas';
import { DENOMINACIONES, BASE_CAJA_POR_DEFECTO, totalConteo, limpiarConteo, esMoneda, type Conteo } from '../../utils/billetes';

interface TurnoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TurnoModal: React.FC<TurnoModalProps> = ({ isOpen, onClose }) => {
  const { turnoActual, abrirTurno, cerrarTurno, currentUser, ventas, configuracion, setActiveTab, movimientosFiado, clientes, devoluciones } = useApp();

  const baseCaja = configuracion.base_caja ?? BASE_CAJA_POR_DEFECTO;
  const [conteo, setConteo] = useState<Conteo>({});
  const totalBase = totalConteo(conteo);
  const [efectivoContadoInput, setEfectivoContadoInput] = useState('');
  const [notaCierre, setNotaCierre] = useState('');
  const [mode, setMode] = useState<'view' | 'close'>('view');
  const [errorMsg, setErrorMsg] = useState('');

  // Cada vez que se abre la ventana para abrir caja, el conteo empieza vacío
  useEffect(() => {
    if (isOpen && (!turnoActual || turnoActual.estado !== 'abierto')) {
      setConteo({});
      setErrorMsg('');
    }
  }, [isOpen, turnoActual]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isShiftOpen = turnoActual && turnoActual.estado === 'abierto';

  // Calculations for current shift
  const ventasTurno = isShiftOpen
    ? ventas.filter((v) => v.turno_id === turnoActual.id && v.estado === 'completada')
    : [];

  const cobrosEfectivo = ventasTurno.reduce((acc, v) => {
    const p = v.pagos.find((pag) => pag.metodo === 'efectivo');
    return acc + (p ? p.monto : 0);
  }, 0);

  const cobrosTransferencia = ventasTurno.reduce((acc, v) => {
    const p = v.pagos.find((pag) => pag.metodo === 'transferencia');
    return acc + (p ? p.monto : 0);
  }, 0);

  const cobrosDatafono = ventasTurno.reduce((acc, v) => {
    const p = v.pagos.find((pag) => pag.metodo === 'datafono');
    return acc + (p ? p.monto : 0);
  }, 0);

  const cobrosFiado = ventasTurno.reduce((acc, v) => {
    const p = v.pagos.find((pag) => pag.metodo === 'fiado');
    return acc + (p ? p.monto : 0);
  }, 0);

  const totalVentasTurno = ventasTurno.reduce((acc, v) => acc + v.total, 0);
  // Deudas saldadas: pagos de fiados de otros días. No son venta de hoy, van aparte.
  const deudas = isShiftOpen ? deudasSaldadasDelTurno(movimientosFiado, turnoActual) : null;
  const devolucionesEfectivo = isShiftOpen
    ? devoluciones.filter((d) => d.turno_id === turnoActual.id && d.metodo_reembolso === 'efectivo').reduce((a, d) => a + d.total, 0)
    : 0;
  const efectivoEsperado = isShiftOpen ? turnoActual.monto_inicial + cobrosEfectivo + (deudas?.efectivo || 0) - devolucionesEfectivo : 0;
  const nombreCliente = (id: string) => clientes.find((c) => c.id === id)?.nombre_completo || 'Cliente';

  const efectivoContadoNum = parseInt(efectivoContadoInput.replace(/\D/g, '') || '0', 10);

  const handleAbrir = (e: React.FormEvent) => {
    e.preventDefault();
    if (totalBase <= 0) {
      setErrorMsg('Cuenta los billetes y monedas de la base antes de abrir.');
      return;
    }
    abrirTurno(totalBase, limpiarConteo(conteo));
    onClose();
  };

  const handleCerrar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!efectivoContadoInput) {
      setErrorMsg('Escribe cuánto efectivo contaste.');
      return;
    }
    cerrarTurno(efectivoContadoNum, notaCierre);
    onClose();
    // El cuadre completo (con baños, gastos y proveedores) se hace en "Cuadre del día"
    setActiveTab('cuadre');
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto font-body cursor-pointer"
    >
      <div className="w-full max-w-lg bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl overflow-hidden flex flex-col my-auto cursor-default">
        {/* Header */}
        <div className="bg-[#86f2e4] border-b-[3px] border-[#0e1c2e] p-4 flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[#006a61] text-2xl fill-1">
              point_of_sale
            </span>
            <div>
              <h3 className="font-display font-black text-lg text-[#00201d] uppercase">
                {isShiftOpen ? 'Tu caja de hoy' : 'Abrir la caja'}
              </h3>
              <p className="font-mono text-xs text-[#005049]">
                {formatFechaLargaCaja()}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center bg-white hover:bg-[#ffdad6] text-[#ba1a1a] border-2 border-[#0e1c2e] neo-shadow-sm transition-colors"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-5">
          {errorMsg && (
            <div className="p-3 bg-[#ffdad6] border-2 border-[#ba1a1a] text-[#ba1a1a] text-xs font-mono font-bold flex items-center gap-2">
              <span className="material-symbols-outlined text-base">error</span>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* If No Open Shift -> Form to Open */}
          {!isShiftOpen ? (
            <form onSubmit={handleAbrir} className="flex flex-col gap-4">
              <div className="bg-[#e6f4ea] border-2 border-[#137333] p-3 text-xs leading-relaxed">
                <div className="flex items-center gap-1.5 mb-1 text-[#137333]">
                  <span className="material-symbols-outlined text-base">account_balance_wallet</span>
                  <span className="font-headline font-black uppercase text-xs">
                    La base es de {formatCOP(baseCaja)}
                  </span>
                </div>
                <p className="text-[#0e1c2e] text-[11px] leading-snug">
                  Cuenta los billetes y monedas que hay en el cajón y escribe <strong>cuántos hay de cada uno</strong>.
                </p>
              </div>

              <div className="text-[11px] font-mono text-[#0e1c2e]">
                Abre: <strong>{currentUser?.nombre_completo || 'Empleado'}</strong>
              </div>

              <div className="border-2 border-[#0e1c2e]">
                <div className="grid grid-cols-[1fr_90px_1fr] bg-[#f0f3ff] border-b-2 border-[#0e1c2e] px-3 py-1.5 font-mono text-[10px] font-bold uppercase text-[#0e1c2e]/70">
                  <span>Billete / moneda</span>
                  <span className="text-center">Cuántos</span>
                  <span className="text-right">Suma</span>
                </div>
                <div className="max-h-[38vh] overflow-y-auto">
                  {DENOMINACIONES.map((d) => {
                    const cant = conteo[String(d)] || 0;
                    return (
                      <div
                        key={d}
                        className="grid grid-cols-[1fr_90px_1fr] items-center px-3 py-1 border-b border-gray-200 font-mono text-xs"
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-sm text-[#006a61]">
                            {esMoneda(d) ? 'toll' : 'payments'}
                          </span>
                          {formatCOP(d)}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          aria-label={`Cantidad de ${formatCOP(d)}`}
                          value={cant === 0 ? '' : cant}
                          placeholder="0"
                          onChange={(e) => {
                            const n = Math.max(0, Math.floor(Number(e.target.value) || 0));
                            setConteo((prev) => ({ ...prev, [String(d)]: n }));
                          }}
                          className="w-full bg-[#f9f9ff] border-2 border-[#0e1c2e] px-2 py-1 text-center font-bold focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                        />
                        <span className={`text-right ${cant > 0 ? 'font-bold text-[#0e1c2e]' : 'text-gray-400'}`}>
                          {formatCOP(d * cant)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div
                  className={`flex justify-between items-center px-3 py-2 border-t-2 border-[#0e1c2e] font-mono text-sm font-bold ${
                    totalBase === baseCaja ? 'bg-[#86f2e4] text-[#00201d]' : 'bg-[#f8db42] text-[#211b00]'
                  }`}
                >
                  <span>Total contado</span>
                  <span className="font-display font-black text-lg">{formatCOP(totalBase)}</span>
                </div>
              </div>

              {totalBase > 0 && totalBase !== baseCaja && (
                <div className="p-2.5 bg-[#fff7d6] border-2 border-[#0e1c2e] font-mono text-[11px] text-[#713f12] flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">warning</span>
                  <span>
                    {totalBase < baseCaja ? 'Faltan' : 'Sobran'} {formatCOP(Math.abs(baseCaja - totalBase))} para la base de{' '}
                    {formatCOP(baseCaja)}. Puedes abrir igual: se guarda lo que contaste.
                  </span>
                </div>
              )}

              <button
                type="submit"
                className="mt-2 w-full bg-[#006a61] hover:bg-[#005049] text-white border-[3px] border-[#0e1c2e] neo-shadow py-3 font-headline font-black text-sm uppercase flex items-center justify-center gap-2 cursor-pointer active:translate-x-0.5 active:translate-y-0.5"
              >
                <span className="material-symbols-outlined text-lg">lock_open</span>
                Abrir caja
              </button>
            </form>
          ) : (
            /* Shift is currently Open: View summary or Close */
            <div className="flex flex-col gap-4">
              {/* Turno Info Card */}
              <div className="bg-[#f0f3ff] border-2 border-[#0e1c2e] p-4 neo-shadow-sm">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <span className="font-mono text-xs text-[#0e1c2e]/70 block">Estado</span>
                    <span className="inline-flex items-center gap-1.5 bg-[#86f2e4] border border-[#0e1c2e] px-2 py-0.5 font-mono text-xs font-bold text-[#00201d]">
                      <span className="w-2 h-2 rounded-full bg-[#006a61]" /> Caja abierta
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-xs text-[#0e1c2e]/70 block">Abierta desde</span>
                    <span className="font-mono text-xs font-bold">
                      {formatDateConHora(turnoActual.abierto_en)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-dashed border-[#0e1c2e]/30 font-mono text-xs">
                  <div>
                    <span className="text-[#0e1c2e]/60 text-[11px] block">Empezó con</span>
                    <strong className="text-sm">{formatCOP(turnoActual.monto_inicial)}</strong>
                  </div>
                  <div>
                    <span className="text-[#0e1c2e]/60 text-[11px] block">Vendido hoy</span>
                    <strong className="text-sm text-[#006a61]">{formatCOP(totalVentasTurno)}</strong>
                  </div>
                </div>
              </div>

              {/* Breakdown by Payment Method */}
              <div className="border-2 border-[#0e1c2e] p-3 text-xs">
                <p className="font-headline font-bold text-xs mb-2 text-[#0e1c2e] uppercase">
                  Cómo te pagaron ({plural(ventasTurno.length, 'venta')})
                </p>
                <div className="flex flex-col gap-1.5 font-mono">
                  <div className="flex justify-between items-center py-1 border-b border-gray-200">
                    <span className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm text-[#006a61]">payments</span>
                      En efectivo:
                    </span>
                    <strong>{formatCOP(cobrosEfectivo)}</strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-gray-200">
                    <span className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm text-[#006a61]">account_balance</span>
                      Transferencias:
                    </span>
                    <strong>{formatCOP(cobrosTransferencia)}</strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-gray-200">
                    <span className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm text-[#006a61]">credit_card</span>
                      Datáfono:
                    </span>
                    <strong>{formatCOP(cobrosDatafono)}</strong>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-gray-200">
                    <span className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm text-[#ba1a1a]">assignment</span>
                      Fiado:
                    </span>
                    <strong>{formatCOP(cobrosFiado)}</strong>
                  </div>
                  <p className="pt-1 text-[10px] text-[#0e1c2e]/70 leading-snug">
                    Al cerrar se abre el <strong>Cuadre del día</strong>: ahí se suman baños, gastos y proveedores.
                  </p>
                </div>
              </div>

              {/* Deudas saldadas: aparte de las ventas */}
              {deudas && deudas.lista.length > 0 && (
                <div className="border-2 border-[#0e1c2e] bg-[#f4fbf9] p-3 text-xs">
                  <div className="flex justify-between items-baseline mb-1">
                    <p className="font-headline font-bold text-xs text-[#0e1c2e] uppercase flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm text-[#006a61]">handshake</span>
                      Deudas saldadas ({deudas.lista.length})
                    </p>
                    <strong className="font-mono text-sm text-[#006a61]">{formatCOP(deudas.total)}</strong>
                  </div>
                  <p className="text-[10px] text-[#0e1c2e]/70 leading-snug mb-2">
                    Pagos de fiados de otros días. No son venta de hoy; lo que pagaron en efectivo está en el cajón.
                  </p>
                  <div className="flex flex-col font-mono">
                    {deudas.lista.map((m) => (
                      <div key={m.id} className="flex justify-between items-center py-1 border-b border-gray-200 gap-2">
                        <span className="truncate">{nombreCliente(m.cliente_id)}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-[#0e1c2e]/60">
                            {m.metodo === 'transferencia' ? 'Transferencia' : m.metodo === 'datafono' ? 'Datáfono' : 'Efectivo'}
                          </span>
                          <strong>{formatCOP(m.monto)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Lo que debe haber en el cajón */}
              <div className="border-2 border-[#0e1c2e] p-3 text-xs font-mono flex flex-col gap-1">
                <div className="flex justify-between"><span>Base</span><span>{formatCOP(turnoActual.monto_inicial)}</span></div>
                <div className="flex justify-between"><span>+ Ventas en efectivo</span><span>{formatCOP(cobrosEfectivo)}</span></div>
                {deudas && deudas.efectivo > 0 && (
                  <div className="flex justify-between text-[#006a61]"><span>+ Deudas saldadas en efectivo</span><span>{formatCOP(deudas.efectivo)}</span></div>
                )}
                {devolucionesEfectivo > 0 && (
                  <div className="flex justify-between text-[#ba1a1a]"><span>− Devoluciones en efectivo</span><span>{formatCOP(devolucionesEfectivo)}</span></div>
                )}
                <div className="flex justify-between pt-1 mt-1 border-t-2 border-[#0e1c2e] font-bold text-sm">
                  <span>Debe haber en el cajón</span>
                  <span>{formatCOP(efectivoEsperado)}</span>
                </div>
              </div>

              {/* Mode switch or Closing form */}
              {mode === 'view' ? (
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setMode('close')}
                    className="flex-1 bg-[#ffdad6] hover:bg-[#ffb4ab] text-[#ba1a1a] border-[3px] border-[#0e1c2e] neo-shadow py-2.5 font-headline font-black text-xs uppercase flex items-center justify-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-base">lock</span>
                    Cerrar la caja
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 bg-white border-[3px] border-[#0e1c2e] neo-shadow font-headline font-bold text-xs uppercase"
                  >
                    Cerrar
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCerrar} className="flex flex-col gap-3 pt-2 border-t-2 border-[#0e1c2e]">
                  <p className="font-headline font-bold text-sm text-[#ba1a1a] uppercase">
                    Cuenta el efectivo
                  </p>

                  <div>
                    <label className="font-mono text-xs uppercase font-bold text-[#0e1c2e] block mb-1">
                      ¿Cuánto efectivo hay en total en el cajón? (con la base) *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-sm">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        placeholder="Lo que contaste"
                        value={conPuntos(soloDigitos(efectivoContadoInput))}
                        onChange={(e) => setEfectivoContadoInput(soloDigitos(e.target.value))}
                        className="w-full bg-[#f9f9ff] border-[3px] border-[#0e1c2e] p-2 pl-8 text-right font-display font-black text-base focus:ring-2 focus:ring-[#006a61]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-mono text-xs uppercase font-bold text-[#0e1c2e] block mb-1">
                      Nota (opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={notaCierre}
                      onChange={(e) => setNotaCierre(e.target.value)}
                      placeholder="Algo que quieras dejar anotado del día..."
                      className="w-full bg-[#f9f9ff] border-2 border-[#0e1c2e] p-2 text-xs font-semibold focus:outline-none"
                    />
                  </div>

                  <div className="flex gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => setMode('view')}
                      className="px-3 py-2 bg-white border-2 border-[#0e1c2e] text-xs font-bold font-mono"
                    >
                      Atrás
                    </button>
                    <button
                      type="submit"
                      className="flex-1 bg-[#ba1a1a] hover:bg-[#93000a] text-white border-[3px] border-[#0e1c2e] neo-shadow py-2.5 font-headline font-black text-xs uppercase"
                    >
                      Cerrar caja e ir al cuadre
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
