import React, { useState, useEffect, useRef } from 'react';
import { conPuntos, soloDigitos } from '../common/formulario';
import { useApp } from '../../context/AppContext';
import { usarBuscadorListo } from '../../hooks/usarBuscadorListo';
import { formatCOP, formatTelefono, formatDateConHora } from '../../utils/formatters';
import { PinGate } from '../common/PinGate';
import { avisar } from '../../utils/dialogos';

export const FiadosView: React.FC = () => {
  const {
    clientes,
    mascotas,
    getClienteSaldoFiado,
    getTotalSaldoFiadoPendiente,
    registrarDeudor,
    registrarAbonoFiado,
    setActiveTab,
    movimientosFiado,
    currentUser,
  } = useApp();

  // Cashiers must type the PIN every time they open Fiados
  const isAdminUser = currentUser?.rol === 'administrador';
  const [pinOk, setPinOk] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  // El cursor queda en el buscador: se escribe sin hacer clic
  const buscarRef = useRef<HTMLInputElement>(null);
  usarBuscadorListo(buscarRef);
  const [soloDeben, setSoloDeben] = useState(true);
  const [isFiadoModalOpen, setIsFiadoModalOpen] = useState(false);

  // Sidebar "Anotar fiado" button
  useEffect(() => {
    const onQuick = (e: Event) => {
      if ((e as CustomEvent).detail === 'fiados') setIsFiadoModalOpen(true);
    };
    window.addEventListener('nuno:quick-action', onQuick);
    return () => window.removeEventListener('nuno:quick-action', onQuick);
  }, []);
  // New Debtor Bottom Form State
  const [selectedClienteId, setSelectedClienteId] = useState<string | null>(null);
  const [formNombre, setFormNombre] = useState('');
  const [formTelefono, setFormTelefono] = useState('');
  const [formMontoInicial, setFormMontoInicial] = useState('0');
  const [formNotas, setFormNotas] = useState('');
  const [formMascotaNombre, setFormMascotaNombre] = useState('');
  const [formMascotaEspecie, setFormMascotaEspecie] = useState<'perro' | 'gato'>('perro');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [formNotification, setFormNotification] = useState<{ message: string; type: 'success' | 'info' } | null>(null);

  // Abono Modal State
  const [abonoClienteId, setAbonoClienteId] = useState<string | null>(null);
  const [abonoMonto, setAbonoMonto] = useState('');
  const [abonoNota, setAbonoNota] = useState('');
  const [abonoMetodo, setAbonoMetodo] = useState<'efectivo' | 'transferencia' | 'datafono'>('efectivo');
  const [abonoError, setAbonoError] = useState('');

  // Close the window once the debt is saved (the confirmation shows on the page)
  useEffect(() => {
    if (formNotification) setIsFiadoModalOpen(false);
  }, [formNotification]);

  const totalPendiente = getTotalSaldoFiadoPendiente();

  // Suggestions for autocomplete when typing client name
  const clientSuggestions = formNombre.trim() && !selectedClienteId
    ? clientes.filter((c) =>
        c.nombre_completo.toLowerCase().includes(formNombre.toLowerCase()) ||
        c.telefono.includes(formNombre)
      ).slice(0, 5)
    : [];

  const matchedClient = selectedClienteId
    ? clientes.find((c) => c.id === selectedClienteId)
    : null;
  const matchedClientPets = matchedClient
    ? mascotas.filter((m) => m.cliente_id === matchedClient.id)
    : [];
  const currentClientDebt = matchedClient
    ? getClienteSaldoFiado(matchedClient.id)
    : 0;

  // Handle choosing an existing client from suggestion dropdown
  const handleSelectClient = (c: typeof clientes[0]) => {
    setSelectedClienteId(c.id);
    setFormNombre(c.nombre_completo);
    // Autofill phone
    const cleanPhone = c.telefono.replace('+57 ', '').replace('+57', '').trim();
    setFormTelefono(cleanPhone);
    setShowSuggestions(false);
  };

  const handleClearSelectedClient = () => {
    setSelectedClienteId(null);
    setFormNombre('');
    setFormTelefono('');
    setFormMascotaNombre('');
    setShowSuggestions(false);
  };

  // Filter clients for table
  const debtorClients = clientes.filter((c) => {
    return (
      c.nombre_completo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.telefono.includes(searchQuery)
    );
  });

  const handleRegisterDebtor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNombre.trim() || !formTelefono.trim()) return;

    const monto = parseInt(formMontoInicial.replace(/\D/g, '') || '0', 10);
    const result = registrarDeudor(
      formNombre.trim(),
      formatTelefono(formTelefono.trim()),
      monto,
      formNotas.trim() || undefined,
      formMascotaNombre.trim() || undefined,
      formMascotaEspecie,
      selectedClienteId || undefined
    );

    setFormNotification({
      message: result.saldoAnterior > 0
        ? `¡Deuda actualizada! Se sumaron ${formatCOP(monto)} a ${result.cliente.nombre_completo}. Nuevo saldo total fiado: ${formatCOP(result.saldoNuevo)}.`
        : `¡Nuevo deudor y cliente registrado! ${result.cliente.nombre_completo} creado en el sistema con saldo inicial de ${formatCOP(result.saldoNuevo)}.`,
      type: 'success',
    });

    // Reset form
    setSelectedClienteId(null);
    setFormNombre('');
    setFormTelefono('');
    setFormMontoInicial('0');
    setFormNotas('');
    setFormMascotaNombre('');
    setShowSuggestions(false);
  };

  const handleConfirmAbono = (e: React.FormEvent) => {
    e.preventDefault();
    if (!abonoClienteId) return;

    const monto = parseInt(abonoMonto.replace(/\D/g, '') || '0', 10);
    const result = registrarAbonoFiado(abonoClienteId, monto, abonoNota.trim(), abonoMetodo);

    if (!result.success) {
      setAbonoError(result.error || 'Error al registrar el abono.');
      return;
    }

    setAbonoClienteId(null);
    setAbonoMonto('');
    setAbonoNota('');
    setAbonoError('');
  };

  const activeAbonoClient = abonoClienteId
    ? clientes.find((c) => c.id === abonoClienteId)
    : null;
  const activeAbonoSaldo = activeAbonoClient
    ? getClienteSaldoFiado(activeAbonoClient.id)
    : 0;

  // Opens the client's file in Clientes (ClientesView picks this up on mount)
  const openClienteFicha = (clienteId: string) => {
    try {
      sessionStorage.setItem('nuno_open_cliente_id', clienteId);
    } catch {}
    setActiveTab('clientes');
  };

  const card =
    'bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_1px_2px_rgba(14,28,46,0.04),0_10px_28px_-16px_rgba(14,28,46,0.18)]';
  const field =
    'w-full h-11 rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] px-4 text-sm text-[#0e1c2e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#86f2e4] transition-colors';
  const label = 'text-xs font-semibold text-gray-500 mb-1.5 block';
  const initialsOf = (name: string) =>
    name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  const lastMovDate = (clienteId: string, fallback?: string) => {
    const latest = (movimientosFiado || []).find((m) => m.cliente_id === clienteId);
    const d = latest?.creado_en || fallback;
    if (!d) return null;
    try {
      return new Date(d).toLocaleDateString('es-CO');
    } catch {
      return null;
    }
  };

  const debtorsCount = clientes.filter((c) => getClienteSaldoFiado(c.id) > 0).length;
  const lastAbono = (movimientosFiado || []).find((m) => m.tipo === 'abono');
  const visibleClients = debtorClients
    .filter((c) => !soloDeben || getClienteSaldoFiado(c.id) > 0)
    .sort((a, b) => getClienteSaldoFiado(b.id) - getClienteSaldoFiado(a.id));
  const montoNum = parseInt(formMontoInicial.replace(/\D/g, '') || '0', 10);

  if (!isAdminUser && !pinOk) return <PinGate onUnlock={() => setPinOk(true)} />;

  return (
    <div className="flex flex-col gap-6 font-body">
      {formNotification && (
        <div className="rounded-2xl bg-[#dcfce7] text-[#166534] px-4 py-3 flex items-start justify-between gap-3 text-sm">
          <div className="flex items-start gap-2">
            <span className="material-symbols-outlined text-lg">check_circle</span>
            <span className="font-semibold">{formNotification.message}</span>
          </div>
          <button
            onClick={() => setFormNotification(null)}
            className="w-6 h-6 rounded-full hover:bg-white/60 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={`${card} p-4 flex items-center gap-4`}>
          <span className="w-12 h-12 rounded-full bg-[#ffdad6] text-[#ba1a1a] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl">trending_up</span>
          </span>
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-gray-500">Te deben en total</span>
            <span className="block font-display font-bold text-2xl text-[#ba1a1a] truncate">{formatCOP(totalPendiente)}</span>
          </div>
        </div>
        <div className={`${card} p-4 flex items-center gap-4`}>
          <span className="w-12 h-12 rounded-full bg-[#fbcfe8]/60 text-[#765469] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl">group</span>
          </span>
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-gray-500">Clientes que deben</span>
            <span className="block font-display font-bold text-2xl text-[#0e1c2e]">{debtorsCount}</span>
          </div>
        </div>
        <div className={`${card} p-4 flex items-center gap-4`}>
          <span className="w-12 h-12 rounded-full bg-[#86f2e4]/40 text-[#006a61] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl">price_check</span>
          </span>
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-gray-500">Último pago</span>
            <span className="block font-display font-bold text-2xl text-[#006a61] truncate">
              {lastAbono ? formatCOP(lastAbono.monto) : '—'}
            </span>
            {lastAbono && (
              <span className="block text-[11px] text-gray-500 truncate">
                {clientes.find((c) => c.id === lastAbono.cliente_id)?.nombre_completo || 'Cliente'} · {formatDateConHora(lastAbono.creado_en)}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: who owes */}
        <section className={`${card} xl:col-span-7 flex flex-col overflow-hidden`}>
          <div className="p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#f8db42]/50 text-[#6b5a00] flex items-center justify-center">
                <span className="material-symbols-outlined text-xl">payments</span>
              </span>
              <h3 className="font-display font-bold text-base text-[#0e1c2e]">Quién te debe</h3>
            </div>
            <div className="flex items-center gap-2 flex-1 sm:flex-none min-w-0">
              <div className="relative flex-1 sm:w-56">
                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-lg pointer-events-none">
                  search
                </span>
                <input
                  ref={buscarRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar cliente..."
                  className={`${field} pl-10`}
                />
              </div>
              <div className="flex gap-1 p-1 rounded-full bg-[#f5f7fb] shrink-0">
                {[
                  { v: true, l: 'Deben' },
                  { v: false, l: 'Todos' },
                ].map((o) => (
                  <button
                    key={o.l}
                    type="button"
                    onClick={() => setSoloDeben(o.v)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                      soloDeben === o.v ? 'bg-white text-[#006a61] shadow-sm' : 'text-gray-500 hover:text-[#0e1c2e]'
                    }`}
                  >
                    {o.l}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {visibleClients.length === 0 ? (
            <div className="px-5 pb-10 pt-4 flex flex-col items-center gap-2 text-center">
              <span className="w-14 h-14 rounded-full bg-[#dcfce7] text-[#15803d] flex items-center justify-center">
                <span className="material-symbols-outlined text-3xl">check_circle</span>
              </span>
              <p className="font-semibold text-[#0e1c2e]">{searchQuery ? 'No encontramos a nadie' : 'Nadie te debe'}</p>
            </div>
          ) : (
            <div className="flex flex-col">
              {visibleClients.map((cli) => {
                const saldo = getClienteSaldoFiado(cli.id);
                const fecha = lastMovDate(cli.id, cli.creado_en);
                return (
                  <div
                    key={cli.id}
                    className="px-5 py-3 border-t border-[#eef0f5] flex items-center gap-3 hover:bg-[#f9fafe] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openClienteFicha(cli.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      title="Abrir su ficha en Clientes"
                    >
                      <span className="w-10 h-10 rounded-full bg-[#fbcfe8] text-[#765469] text-sm font-bold flex items-center justify-center shrink-0">
                        {initialsOf(cli.nombre_completo)}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-sm text-[#0e1c2e] truncate group-hover:text-[#006a61]">
                          {cli.nombre_completo}
                        </span>
                        <span className="block text-xs text-gray-500 truncate">
                          {cli.telefono}
                          {fecha && ` · ${fecha}`}
                        </span>
                      </span>
                    </button>

                    <span
                      className={`shrink-0 font-display font-bold text-base ${saldo > 0 ? 'text-[#ba1a1a]' : 'text-[#006a61]'}`}
                    >
                      {saldo > 0 ? formatCOP(saldo) : 'Al día'}
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {saldo > 0 && (
                        <button
                          onClick={() => {
                            setAbonoClienteId(cli.id);
                            setAbonoMonto(saldo.toString());
                            setAbonoNota('');
                            setAbonoMetodo('efectivo');
                            setAbonoError('');
                          }}
                          title="Anotar un pago"
                          className="h-9 px-3.5 rounded-full bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <span className="material-symbols-outlined text-base">attach_money</span>
                          Cobrar
                        </button>
                      )}
                      <button
                        onClick={() => openClienteFicha(cli.id)}
                        title="Abrir su ficha en Clientes"
                        className="w-9 h-9 rounded-full bg-[#f5f7fb] hover:bg-[#cddbf4] text-[#0e1c2e] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <span className="material-symbols-outlined text-lg">person_search</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Latest movements */}
        <section className={`${card} xl:col-span-5 flex flex-col overflow-hidden`}>
          <div className="p-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#cddbf4]/60 text-[#0e1c2e] flex items-center justify-center">
                <span className="material-symbols-outlined text-xl">receipt_long</span>
              </span>
              <h3 className="font-display font-bold text-base text-[#0e1c2e]">Últimos movimientos</h3>
            </div>
            <span className="rounded-full bg-[#f5f7fb] px-3 py-1 text-xs font-semibold text-gray-600">
              {(movimientosFiado || []).length}
            </span>
          </div>

          {!movimientosFiado || movimientosFiado.length === 0 ? (
            <div className="px-5 pb-12 pt-4 flex flex-col items-center gap-2 text-center">
              <span className="w-14 h-14 rounded-full bg-[#f8db42]/40 text-[#6b5a00] flex items-center justify-center">
                <span className="material-symbols-outlined text-3xl">receipt_long</span>
              </span>
              <p className="font-semibold text-[#0e1c2e]">Aún no hay fiados ni pagos</p>
              <p className="text-xs text-gray-500 max-w-xs">Aquí aparece cada fiado que anotes y cada abono que te hagan, con la fecha y quién lo registró.</p>
            </div>
          ) : (
            <div className="flex flex-col">
              {movimientosFiado.slice(0, 15).map((m) => {
                const clienteMatch = clientes.find((c) => c.id === m.cliente_id);
                const isAbono = m.tipo === 'abono';
                const isDevolucion = m.tipo === 'devolucion';
                return (
                  <div key={m.id} className="px-5 py-3 border-t border-[#eef0f5] flex items-center gap-3 hover:bg-[#f9fafe] transition-colors">
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        isAbono ? 'bg-[#dcfce7] text-[#15803d]' : isDevolucion ? 'bg-[#cddbf4]/60 text-[#0e1c2e]' : 'bg-[#ffdad6] text-[#ba1a1a]'
                      }`}
                    >
                      <span className="material-symbols-outlined text-xl">
                        {isAbono ? 'south_west' : isDevolucion ? 'undo' : 'north_east'}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {clienteMatch ? (
                          <button
                            type="button"
                            onClick={() => openClienteFicha(clienteMatch.id)}
                            className="font-semibold text-sm text-[#0e1c2e] hover:text-[#006a61] cursor-pointer truncate"
                            title="Abrir su ficha en Clientes"
                          >
                            {clienteMatch.nombre_completo}
                          </button>
                        ) : (
                          <span className="text-sm text-gray-400">Cliente {m.cliente_id}</span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isAbono ? 'bg-[#dcfce7] text-[#166534]' : isDevolucion ? 'bg-[#cddbf4] text-[#0e1c2e]' : 'bg-[#ffdad6] text-[#ba1a1a]'
                          }`}
                        >
                          {isAbono ? 'Pagó' : isDevolucion ? 'Devolución' : 'Fiado'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 truncate">
                        {m.nota || (isAbono ? 'Pago a la deuda' : 'Venta fiada')} · {formatDateConHora(m.creado_en)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-display font-bold ${
                        isAbono ? 'text-[#15803d]' : isDevolucion ? 'text-[#005049]' : 'text-[#ba1a1a]'
                      }`}
                    >
                      {isAbono ? '+' : '-'}
                      {formatCOP(m.monto)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* ADD DEBT WINDOW (opened from the sidebar button) */}
      {isFiadoModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFiadoModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/55 backdrop-blur-sm p-4 cursor-pointer"
        >
          <div className="w-full max-w-lg bg-white rounded-[28px] neo-shadow-xl p-6 flex flex-col gap-4 cursor-default max-h-[92vh] overflow-y-auto">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#f8db42] text-[#0e1c2e] flex items-center justify-center">
                <span className="material-symbols-outlined text-xl">edit_note</span>
              </span>
              <h3 className="font-display font-bold text-lg text-[#0e1c2e] flex-1">Anotar un fiado</h3>
              <button
                type="button"
                onClick={() => setIsFiadoModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#f5f7fb] hover:bg-[#ffdad6] text-[#0e1c2e] flex items-center justify-center cursor-pointer"
                title="Cerrar"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            {matchedClient && (
              <div className="rounded-2xl bg-[#f5f7fb] p-3 flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-[#fbcfe8] text-[#765469] text-sm font-bold flex items-center justify-center shrink-0">
                  {initialsOf(matchedClient.nombre_completo)}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block font-semibold text-sm text-[#0e1c2e] truncate">{matchedClient.nombre_completo}</span>
                  <span className="block text-xs text-gray-500 truncate">
                    Debe {formatCOP(currentClientDebt)}
                    {montoNum > 0 && (
                      <span className="text-[#ba1a1a] font-semibold"> → quedará en {formatCOP(currentClientDebt + montoNum)}</span>
                    )}
                  </span>
                  {matchedClientPets.length > 0 && (
                    <span className="block text-[11px] text-gray-400 truncate">
                      {matchedClientPets.map((p) => p.nombre).join(', ')}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleClearSelectedClient}
                  title="Cambiar de cliente"
                  className="w-8 h-8 rounded-full hover:bg-[#ffdad6] text-gray-400 hover:text-[#ba1a1a] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">close</span>
                </button>
              </div>
            )}

            <form onSubmit={handleRegisterDebtor} className="flex flex-col gap-3">
              <div className="relative">
                <label className={label}>¿A quién? *</label>
                <input
                  type="text"
                  required
                  placeholder="Busca o escribe un nombre nuevo..."
                  value={formNombre}
                  onChange={(e) => {
                    setFormNombre(e.target.value);
                    setShowSuggestions(true);
                    if (selectedClienteId) setSelectedClienteId(null);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  className={field}
                />
                {showSuggestions && clientSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl border border-[#e6e9f0] neo-shadow-md p-1.5 z-20 max-h-60 overflow-y-auto">
                    {clientSuggestions.map((c) => {
                      const pets = mascotas.filter((m) => m.cliente_id === c.id);
                      const saldo = getClienteSaldoFiado(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectClient(c)}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#f5f7fb] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="min-w-0">
                            <span className="block font-semibold text-sm text-[#0e1c2e] truncate">{c.nombre_completo}</span>
                            <span className="block text-[11px] text-gray-500 truncate">
                              {c.telefono}
                              {pets.length > 0 && ` · ${pets.map((p) => p.nombre).join(', ')}`}
                            </span>
                          </span>
                          <span className={`shrink-0 text-xs font-semibold ${saldo > 0 ? 'text-[#ba1a1a]' : 'text-[#006a61]'}`}>
                            {saldo > 0 ? `Debe ${formatCOP(saldo)}` : 'Al día'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={label}>Teléfono *</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400">+57</span>
                    <input
                      type="tel"
                      required
                      placeholder="3XX XXX XXXX"
                      value={formTelefono}
                      onChange={(e) => setFormTelefono(e.target.value)}
                      className={`${field} pl-12`}
                    />
                  </div>
                </div>
                <div>
                  <label className={label}>{selectedClienteId ? '¿Cuánto le fías? *' : '¿Cuánto debe? *'}</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#ba1a1a]">$</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      placeholder="0"
                      value={conPuntos(soloDigitos(formMontoInicial))}
                      onChange={(e) => setFormMontoInicial(soloDigitos(e.target.value))}
                      className={`${field} pl-8 text-right font-bold text-[#ba1a1a]`}
                    />
                  </div>
                </div>
              </div>

              {!selectedClienteId && (
                <div className="rounded-2xl bg-[#f5f7fb] p-3 flex flex-col gap-2.5">
                  <span className="text-xs font-semibold text-[#0e1c2e] flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-[#006a61]">pets</span>
                    Su mascota <span className="font-normal text-gray-500">(opcional)</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Nombre: Toby, Luna..."
                      value={formMascotaNombre}
                      onChange={(e) => setFormMascotaNombre(e.target.value)}
                      className={`${field} bg-white`}
                    />
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white border border-[#e6e9f0]">
                      {(['perro', 'gato'] as const).map((esp) => (
                        <button
                          key={esp}
                          type="button"
                          onClick={() => setFormMascotaEspecie(esp)}
                          className={`rounded-full text-sm font-semibold cursor-pointer transition-all ${
                            formMascotaEspecie === esp ? 'bg-[#86f2e4] text-[#00201d]' : 'text-gray-500 hover:text-[#0e1c2e]'
                          }`}
                        >
                          {esp === 'perro' ? 'Perro' : 'Gato'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className={label}>Nota (opcional)</label>
                <input
                  type="text"
                  placeholder="Qué se llevó o cuándo paga..."
                  value={formNotas}
                  onChange={(e) => setFormNotas(e.target.value)}
                  className={field}
                />
              </div>

              <button
                type="submit"
                className="mt-1 w-full py-3 rounded-full bg-[#0e1c2e] hover:bg-[#243144] text-white font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg">save</span>
                {selectedClienteId ? 'Sumar a lo que debe' : 'Guardar fiado'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* PAYMENT MODAL */}
      {abonoClienteId && activeAbonoClient && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAbonoClienteId(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/55 backdrop-blur-sm p-4 cursor-pointer"
        >
          <div className="w-full max-w-sm bg-white rounded-[28px] neo-shadow-xl flex flex-col cursor-default overflow-hidden">
            <div className="px-6 pt-6 pb-4 bg-[#86f2e4]/25 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-12 h-12 rounded-2xl bg-[#86f2e4] text-[#00201d] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-2xl">attach_money</span>
                </span>
                <div className="min-w-0">
                  <h4 className="font-display font-bold text-lg text-[#0e1c2e]">Anotar pago</h4>
                  <p className="text-xs text-[#0e1c2e]/60 truncate">{activeAbonoClient.nombre_completo}</p>
                </div>
              </div>
              <button
                onClick={() => setAbonoClienteId(null)}
                className="w-9 h-9 rounded-full bg-white hover:bg-[#ffdad6] text-[#0e1c2e] flex items-center justify-center shadow-sm cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            <form onSubmit={handleConfirmAbono} className="px-6 pb-6 pt-4 flex flex-col gap-4">
              <div className="rounded-2xl bg-[#ffdad6]/60 px-4 py-3 flex items-center justify-between">
                <span className="text-sm text-[#ba1a1a]">Debe</span>
                <strong className="font-display text-lg text-[#ba1a1a]">{formatCOP(activeAbonoSaldo)}</strong>
              </div>

              {abonoError && (
                <div className="rounded-2xl bg-[#ffdad6] text-[#ba1a1a] px-4 py-2 text-xs font-semibold">{abonoError}</div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-gray-500">¿Cuánto paga? *</label>
                  <button
                    type="button"
                    onClick={() => setAbonoMonto(activeAbonoSaldo.toString())}
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-[#006a61] hover:bg-[#86f2e4]/30 cursor-pointer"
                  >
                    Paga todo
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-gray-400">$</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={conPuntos(soloDigitos(abonoMonto))}
                    onChange={(e) => setAbonoMonto(soloDigitos(e.target.value))}
                    className={`${field} h-14 pl-8 text-right font-display font-bold text-xl`}
                  />
                </div>
              </div>

              <div>
                <label className={label}>¿Cómo pagó?</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['efectivo', 'Efectivo'],
                      ['transferencia', 'Transferencia'],
                      ['datafono', 'Datáfono'],
                    ] as const
                  ).map(([valor, texto]) => (
                    <button
                      key={valor}
                      type="button"
                      onClick={() => setAbonoMetodo(valor)}
                      className={`py-2 border-2 border-[#0e1c2e] font-headline font-bold text-xs cursor-pointer ${
                        abonoMetodo === valor ? 'bg-[#0e1c2e] text-white' : 'bg-white text-[#0e1c2e] hover:bg-gray-100'
                      }`}
                    >
                      {texto}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className={label}>Nota (opcional)</label>
                <input
                  type="text"
                  placeholder="Ej. Pagó la deuda de la semana pasada"
                  value={abonoNota}
                  onChange={(e) => setAbonoNota(e.target.value)}
                  className={field}
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAbonoClienteId(null)}
                  className="px-5 py-3 rounded-full bg-[#f5f7fb] hover:bg-[#eef0f5] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-full bg-[#006a61] hover:bg-[#005049] text-white font-semibold shadow-md cursor-pointer"
                >
                  Guardar pago
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
