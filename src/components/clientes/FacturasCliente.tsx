// Historial de facturas de un cliente: todas sus compras, de la más nueva a la
// más vieja, agrupadas por mes. Al tocar una se ve el recibo tal como salió y se
// puede volver a imprimir.
import React, { useMemo, useState } from 'react';
import type { MetodoPago, Venta } from '../../types';
import { formatCOP, plural } from '../../utils/formatters';
import { Recibo } from '../caja/partes/Recibo';

const PASO = 30;

const METODO: Record<MetodoPago, { t: string; i: string; c: string }> = {
  efectivo: { t: 'Efectivo', i: 'payments', c: 'bg-[#dcfce7] text-[#166534]' },
  transferencia: { t: 'Transferencia', i: 'account_balance', c: 'bg-[#a6dcd4]/50 text-[#134e4a]' },
  datafono: { t: 'Datáfono', i: 'credit_card', c: 'bg-[#dcdaf2] text-[#312e81]' },
  fiado: { t: 'Fiado', i: 'edit_note', c: 'bg-[#ffdad6] text-[#93000a]' },
};

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const mesDe = (iso: string) => {
  const t = new Date(iso).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'America/Bogota' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const diaYHora = (iso: string) =>
  new Date(iso).toLocaleString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });

/** Métodos de pago de la venta, sin repetir. */
const metodosDe = (v: Venta) => [...new Set(v.pagos.map((p) => p.metodo))];

/** Una factura en una línea: número, fecha, qué llevó, cómo pagó y cuánto. */
export const FilaFactura: React.FC<{ venta: Venta; onAbrir: () => void }> = ({ venta: v, onAbrir }) => {
  const anulada = v.estado !== 'completada';
  const unidades = v.items.reduce((a, i) => a + i.cantidad, 0);
  const resumen = v.items
    .slice(0, 2)
    .map((i) => `${i.nombre_producto}${i.cantidad > 1 ? ` ×${i.cantidad}` : ''}`)
    .join(', ');
  return (
    <button
      type="button"
      data-factura={v.numero}
      onClick={onAbrir}
      title="Ver el recibo"
      className={`w-full text-left rounded-2xl bg-white border border-[#ecedf2] px-3 py-2.5 flex items-center gap-3 cursor-pointer transition-colors hover:border-[#a6dcd4] hover:bg-[#f7fbfa] ${anulada ? 'opacity-70' : ''}`}
    >
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${anulada ? 'bg-[#f5f6fa] text-[#8a8f9c]' : 'bg-[#a6dcd4]/40 text-[#1c1c1e]'}`}>
        <span className="material-symbols-outlined text-[20px]">{anulada ? 'receipt_long_off' : 'receipt_long'}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 min-w-0">
          <strong className="text-sm text-[#1c1c1e] shrink-0">{v.numero}</strong>
          <span className="text-[11.5px] text-[#6e6e76] truncate">{diaYHora(v.fecha_hora)}</span>
        </span>
        <span className="block text-xs text-[#5b6577] truncate mt-0.5" title={v.items.map((i) => `${i.nombre_producto} ×${i.cantidad}`).join('\n')}>
          {resumen || 'Sin productos'}
          {v.items.length > 2 && <span className="text-[#8a8f9c]"> · +{v.items.length - 2} más</span>}
        </span>
        <span className="flex flex-wrap items-center gap-1 mt-1">
          {metodosDe(v).map((m) => (
            <span key={m} className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[10.5px] font-semibold ${METODO[m].c}`}>
              <span className="material-symbols-outlined text-[12px]">{METODO[m].i}</span>
              {METODO[m].t}
            </span>
          ))}
          {!!v.domicilio && (
            <span className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[10.5px] font-semibold bg-[#fef3c7] text-[#92400e]">
              <span className="material-symbols-outlined text-[12px]">two_wheeler</span>
              Domicilio
            </span>
          )}
          {anulada && <span className="rounded-full px-1.5 py-px text-[10.5px] font-semibold bg-[#ffdad6] text-[#d9534f]">Anulada</span>}
        </span>
      </span>
      <span className="text-right shrink-0">
        <span className={`block font-display font-bold text-[#1c1c1e] ${anulada ? 'line-through' : ''}`}>{formatCOP(v.total)}</span>
        <span className="block text-[11px] text-[#8a8f9c]">{plural(unidades, 'unidad', 'unidades')}</span>
      </span>
      <span className="material-symbols-outlined text-[18px] text-[#c9ccd4] shrink-0">chevron_right</span>
    </button>
  );
};

export const FacturasCliente: React.FC<{ ventas: Venta[] }> = ({ ventas }) => {
  const [buscar, setBuscar] = useState('');
  const [cuantas, setCuantas] = useState(PASO);
  const [viendo, setViendo] = useState<Venta | null>(null);

  const ordenadas = useMemo(() => [...ventas].sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora)), [ventas]);
  const q = sinTildes(buscar.trim());
  const lista = q
    ? ordenadas.filter(
        (v) =>
          sinTildes(v.numero).includes(q) ||
          v.items.some((i) => sinTildes(i.nombre_producto).includes(q)) ||
          String(v.total).includes(q.replace(/\D/g, '') || '§')
      )
    : ordenadas;
  const validas = ventas.filter((v) => v.estado === 'completada');
  const total = validas.reduce((a, v) => a + v.total, 0);

  // Agrupadas por mes, solo las que se están mostrando
  const grupos: { mes: string; ventas: Venta[]; total: number }[] = [];
  for (const v of lista.slice(0, cuantas)) {
    const mes = mesDe(v.fecha_hora);
    let g = grupos[grupos.length - 1];
    if (!g || g.mes !== mes) grupos.push((g = { mes, ventas: [], total: 0 }));
    g.ventas.push(v);
    if (v.estado === 'completada') g.total += v.total;
  }

  if (!ventas.length) {
    return (
      <div className="rounded-2xl bg-[#f5f6fa] py-8 px-4 text-center">
        <span className="material-symbols-outlined text-3xl text-[#c9ccd4]">receipt_long</span>
        <p className="text-sm text-[#5b6577] mt-1">Aún no tiene facturas</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5" data-facturas-cliente>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-[#a6dcd4]/35 px-3 py-2">
          <span className="block text-[11px] text-[#5b6577]">Facturas</span>
          <strong className="block font-display text-base text-[#1c1c1e]">{validas.length}</strong>
        </div>
        <div className="rounded-2xl bg-[#f6d066]/40 px-3 py-2 min-w-0">
          <span className="block text-[11px] text-[#5b6577]">Ha comprado</span>
          <strong className="block font-display text-base text-[#1c1c1e] truncate" title={formatCOP(total)}>{formatCOP(total)}</strong>
        </div>
        <div className="rounded-2xl bg-[#dcdaf2]/70 px-3 py-2 min-w-0">
          <span className="block text-[11px] text-[#5b6577]">Promedio</span>
          <strong className="block font-display text-base text-[#1c1c1e] truncate">{validas.length ? formatCOP(Math.round(total / validas.length)) : '—'}</strong>
        </div>
      </div>

      <label className="h-10 px-3.5 rounded-full bg-[#f5f6fa] flex items-center gap-2 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#a6dcd4] transition-colors">
        <span className="material-symbols-outlined text-[19px] text-[#8a8f9c]">search</span>
        <input
          value={buscar}
          onChange={(e) => {
            setBuscar(e.target.value);
            setCuantas(PASO);
          }}
          placeholder="Buscar por número, producto o valor…"
          aria-label="Buscar factura"
          data-scanner-ignore="true"
          className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
        />
        {buscar && (
          <button type="button" title="Borrar" onClick={() => setBuscar('')} className="material-symbols-outlined w-7 h-7 rounded-full text-[18px] text-gray-400 hover:bg-[#e8e9ef] cursor-pointer">
            close
          </button>
        )}
      </label>

      {lista.length === 0 && <p className="text-sm text-[#5b6577] text-center py-4">No hay facturas con "{buscar}"</p>}

      {grupos.map((g) => (
        <section key={g.mes} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-1 pt-1">
            <span className="text-xs font-bold text-[#1c1c1e]">
              {g.mes} <span className="font-medium text-[#8a8f9c]">· {plural(g.ventas.length, 'factura')}</span>
            </span>
            <span className="text-xs font-semibold text-[#5b6577]">{formatCOP(g.total)}</span>
          </div>
          {g.ventas.map((v) => (
            <FilaFactura key={v.id} venta={v} onAbrir={() => setViendo(v)} />
          ))}
        </section>
      ))}

      {lista.length > cuantas && (
        <button
          type="button"
          onClick={() => setCuantas((n) => n + PASO)}
          className="self-center mt-1 h-10 px-5 rounded-full bg-[#f5f6fa] text-sm font-semibold text-[#1c1c1e] hover:bg-[#e8e9ef] cursor-pointer"
        >
          Mostrar más ({lista.length - cuantas} más)
        </button>
      )}

      {viendo && <Recibo venta={viendo} onCerrar={() => setViendo(null)} />}
    </div>
  );
};
