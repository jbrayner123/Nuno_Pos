import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCOP } from '../../utils/formatters';
import { calcularCuadre, fechaLocal, hoyLocal, type ResultadoCuadre } from '../../utils/cuadre';
import { sumarDias } from '../../utils/historial';
import { textoMetodo } from '../../utils/excelCuadre';
import { usarBanos } from './usarBanos';
import { usarTransferencias } from '../../hooks/usarTransferencias';
import { exportarCuadreExcel } from './exportar';
import { NeoDatePicker } from '../common/NeoDatePicker';
import { NeoSelect } from '../common/NeoSelect';
import type { CajaProveedor, MetodoProveedor } from '../../types';
import { confirmar } from '../../utils/dialogos';
import { conPuntos, soloDigitos } from '../common/formulario';
import { Chip, Destacado, tarjeta } from './piezasVisuales';

const campo =
  'w-full h-10 rounded-2xl bg-[#f5f6fa] border border-[#ecedf2] px-3 text-sm text-[#1c1c1e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#a6dcd4] transition-colors';
const etiqueta = 'text-xs font-semibold text-gray-500 mb-1 block';
const botonPrincipal =
  'h-10 px-4 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white font-headline font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-[0_6px_14px_-6px_rgba(28,28,30,0.45)]';
const botonSuave =
  'h-10 px-4 rounded-full bg-[#f2f3f8] hover:bg-[#e2e8fb] text-[#1c1c1e] font-headline font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors';
const ficha = 'bg-white rounded-2xl px-3 py-2.5 shadow-[0_1px_2px_rgba(28,28,30,0.06)]';

const aNumero = (t: string) => Math.max(0, parseInt(t.replace(/\D/g, '') || '0', 10));

/** Panel hundido donde van las filas. */
const Lista: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="rounded-[24px] bg-[#f3f4f8] p-1.5 flex flex-col gap-1.5 shadow-[inset_0_1px_3px_rgba(28,28,30,0.06)]">{children}</div>
);

/** Una fila: ficha blanca, o franja de color si es un total. */
const Fila: React.FC<{
  texto: React.ReactNode;
  valor: React.ReactNode;
  nota?: string;
  icono?: string;
  color?: string;
  total?: 'oscuro' | 'color';
  fondo?: string;
}> = ({ texto, valor, nota, icono, color = '#e8e9ef', total, fondo }) => {
  if (total)
    return (
      <div
        className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-3 ${total === 'oscuro' ? 'bg-[#1c1c1e] text-white shadow-[0_8px_18px_-10px_rgba(28,28,30,0.6)]' : 'text-[#1c1c1e]'}`}
        style={total === 'color' ? { backgroundColor: fondo ?? '#a6dcd4' } : undefined}
      >
        <span className="text-sm font-bold">{texto}</span>
        <span className="font-display font-bold text-lg whitespace-nowrap">{valor}</span>
      </div>
    );
  return (
    <div className={`${ficha} flex items-center justify-between gap-3`}>
      <div className="flex items-center gap-2.5 min-w-0">
        {icono && <Chip icono={icono} color={color} />}
        <div className="min-w-0">
          <span className="text-sm font-medium text-[#1c1c1e]">{texto}</span>
          {nota && <span className="block text-[11px] text-gray-500 leading-snug">{nota}</span>}
        </div>
      </div>
      <span className="font-mono text-sm font-semibold text-[#1c1c1e] whitespace-nowrap">{valor}</span>
    </div>
  );
};

const Titulo: React.FC<{ icono: string; texto: string; color?: string; extra?: React.ReactNode }> = ({ icono, texto, color = '#e8e9ef', extra }) => (
  <div className="flex items-center justify-between gap-2 mb-3">
    <h3 className="font-display font-bold text-[17px] text-[#1c1c1e] flex items-center gap-2.5">
      <Chip icono={icono} color={color} tam="md" />
      {texto}
    </h3>
    {extra}
  </div>
);

export const CuadreView: React.FC = () => {
  const {
    ventas,
    devoluciones,
    turnos,
    movimientosFiado,
    productos,
    categorias,
    gastos,
    pagosProveedor,
    cuadres,
    clientes,
    configuracion,
    currentUser,
    addGasto,
    borrarGasto,
    addPagoProveedor,
    borrarPagoProveedor,
    guardarCuadre,
  } = useApp();

  const [fecha, setFecha] = useState(hoyLocal());
  const { lista: listaTransf } = usarTransferencias();
  const transfPendientes = listaTransf.filter((t) => t.dia === fecha && t.estado === 'pendiente').length;
  const guardado = cuadres.find((c) => c.fecha === fecha);
  const banos = usarBanos(fecha, fecha);

  // Baños: en vivo desde Nuno-Baños, o escrito a mano
  const [banosManualTexto, setBanosManualTexto] = useState<string | null>(null);
  const [preferencia, setPreferencia] = useState<'auto' | 'manual' | 'vivo'>('auto');
  const sinVivo = !banos.cargando && !banos.porDia;
  const usarManual =
    sinVivo || preferencia === 'manual' || (preferencia === 'auto' && guardado?.banos_origen === 'manual');
  const totalBanosVivo = banos.porDia ? banos.porDia[fecha] || 0 : 0;
  const totalBanos = usarManual
    ? banosManualTexto !== null
      ? aNumero(banosManualTexto)
      : guardado?.total_banos ?? 0
    : totalBanosVivo;

  // Correcciones de transferencias y datáfono
  const [transfTexto, setTransfTexto] = useState<string | null>(null);
  const [datafonoTexto, setDatafonoTexto] = useState<string | null>(null);
  const transferenciasManual = transfTexto !== null ? aNumero(transfTexto) : guardado?.transferencias;
  const datafonoManual = datafonoTexto !== null ? aNumero(datafonoTexto) : guardado?.datafono;
  // De los baños, cuánto se pagó en efectivo
  const [banosEfTexto, setBanosEfTexto] = useState<string | null>(null);
  const banosEfectivo = banosEfTexto !== null ? aNumero(banosEfTexto) : guardado?.banos_efectivo;

  const datos = { ventas, devoluciones, turnos, movimientosFiado, productos, categorias, gastos, pagosProveedor, cuadres };
  const r: ResultadoCuadre = useMemo(
    () =>
      calcularCuadre({
        fecha,
        ventas,
        devoluciones,
        turnos,
        movimientosFiado,
        productos,
        categorias,
        gastos,
        pagosProveedor,
        totalBanos,
        transferenciasManual,
        datafonoManual,
        banosEfectivo,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fecha, ventas, devoluciones, turnos, movimientosFiado, productos, categorias, gastos, pagosProveedor, totalBanos, transferenciasManual, datafonoManual, banosEfectivo]
  );

  const cambiarFecha = (f: string) => {
    if (!f) return;
    setFecha(f);
    setBanosManualTexto(null);
    setPreferencia('auto');
    setTransfTexto(null);
    setDatafonoTexto(null);
    setBanosEfTexto(null);
    setAviso(null);
  };

  // Formularios
  const [gDetalle, setGDetalle] = useState('');
  const [gValor, setGValor] = useState('');
  const [pNombre, setPNombre] = useState('');
  const [pCaja, setPCaja] = useState<CajaProveedor>('menor');
  const [pMetodo, setPMetodo] = useState<MetodoProveedor>('efectivo');
  const [pValor, setPValor] = useState('');
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [exportando, setExportando] = useState(false);

  const gastosDia = gastos.filter((g) => g.fecha === fecha);
  const proveedoresDia = pagosProveedor.filter((p) => p.fecha === fecha);
  const abonosDia = movimientosFiado.filter((m) => m.tipo === 'abono' && !m.devolucion_id && fechaLocal(m.creado_en) === fecha);
  const nombreCliente = (id: string) => clientes.find((c) => c.id === id)?.nombre_completo || 'Cliente';
  const esAdmin = currentUser?.rol === 'administrador';
  const esHoy = fecha === hoyLocal();

  const agregarGasto = (e: React.FormEvent) => {
    e.preventDefault();
    const valor = aNumero(gValor);
    if (!gDetalle.trim() || valor <= 0) {
      setAviso({ tipo: 'error', texto: 'Escribe en qué se gastó y cuánto.' });
      return;
    }
    if (addGasto({ fecha, detalle: gDetalle, valor })) {
      setGDetalle('');
      setGValor('');
      setAviso(null);
    }
  };

  const agregarProveedor = (e: React.FormEvent) => {
    e.preventDefault();
    const valor = aNumero(pValor);
    if (!pNombre.trim() || valor <= 0) {
      setAviso({ tipo: 'error', texto: 'Escribe el proveedor y el valor pagado.' });
      return;
    }
    if (addPagoProveedor({ fecha, proveedor: pNombre, caja: pCaja, metodo: pMetodo, valor })) {
      setPNombre('');
      setPValor('');
      setAviso(null);
    }
  };

  // Con los baños en vivo se guarda solo cuando ya llegó lo último
  const esperaBanos = !usarManual && banos.cargando;
  const guardar = () => {
    if (esperaBanos) return;
    const ok = guardarCuadre({
      fecha,
      total_banos: totalBanos,
      banos_origen: usarManual ? 'manual' : 'nuno-banos',
      banos_detalle: usarManual ? [] : banos.banos.filter((b) => fechaLocal(b.fechaHora || '') === fecha),
      ...(transferenciasManual !== undefined ? { transferencias: transferenciasManual } : {}),
      ...(datafonoManual !== undefined ? { datafono: datafonoManual } : {}),
      ...(banosEfectivo !== undefined ? { banos_efectivo: banosEfectivo } : {}),
      resumen: {
        corte: r.corte,
        restante: r.restante,
        total: r.total,
        diferencia: r.diferencia,
        efectivo: r.efectivo.valor,
        transferencias: r.transferencias.valor,
        datafono: r.datafono.valor,
        deben: r.deben.valor,
        gastos: r.totalGastos,
      },
    });
    if (ok) setAviso({ tipo: 'ok', texto: 'Cuadre guardado.' });
  };

  const descargar = async () => {
    setExportando(true);
    try {
      const desde = `${fecha.slice(0, 8)}01`;
      const res = await exportarCuadreExcel({
        negocio: configuracion.nombre_negocio || 'NUNO Pet Shop',
        fecha,
        dia: r,
        desde,
        hasta: fecha,
        datos,
        clientes,
        banosDelDia: usarManual ? [] : banos.banos.filter((b) => fechaLocal(b.fechaHora || '') === fecha),
        banosPorDia: banos.porDia,
        guardado: usarManual ? { ...(guardado || ({} as any)), banos_origen: 'manual', total_banos: totalBanos } : guardado,
      });
      if (res.ok) setAviso({ tipo: 'ok', texto: `Excel guardado${res.ruta ? ` en ${res.ruta}` : ''}.` });
      else if (!res.cancelado) setAviso({ tipo: 'error', texto: res.error || 'No se pudo guardar el Excel.' });
    } finally {
      setExportando(false);
    }
  };

  const banosDelDia = banos.banos.filter((b) => fechaLocal(b.fechaHora || '') === fecha);
  const dif = r.diferencia;
  const tonoDif =
    dif === null
      ? { fondo: '#e9e8f7', chip: '#ffffff', icono: 'hourglass_empty', nota: 'Se calcula al cerrar la caja' }
      : dif === 0
        ? { fondo: '#a6dcd4', chip: '#ffffff', icono: 'verified', nota: '¡La caja cuadra!' }
        : dif > 0
          ? { fondo: '#f6d066', chip: '#ffffff', icono: 'trending_up', nota: 'Sobra plata' }
          : { fondo: '#fadadd', chip: '#ffffff', icono: 'trending_down', nota: 'Falta plata' };

  return (
    <div className="flex flex-col gap-6 pb-10">
      {/* Barra superior: fecha y acciones */}
      <div className={`${tarjeta} p-4 flex flex-wrap items-end justify-between gap-3`}>
        <div className="flex items-end gap-2 flex-wrap">
          <div>
            <label className={etiqueta} htmlFor="fecha-cuadre">
              Día del cuadre
            </label>
            <div className="flex items-center gap-1.5">
              <button type="button" className={botonSuave} aria-label="Día anterior" onClick={() => cambiarFecha(sumarDias(fecha, -1))}>
                <span className="material-symbols-outlined text-lg">chevron_left</span>
              </button>
              <NeoDatePicker
                id="fecha-cuadre"
                value={fecha}
                maxDate={hoyLocal()}
                onChange={(d) => d && cambiarFecha(d)}
                className="w-52"
              />
              <button
                type="button"
                className={botonSuave}
                aria-label="Día siguiente"
                disabled={esHoy}
                onClick={() => cambiarFecha(sumarDias(fecha, 1))}
              >
                <span className="material-symbols-outlined text-lg">chevron_right</span>
              </button>
              {!esHoy && (
                <button type="button" className={botonSuave} onClick={() => cambiarFecha(hoyLocal())}>
                  Hoy
                </button>
              )}
            </div>
          </div>
          {guardado && (
            <span className="h-10 px-3 rounded-full bg-[#d8f5ef] text-[#256565] text-xs font-bold flex items-center gap-1">
              <span className="material-symbols-outlined text-base">task_alt</span>
              Guardado
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" className={botonSuave} onClick={descargar} disabled={exportando}>
            <span className="material-symbols-outlined text-lg">download</span>
            {exportando ? 'Preparando…' : 'Descargar Excel'}
          </button>
          <button type="button" className={botonPrincipal} onClick={guardar} disabled={esperaBanos} title={esperaBanos ? 'Trayendo los baños de Nuno-Baños…' : undefined}>
            <span className="material-symbols-outlined text-lg">save</span>
            Guardar cuadre
          </button>
        </div>
      </div>

      {aviso && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-3 text-sm font-semibold flex items-center gap-2 ${
            aviso.tipo === 'ok' ? 'bg-[#d8f5ef] text-[#256565]' : 'bg-[#ffe1e1] text-[#8a1010]'
          }`}
        >
          <span className="material-symbols-outlined text-lg">{aviso.tipo === 'ok' ? 'check_circle' : 'error'}</span>
          <span className="break-all">{aviso.texto}</span>
          <button type="button" className="ml-auto cursor-pointer" aria-label="Cerrar aviso" onClick={() => setAviso(null)}>
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
      )}

      {r.cajaAbierta && (
        <div className="rounded-full pl-1.5 pr-4 py-1.5 text-sm bg-[#fff4cc] text-[#6b4e00] flex items-center gap-2.5">
          <Chip icono="lock_open" color="#ffffff" />
          La caja de este día sigue abierta. Ciérrala (contando el efectivo) para ver la diferencia.
        </div>
      )}
      {!r.hayTurnos && (
        <div className="rounded-full pl-1.5 pr-4 py-1.5 text-sm bg-[#e9e8f7] text-[#1c1c1e] flex items-center gap-2.5">
          <Chip icono="info" color="#ffffff" />
          Este día no se abrió la caja: no hay efectivo contado para comparar.
        </div>
      )}

      {/* Lo más importante, arriba */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Destacado titulo="Restante o entrada" valor={formatCOP(r.restante)} nota="Ventas + baños − gastos" icono="savings" fondo="#1c1c1e" tinta="#ffffff" chip="#a6dcd4" />
        <Destacado titulo="Lo que hay" valor={formatCOP(r.total)} nota="Efectivo + transferencias + datáfono + fiado" icono="account_balance_wallet" fondo="#a6dcd4" chip="#ffffff" />
        <Destacado titulo="Diferencia" valor={dif === null ? '—' : formatCOP(dif)} nota={tonoDif.nota} icono={tonoDif.icono} fondo={tonoDif.fondo} chip={tonoDif.chip} />
      </div>

      {/* Resultado */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-5">
        <div className={`${tarjeta} p-5`}>
          <Titulo icono="calculate" texto="Cuadre" color="#b8b5e1" />
          <Lista>
          <Fila icono="point_of_sale" color="#e9e8f7" texto="Total del corte de caja" valor={formatCOP(r.corte)} nota={`${r.numeroVentas} ${r.numeroVentas === 1 ? 'venta' : 'ventas'}, menos devoluciones`} />
          <Fila icono="shower" color="#dff3f0" texto="Total baños" valor={formatCOP(r.totalBanos)} nota={usarManual ? 'Escrito a mano' : 'Desde Nuno-Baños (terminados), sin adicionales'} />
          <Fila icono="receipt_long" color="#fde8ea" texto="Total de gastos" valor={`− ${formatCOP(r.totalGastos)}`} nota="Gastos + proveedores de caja menor en efectivo" />
          <Fila texto="Restante o entrada" valor={formatCOP(r.restante)} total="oscuro" />
          </Lista>

          <div className="mt-5" />
          <Titulo icono="account_balance_wallet" texto="Lo que hay" color="#a6dcd4" />
          <Lista>
          <Fila
            icono="payments"
            color="#e6f5d8"
            texto="Efectivo"
            valor={formatCOP(r.efectivo.valor)}
            nota={
              r.efectivo.calculado && r.efectivo.baseFija
                ? (() => {
                    const sinConteo = r.efectivoVentas + r.banosEfectivo - r.totalGastos;
                    const ajuste = r.efectivo.valor - sinConteo;
                    return `Ventas en efectivo ${formatCOP(r.efectivoVentas)}${r.banosEfectivo ? ` + baños ${formatCOP(r.banosEfectivo)}` : ''} − gastos ${formatCOP(r.totalGastos)}${ajuste ? ` ${ajuste > 0 ? '+ sobró' : '− faltó'} ${formatCOP(Math.abs(ajuste))} en la base` : ''}`;
                  })()
                : r.efectivo.calculado
                ? `${r.efectivoSacado !== null ? `Sacado ${formatCOP(r.efectivoSacado)} + en el cajón ${formatCOP((r.efectivoContado || 0) - r.efectivoSacado)}` : `Contado ${formatCOP(r.efectivoContado || 0)}`} − base ${formatCOP(r.base)}${r.abonos.efectivo ? ` − deudas saldadas ${formatCOP(r.abonos.efectivo)}` : ''}`
                : `Lo que registró el sistema${r.banosEfectivo ? ` + baños en efectivo ${formatCOP(r.banosEfectivo)}` : ''} (falta contar al cerrar)`
            }
          />
          <div className={`${ficha} flex items-center justify-between gap-3`}>
            <div className="flex items-center gap-2.5 min-w-0">
            <Chip icono="account_balance" color="#e9e8f7" />
            <div className="min-w-0">
              <span className="text-sm font-medium text-[#1c1c1e]">Transferencias ({r.transferencias.operaciones})</span>
              <span className="block text-[11px] text-gray-500">Sistema: {formatCOP(r.transferencias.sistema)} · corrígelo si llegaron transferencias de baños</span>
              {transfPendientes > 0 && (
                <span className="block text-[11px] font-semibold text-[#8a5a00]">
                  {transfPendientes === 1 ? '1 sin confirmar' : `${transfPendientes} sin confirmar`}: revísalas en Transferencias
                </span>
              )}
            </div>
            </div>
            <input
              aria-label="Transferencias"
              inputMode="numeric"
              value={conPuntos(soloDigitos(transfTexto ?? String(Math.round(r.transferencias.valor))))}
              onChange={(e) => setTransfTexto(soloDigitos(e.target.value))}
              className={`${campo.replace('w-full', 'w-32 shrink-0')} text-right font-mono`}
            />
          </div>
          <div className={`${ficha} flex items-center justify-between gap-3`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <Chip icono="credit_card" color="#fff1c2" />
              <div className="min-w-0">
                <span className="text-sm font-medium text-[#1c1c1e]">Datáfono ({r.datafono.operaciones})</span>
                <span className="block text-[11px] text-gray-500">Sistema: {formatCOP(r.datafono.sistema)}</span>
              </div>
            </div>
            <input
              aria-label="Datáfono"
              inputMode="numeric"
              value={conPuntos(soloDigitos(datafonoTexto ?? String(Math.round(r.datafono.valor))))}
              onChange={(e) => setDatafonoTexto(soloDigitos(e.target.value))}
              className={`${campo.replace('w-full', 'w-32 shrink-0')} text-right font-mono`}
            />
          </div>
          <Fila icono="edit_note" color="#fde8ea" texto={`Deben (fiado de hoy) (${r.deben.operaciones})`} valor={formatCOP(r.deben.valor)} />
          <Fila texto="Total" valor={formatCOP(r.total)} total="color" fondo="#a6dcd4" />
          </Lista>

          <div
            className="mt-5 rounded-[24px] pl-2 pr-5 py-2 flex items-center justify-between gap-3 shadow-[0_10px_24px_-16px_rgba(28,28,30,0.5)]"
            style={{ backgroundColor: tonoDif.fondo }}
          >
            <div className="flex items-center gap-3">
              <Chip icono={tonoDif.icono} color="#ffffff" tam="md" />
              <div>
                <p className="font-display font-bold text-lg text-[#1c1c1e] leading-tight">Diferencia</p>
                <p className="text-xs text-[#1c1c1e]/75">{tonoDif.nota}</p>
              </div>
            </div>
            <span className="font-display font-bold text-2xl text-[#1c1c1e]">{dif === null ? '—' : formatCOP(dif)}</span>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          {/* Baños */}
          <div className={`${tarjeta} p-5`}>
            <Titulo
              icono="shower"
              color="#a6dcd4"
              texto="Baños del día"
              extra={
                banos.configurado && (
                  <button type="button" className={botonSuave} onClick={banos.recargar} disabled={banos.cargando}>
                    <span className="material-symbols-outlined text-lg">refresh</span>
                    {banos.cargando ? 'Trayendo…' : 'Actualizar'}
                  </button>
                )
              }
            />
            {!banos.configurado && !banos.cargando && (
              <p className="text-xs text-gray-500 mb-2">
                Falta conectar la cuenta de Nuno-Baños {esAdmin ? '(en Administración)' : '(pídelo a una administradora)'}. Mientras tanto,
                escribe el total a mano.
              </p>
            )}
            {banos.error && <p className="text-xs text-[#8a1010] mb-2">{banos.error}</p>}
            {!usarManual && (
              <Lista>
                {banosDelDia.length === 0 && !banos.cargando && <p className="text-sm text-gray-500 px-3 py-2">No hay baños terminados este día.</p>}
                {banosDelDia.map((b) => (
                  <Fila
                    key={b.id}
                    icono="pets"
                    color="#dff3f0"
                    texto={`${b.hora} · ${b.mascota}`}
                    nota={b.base !== undefined && b.total > b.base ? `${b.tipo} · adicionales ${formatCOP(b.total - b.base)} (no entran a la cuenta)` : b.tipo}
                    valor={formatCOP(b.base ?? b.total)}
                  />
                ))}
                <Fila texto="Total baños" valor={formatCOP(totalBanosVivo)} total="color" fondo="#dff3f0" />
              </Lista>
            )}
            {usarManual && (
              <div>
                <label className={etiqueta} htmlFor="banos-manual">
                  Total de baños (a mano)
                </label>
                <input
                  id="banos-manual"
                  inputMode="numeric"
                  value={banosManualTexto ?? String(guardado?.total_banos ?? 0)}
                  onChange={(e) => setBanosManualTexto(e.target.value)}
                  className={`${campo} font-mono text-right`}
                />
              </div>
            )}
            {banos.porDia && (
              <button
                type="button"
                className="mt-2 text-xs font-semibold text-[#2f7d7d] underline cursor-pointer"
                onClick={() => {
                  if (usarManual) {
                    setPreferencia('vivo');
                    setBanosManualTexto(null);
                  } else {
                    setPreferencia('manual');
                    setBanosManualTexto(String(totalBanosVivo));
                  }
                }}
              >
                {usarManual ? 'Usar los de Nuno-Baños' : 'Escribir el total a mano'}
              </button>
            )}
            {totalBanos > 0 && r.efectivoSacado !== null && (
              <p className="mt-3 rounded-2xl bg-[#e6f5d8]/70 p-3 text-xs text-gray-600">
                Baños en efectivo que se dijeron al cerrar la caja: <strong>{formatCOP(r.banosDelCierre)}</strong>. Ya vienen en el efectivo.
              </p>
            )}
            {totalBanos > 0 && r.efectivoSacado === null && (
              <div className="mt-3 rounded-2xl bg-[#e6f5d8]/70 p-3 flex items-center justify-between gap-3" data-banos-efectivo>
                <div className="flex items-center gap-2.5 min-w-0">
                  <Chip icono="payments" color="#ffffff" />
                  <div className="min-w-0">
                    <label htmlFor="banos-efectivo" className="block text-sm font-medium text-[#1c1c1e]">
                      De los baños, ¿cuánto pagaron en efectivo?
                    </label>
                    <span className="block text-[11px] text-gray-600">Se suma al efectivo. Lo que llegó por transferencia corrígelo en Transferencias.</span>
                  </div>
                </div>
                <input
                  id="banos-efectivo"
                  inputMode="numeric"
                  placeholder="0"
                  value={conPuntos(soloDigitos(banosEfTexto ?? String(banosEfectivo ?? '')))}
                  onChange={(e) => setBanosEfTexto(soloDigitos(e.target.value))}
                  className={`${campo.replace('w-full', 'w-32 shrink-0')} text-right font-mono bg-white`}
                />
              </div>
            )}
            {(banosEfectivo ?? 0) > totalBanos && (
              <p className="mt-1.5 text-[11px] font-semibold text-[#8a1010]">Es más que el total de baños: solo se suma hasta {formatCOP(totalBanos)}.</p>
            )}
          </div>

          {/* Ventas por departamento */}
          <div className={`${tarjeta} p-5`}>
            <Titulo icono="category" texto="Ventas por departamento" color="#f6d066" />
            <Lista>
              {r.departamentos.length === 0 && <p className="text-sm text-gray-500 px-3 py-2">No hay ventas este día.</p>}
              {r.departamentos.map((d) => (
                <Fila key={d.nombre} icono="sell" color="#fff1c2" texto={d.nombre} nota={`${d.unidades} ${d.unidades === 1 ? 'unidad' : 'unidades'}`} valor={formatCOP(d.valor)} />
              ))}
              {r.domicilios > 0 && <Fila icono="two_wheeler" color="#fff1c2" texto="Domicilios cobrados" valor={formatCOP(r.domicilios)} />}
            </Lista>
          </div>
        </div>
      </div>

      {/* Gastos y proveedores */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${tarjeta} p-5`}>
          <Titulo icono="receipt_long" texto="Gastos" color="#fadadd" />
          <form onSubmit={agregarGasto} className="grid grid-cols-[1fr_120px_auto] gap-2 items-end mb-3">
            <div>
              <label className={etiqueta} htmlFor="g-detalle">
                Detalle
              </label>
              <input id="g-detalle" value={gDetalle} onChange={(e) => setGDetalle(e.target.value)} placeholder="Ej. Hielo, domicilio…" className={campo} />
            </div>
            <div>
              <label className={etiqueta} htmlFor="g-valor">
                Valor
              </label>
              <input id="g-valor" inputMode="numeric" value={gValor} onChange={(e) => setGValor(e.target.value)} placeholder="0" className={`${campo} font-mono text-right`} />
            </div>
            <button type="submit" className={botonPrincipal} aria-label="Agregar gasto">
              <span className="material-symbols-outlined text-lg">add</span>
            </button>
          </form>
          <Lista>
          {gastosDia.length === 0 && <p className="text-sm text-gray-500 px-3 py-2">Sin gastos este día.</p>}
          {gastosDia.map((g) => (
            <div key={g.id} className={`${ficha} flex items-center justify-between gap-2`}>
              <span className="flex items-center gap-2.5 min-w-0">
                <Chip icono="receipt" color="#fde8ea" />
                <span className="text-sm font-medium truncate">{g.detalle}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold">{formatCOP(g.valor)}</span>
                <button
                  type="button"
                  aria-label={`Borrar gasto ${g.detalle}`}
                  className="w-8 h-8 rounded-full hover:bg-[#ffe1e1] text-[#8a1010] flex items-center justify-center cursor-pointer"
                  onClick={async () => (await confirmar(`Se borrará "${g.detalle}" de los gastos del día.`, { titulo: '¿Borrar el gasto?', aceptar: 'Borrar', peligro: true })) && borrarGasto(g.id)}
                >
                  <span className="material-symbols-outlined text-base">delete</span>
                </button>
              </span>
            </div>
          ))}
          <Fila texto="Total gastos" valor={formatCOP(r.gastosDelDia)} total="color" fondo="#fadadd" />
          </Lista>
        </div>

        <div className={`${tarjeta} p-5`}>
          <Titulo icono="local_shipping" texto="Pagos a proveedores" color="#b8b5e1" />
          <form onSubmit={agregarProveedor} className="grid grid-cols-2 sm:grid-cols-[1fr_1.2fr_1fr_auto] gap-2 items-end mb-3">
            <div className="col-span-2 sm:col-span-4">
              <label className={etiqueta} htmlFor="p-nombre">
                Proveedor
              </label>
              <input id="p-nombre" value={pNombre} onChange={(e) => setPNombre(e.target.value)} placeholder="Ej. Italcol" className={campo} />
            </div>
            <div>
              <label className={etiqueta} htmlFor="p-caja">
                Caja
              </label>
              <NeoSelect
                id="p-caja"
                value={pCaja}
                onChange={(v) => setPCaja(v as CajaProveedor)}
                options={[
                  { value: 'menor', label: 'Menor' },
                  { value: 'mayor', label: 'Mayor' },
                ]}
              />
            </div>
            <div>
              <label className={etiqueta} htmlFor="p-metodo">
                Cómo se pagó
              </label>
              <NeoSelect
                id="p-metodo"
                value={pMetodo}
                onChange={(v) => setPMetodo(v as MetodoProveedor)}
                options={[
                  { value: 'efectivo', label: 'Efectivo' },
                  { value: 'credito', label: 'Crédito' },
                  { value: 'transferencia', label: 'Transferencia' },
                ]}
              />
            </div>
            <div>
              <label className={etiqueta} htmlFor="p-valor">
                Valor
              </label>
              <input id="p-valor" inputMode="numeric" value={pValor} onChange={(e) => setPValor(e.target.value)} placeholder="0" className={`${campo} font-mono text-right`} />
            </div>
            <button type="submit" className={botonPrincipal} aria-label="Agregar pago a proveedor">
              <span className="material-symbols-outlined text-lg">add</span>
            </button>
          </form>
          <Lista>
          {proveedoresDia.length === 0 && <p className="text-sm text-gray-500 px-3 py-2">Sin pagos a proveedores este día.</p>}
          {proveedoresDia.map((p) => (
            <div key={p.id} className={`${ficha} flex items-center justify-between gap-2`}>
              <div className="flex items-center gap-2.5 min-w-0">
              <Chip icono="inventory" color="#e9e8f7" />
              <div className="min-w-0">
                <span className="text-sm block">{p.proveedor}</span>
                <span className="text-[11px] text-gray-500">
                  Caja {p.caja} · {textoMetodo(p.metodo)}
                  {p.caja === 'menor' && p.metodo === 'efectivo' ? ' · sale del cajón' : ' · solo se anota'}
                </span>
              </div>
              </div>
              <span className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold">{formatCOP(p.valor)}</span>
                <button
                  type="button"
                  aria-label={`Borrar pago a ${p.proveedor}`}
                  className="w-8 h-8 rounded-full hover:bg-[#ffe1e1] text-[#8a1010] flex items-center justify-center cursor-pointer"
                  onClick={async () => (await confirmar(`Se borrará el pago a "${p.proveedor}".`, { titulo: '¿Borrar el pago?', aceptar: 'Borrar', peligro: true })) && borrarPagoProveedor(p.id)}
                >
                  <span className="material-symbols-outlined text-base">delete</span>
                </button>
              </span>
            </div>
          ))}
          {r.proveedoresOtros > 0 && <Fila icono="description" color="#e9e8f7" texto="Solo anotado (caja mayor, crédito o transferencia)" valor={formatCOP(r.proveedoresOtros)} />}
          <Fila texto="Sale del cajón" valor={formatCOP(r.proveedoresCajaMenorEfectivo)} total="color" fondo="#e9e8f7" />
          </Lista>
        </div>
      </div>

      {/* Pagos anteriores */}
      <div className={`${tarjeta} p-5`}>
        <Titulo icono="handshake" texto="Deudas saldadas (pagos de fiados)" color="#a6dcd4" />
        <p className="text-xs text-gray-500 mb-2">No cuentan como venta del día: esa venta se contó el día que se fió. Lo que pagaron en efectivo entra al cajón y se saca al cerrar, pero aquí va aparte para que el día cuadre.</p>
        <Lista>
          {abonosDia.length === 0 && <p className="text-sm text-gray-500 px-3 py-2">Nadie pagó deudas este día.</p>}
          {abonosDia.map((m) => (
            <Fila key={m.id} icono="person" color="#dff3f0" texto={nombreCliente(m.cliente_id)} nota={textoMetodo(m.metodo || 'efectivo')} valor={formatCOP(m.monto)} />
          ))}
        </Lista>
      </div>
    </div>
  );
};
