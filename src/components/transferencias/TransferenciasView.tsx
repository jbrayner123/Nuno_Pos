// Transferencias por revisar: los clientes mandan el comprobante por WhatsApp y aquí
// se marca si la plata llegó o no. El Dashboard solo suma las confirmadas.
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { usarTransferencias } from '../../hooks/usarTransferencias';
import { formatCOP, plural } from '../../utils/formatters';
import { hoyLocal } from '../../utils/cuadre';
import { sumarDias } from '../../utils/historial';
import type { Transferencia } from '../../utils/transferencias';

const tarjeta =
  'bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_1px_2px_rgba(14,28,46,0.04),0_10px_28px_-16px_rgba(14,28,46,0.18)]';

type Filtro = 'pendiente' | 'confirmada' | 'no_llego' | 'todas';

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreDia = (dia: string) => {
  const hoy = hoyLocal();
  if (dia === hoy) return 'Hoy';
  if (dia === sumarDias(hoy, -1)) return 'Ayer';
  const [a, m, d] = dia.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  return `${DIAS[f.getDay()][0].toUpperCase()}${DIAS[f.getDay()].slice(1)} ${d} de ${MESES[m - 1]}`;
};
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });

export const TransferenciasView: React.FC = () => {
  const { clientes, revisarTransferencia } = useApp();
  const { lista, resumen } = usarTransferencias();
  const [filtro, setFiltro] = useState<Filtro>('pendiente');
  const [notaDe, setNotaDe] = useState<string | null>(null);
  const [nota, setNota] = useState('');

  const nombreCliente = (id?: string) => (id ? clientes.find((c) => c.id === id)?.nombre_completo || 'Cliente' : 'Cliente de paso');
  const visibles = filtro === 'todas' ? lista : lista.filter((t) => t.estado === filtro);
  const porDia = new Map<string, Transferencia[]>();
  for (const t of visibles) porDia.set(t.dia, [...(porDia.get(t.dia) || []), t]);

  const FILTROS: { id: Filtro; texto: string; n: number }[] = [
    { id: 'pendiente', texto: 'Por revisar', n: resumen.pendientes.cuantas },
    { id: 'confirmada', texto: 'Confirmadas', n: resumen.confirmadas.cuantas },
    { id: 'no_llego', texto: 'No llegaron', n: resumen.noLlegaron.cuantas },
    { id: 'todas', texto: 'Todas', n: lista.length },
  ];

  const noLlego = (t: Transferencia) => {
    if (revisarTransferencia(t, 'no_llego', nota)) {
      setNotaDe(null);
      setNota('');
    }
  };

  return (
    <div className="flex flex-col gap-5 pb-10">
      {/* Resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setFiltro('pendiente')}
          className={`text-left rounded-3xl px-5 py-4 cursor-pointer transition-colors ${resumen.pendientes.cuantas ? 'bg-[#fff4cc] text-[#5c4300]' : `${tarjeta}`}`}
        >
          <p className="text-xs font-semibold opacity-80 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base">hourglass_top</span>Por revisar
          </p>
          <p className="font-display font-black text-2xl mt-0.5">{formatCOP(resumen.pendientes.total)}</p>
          <p className="text-[11px] opacity-80">
            {resumen.pendientes.cuantas ? `${plural(resumen.pendientes.cuantas, 'transferencia')} sin confirmar · no se suman en el Dashboard` : 'Todo revisado'}
          </p>
        </button>
        <button type="button" onClick={() => setFiltro('confirmada')} className={`${tarjeta} text-left px-5 py-4 cursor-pointer`}>
          <p className="text-xs font-semibold text-gray-500 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-[#006a61]">verified</span>Confirmadas
          </p>
          <p className="font-display font-black text-2xl text-[#0e1c2e] mt-0.5">{formatCOP(resumen.confirmadas.total)}</p>
          <p className="text-[11px] text-gray-500">{plural(resumen.confirmadas.cuantas, 'transferencia')} · la plata llegó</p>
        </button>
        <button
          type="button"
          onClick={() => setFiltro('no_llego')}
          className={`text-left rounded-3xl px-5 py-4 cursor-pointer ${resumen.noLlegaron.cuantas ? 'bg-[#ffe1e1] text-[#8a1010]' : tarjeta}`}
        >
          <p className="text-xs font-semibold opacity-80 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base">block</span>No llegaron
          </p>
          <p className="font-display font-black text-2xl mt-0.5">{formatCOP(resumen.noLlegaron.total)}</p>
          <p className="text-[11px] opacity-80">{plural(resumen.noLlegaron.cuantas, 'transferencia')} · no se cuentan</p>
        </button>
      </div>

      <div className={`${tarjeta} p-3 flex flex-wrap items-center justify-between gap-2`}>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Qué mostrar">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={`h-9 px-4 rounded-full text-sm font-headline font-bold cursor-pointer transition-colors flex items-center gap-2 ${
                filtro === f.id ? 'bg-[#006a61] text-white' : 'bg-[#f0f3ff] text-[#0e1c2e] hover:bg-[#e2e8fb]'
              }`}
            >
              {f.texto}
              <span className={`font-mono text-[11px] px-1.5 rounded-full ${filtro === f.id ? 'bg-white/20' : 'bg-white'}`}>{f.n}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-500 px-2">Busca el comprobante en WhatsApp o en el banco y marca si llegó.</p>
      </div>

      {visibles.length === 0 && (
        <div className={`${tarjeta} p-10 text-center`}>
          <span className="material-symbols-outlined text-4xl text-[#006a61]">{filtro === 'pendiente' ? 'task_alt' : 'inbox'}</span>
          <p className="font-display font-bold text-lg text-[#0e1c2e] mt-2">
            {filtro === 'pendiente' ? 'No hay transferencias por revisar' : 'No hay nada aquí'}
          </p>
          <p className="text-sm text-gray-500">Cuando se cobre por transferencia en la Caja o en Fiados, aparece aquí para confirmarla.</p>
        </div>
      )}

      {[...porDia.entries()].map(([dia, items]) => (
        <section key={dia} className="flex flex-col gap-2">
          <h3 className="font-display font-bold text-sm text-[#0e1c2e]/70 px-1 flex justify-between">
            <span>{nombreDia(dia)}</span>
            <span className="font-mono">{formatCOP(items.reduce((a, t) => a + t.monto, 0))}</span>
          </h3>
          <div className={`${tarjeta} divide-y divide-[#eef1f6] overflow-hidden`}>
            {items.map((t) => (
              <div
                key={t.id}
                className={`px-5 py-4 flex flex-col gap-3 ${t.estado === 'no_llego' ? 'bg-[#fff6f6]' : ''}`}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-[#f0f3ff] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[#006a61]">{t.origen === 'abono' ? 'handshake' : 'account_balance'}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-black text-xl text-[#0e1c2e] leading-tight">{formatCOP(t.monto)}</p>
                    <p className="text-sm text-[#0e1c2e]/80 truncate">
                      <strong className="font-semibold">{nombreCliente(t.cliente_id)}</strong> · {t.detalle}
                    </p>
                    <p className="text-[11px] text-gray-500 font-mono">
                      {hora(t.fecha)}
                      {t.venta_numero ? ` · Venta ${t.venta_numero}` : ''}
                      {t.referencia ? ` · Ref. ${t.referencia}` : ''}
                    </p>
                  </div>

                  {t.estado === 'pendiente' ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setNotaDe(notaDe === t.id ? null : t.id);
                          setNota('');
                        }}
                        className="h-10 px-4 rounded-full bg-[#fff0f0] hover:bg-[#ffe1e1] text-[#8a1010] font-headline font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-lg">block</span>No llegó
                      </button>
                      <button
                        type="button"
                        onClick={() => revisarTransferencia(t, 'confirmada')}
                        className="h-10 px-5 rounded-full bg-[#006a61] hover:bg-[#005049] text-white font-headline font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-lg">check</span>Confirmar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                            t.estado === 'confirmada' ? 'bg-[#d8f5ef] text-[#00513f]' : 'bg-[#ffe1e1] text-[#8a1010]'
                          }`}
                        >
                          <span className="material-symbols-outlined text-sm">{t.estado === 'confirmada' ? 'verified' : 'block'}</span>
                          {t.estado === 'confirmada' ? 'Llegó' : 'No llegó'}
                        </span>
                        {t.revision && (
                          <span className="block text-[11px] text-gray-500 mt-1">
                            {t.revision.empleado_nombre} ·{' '}
                            {new Date(t.revision.revisado_en).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => revisarTransferencia(t, null)}
                        title="Volver a dejarla por revisar"
                        className="h-9 px-3 rounded-full bg-[#f0f3ff] hover:bg-[#e2e8fb] text-[#0e1c2e] text-xs font-headline font-bold cursor-pointer"
                      >
                        Deshacer
                      </button>
                    </div>
                  )}
                </div>

                {t.revision?.nota && <p className="text-xs text-[#8a1010] bg-white/70 rounded-xl px-3 py-2 ml-15">Nota: {t.revision.nota}</p>}

                {notaDe === t.id && t.estado === 'pendiente' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      noLlego(t);
                    }}
                    className="flex flex-wrap items-center gap-2 bg-[#fff6f6] rounded-2xl p-3"
                  >
                    <input
                      autoFocus
                      value={nota}
                      onChange={(e) => setNota(e.target.value)}
                      placeholder="Nota (opcional): ej. no aparece en Nequi, le escribí al cliente"
                      aria-label="Nota de por qué no llegó"
                      className="flex-1 min-w-[220px] h-10 rounded-2xl bg-white border border-[#f3c9c9] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#ffb4ab]"
                    />
                    <button type="submit" className="h-10 px-4 rounded-full bg-[#ba1a1a] hover:bg-[#93000a] text-white font-headline font-bold text-sm cursor-pointer">
                      Marcar que no llegó
                    </button>
                    <button type="button" onClick={() => setNotaDe(null)} className="h-10 px-3 rounded-full text-sm font-semibold text-gray-600 cursor-pointer">
                      Cancelar
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
