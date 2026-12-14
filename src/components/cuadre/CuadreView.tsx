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

const tarjeta =
  'bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_1px_2px_rgba(14,28,46,0.04),0_10px_28px_-16px_rgba(14,28,46,0.18)]';
const campo =
  'w-full h-10 rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] px-3 text-sm text-[#0e1c2e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#86f2e4] transition-colors';
const etiqueta = 'text-xs font-semibold text-gray-500 mb-1 block';
const botonPrincipal =
  'h-10 px-4 rounded-full bg-[#006a61] hover:bg-[#005049] text-white font-headline font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors';
const botonSuave =
  'h-10 px-4 rounded-full bg-[#f0f3ff] hover:bg-[#e2e8fb] text-[#0e1c2e] font-headline font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors';

const aNumero = (t: string) => Math.max(0, parseInt(t.replace(/\D/g, '') || '0', 10));

const Fila: React.FC<{ texto: React.ReactNode; valor: React.ReactNode; fuerte?: boolean; nota?: string; tono?: string }> = ({
  texto,
  valor,
  fuerte,
  nota,
  tono,
}) => (
  <div className={`flex items-start justify-between gap-3 py-2 border-b border-[#eef1f6] last:border-0 ${tono || ''}`}>
    <div className="min-w-0">
      <span className={`text-sm ${fuerte ? 'font-bold text-[#0e1c2e]' : 'text-[#0e1c2e]/80'}`}>{texto}</span>
      {nota && <span className="block text-[11px] text-gray-500 leading-snug">{nota}</span>}
    </div>
    <span className={`font-mono text-sm whitespace-nowrap ${fuerte ? 'font-black text-[#0e1c2e]' : 'font-semibold'}`}>{valor}</span>
  </div>
);

const Titulo: React.FC<{ icono: string; texto: string; extra?: React.ReactNode }> = ({ icono, texto, extra }) => (
  <div className="flex items-center justify-between gap-2 mb-3">
    <h3 className="font-display font-bold text-base text-[#006a61] flex items-center gap-2">
      <span className="material-symbols-outlined text-xl">{icono}</span>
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
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fecha, ventas, devoluciones, turnos, movimientosFiado, productos, categorias, gastos, pagosProveedor, totalBanos, transferenciasManual, datafonoManual]
  );

  const cambiarFecha = (f: string) => {
    if (!f) return;
    setFecha(f);
    setBanosManualTexto(null);
    setPreferencia('auto');
    setTransfTexto(null);
    setDatafonoTexto(null);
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

  const guardar = () => {
    const ok = guardarCuadre({
      fecha,
      total_banos: totalBanos,
      banos_origen: usarManual ? 'manual' : 'nuno-banos',
      banos_detalle: usarManual ? [] : banos.banos.filter((b) => fechaLocal(b.fechaHora || '') === fecha),
      ...(transferenciasManual !== undefined ? { transferencias: transferenciasManual } : {}),
      ...(datafonoManual !== undefined ? { datafono: datafonoManual } : {}),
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
  const colorDif =
    dif === null ? 'bg-[#f0f3ff] text-[#0e1c2e]' : dif === 0 ? 'bg-[#d8f5ef] text-[#00513f]' : dif > 0 ? 'bg-[#fff4cc] text-[#6b4e00]' : 'bg-[#ffe1e1] text-[#8a1010]';

  return (
    <div className="flex flex-col gap-5 pb-10">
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
            <span className="h-10 px-3 rounded-full bg-[#d8f5ef] text-[#00513f] text-xs font-bold flex items-center gap-1">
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
          <button type="button" className={botonPrincipal} onClick={guardar}>
            <span className="material-symbols-outlined text-lg">save</span>
            Guardar cuadre
          </button>
        </div>
      </div>

      {aviso && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-3 text-sm font-semibold flex items-center gap-2 ${
            aviso.tipo === 'ok' ? 'bg-[#d8f5ef] text-[#00513f]' : 'bg-[#ffe1e1] text-[#8a1010]'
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
        <div className="rounded-2xl px-4 py-3 text-sm bg-[#fff4cc] text-[#6b4e00] flex items-center gap-2">
          <span className="material-symbols-outlined text-lg">lock_open</span>
          La caja de este día sigue abierta. Ciérrala (contando el efectivo) para ver la diferencia.
        </div>
      )}
      {!r.hayTurnos && (
        <div className="rounded-2xl px-4 py-3 text-sm bg-[#f0f3ff] text-[#0e1c2e] flex items-center gap-2">
          <span className="material-symbols-outlined text-lg">info</span>
          Este día no se abrió la caja: no hay efectivo contado para comparar.
        </div>
      )}

      {/* Lo más importante, arriba */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={`${tarjeta} px-5 py-4`}>
          <p className="text-xs font-semibold text-gray-500">Restante o entrada</p>
          <p className="font-display font-black text-2xl text-[#0e1c2e] mt-0.5">{formatCOP(r.restante)}</p>
          <p className="text-[11px] text-gray-500">Ventas + baños − gastos</p>
        </div>
        <div className={`${tarjeta} px-5 py-4`}>
          <p className="text-xs font-semibold text-gray-500">Lo que hay</p>
          <p className="font-display font-black text-2xl text-[#0e1c2e] mt-0.5">{formatCOP(r.total)}</p>
          <p className="text-[11px] text-gray-500">Efectivo + transferencias + datáfono + fiado</p>
        </div>
        <div className={`rounded-3xl px-5 py-4 ${colorDif}`}>
          <p className="text-xs font-semibold opacity-80">Diferencia</p>
          <p className="font-display font-black text-2xl mt-0.5">{dif === null ? '—' : formatCOP(dif)}</p>
          <p className="text-[11px] opacity-80">{dif === null ? 'Se calcula al cerrar la caja' : dif === 0 ? '¡La caja cuadra!' : dif > 0 ? 'Sobra plata' : 'Falta plata'}</p>
        </div>
      </div>

      {/* Resultado */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-5">
        <div className={`${tarjeta} p-5`}>
          <Titulo icono="calculate" texto="Cuadre" />
          <Fila texto="Total del corte de caja" valor={formatCOP(r.corte)} nota={`${r.numeroVentas} ${r.numeroVentas === 1 ? 'venta' : 'ventas'}, menos devoluciones`} />
          <Fila texto="Total baños" valor={formatCOP(r.totalBanos)} nota={usarManual ? 'Escrito a mano' : 'Desde Nuno-Baños (terminados)'} />
          <Fila texto="Total de gastos" valor={`− ${formatCOP(r.totalGastos)}`} nota="Gastos + proveedores de caja menor en efectivo" />
          <Fila texto="Restante o entrada" valor={formatCOP(r.restante)} fuerte tono="bg-[#fffbe6] -mx-2 px-2 rounded-xl" />

          <div className="mt-4" />
          <Titulo icono="account_balance_wallet" texto="Lo que hay" />
          <Fila
            texto="Efectivo"
            valor={formatCOP(r.efectivo.valor)}
            nota={
              r.efectivo.calculado
                ? `Contado ${formatCOP(r.efectivoContado || 0)} − base ${formatCOP(r.base)}${r.abonos.efectivo ? ` − deudas saldadas ${formatCOP(r.abonos.efectivo)}` : ''}`
                : 'Lo que registró el sistema (falta contar al cerrar)'
            }
          />
          <div className="flex items-center justify-between gap-3 py-2 border-b border-[#eef1f6]">
            <div>
              <span className="text-sm text-[#0e1c2e]/80">Transferencias ({r.transferencias.operaciones})</span>
              <span className="block text-[11px] text-gray-500">Sistema: {formatCOP(r.transferencias.sistema)} · corrígelo si llegaron transferencias de baños</span>
              {transfPendientes > 0 && (
                <span className="block text-[11px] font-semibold text-[#8a5a00]">
                  {transfPendientes === 1 ? '1 sin confirmar' : `${transfPendientes} sin confirmar`}: revísalas en Transferencias
                </span>
              )}
            </div>
            <input
              aria-label="Transferencias"
              inputMode="numeric"
              value={conPuntos(soloDigitos(transfTexto ?? String(Math.round(r.transferencias.valor))))}
              onChange={(e) => setTransfTexto(soloDigitos(e.target.value))}
              className={`${campo.replace('w-full', 'w-32 shrink-0')} text-right font-mono`}
            />
          </div>
          <div className="flex items-center justify-between gap-3 py-2 border-b border-[#eef1f6]">
            <div>
              <span className="text-sm text-[#0e1c2e]/80">Datáfono ({r.datafono.operaciones})</span>
              <span className="block text-[11px] text-gray-500">Sistema: {formatCOP(r.datafono.sistema)}</span>
            </div>
            <input
              aria-label="Datáfono"
              inputMode="numeric"
              value={conPuntos(soloDigitos(datafonoTexto ?? String(Math.round(r.datafono.valor))))}
              onChange={(e) => setDatafonoTexto(soloDigitos(e.target.value))}
              className={`${campo.replace('w-full', 'w-32 shrink-0')} text-right font-mono`}
            />
          </div>
          <Fila texto={`Deben (fiado de hoy) (${r.deben.operaciones})`} valor={formatCOP(r.deben.valor)} />
          <Fila texto="Total" valor={formatCOP(r.total)} fuerte tono="bg-[#eefbe6] -mx-2 px-2 rounded-xl" />

          <div className={`mt-4 rounded-2xl px-4 py-4 flex items-center justify-between ${colorDif}`}>
            <div>
              <p className="font-display font-black text-lg">Diferencia</p>
              <p className="text-xs opacity-80">
                {dif === null
                  ? 'Se calcula al cerrar la caja'
                  : dif === 0
                  ? '¡La caja cuadra!'
                  : dif > 0
                  ? 'Sobra plata'
                  : 'Falta plata'}
              </p>
            </div>
            <span className="font-display font-black text-2xl">{dif === null ? '—' : formatCOP(dif)}</span>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          {/* Baños */}
          <div className={`${tarjeta} p-5`}>
            <Titulo
              icono="shower"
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
              <div className="flex flex-col">
                {banosDelDia.length === 0 && !banos.cargando && <p className="text-sm text-gray-500 py-2">No hay baños terminados este día.</p>}
                {banosDelDia.map((b) => (
                  <Fila key={b.id} texto={`${b.hora} · ${b.mascota}`} nota={b.tipo} valor={formatCOP(b.total)} />
                ))}
                <Fila texto="Total baños" valor={formatCOP(totalBanosVivo)} fuerte />
              </div>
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
                className="mt-2 text-xs font-semibold text-[#006a61] underline cursor-pointer"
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
          </div>

          {/* Ventas por departamento */}
          <div className={`${tarjeta} p-5`}>
            <Titulo icono="category" texto="Ventas por departamento" />
            {r.departamentos.length === 0 && <p className="text-sm text-gray-500">No hay ventas este día.</p>}
            {r.departamentos.map((d) => (
              <Fila key={d.nombre} texto={d.nombre} nota={`${d.unidades} ${d.unidades === 1 ? 'unidad' : 'unidades'}`} valor={formatCOP(d.valor)} />
            ))}
            {r.domicilios > 0 && <Fila texto="Domicilios cobrados" valor={formatCOP(r.domicilios)} />}
          </div>
        </div>
      </div>

      {/* Gastos y proveedores */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${tarjeta} p-5`}>
          <Titulo icono="receipt_long" texto="Gastos" />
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
          {gastosDia.length === 0 && <p className="text-sm text-gray-500">Sin gastos este día.</p>}
          {gastosDia.map((g) => (
            <div key={g.id} className="flex items-center justify-between gap-2 py-2 border-b border-[#eef1f6] last:border-0">
              <span className="text-sm">{g.detalle}</span>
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
          <Fila texto="Total gastos" valor={formatCOP(r.gastosDelDia)} fuerte />
        </div>

        <div className={`${tarjeta} p-5`}>
          <Titulo icono="local_shipping" texto="Pagos a proveedores" />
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
          {proveedoresDia.length === 0 && <p className="text-sm text-gray-500">Sin pagos a proveedores este día.</p>}
          {proveedoresDia.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 py-2 border-b border-[#eef1f6] last:border-0">
              <div className="min-w-0">
                <span className="text-sm block">{p.proveedor}</span>
                <span className="text-[11px] text-gray-500">
                  Caja {p.caja} · {textoMetodo(p.metodo)}
                  {p.caja === 'menor' && p.metodo === 'efectivo' ? ' · sale del cajón' : ' · solo se anota'}
                </span>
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
          <Fila texto="Sale del cajón" valor={formatCOP(r.proveedoresCajaMenorEfectivo)} fuerte />
          {r.proveedoresOtros > 0 && <Fila texto="Solo anotado (caja mayor, crédito o transferencia)" valor={formatCOP(r.proveedoresOtros)} />}
        </div>
      </div>

      {/* Pagos anteriores */}
      <div className={`${tarjeta} p-5`}>
        <Titulo icono="handshake" texto="Deudas saldadas (pagos de fiados)" />
        <p className="text-xs text-gray-500 mb-2">No cuentan como venta del día: esa venta se contó el día que se fió. Los que fueron en efectivo se restan del efectivo contado para que el día cuadre.</p>
        {abonosDia.length === 0 && <p className="text-sm text-gray-500">Nadie pagó deudas este día.</p>}
        {abonosDia.map((m) => (
          <Fila key={m.id} texto={nombreCliente(m.cliente_id)} nota={textoMetodo(m.metodo || 'efectivo')} valor={formatCOP(m.monto)} />
        ))}
      </div>
    </div>
  );
};
