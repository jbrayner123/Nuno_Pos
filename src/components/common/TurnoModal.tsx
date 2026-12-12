import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCOP, formatFechaLargaCaja, formatDateConHora } from '../../utils/formatters';

interface TurnoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TurnoModal: React.FC<TurnoModalProps> = ({ isOpen, onClose }) => {
  const { turnoActual, abrirTurno, cerrarTurno, currentUser, ventas, turnos } = useApp();

  const cerrados = turnos
    .filter((t) => t.estado === 'cerrado' && t.efectivo_contado !== undefined)
    .sort((a, b) => new Date(b.cerrado_en || b.abierto_en).getTime() - new Date(a.cerrado_en || a.abierto_en).getTime());
  const ultimoTurnoCerrado = cerrados[0];
  const baseSugerida = ultimoTurnoCerrado?.efectivo_contado ?? 200000;

  const [montoInicialInput, setMontoInicialInput] = useState(() => baseSugerida.toString());
  const [efectivoContadoInput, setEfectivoContadoInput] = useState('');
  const [notaCierre, setNotaCierre] = useState('');
  const [mode, setMode] = useState<'view' | 'close'>('view');
  const [errorMsg, setErrorMsg] = useState('');

  // Update suggested base whenever modal opens with no open shift
  useEffect(() => {
    if (isOpen && (!turnoActual || turnoActual.estado !== 'abierto')) {
      const cerradosList = turnos
        .filter((t) => t.estado === 'cerrado' && t.efectivo_contado !== undefined)
        .sort((a, b) => new Date(b.cerrado_en || b.abierto_en).getTime() - new Date(a.cerrado_en || a.abierto_en).getTime());
      const sugerido = cerradosList[0]?.efectivo_contado ?? 200000;
      setMontoInicialInput(sugerido.toString());
    }
  }, [isOpen, turnoActual, turnos]);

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

  const cobrosFiado = ventasTurno.reduce((acc, v) => {
    const p = v.pagos.find((pag) => pag.metodo === 'fiado');
    return acc + (p ? p.monto : 0);
  }, 0);

  const totalVentasTurno = ventasTurno.reduce((acc, v) => acc + v.total, 0);

  const efectivoEsperado = (turnoActual?.monto_inicial || 0) + cobrosEfectivo;
  const efectivoContadoNum = parseInt(efectivoContadoInput.replace(/\D/g, '') || '0', 10);
  const diferencia = efectivoContadoNum - efectivoEsperado;

  const handleAbrir = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(montoInicialInput.replace(/\D/g, '') || '0', 10);
    if (val < 0) {
      setErrorMsg('El monto inicial no puede ser negativo.');
      return;
    }
    abrirTurno(val);
    onClose();
  };

  const handleCerrar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!efectivoContadoInput) {
      setErrorMsg('Escribe cuánto efectivo contaste.');
      return;
    }
    if (diferencia !== 0 && !notaCierre.trim()) {
      setErrorMsg('La caja no cuadra: escribe una nota contando por qué.');
      return;
    }
    cerrarTurno(efectivoContadoNum, notaCierre);
    onClose();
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
                    Se empieza con lo del último cierre
                  </span>
                </div>
                <p className="text-[#0e1c2e] text-[11px] leading-snug">
                  Empiezas con <strong>el efectivo que se contó al cerrar la última vez</strong>, así todo cuadra.
                </p>
                {ultimoTurnoCerrado && (
                  <div className="mt-2.5 pt-2 border-t border-[#137333]/30 flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono text-[11px] text-[#0e1c2e]">
                      Último cierre (#{ultimoTurnoCerrado.id}):{' '}
                      <strong className="text-[#137333]">{formatCOP(ultimoTurnoCerrado.efectivo_contado || 0)}</strong>
                    </span>
                    {parseInt(montoInicialInput.replace(/\D/g, '') || '0', 10) !== ultimoTurnoCerrado.efectivo_contado && (
                      <button
                        type="button"
                        onClick={() => setMontoInicialInput((ultimoTurnoCerrado.efectivo_contado || 0).toString())}
                        className="text-[10px] font-mono font-bold bg-[#137333] text-white px-2 py-0.5 border border-[#0e1c2e] hover:bg-[#0b5324] cursor-pointer transition-colors"
                      >
                        Usar {formatCOP(ultimoTurnoCerrado.efectivo_contado || 0)}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="font-mono text-xs uppercase font-bold text-[#0e1c2e] block mb-1">
                  Quién abre la caja
                </label>
                <input
                  type="text"
                  disabled
                  value={currentUser?.nombre_completo || 'Empleado'}
                  className="w-full bg-[#e7eeff] border-2 border-[#0e1c2e] p-2.5 text-xs font-bold text-[#0e1c2e]"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="font-mono text-xs uppercase font-bold text-[#0e1c2e]">
                    ¿Con cuánto efectivo empiezas? *
                  </label>
                  {ultimoTurnoCerrado && (
                    <span className="font-mono text-[10px] text-gray-500">
                      Lo del último cierre
                    </span>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-sm text-[#0e1c2e]/70">
                    $
                  </span>
                  <input
                    type="number"
                    step="1000"
                    min="0"
                    required
                    value={montoInicialInput}
                    onChange={(e) => setMontoInicialInput(e.target.value)}
                    className="w-full bg-[#f9f9ff] border-[3px] border-[#0e1c2e] p-2.5 pl-8 text-right font-display font-black text-lg focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                  />
                </div>
              </div>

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
                  Cómo te pagaron ({ventasTurno.length} ventas)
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
                      <span className="material-symbols-outlined text-sm text-[#ba1a1a]">assignment</span>
                      Fiado:
                    </span>
                    <strong>{formatCOP(cobrosFiado)}</strong>
                  </div>
                  <div className="flex justify-between items-center pt-1 font-bold text-sm bg-[#f8db42]/20 px-2 py-1">
                    <span>Debería haber en la caja:</span>
                    <span className="text-[#006a61]">{formatCOP(efectivoEsperado)}</span>
                  </div>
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
                      ¿Cuánto efectivo hay? *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-sm">
                        $
                      </span>
                      <input
                        type="number"
                        step="1000"
                        min="0"
                        required
                        placeholder="Lo que contaste"
                        value={efectivoContadoInput}
                        onChange={(e) => setEfectivoContadoInput(e.target.value)}
                        className="w-full bg-[#f9f9ff] border-[3px] border-[#0e1c2e] p-2 pl-8 text-right font-display font-black text-base focus:ring-2 focus:ring-[#006a61]"
                      />
                    </div>
                  </div>

                  {efectivoContadoInput && (
                    <div
                      className={`p-2.5 border-2 border-[#0e1c2e] font-mono text-xs flex justify-between items-center ${
                        diferencia === 0
                          ? 'bg-[#86f2e4] text-[#00201d]'
                          : diferencia > 0
                          ? 'bg-[#f8db42] text-[#211b00]'
                          : 'bg-[#ffdad6] text-[#ba1a1a]'
                      }`}
                    >
                      <span>Diferencia:</span>
                      <strong className="text-sm">{formatCOP(diferencia)}</strong>
                    </div>
                  )}

                  {diferencia !== 0 && (
                    <div>
                      <label className="font-mono text-xs uppercase font-bold text-[#ba1a1a] block mb-1">
                        ¿Por qué no cuadra? *
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={notaCierre}
                        onChange={(e) => setNotaCierre(e.target.value)}
                        placeholder="Ej. Sobrante por redondeo / Faltante justificado..."
                        className="w-full bg-[#f9f9ff] border-2 border-[#0e1c2e] p-2 text-xs font-semibold focus:outline-none"
                      />
                    </div>
                  )}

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
                      Cerrar caja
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
