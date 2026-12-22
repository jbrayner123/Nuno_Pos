import React, { useState, useEffect } from 'react';
import { Aviso, CampoPrecio, Ventana, botonPrincipal, botonSuave, campo, etiqueta, soloDigitos } from './formulario';
import { useApp } from '../../context/AppContext';
import { formatCOP, formatFechaLargaCaja, formatDateConHora, plural } from '../../utils/formatters';
import { deudasSaldadasDelTurno } from '../../utils/deudasSaldadas';
import { cuentaDelCierre, diferenciaDelCierre } from '../../utils/cierre';
import { hoyLocal } from '../../utils/cuadre';
import { DENOMINACIONES, BASE_CAJA_POR_DEFECTO, totalConteo, limpiarConteo, esMoneda, type Conteo } from '../../utils/billetes';

const n = (d: string) => Number(d || '0');

interface TurnoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TurnoModal: React.FC<TurnoModalProps> = ({ isOpen, onClose }) => {
  const { turnoActual, abrirTurno, cerrarTurno, currentUser, ventas, configuracion, setActiveTab, movimientosFiado, clientes, devoluciones, gastos, pagosProveedor, addGasto } = useApp();

  const baseCaja = configuracion.base_caja ?? BASE_CAJA_POR_DEFECTO;
  // Abrir: solo con cuánto se abre, en billetes y en monedas
  const [billetes, setBilletes] = useState('');
  const [monedas, setMonedas] = useState('');
  const totalBase = n(billetes) + n(monedas);
  // Cerrar: se cuentan los billetes y monedas (o se escribe el total)
  const [conteo, setConteo] = useState<Conteo>({});
  const [escribirTotal, setEscribirTotal] = useState(false);
  const [efectivoContadoInput, setEfectivoContadoInput] = useState('');
  const [notaCierre, setNotaCierre] = useState('');
  const [sacadoInput, setSacadoInput] = useState('');
  const [banosInput, setBanosInput] = useState('');
  const [anotandoGasto, setAnotandoGasto] = useState(false);
  const [gastoDetalle, setGastoDetalle] = useState('');
  const [gastoValor, setGastoValor] = useState('');
  const [mode, setMode] = useState<'view' | 'close'>('view');
  const [errorMsg, setErrorMsg] = useState('');

  // Cada vez que se abre la ventana, todo empieza vacío
  useEffect(() => {
    if (!isOpen) return;
    setBilletes('');
    setMonedas('');
    setConteo({});
    setEscribirTotal(false);
    setEfectivoContadoInput('');
    setNotaCierre('');
    setSacadoInput('');
    setBanosInput('');
    setAnotandoGasto(false);
    setGastoDetalle('');
    setGastoValor('');
    setMode('view');
    setErrorMsg('');
  }, [isOpen]);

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
  const nombreCliente = (id: string) => clientes.find((c) => c.id === id)?.nombre_completo || 'Cliente';

  const totalContado = escribirTotal ? n(efectivoContadoInput) : totalConteo(conteo);
  // La caja siempre se cierra con la base fija y el resto se saca. Se compara todo: lo sacado y lo que se queda.
  const cuenta = isShiftOpen
    ? cuentaDelCierre({ turno: turnoActual, base: baseCaja, ventas, devoluciones, movimientosFiado, gastos, pagosProveedor, banosEfectivo: n(banosInput) })
    : null;
  const porSacar = cuenta?.porSacar ?? 0;
  const diferencia = cuenta ? diferenciaDelCierre(cuenta, n(sacadoInput), totalContado) : 0;
  const yaDijoTodo = totalContado > 0 && (sacadoInput !== '' || porSacar <= 0);

  const guardarGasto = () => {
    if (!gastoDetalle.trim() || n(gastoValor) <= 0) return setErrorMsg('Escribe en qué se gastó y cuánto.');
    if (!addGasto({ fecha: hoyLocal(), detalle: gastoDetalle, valor: n(gastoValor) })) return;
    setGastoDetalle('');
    setGastoValor('');
    setAnotandoGasto(false);
    setErrorMsg('');
  };
  const cambiar = (d: number, v: number) => setConteo((prev) => ({ ...prev, [String(d)]: Math.max(0, Math.min(9999, Math.floor(v) || 0)) }));

  const handleAbrir = (e: React.FormEvent) => {
    e.preventDefault();
    if (totalBase <= 0) {
      setErrorMsg('Escribe con cuánto abres la caja.');
      return;
    }
    abrirTurno(totalBase, { billetes: n(billetes), monedas: n(monedas) });
    onClose();
  };

  const handleCerrar = (e: React.FormEvent) => {
    e.preventDefault();
    if (totalContado <= 0 && !(escribirTotal && efectivoContadoInput === '0')) {
      setErrorMsg(escribirTotal ? 'Escribe cuánto efectivo contaste.' : 'Cuenta los billetes y monedas del cajón.');
      return;
    }
    if (sacadoInput === '' && porSacar > 0) {
      setErrorMsg('Escribe cuánto efectivo sacaste. Si no sacaste nada, escribe 0.');
      return;
    }
    if (anotandoGasto && (gastoDetalle.trim() || gastoValor)) {
      setErrorMsg('Tienes un gasto a medio anotar: guárdalo o cancélalo.');
      return;
    }
    const ok = cerrarTurno({
      quedo: totalContado,
      sacado: n(sacadoInput),
      banosEfectivo: n(banosInput),
      notas: notaCierre,
      conteo: escribirTotal ? undefined : limpiarConteo(conteo),
    });
    if (!ok) return;
    onClose();
    // El cuadre completo (con baños, gastos y proveedores) se hace en "Cuadre del día"
    setActiveTab('cuadre');
  };

  const fila = (icono: string, texto: string, valor: number, tono = 'text-[#1c1c1e]') => (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="flex items-center gap-2.5 text-sm text-[#4a4a52]">
        <span className="w-8 h-8 rounded-full bg-white flex items-center justify-center">
          <span className="material-symbols-outlined text-[18px] text-[#1c1c1e]">{icono}</span>
        </span>
        {texto}
      </span>
      <strong className={`font-mono text-sm ${tono}`}>{formatCOP(valor)}</strong>
    </div>
  );

  // Función (no componente) para que la casilla no pierda el cursor al escribir
  const contador = (d: number) => {
    const cant = conteo[String(d)] || 0;
    return (
      <div key={d} className={`flex items-center gap-2 rounded-2xl px-2.5 py-1.5 ${cant > 0 ? 'bg-[#a6dcd4]/40' : 'bg-[#f5f6fa]'}`}>
        <span className="flex-1 min-w-0 font-mono text-sm font-bold text-[#1c1c1e]">{formatCOP(d)}</span>
        <button type="button" onClick={() => cambiar(d, cant - 1)} aria-label={`Uno menos de ${formatCOP(d)}`} className="w-7 h-7 rounded-full bg-white hover:bg-[#ecedf2] flex items-center justify-center cursor-pointer">
          <span className="material-symbols-outlined text-base">remove</span>
        </button>
        <input
          inputMode="numeric"
          aria-label={`Cantidad de ${formatCOP(d)}`}
          value={cant === 0 ? '' : String(cant)}
          placeholder="0"
          onChange={(e) => cambiar(d, Number(soloDigitos(e.target.value, 4)))}
          onFocus={(e) => e.target.select()}
          className="w-12 h-8 rounded-xl bg-white text-center font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-[#489898]"
        />
        <button type="button" onClick={() => cambiar(d, cant + 1)} aria-label={`Uno más de ${formatCOP(d)}`} className="w-7 h-7 rounded-full bg-white hover:bg-[#ecedf2] flex items-center justify-center cursor-pointer">
          <span className="material-symbols-outlined text-base">add</span>
        </button>
      </div>
    );
  };

  if (!isShiftOpen) {
    return (
      <Ventana titulo="Abrir la caja" subtitulo={formatFechaLargaCaja()} icono="lock_open" onCerrar={onClose} ancho="max-w-lg">
        <form onSubmit={handleAbrir} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="h-9 px-3.5 rounded-full bg-[#f5f6fa] flex items-center gap-1.5 text-[#1c1c1e]">
              <span className="material-symbols-outlined text-base">person</span>
              Abre: <strong className="font-semibold">{currentUser?.nombre_completo || 'Empleado'}</strong>
            </span>
            <span className="h-9 px-3.5 rounded-full bg-[#f5f6fa] flex items-center gap-1.5 text-[#1c1c1e]">
              <span className="material-symbols-outlined text-base">savings</span>
              La base es de <strong className="font-semibold">{formatCOP(baseCaja)}</strong>
            </span>
          </div>
          <p className="text-sm text-[#6e6e76] -mb-1">¿Con cuánto abres la caja? Los billetes y monedas se cuentan al cerrar.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="abrir-billetes" className={etiqueta}>
                <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-sm">payments</span>En billetes</span>
              </label>
              <CampoPrecio id="abrir-billetes" valor={billetes} onCambiar={setBilletes} grande />
            </div>
            <div>
              <label htmlFor="abrir-monedas" className={etiqueta}>
                <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-sm">toll</span>En monedas</span>
              </label>
              <CampoPrecio id="abrir-monedas" valor={monedas} onCambiar={setMonedas} grande />
            </div>
          </div>
          <div className="rounded-[26px] bg-[#1c1c1e] text-white px-5 py-4 flex items-center justify-between">
            <span className="text-sm text-white/70">La caja abre con</span>
            <span className="font-display font-bold text-3xl">{formatCOP(totalBase)}</span>
          </div>
          {totalBase > 0 && totalBase !== baseCaja && (
            <Aviso tipo="cruce" icono="info">
              {totalBase < baseCaja ? 'Faltan' : 'Sobran'} {formatCOP(Math.abs(baseCaja - totalBase))} para la base de {formatCOP(baseCaja)}. Puedes abrir igual.
            </Aviso>
          )}
          {errorMsg && <Aviso tipo="error" icono="error">{errorMsg}</Aviso>}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={botonSuave}>Cancelar</button>
            <button type="submit" className={`${botonPrincipal} flex-1`}>
              <span className="material-symbols-outlined text-lg">lock_open</span>
              Abrir caja
            </button>
          </div>
        </form>
      </Ventana>
    );
  }

  const billetesLista = DENOMINACIONES.filter((d) => !esMoneda(d));
  const monedasLista = DENOMINACIONES.filter((d) => esMoneda(d));

  return (
    <Ventana
      titulo={mode === 'close' ? 'Cerrar la caja' : 'Tu caja de hoy'}
      subtitulo={`Abierta desde ${formatDateConHora(turnoActual.abierto_en)}`}
      icono={mode === 'close' ? 'lock' : 'point_of_sale'}
      onCerrar={onClose}
      ancho={mode === 'close' ? 'max-w-3xl' : 'max-w-lg'}
    >
      {mode === 'view' ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[26px] bg-[#b8b5e1] px-5 py-4">
              <p className="text-xs text-[#1c1c1e]/70">Empezó con</p>
              <p className="font-display font-bold text-2xl text-[#1c1c1e]">{formatCOP(turnoActual.monto_inicial)}</p>
              {(turnoActual.apertura_billetes !== undefined || turnoActual.apertura_monedas !== undefined) && (
                <p className="text-[11px] text-[#1c1c1e]/70 mt-0.5">
                  Billetes {formatCOP(turnoActual.apertura_billetes || 0)} · Monedas {formatCOP(turnoActual.apertura_monedas || 0)}
                </p>
              )}
            </div>
            <div className="rounded-[26px] bg-[#a6dcd4] px-5 py-4">
              <p className="text-xs text-[#1c1c1e]/70">Vendido hoy · {plural(ventasTurno.length, 'venta')}</p>
              <p className="font-display font-bold text-2xl text-[#1c1c1e]">{formatCOP(totalVentasTurno)}</p>
            </div>
          </div>

          <div className="rounded-[26px] bg-[#f5f6fa] px-4 py-2 divide-y divide-[#e8e9ef]">
            {fila('payments', 'En efectivo', cobrosEfectivo)}
            {fila('account_balance', 'Transferencias', cobrosTransferencia)}
            {fila('credit_card', 'Datáfono', cobrosDatafono)}
            {fila('receipt_long', 'Fiado', cobrosFiado, 'text-[#d9534f]')}
          </div>

          {deudas && deudas.lista.length > 0 && (
            <div className="rounded-[26px] bg-[#f5f6fa] px-4 py-3">
              <div className="flex justify-between items-baseline">
                <p className="text-sm font-semibold text-[#1c1c1e] flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">handshake</span>
                  Deudas saldadas ({deudas.lista.length})
                </p>
                <strong className="font-mono text-sm text-[#2f7d7d]">{formatCOP(deudas.total)}</strong>
              </div>
              <p className="text-[11px] text-[#6e6e76] mb-1">Pagos de fiados de otros días. No son venta de hoy.</p>
              {deudas.lista.map((m) => (
                <div key={m.id} className="flex justify-between items-center py-1 text-xs gap-2">
                  <span className="truncate">{nombreCliente(m.cliente_id)}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-[#6e6e76]">{m.metodo === 'transferencia' ? 'Transferencia' : m.metodo === 'datafono' ? 'Datáfono' : 'Efectivo'}</span>
                    <strong className="font-mono">{formatCOP(m.monto)}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-[26px] bg-[#1c1c1e] text-white px-5 py-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-white/70">Al cerrar, en el cajón queda</p>
              <p className="font-display font-bold text-2xl">{formatCOP(baseCaja)}</p>
            </div>
            <span className="text-[11px] font-semibold rounded-full bg-[#a6dcd4] text-[#1c1c1e] px-3 py-1">Base fija, siempre</span>
          </div>

          <p className="text-xs text-[#6e6e76] px-1">Al cerrar se abre el Cuadre del día: ahí se suman baños, gastos y proveedores.</p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={botonSuave}>Volver</button>
            <button type="button" onClick={() => setMode('close')} className="flex-1 h-12 rounded-full bg-[#fadadd] hover:bg-[#f7c6cc] text-[#1c1c1e] text-[15px] font-semibold flex items-center justify-center gap-2 cursor-pointer">
              <span className="material-symbols-outlined text-lg">lock</span>
              Cerrar la caja
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCerrar} className="flex flex-col gap-4">
          {/* 1. Cuánto hay que sacar */}
          <div className="grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-4 items-stretch" data-cuenta-cierre>
            <div className="rounded-[26px] bg-[#f5f6fa] px-4 py-2 divide-y divide-[#e8e9ef]">
              {cuenta && fila('payments', 'Ventas en efectivo', cuenta.ventas)}
              {cuenta && cuenta.deudas > 0 && fila('handshake', 'Fiados que pagaron en efectivo', cuenta.deudas)}
              <div className="flex items-center justify-between gap-3 py-2">
                <label htmlFor="cierre-banos" className="flex items-center gap-2.5 text-sm text-[#4a4a52]">
                  <span className="w-8 h-8 rounded-full bg-white flex items-center justify-center">
                    <span className="material-symbols-outlined text-[18px] text-[#1c1c1e]">shower</span>
                  </span>
                  Baños pagados en efectivo
                </label>
                <div className="w-32 shrink-0">
                  <CampoPrecio id="cierre-banos" valor={banosInput} onCambiar={setBanosInput} placeholder="0" />
                </div>
              </div>
              {cuenta && cuenta.devoluciones > 0 && fila('undo', 'Devoluciones en efectivo', -cuenta.devoluciones, 'text-[#d9534f]')}
              {cuenta && fila('receipt_long', 'Gastos pagados del cajón', cuenta.gastos ? -cuenta.gastos : 0, cuenta.gastos ? 'text-[#d9534f]' : undefined)}
              {cuenta && cuenta.inicial !== baseCaja && fila('lock_open', `Abriste con ${cuenta.inicial > baseCaja ? 'más' : 'menos'} de la base`, cuenta.inicial - baseCaja)}
              <div className="py-2">
                {anotandoGasto ? (
                  <div className="flex flex-col gap-2">
                    <input aria-label="En qué se gastó" value={gastoDetalle} onChange={(e) => setGastoDetalle(e.target.value)} placeholder="En qué se gastó" className={campo} />
                    <CampoPrecio id="cierre-gasto" valor={gastoValor} onCambiar={setGastoValor} placeholder="Cuánto" />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => { setAnotandoGasto(false); setGastoDetalle(''); setGastoValor(''); }} className="h-9 px-4 rounded-full bg-white text-[13px] font-semibold cursor-pointer">Cancelar</button>
                      <button type="button" onClick={guardarGasto} className="flex-1 h-9 rounded-full bg-[#a6dcd4] text-[13px] font-semibold text-[#1c1c1e] cursor-pointer">Guardar gasto</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setAnotandoGasto(true)} className="text-[13px] font-semibold text-[#2f7d7d] flex items-center gap-1 cursor-pointer">
                    <span className="material-symbols-outlined text-base">add</span>
                    ¿Falta un gasto del cajón? Anótalo aquí
                  </button>
                )}
              </div>
            </div>
            <div className="rounded-[26px] bg-[#a6dcd4] px-5 py-4 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs text-[#1c1c1e]/70">{porSacar >= 0 ? 'Debes sacar' : 'Para completar la base debes meter'}</p>
                <p className="font-display font-bold text-4xl text-[#1c1c1e]" data-por-sacar>{formatCOP(Math.abs(porSacar))}</p>
                <p className="text-xs text-[#1c1c1e]/70 mt-1">Así quedan {formatCOP(baseCaja)} en el cajón.</p>
              </div>
              {porSacar >= 0 && (
                <div>
                  <label htmlFor="cierre-sacado" className="text-sm font-semibold text-[#1c1c1e] block mb-1.5">¿Cuánto sacaste de verdad?</label>
                  <CampoPrecio id="cierre-sacado" valor={sacadoInput} onCambiar={setSacadoInput} placeholder="Cuéntalo y escríbelo" grande />
                </div>
              )}
            </div>
          </div>

          {/* 2. Lo que se queda */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm text-[#6e6e76]">
              {escribirTotal ? 'Escribe' : 'Cuenta'} lo que queda en el cajón: siempre debe ser <strong className="text-[#1c1c1e]">{formatCOP(baseCaja)}</strong>.
            </p>
            <button
              type="button"
              onClick={() => setEscribirTotal(!escribirTotal)}
              className="h-9 px-3.5 rounded-full bg-[#f5f6fa] hover:bg-[#ecedf2] text-[13px] font-semibold text-[#1c1c1e] flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">{escribirTotal ? 'grid_view' : 'edit'}</span>
              {escribirTotal ? 'Mejor contar billete por billete' : 'Prefiero escribir el total'}
            </button>
          </div>

          {escribirTotal ? (
            <div>
              <label htmlFor="cierre-total" className={etiqueta}>Lo que se queda en el cajón</label>
              <CampoPrecio id="cierre-total" valor={efectivoContadoInput} onCambiar={setEfectivoContadoInput} placeholder="Lo que contaste" grande />
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-bold uppercase tracking-wide text-[#6e6e76] px-1 flex items-center gap-1"><span className="material-symbols-outlined text-sm">payments</span>Billetes</p>
                {billetesLista.map(contador)}
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-bold uppercase tracking-wide text-[#6e6e76] px-1 flex items-center gap-1"><span className="material-symbols-outlined text-sm">toll</span>Monedas</p>
                {monedasLista.map(contador)}
              </div>
            </div>
          )}

          <div className="rounded-[26px] bg-[#1c1c1e] text-white px-5 py-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-white/70">Se queda en el cajón</p>
              <p className="font-display font-bold text-3xl">{formatCOP(totalContado)}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-white/70">Debe quedar {formatCOP(baseCaja)}</p>
              {yaDijoTodo && (
                <span
                  data-diferencia-cierre
                  className={`inline-flex mt-1 h-8 px-3.5 rounded-full items-center text-sm font-bold ${
                    diferencia === 0 ? 'bg-[#a6dcd4] text-[#1c1c1e]' : diferencia > 0 ? 'bg-[#f6d066] text-[#1c1c1e]' : 'bg-[#fadadd] text-[#7a3b46]'
                  }`}
                >
                  {diferencia === 0 ? 'Cuadra exacto' : diferencia > 0 ? `Sobran ${formatCOP(diferencia)}` : `Faltan ${formatCOP(-diferencia)}`}
                </span>
              )}
            </div>
          </div>

          {yaDijoTodo && diferencia !== 0 && (
            <Aviso tipo="cruce" icono="info">
              {diferencia < 0
                ? 'Entre lo que sacaste y lo que quedó falta plata. Vuelve a contar y mira si faltó anotar un gasto. Si no aparece, cierra igual y deja una nota.'
                : 'Hay más plata de la que debía. Mira si faltó anotar baños en efectivo o el pago de un fiado. Si no aparece, cierra igual y deja una nota.'}
            </Aviso>
          )}

          <div>
            <label htmlFor="cierre-nota" className={etiqueta}>Nota (opcional)</label>
            <textarea id="cierre-nota" rows={2} value={notaCierre} onChange={(e) => setNotaCierre(e.target.value)} placeholder="Algo que quieras dejar anotado del día…" className={`${campo} h-auto py-2.5`} />
          </div>
          {errorMsg && <Aviso tipo="error" icono="error">{errorMsg}</Aviso>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode('view')} className={botonSuave}>Atrás</button>
            <button type="submit" className={`${botonPrincipal} flex-1`}>
              <span className="material-symbols-outlined text-lg">lock</span>
              Cerrar caja e ir al cuadre
            </button>
          </div>
        </form>
      )}
    </Ventana>
  );
};
