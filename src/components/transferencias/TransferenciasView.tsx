// Transferencias por revisar: los clientes mandan el comprobante por WhatsApp y aquí
// se marca si la plata llegó o no. El Dashboard solo suma las confirmadas.
// Pensado para muchas: filas compactas por día, buscador, y confirmar varias a la vez.
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { usarTransferencias } from '../../hooks/usarTransferencias';
import { formatCOP, plural } from '../../utils/formatters';
import { hoyLocal } from '../../utils/cuadre';
import { sumarDias } from '../../utils/historial';
import { confirmar } from '../../utils/dialogos';
import type { Transferencia } from '../../utils/transferencias';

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
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const COLOR_ESTADO = { pendiente: '#f0b429', confirmada: '#2f7d7d', no_llego: '#e5484d' } as const;
const PASO = 40;

export const TransferenciasView: React.FC = () => {
  const { clientes, revisarTransferencia } = useApp();
  const { lista, resumen } = usarTransferencias();
  const [filtro, setFiltro] = useState<Filtro>('pendiente');
  const [buscar, setBuscar] = useState('');
  const [notaDe, setNotaDe] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [cuantas, setCuantas] = useState(PASO);

  const nombreCliente = (id?: string) => (id ? clientes.find((c) => c.id === id)?.nombre_completo || 'Cliente' : 'Cliente de paso');
  const q = sinTildes(buscar.trim());
  const digitos = buscar.replace(/\D/g, '');
  const delFiltro = filtro === 'todas' ? lista : lista.filter((t) => t.estado === filtro);
  const visibles = delFiltro.filter(
    (t) =>
      !q ||
      sinTildes(nombreCliente(t.cliente_id)).includes(q) ||
      sinTildes(t.detalle).includes(q) ||
      sinTildes(t.venta_numero || '').includes(q) ||
      sinTildes(t.referencia || '').includes(q) ||
      (digitos.length >= 3 && String(t.monto).includes(digitos))
  );
  const mostradas = visibles.slice(0, cuantas);
  const porDia = new Map<string, Transferencia[]>();
  for (const t of mostradas) porDia.set(t.dia, [...(porDia.get(t.dia) || []), t]);

  const pendientesVisibles = visibles.filter((t) => t.estado === 'pendiente');
  const elegidas = pendientesVisibles.filter((t) => marcadas.has(t.id));
  const todasMarcadas = pendientesVisibles.length > 0 && elegidas.length === pendientesVisibles.length;

  const cambiarFiltro = (f: Filtro) => {
    setFiltro(f);
    setMarcadas(new Set());
    setCuantas(PASO);
    setNotaDe(null);
  };
  const marcar = (id: string) =>
    setMarcadas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const confirmarVarias = async () => {
    if (!elegidas.length) return;
    const total = elegidas.reduce((a, t) => a + t.monto, 0);
    if (!(await confirmar(`¿Ya revisaste que llegaron ${plural(elegidas.length, 'transferencia')} por ${formatCOP(total)}?`, { titulo: 'Confirmar varias' }))) return;
    elegidas.forEach((t) => revisarTransferencia(t, 'confirmada'));
    setMarcadas(new Set());
  };

  const noLlego = (t: Transferencia) => {
    if (revisarTransferencia(t, 'no_llego', nota)) {
      setNotaDe(null);
      setNota('');
    }
  };

  const FILTROS: { id: Filtro; texto: string; n: number }[] = [
    { id: 'pendiente', texto: 'Por revisar', n: resumen.pendientes.cuantas },
    { id: 'confirmada', texto: 'Llegaron', n: resumen.confirmadas.cuantas },
    { id: 'no_llego', texto: 'No llegaron', n: resumen.noLlegaron.cuantas },
    { id: 'todas', texto: 'Todas', n: lista.length },
  ];

  const RESUMEN = [
    {
      id: 'pendiente' as const,
      titulo: 'Por revisar',
      icono: 'hourglass_top',
      fondo: resumen.pendientes.cuantas ? 'bg-[#f8db42]' : 'bg-white',
      chip: 'bg-white/70',
      total: resumen.pendientes.total,
      texto: resumen.pendientes.cuantas ? `${plural(resumen.pendientes.cuantas, 'transferencia')} sin confirmar` : 'Todo revisado',
      nota: 'Aún no se suman en el Dashboard',
    },
    {
      id: 'confirmada' as const,
      titulo: 'Llegaron',
      icono: 'verified',
      fondo: 'bg-[#a6dcd4]',
      chip: 'bg-white/70',
      total: resumen.confirmadas.total,
      texto: `${plural(resumen.confirmadas.cuantas, 'transferencia')} confirmadas`,
      nota: 'Ya cuentan en el Dashboard',
    },
    {
      id: 'no_llego' as const,
      titulo: 'No llegaron',
      icono: 'block',
      fondo: resumen.noLlegaron.cuantas ? 'bg-[#ffd6d6]' : 'bg-white',
      chip: 'bg-white/70',
      total: resumen.noLlegaron.total,
      texto: plural(resumen.noLlegaron.cuantas, 'transferencia'),
      nota: 'No se cuentan',
    },
  ];

  return (
    <div className="flex flex-col gap-4 pb-10 min-w-0">
      {/* Resumen */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {RESUMEN.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => cambiarFiltro(r.id)}
            className={`text-left rounded-[28px] p-5 cursor-pointer transition-all ${r.fondo} ${
              filtro === r.id ? 'ring-[3px] ring-[#1c1c1e] ring-offset-2 ring-offset-[#f5f6fa]' : 'hover:-translate-y-0.5'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold text-[15px] text-[#1c1c1e]">
                <span className={`material-symbols-outlined w-9 h-9 rounded-xl ${r.chip} flex items-center justify-center text-[20px]`}>{r.icono}</span>
                {r.titulo}
              </span>
              {filtro === r.id && <span className="text-[11px] font-semibold bg-[#1c1c1e] text-white rounded-full px-2 py-0.5">Viendo</span>}
            </div>
            <p className="font-display font-bold text-[32px] leading-none text-[#1c1c1e] mt-4">{formatCOP(r.total)}</p>
            <p className="text-[13px] text-[#1c1c1e]/75 mt-2">{r.texto}</p>
            <p className="text-[11.5px] text-[#1c1c1e]/55">{r.nota}</p>
          </button>
        ))}
      </div>

      {/* Filtros y buscador */}
      <div className="bg-white rounded-[24px] p-2.5 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 bg-[#f5f6fa] rounded-full p-1" role="tablist" aria-label="Qué mostrar">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filtro === f.id}
              onClick={() => cambiarFiltro(f.id)}
              className={`h-9 px-4 rounded-full text-sm font-semibold cursor-pointer transition-colors flex items-center gap-2 ${
                filtro === f.id ? 'bg-[#1c1c1e] text-white' : 'text-[#1c1c1e] hover:bg-white'
              }`}
            >
              {f.texto}
              <span className={`text-[11px] min-w-5 px-1.5 rounded-full ${filtro === f.id ? 'bg-white/20' : 'bg-white'}`}>{f.n}</span>
            </button>
          ))}
        </div>
        <label className="flex-1 min-w-[220px] h-11 px-4 rounded-full bg-[#f5f6fa] flex items-center gap-2 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#a6dcd4]">
          <span className="material-symbols-outlined text-[20px] text-[#8a8f9c]">search</span>
          <input
            value={buscar}
            onChange={(e) => {
              setBuscar(e.target.value);
              setCuantas(PASO);
            }}
            placeholder="Buscar por cliente, valor, venta o referencia…"
            aria-label="Buscar transferencia"
            className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
          />
          {buscar && (
            <button type="button" title="Borrar" onClick={() => setBuscar('')} className="material-symbols-outlined w-7 h-7 rounded-full text-[18px] text-gray-400 hover:bg-[#e8e9ef] cursor-pointer">
              close
            </button>
          )}
        </label>
      </div>

      {/* Confirmar varias */}
      {pendientesVisibles.length > 1 && (
        <div className={`rounded-[20px] px-4 py-2.5 flex flex-wrap items-center gap-3 transition-colors ${elegidas.length ? 'bg-[#1c1c1e] text-white' : 'bg-[#fff8db] text-[#5c4300]'}`}>
          <label className="flex items-center gap-2.5 cursor-pointer text-sm font-semibold">
            <input
              type="checkbox"
              checked={todasMarcadas}
              onChange={() => setMarcadas(todasMarcadas ? new Set() : new Set(pendientesVisibles.map((t) => t.id)))}
              className="w-5 h-5 accent-[#2f7d7d] cursor-pointer"
            />
            {elegidas.length
              ? `${plural(elegidas.length, 'seleccionada')} · ${formatCOP(elegidas.reduce((a, t) => a + t.monto, 0))}`
              : 'Marca las que ya viste en el banco y confírmalas juntas'}
          </label>
          {elegidas.length > 0 && (
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => setMarcadas(new Set())} className="h-9 px-4 rounded-full text-sm font-semibold text-white/80 hover:bg-white/10 cursor-pointer">
                Quitar marcas
              </button>
              <button type="button" onClick={confirmarVarias} className="h-9 px-4 rounded-full bg-[#a6dcd4] text-[#1c1c1e] text-sm font-semibold hover:bg-[#8fcfc6] flex items-center gap-1.5 cursor-pointer">
                <span className="material-symbols-outlined text-lg">done_all</span>
                Confirmar {elegidas.length}
              </button>
            </div>
          )}
        </div>
      )}

      {visibles.length === 0 && (
        <div className="bg-white rounded-[28px] p-10 text-center">
          <span className="material-symbols-outlined w-16 h-16 rounded-full bg-[#dcf3ee] text-[#2f7d7d] inline-flex items-center justify-center text-[34px]">
            {q ? 'search_off' : filtro === 'pendiente' ? 'task_alt' : 'inbox'}
          </span>
          <p className="font-display font-bold text-lg text-[#1c1c1e] mt-3">
            {q ? `Nada con "${buscar.trim()}"` : filtro === 'pendiente' ? '¡Todo revisado!' : 'No hay nada aquí'}
          </p>
          <p className="text-sm text-gray-500 mt-1">
            {q ? 'Prueba con otro nombre, valor o número de venta.' : 'Cuando se cobre por transferencia en la Caja o en Fiados, aparece aquí para confirmarla.'}
          </p>
        </div>
      )}

      {[...porDia.entries()].map(([dia, items]) => (
        <section key={dia} data-dia-transferencias className="bg-white rounded-[28px] overflow-hidden">
          <header className="px-5 py-3 flex items-center justify-between gap-3 border-b border-[#f0f1f5]">
            <span className="flex items-center gap-2.5">
              <span className="font-display font-bold text-[17px] text-[#1c1c1e]">{nombreDia(dia)}</span>
              <span className="text-[12px] font-semibold text-[#5b6577] bg-[#f5f6fa] rounded-full px-2.5 py-0.5">{plural(items.length, 'transferencia')}</span>
            </span>
            <span className="font-display font-bold text-[17px] text-[#1c1c1e]">{formatCOP(items.reduce((a, t) => a + t.monto, 0))}</span>
          </header>
          <div className="divide-y divide-[#f0f1f5]">
            {items.map((t) => {
              const pendiente = t.estado === 'pendiente';
              const marcada = marcadas.has(t.id);
              return (
                <div key={t.id} data-transferencia className={`relative ${marcada ? 'bg-[#f2faf8]' : t.estado === 'no_llego' ? 'bg-[#fff8f8]' : ''}`}>
                  <span className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full" style={{ background: COLOR_ESTADO[t.estado] }} aria-hidden="true" />
                  <div className="pl-5 pr-4 py-3 flex items-center gap-3 min-w-0">
                    {pendiente && pendientesVisibles.length > 1 && (
                      <input type="checkbox" checked={marcada} onChange={() => marcar(t.id)} aria-label="Marcar" className="w-5 h-5 shrink-0 accent-[#2f7d7d] cursor-pointer" />
                    )}
                    <span
                      className={`material-symbols-outlined w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-[20px] ${
                        t.origen === 'abono' ? 'bg-[#e9e8f7] text-[#4b4790]' : 'bg-[#dcf3ee] text-[#2f7d7d]'
                      }`}
                      title={t.origen === 'abono' ? 'Abono a un fiado' : 'Venta'}
                    >
                      {t.origen === 'abono' ? 'handshake' : 'shopping_bag'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] text-[#1c1c1e] truncate">
                        <strong className="font-semibold">{nombreCliente(t.cliente_id)}</strong>
                        <span className="text-[#6e6e76]"> · {t.detalle}</span>
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 flex-wrap text-[12px] text-[#8a8f9c]">
                        <span>{hora(t.fecha)}</span>
                        {t.venta_numero && <span className="bg-[#f5f6fa] text-[#5b6577] rounded-md px-1.5 font-mono">{t.venta_numero}</span>}
                        {t.origen === 'abono' && <span className="bg-[#e9e8f7] text-[#4b4790] rounded-md px-1.5">Abono</span>}
                        {t.referencia && <span className="bg-[#fff4cc] text-[#5c4300] rounded-md px-1.5 font-mono">Ref. {t.referencia}</span>}
                        {!pendiente && t.revision && (
                          <span>
                            · {t.estado === 'confirmada' ? 'Confirmó' : 'Marcó'} {t.revision.empleado_nombre.split(' ')[0]},{' '}
                            {new Date(t.revision.revisado_en).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                          </span>
                        )}
                      </p>
                    </div>
                    <span className={`font-display font-bold text-lg whitespace-nowrap ${t.estado === 'no_llego' ? 'text-[#b42318] line-through decoration-2' : 'text-[#1c1c1e]'}`}>
                      {formatCOP(t.monto)}
                    </span>
                    {pendiente ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          title="No llegó"
                          onClick={() => {
                            setNotaDe(notaDe === t.id ? null : t.id);
                            setNota('');
                          }}
                          className={`h-9 px-3 rounded-full text-[13px] font-semibold flex items-center gap-1 cursor-pointer ${
                            notaDe === t.id ? 'bg-[#e5484d] text-white' : 'bg-[#fff0f0] text-[#b42318] hover:bg-[#ffe1e1]'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[18px]">block</span>
                          <span className="hidden lg:inline">No llegó</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => revisarTransferencia(t, 'confirmada')}
                          className="h-9 px-4 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white text-[13px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]">check</span>Llegó
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full h-8 px-3 text-[12.5px] font-semibold ${
                            t.estado === 'confirmada' ? 'bg-[#dcf3ee] text-[#1f6b63]' : 'bg-[#ffe1e1] text-[#b42318]'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]">{t.estado === 'confirmada' ? 'verified' : 'block'}</span>
                          {t.estado === 'confirmada' ? 'Llegó' : 'No llegó'}
                        </span>
                        <button
                          type="button"
                          onClick={() => revisarTransferencia(t, null)}
                          title="Volver a dejarla por revisar"
                          className="material-symbols-outlined w-8 h-8 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] text-[#5b6577] text-[18px] cursor-pointer"
                        >
                          undo
                        </button>
                      </div>
                    )}
                  </div>

                  {t.revision?.nota && <p className="text-xs text-[#b42318] bg-white/80 rounded-xl px-3 py-1.5 mb-3 ml-[4.5rem] mr-4">Nota: {t.revision.nota}</p>}

                  {notaDe === t.id && pendiente && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        noLlego(t);
                      }}
                      className="flex flex-wrap items-center gap-2 bg-[#fff0f0] rounded-2xl p-2.5 mb-3 ml-[4.5rem] mr-4"
                    >
                      <input
                        autoFocus
                        value={nota}
                        onChange={(e) => setNota(e.target.value)}
                        placeholder="¿Qué pasó? (opcional) ej. no aparece en Nequi, le escribí al cliente"
                        aria-label="Nota de por qué no llegó"
                        className="flex-1 min-w-[220px] h-10 rounded-full bg-white border border-[#f3c9c9] px-4 text-sm focus:outline-none focus:ring-2 focus:ring-[#ffb4ab]"
                      />
                      <button type="submit" className="h-10 px-4 rounded-full bg-[#e5484d] hover:bg-[#b42318] text-white font-semibold text-sm cursor-pointer">
                        Marcar que no llegó
                      </button>
                      <button type="button" onClick={() => setNotaDe(null)} className="h-10 px-3 rounded-full text-sm font-semibold text-gray-600 cursor-pointer">
                        Cancelar
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {visibles.length > cuantas && (
        <button type="button" onClick={() => setCuantas((n) => n + PASO)} className="self-center h-11 px-6 rounded-full bg-white text-sm font-semibold text-[#1c1c1e] hover:bg-[#e8e9ef] cursor-pointer">
          Mostrar más ({visibles.length - cuantas} más)
        </button>
      )}

      <p className="text-xs text-center text-[#8a8f9c]">Busca el comprobante en WhatsApp o en el banco y marca si llegó. Solo las que llegaron se suman en el Dashboard.</p>
    </div>
  );
};
