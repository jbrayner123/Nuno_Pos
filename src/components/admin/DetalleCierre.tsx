// Ventana con todo el detalle de un cierre de caja: si cuadró, cómo pagaron y
// cada venta. Pensada para leerse de un vistazo: lo importante grande arriba,
// colores por forma de pago y las ventas en una sola lista con filtros.
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { MetodoPago, TurnoCaja, Venta } from '../../types';
import { formatCOP, formatDuracionTurno, plural } from '../../utils/formatters';
import { Ventana, botonPrincipal, botonSuave } from '../common/formulario';
import { Recibo } from '../caja/partes/Recibo';
import { gananciaDe } from '../../utils/ganancia';

const PASO = 40;

const METODOS: { k: MetodoPago; t: string; i: string; barra: string; chip: string }[] = [
  { k: 'efectivo', t: 'Efectivo', i: 'payments', barra: '#7cc9bd', chip: 'bg-[#a6dcd4]/45 text-[#134e4a]' },
  { k: 'transferencia', t: 'Transferencia', i: 'account_balance', barra: '#f0c43c', chip: 'bg-[#f6d066]/45 text-[#5c4300]' },
  { k: 'datafono', t: 'Datáfono', i: 'credit_card', barra: '#a9a3e6', chip: 'bg-[#dcdaf2] text-[#312e81]' },
  { k: 'fiado', t: 'Fiado', i: 'edit_note', barra: '#f08fa3', chip: 'bg-[#fadadd] text-[#8a1c3a]' },
];
const METODO = Object.fromEntries(METODOS.map((m) => [m.k, m])) as Record<MetodoPago, (typeof METODOS)[number]>;

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
const fechaLarga = (iso: string) => {
  const t = new Date(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const iniciales = (n: string) =>
  n
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Un número en una caja de la cuenta del efectivo. */
const Paso: React.FC<{ signo?: string; titulo: string; valor: string; fuerte?: boolean }> = ({ signo, titulo, valor, fuerte }) => (
  <div className="flex items-center gap-2 min-w-0">
    {signo && <span className="w-7 h-7 rounded-full bg-white/70 text-[#1c1c1e] font-bold flex items-center justify-center shrink-0">{signo}</span>}
    <div className={`rounded-2xl px-3.5 py-2 min-w-0 ${fuerte ? 'bg-[#1c1c1e] text-white' : 'bg-white/80 text-[#1c1c1e]'}`}>
      <span className={`block text-[11px] ${fuerte ? 'text-white/70' : 'text-[#5b6577]'}`}>{titulo}</span>
      <strong className="block font-display text-[17px] leading-tight whitespace-nowrap">{valor}</strong>
    </div>
  </div>
);

export const DetalleCierre: React.FC<{ turno: TurnoCaja; onCerrar: () => void }> = ({ turno, onCerrar }) => {
  const { ventas, clientes, empleados, productos, devoluciones } = useApp();
  const [filtro, setFiltro] = useState<MetodoPago | 'todas' | 'anuladas'>('todas');
  const [cuantas, setCuantas] = useState(PASO);
  const [viendo, setViendo] = useState<Venta | null>(null);

  const d = useMemo(() => {
    const delTurno = ventas.filter((v) => v.turno_id === turno.id).sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora));
    const buenas = delTurno.filter((v) => v.estado === 'completada');
    const porMetodo = Object.fromEntries(METODOS.map((m) => [m.k, { total: 0, ventas: 0 }])) as Record<MetodoPago, { total: number; ventas: number }>;
    for (const v of buenas) {
      for (const p of v.pagos) porMetodo[p.metodo].total += p.monto;
      for (const k of new Set(v.pagos.map((p) => p.metodo))) porMetodo[k].ventas++;
    }
    const total = buenas.reduce((a, v) => a + v.total, 0);
    const unidades = buenas.reduce((a, v) => a + v.items.reduce((s, i) => s + i.cantidad, 0), 0);
    const ganancia = gananciaDe(buenas, productos, '0000-01-01', '9999-12-31', devoluciones);
    return { delTurno, buenas, porMetodo, total, unidades, ganancia, anuladas: delTurno.length - buenas.length };
  }, [ventas, productos, devoluciones, turno.id]);

  const abierta = turno.estado === 'abierto';
  const efectivo = d.porMetodo.efectivo.total;
  const debiaHaber = turno.efectivo_esperado ?? turno.monto_inicial + efectivo;
  const contado = turno.efectivo_contado;
  const sacado = turno.efectivo_sacado;
  const diferencia = sacado !== undefined ? (turno.diferencia ?? 0) : contado !== undefined ? contado - debiaHaber : (turno.diferencia ?? 0);
  const cajero = empleados.find((e) => e.id === turno.empleado_id)?.nombre_completo || 'Cajero';

  const resultado = abierta
    ? { fondo: 'bg-[#dcdaf2]', icono: 'schedule', titulo: 'La caja sigue abierta', detalle: 'El efectivo se cuenta al cerrar.' }
    : diferencia === 0
      ? { fondo: 'bg-[#a6dcd4]', icono: 'check_circle', titulo: '¡Cuadró exacto!', detalle: 'Lo contado es igual a lo que debía haber.' }
      : diferencia > 0
        ? { fondo: 'bg-[#f6d066]', icono: 'trending_up', titulo: `Sobraron ${formatCOP(diferencia)}`, detalle: 'Hay más efectivo del que debía haber.' }
        : { fondo: 'bg-[#f7b6b0]', icono: 'trending_down', titulo: `Faltaron ${formatCOP(-diferencia)}`, detalle: 'Hay menos efectivo del que debía haber.' };

  const billetes = Object.entries(turno.conteo_cierre ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => Number(b[0]) - Number(a[0]));

  const lista = d.delTurno.filter((v) =>
    filtro === 'todas' ? true : filtro === 'anuladas' ? v.estado !== 'completada' : v.estado === 'completada' && v.pagos.some((p) => p.metodo === filtro)
  );
  const elegir = (f: typeof filtro) => {
    setFiltro(f);
    setCuantas(PASO);
  };
  const filtros: { k: typeof filtro; t: string; n: number }[] = [
    { k: 'todas', t: 'Todas', n: d.delTurno.length },
    ...METODOS.filter((m) => d.porMetodo[m.k].ventas > 0).map((m) => ({ k: m.k, t: m.t, n: d.porMetodo[m.k].ventas })),
    ...(d.anuladas ? [{ k: 'anuladas' as const, t: 'Anuladas', n: d.anuladas }] : []),
  ];

  return (
    <Ventana
      titulo={`Cierre de caja · ${new Date(turno.abierto_en).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })}`}
      subtitulo={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{fechaLarga(turno.abierto_en)}</span>
          <span className="text-[#c9ccd4]">·</span>
          <span>
            {hora(turno.abierto_en)} a {turno.cerrado_en ? hora(turno.cerrado_en) : 'ahora'}
          </span>
          <span className={`rounded-full px-2 py-px text-[11px] font-semibold ${abierta ? 'bg-[#dcdaf2] text-[#312e81]' : 'bg-[#a6dcd4]/50 text-[#134e4a]'}`}>
            {abierta ? 'Abierta' : 'Cerrada'}
          </span>
        </span>
      }
      icono="point_of_sale"
      ancho="max-w-5xl"
      onCerrar={onCerrar}
    >
      <div data-detalle-cierre className="flex flex-col gap-4">
        {/* 1. ¿Cuadró? + total vendido */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-3">
          <section className={`rounded-[26px] p-5 flex flex-col justify-center gap-5 ${resultado.fondo}`} data-resultado-cierre>
            <div className="flex items-center gap-3">
              <span className="w-12 h-12 rounded-2xl bg-white/70 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[28px] text-[#1c1c1e]">{resultado.icono}</span>
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1c1c1e]/70">¿Cuadró el efectivo?</p>
                <h4 className="font-display font-bold text-[24px] leading-tight text-[#1c1c1e]">{resultado.titulo}</h4>
                <p className="text-[13px] text-[#1c1c1e]/75">{resultado.detalle}</p>
              </div>
            </div>
            <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {sacado !== undefined ? (
                <>
                  <Paso titulo="Había que sacar" valor={formatCOP(turno.efectivo_por_sacar ?? 0)} />
                  <Paso signo="↔" titulo="Se sacó" valor={formatCOP(sacado)} fuerte />
                  <Paso signo="+" titulo={`Quedó en el cajón (base ${formatCOP(debiaHaber)})`} valor={formatCOP(contado ?? 0)} />
                </>
              ) : (
                <>
                  <Paso titulo="Empezó con" valor={formatCOP(turno.monto_inicial)} />
                  <Paso signo="+" titulo="Ventas en efectivo" valor={formatCOP(efectivo)} />
                  <Paso signo="=" titulo="Debía haber" valor={formatCOP(debiaHaber)} fuerte />
                  {!abierta && contado !== undefined && <Paso signo="↔" titulo="Se contó" valor={formatCOP(contado)} />}
                </>
              )}
            </div>
            {billetes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#1c1c1e]/70 mr-1">Lo contado:</span>
                {billetes.map(([valor, n]) => (
                  <span key={valor} className="rounded-full bg-white/70 px-2 py-0.5 text-[11.5px] text-[#1c1c1e]">
                    <b>{n}</b> × {formatCOP(Number(valor))}
                  </span>
                ))}
              </div>
            )}
            </div>
          </section>

          <section className="rounded-[26px] p-5 bg-[#1c1c1e] text-white flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs text-white/60">Total vendido</p>
              <p className="font-display font-bold text-[34px] leading-tight whitespace-nowrap">{formatCOP(d.total)}</p>
              <p className="text-[13px] text-white/70">
                {plural(d.buenas.length, 'venta')} · {plural(d.unidades, 'producto')}
                {d.anuladas > 0 && ` · ${plural(d.anuladas, 'anulada')}`}
              </p>
            </div>
            <div className="rounded-2xl bg-[#f6d066] text-[#1c1c1e] px-3.5 py-2.5" data-ganancia-cierre>
              <span className="flex items-center gap-1.5 text-[12px] font-semibold">
                <span className="material-symbols-outlined text-[17px]">savings</span>
                Ganancia de esta caja
              </span>
              <strong className="block font-display text-[24px] leading-tight">{formatCOP(d.ganancia.ganancia)}</strong>
              <span className="block text-[11.5px] text-[#1c1c1e]/75">
                {d.ganancia.sinCosto > 0
                  ? `Sin contar ${formatCOP(Math.round(d.ganancia.sinCosto))} de productos sin costo`
                  : 'Lo vendido menos lo que costó'}
              </span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5">
              <span className="w-9 h-9 rounded-full bg-[#a6dcd4] text-[#1c1c1e] text-xs font-bold flex items-center justify-center shrink-0">{iniciales(cajero)}</span>
              <div className="min-w-0 flex-1">
                <span className="block text-[11px] text-white/60">{abierta ? 'La abrió' : 'La cerró'}</span>
                <strong className="block text-sm truncate">{cajero}</strong>
              </div>
              <div className="text-right shrink-0">
                <span className="block text-[11px] text-white/60">Estuvo abierta</span>
                <strong className="block text-sm">{formatDuracionTurno(turno.abierto_en, turno.cerrado_en)}</strong>
              </div>
            </div>
          </section>
        </div>

        {turno.notas_cierre && (
          <div className="rounded-2xl bg-[#fff4cc] px-4 py-3 flex gap-2.5 text-sm text-[#5c4300]">
            <span className="material-symbols-outlined text-lg shrink-0">sticky_note_2</span>
            <p>
              <b>Nota del cierre:</b> {turno.notas_cierre}
            </p>
          </div>
        )}

        {/* 2. Cómo pagaron */}
        <section className="rounded-[26px] bg-[#f5f6fa] p-5" data-como-pagaron>
          <div className="flex items-center justify-between gap-3 mb-3">
            <h4 className="font-display font-bold text-[17px] text-[#1c1c1e]">Cómo pagaron</h4>
            <span className="text-xs text-[#6e6e76]">Toca una para ver solo esas ventas</span>
          </div>
          {d.total > 0 && (
            <div className="flex h-3.5 w-full gap-[2px] rounded-full overflow-hidden mb-4" aria-hidden>
              {METODOS.filter((m) => d.porMetodo[m.k].total > 0).map((m) => (
                <span key={m.k} style={{ width: `${(d.porMetodo[m.k].total / d.total) * 100}%`, background: m.barra }} className="h-full first:rounded-l-full last:rounded-r-full" />
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {METODOS.map((m) => {
              const x = d.porMetodo[m.k];
              const activo = filtro === m.k;
              return (
                <button
                  key={m.k}
                  type="button"
                  disabled={!x.ventas}
                  onClick={() => elegir(activo ? 'todas' : m.k)}
                  className={`text-left rounded-2xl bg-white p-3.5 flex flex-col gap-1 transition-all cursor-pointer disabled:cursor-default disabled:opacity-55 ${
                    activo ? 'ring-2 ring-[#1c1c1e]' : 'hover:-translate-y-0.5'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: m.barra }} />
                    <span className="text-[13px] font-semibold text-[#1c1c1e]">{m.t}</span>
                    <span className={`material-symbols-outlined text-[18px] ml-auto rounded-lg p-1 ${m.chip}`}>{m.i}</span>
                  </span>
                  <strong className="font-display text-[20px] text-[#1c1c1e] leading-tight">{formatCOP(x.total)}</strong>
                  <span className="text-[11.5px] text-[#6e6e76]">
                    {x.ventas ? plural(x.ventas, 'venta') : 'Ninguna'}
                    {d.total > 0 && x.total > 0 && ` · ${Math.round((x.total / d.total) * 100)}%`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Ventas de esta caja */}
        <section className="rounded-[26px] border border-[#ecedf2] p-5" data-ventas-cierre>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h4 className="font-display font-bold text-[17px] text-[#1c1c1e]">Ventas de esta caja</h4>
            <div className="flex flex-wrap gap-1.5">
              {filtros.map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => elegir(f.k)}
                  className={`h-8 px-3 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    filtro === f.k ? 'bg-[#1c1c1e] text-white' : 'bg-[#f5f6fa] text-[#1c1c1e] hover:bg-[#e8e9ef]'
                  }`}
                >
                  {f.t}
                  <span className={`rounded-full px-1.5 text-[11px] ${filtro === f.k ? 'bg-white/20' : 'bg-white'}`}>{f.n}</span>
                </button>
              ))}
            </div>
          </div>

          {lista.length === 0 ? (
            <div className="rounded-2xl bg-[#f5f6fa] py-8 text-center">
              <span className="material-symbols-outlined text-3xl text-[#c9ccd4]">receipt_long</span>
              <p className="text-sm text-[#5b6577] mt-1">{d.delTurno.length ? 'No hay ventas con ese filtro' : 'No se vendió nada en esta caja'}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {lista.slice(0, cuantas).map((v) => {
                const cli = clientes.find((c) => c.id === v.cliente_id);
                const anulada = v.estado !== 'completada';
                const unidades = v.items.reduce((a, i) => a + i.cantidad, 0);
                const refs = v.pagos.filter((p) => p.referencia).map((p) => p.referencia);
                return (
                  <button
                    key={v.id}
                    type="button"
                    data-venta-cierre={v.numero}
                    onClick={() => setViendo(v)}
                    title="Ver el recibo"
                    className={`w-full text-left rounded-2xl bg-white border border-[#ecedf2] px-3 py-2.5 flex items-center gap-3 cursor-pointer transition-colors hover:border-[#a6dcd4] hover:bg-[#f7fbfa] ${anulada ? 'opacity-65' : ''}`}
                  >
                    <span className="w-[68px] shrink-0 text-center rounded-xl bg-[#f5f6fa] py-1.5">
                      <span className="block text-[12.5px] font-bold text-[#1c1c1e] leading-tight">{hora(v.fecha_hora)}</span>
                      <span className="block text-[10.5px] text-[#8a8f9c]">{v.numero}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="material-symbols-outlined text-[16px] text-[#8a8f9c]">{cli ? 'person' : 'storefront'}</span>
                        <strong className="text-sm text-[#1c1c1e] truncate">{cli?.nombre_completo || 'Cliente de paso'}</strong>
                        {anulada && <span className="rounded-full px-1.5 py-px text-[10.5px] font-semibold bg-[#ffdad6] text-[#d9534f] shrink-0">Anulada</span>}
                      </span>
                      <span className="block text-xs text-[#6e6e76] truncate mt-0.5">
                        {plural(unidades, 'producto')}
                        {v.items[0] && ` · ${v.items[0].nombre_producto}${v.items.length > 1 ? ` y ${v.items.length - 1} más` : ''}`}
                        {refs.length > 0 && ` · Ref. ${refs.join(', ')}`}
                      </span>
                    </span>
                    <span className="hidden md:flex flex-wrap justify-end gap-1 max-w-[260px]">
                      {v.pagos.map((p) => (
                        <span key={p.id} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${METODO[p.metodo].chip}`}>
                          <span className="material-symbols-outlined text-[13px]">{METODO[p.metodo].i}</span>
                          {v.pagos.length > 1 ? formatCOP(p.monto) : METODO[p.metodo].t}
                        </span>
                      ))}
                    </span>
                    <strong className={`font-display text-[16px] text-[#1c1c1e] w-[104px] text-right shrink-0 ${anulada ? 'line-through' : ''}`}>{formatCOP(v.total)}</strong>
                  </button>
                );
              })}
              {lista.length > cuantas && (
                <button
                  type="button"
                  onClick={() => setCuantas((n) => n + PASO)}
                  className="self-center mt-1 h-10 px-5 rounded-full bg-[#f5f6fa] text-sm font-semibold text-[#1c1c1e] hover:bg-[#e8e9ef] cursor-pointer"
                >
                  Mostrar más ({lista.length - cuantas} más)
                </button>
              )}
            </div>
          )}
        </section>

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={() => window.print()} className={botonSuave}>
            <span className="material-symbols-outlined text-lg">print</span>
            Imprimir
          </button>
          <button type="button" onClick={onCerrar} className={botonPrincipal}>
            Cerrar
          </button>
        </div>
      </div>
      {viendo && <Recibo venta={viendo} onCerrar={() => setViendo(null)} />}
    </Ventana>
  );
};
