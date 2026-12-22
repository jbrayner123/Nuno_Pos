// "Ventas de hoy": ver y reimprimir recibos, hacer devoluciones y anular ventas.
import React, { useState } from 'react';
import type { Venta } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { formatCOP, formatHoraSolo } from '../../../utils/formatters';
import { hoyLocal } from '../../../utils/cuadre';
import { nombreMetodo } from '../../../utils/recibo';
import { Aviso, Segmentos, Titulo, Ventana, botonChico, botonPrincipal, botonSuave, campo, etiqueta } from '../../common/formulario';
import { Recibo } from './Recibo';
import { articulos } from './tipos';
import { porQueNoAnular } from '../../../utils/devoluciones';

const fechaLocal = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const VentasDelDia: React.FC<{ onCerrar: () => void }> = ({ onCerrar }) => {
  const { ventas, devoluciones, clientes, currentUser, turnoActual } = useApp();
  const [viendo, setViendo] = useState<Venta | null>(null);
  const [devolviendo, setDevolviendo] = useState<Venta | null>(null);
  const [anulando, setAnulando] = useState<Venta | null>(null);
  const [busca, setBusca] = useState('');

  const hoy = hoyLocal();
  const lista = ventas
    .filter((v) => fechaLocal(v.fecha_hora) === hoy)
    .filter((v) => {
      const q = busca.trim().toLowerCase();
      if (!q) return true;
      const cli = clientes.find((c) => c.id === v.cliente_id)?.nombre_completo.toLowerCase() || '';
      return v.numero.toLowerCase().includes(q) || cli.includes(q) || v.items.some((i) => i.nombre_producto.toLowerCase().includes(q));
    })
    .sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora));
  const vendidas = ventas.filter((v) => fechaLocal(v.fecha_hora) === hoy && v.estado !== 'anulada');

  if (viendo) return <Recibo venta={viendo} onCerrar={() => setViendo(null)} />;
  if (devolviendo) return <Devolver venta={devolviendo} onCerrar={() => setDevolviendo(null)} />;
  if (anulando) return <Anular venta={anulando} onCerrar={() => setAnulando(null)} />;

  return (
    <Ventana
      titulo="Ventas de hoy"
      subtitulo={`${vendidas.length} ${vendidas.length === 1 ? 'venta' : 'ventas'} · ${formatCOP(vendidas.reduce((a, v) => a + v.total, 0))}`}
      icono="receipt_long"
      onCerrar={onCerrar}
      ancho="max-w-2xl"
    >
      <div className="relative">
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">search</span>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por número, cliente o producto" className={`${campo} pl-10`} data-scanner-ignore="true" />
      </div>
      <div className="flex flex-col gap-2 max-h-[58vh] overflow-y-auto -mx-1 px-1">
        {lista.length === 0 && (
          <div className="py-10 flex flex-col items-center gap-2 text-gray-500 text-sm">
            <span className="material-symbols-outlined text-4xl text-gray-300">receipt_long</span>
            {busca ? 'Ninguna venta de hoy coincide con la búsqueda.' : 'Todavía no hay ventas hoy.'}
          </div>
        )}
        {lista.map((v) => {
          const anulada = v.estado === 'anulada';
          const cli = clientes.find((c) => c.id === v.cliente_id);
          const noAnular = porQueNoAnular(v, devoluciones, turnoActual);
          const devuelto = devoluciones.filter((d) => d.venta_id === v.id).reduce((a, d) => a + d.total, 0);
          return (
            <div key={v.id} className={`rounded-2xl border p-3 flex flex-wrap items-center gap-3 ${anulada ? 'bg-[#f5f6fa] border-[#e8e9ef] opacity-70' : 'bg-white border-[#ecedf2]'}`}>
              <div className="w-[72px] text-center shrink-0 whitespace-nowrap">
                <p className="font-mono font-bold text-sm text-[#1c1c1e]">{formatHoraSolo(v.fecha_hora)}</p>
                <p className="text-[10px] text-gray-500">{v.numero}</p>
              </div>
              <div className="flex-1 min-w-[180px]">
                <p className="text-sm font-semibold text-[#1c1c1e] truncate">
                  {v.items.map((i) => `${i.cantidad > 1 ? `${i.cantidad} ` : ''}${i.nombre_producto}`).join(', ')}
                </p>
                <p className="text-xs text-gray-500">
                  {cli ? cli.nombre_completo : 'Cliente de paso'} · {v.pagos.map((p) => nombreMetodo(p.metodo).replace(' (queda debiendo)', '')).join(' + ')}
                  {anulada && <span className="ml-1 rounded-full bg-[#ffdad6] text-[#93000a] px-2 py-0.5 font-semibold">Anulada</span>}
                  {devuelto > 0 && <span className="ml-1 rounded-full bg-[#fff4cc] text-[#5c4300] px-2 py-0.5 font-semibold">Devolvió {formatCOP(devuelto)}</span>}
                </p>
              </div>
              <p className={`font-mono font-bold text-base ${anulada ? 'line-through text-gray-400' : 'text-[#1c1c1e]'}`}>{formatCOP(v.total)}</p>
              <div className="flex gap-1.5">
                <button type="button" className={botonChico} onClick={() => setViendo(v)} title="Ver y reimprimir el recibo">
                  <span className="material-symbols-outlined text-base">print</span>
                  Recibo
                </button>
                {!anulada && (
                  <>
                    <button type="button" className={botonChico} onClick={() => setDevolviendo(v)} title="El cliente devuelve uno o varios productos">
                      <span className="material-symbols-outlined text-base">undo</span>
                      Devolver
                    </button>
                    {currentUser?.rol === 'administrador' && (
                      <button type="button" className={`${botonChico} text-[#d9534f] hover:bg-[#ffdad6]`} onClick={() => setAnulando(v)} disabled={!!noAnular} title={noAnular || 'Anular toda la venta'}>
                        <span className="material-symbols-outlined text-base">block</span>
                        Anular
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {currentUser?.rol !== 'administrador' && <p className="text-xs text-gray-500">Para anular una venta completa, pídeselo a un administrador.</p>}
    </Ventana>
  );
};

const MOTIVOS = [
  { id: 'producto defectuoso', nombre: 'Llegó dañado' },
  { id: 'error de venta', nombre: 'Nos equivocamos' },
  { id: 'cliente no conforme', nombre: 'No le gustó' },
  { id: 'otro', nombre: 'Otro' },
];

const Devolver: React.FC<{ venta: Venta; onCerrar: () => void }> = ({ venta, onCerrar }) => {
  const { registrarDevolucion, devoluciones } = useApp();
  const tieneFiado = venta.pagos.some((p) => p.metodo === 'fiado');
  const reembolsos = [
    { id: 'efectivo' as const, nombre: 'Efectivo' },
    { id: 'transferencia' as const, nombre: 'Transferencia' },
    ...(tieneFiado ? [{ id: 'descuento_fiado' as const, nombre: 'Se resta del fiado' }] : []),
  ];
  const [motivo, setMotivo] = useState(0);
  const [reembolso, setReembolso] = useState(tieneFiado ? reembolsos.length - 1 : 0);
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const [botar, setBotar] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  const yaDevuelto = (itemId: string) =>
    devoluciones.filter((d) => d.venta_id === venta.id).reduce((a, d) => a + d.items.filter((i) => i.venta_item_id === itemId).reduce((b, i) => b + i.cantidad, 0), 0);
  const total = Object.values(cantidades).reduce((a, n) => a + n, 0);

  const guardar = () => {
    const items = venta.items
      .map((it) => ({ venta_item_id: it.id, producto_id: it.producto_id, cantidad: cantidades[it.id] || 0, destino: botar[it.id] ? ('merma' as const) : ('reingresa' as const) }))
      .filter((i) => i.cantidad > 0);
    if (items.length === 0) return setError('Marca al menos una unidad para devolver.');
    const r = registrarDevolucion(venta.id, MOTIVOS[motivo].id, reembolsos[reembolso].id, items);
    if (!r.success) return setError(r.error || 'No se pudo guardar la devolución.');
    onCerrar();
  };

  return (
    <Ventana titulo={`Devolver de la venta ${venta.numero}`} subtitulo="Los productos que vuelven en buen estado se suman al inventario" icono="undo" onCerrar={onCerrar} ancho="max-w-lg">
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div>
        <Titulo texto="¿Qué devuelve?" detalle="Toca + para cada unidad" />
        <div className="flex flex-col gap-2">
          {venta.items.map((it) => {
            const max = it.cantidad - yaDevuelto(it.id);
            const n = cantidades[it.id] || 0;
            return (
              <div key={it.id} className="rounded-2xl bg-[#f5f6fa] p-3 flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{it.nombre_producto}</p>
                    <p className="text-xs text-gray-500">
                      Compró {it.cantidad} · {formatCOP(it.precio_unitario)} c/u{max < it.cantidad ? ` · ya devolvió ${it.cantidad - max}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center rounded-full bg-white border border-[#ecedf2]">
                    <button type="button" aria-label="Uno menos" disabled={n <= 0} onClick={() => setCantidades({ ...cantidades, [it.id]: n - 1 })} className="w-9 h-9 rounded-full font-bold cursor-pointer disabled:opacity-30">
                      −
                    </button>
                    <span className="w-6 text-center font-mono font-bold">{n}</span>
                    <button type="button" aria-label="Uno más" disabled={n >= max} onClick={() => setCantidades({ ...cantidades, [it.id]: n + 1 })} className="w-9 h-9 rounded-full font-bold cursor-pointer disabled:opacity-30">
                      +
                    </button>
                  </div>
                </div>
                {n > 0 && !it.producto_id.startsWith('comun-') && (
                  <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                    <input type="checkbox" checked={!!botar[it.id]} onChange={(e) => setBotar({ ...botar, [it.id]: e.target.checked })} className="accent-[#d9534f]" />
                    Viene dañado: no vuelve al inventario
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div>
        <span className={etiqueta}>¿Por qué lo devuelve?</span>
        <Segmentos etiquetaAria="Motivo" opciones={MOTIVOS.map((m) => m.nombre)} elegida={motivo} onCambiar={setMotivo} />
      </div>
      <div>
        <span className={etiqueta}>¿Cómo se le devuelve la plata?</span>
        <Segmentos etiquetaAria="Cómo se devuelve" opciones={reembolsos.map((r) => r.nombre)} elegida={reembolso} onCambiar={setReembolso} />
      </div>
      <div className="flex gap-2">
        <button type="button" className={botonSuave} onClick={onCerrar}>
          Cancelar
        </button>
        <button type="button" className={`${botonPrincipal} flex-1`} onClick={guardar} disabled={total === 0}>
          {total === 0 ? 'Elige qué devuelve' : `Devolver ${articulos(total)}`}
        </button>
      </div>
    </Ventana>
  );
};

const Anular: React.FC<{ venta: Venta; onCerrar: () => void }> = ({ venta, onCerrar }) => {
  const { anularVenta } = useApp();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const guardar = () => {
    const r = anularVenta(venta.id, motivo.trim());
    if (!r.success) return setError(r.error || 'No se pudo anular.');
    onCerrar();
  };
  return (
    <Ventana titulo={`Anular la venta ${venta.numero}`} subtitulo={`${formatCOP(venta.total)} · ${formatHoraSolo(venta.fecha_hora)}`} icono="block" onCerrar={onCerrar} ancho="max-w-md">
      <Aviso tipo="cruce" icono="warning">
        Los productos vuelven al inventario y la venta deja de contar en la caja{venta.pagos.some((p) => p.metodo === 'fiado') ? ', y se borra lo que quedó debiendo' : ''}.
      </Aviso>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div>
        <label htmlFor="anular-motivo" className={etiqueta}>
          ¿Por qué la anulas?
        </label>
        <textarea id="anular-motivo" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: se cobró dos veces" className={`${campo} h-auto py-2.5`} />
      </div>
      <div className="flex gap-2">
        <button type="button" className={botonSuave} onClick={onCerrar}>
          No, volver
        </button>
        <button type="button" disabled={!motivo.trim()} onClick={guardar} className={`${botonPrincipal} flex-1 bg-[#d9534f] hover:bg-[#93000a]`}>
          Sí, anular la venta
        </button>
      </div>
    </Ventana>
  );
};
