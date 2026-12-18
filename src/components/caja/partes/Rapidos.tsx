// Botones con los productos que más se venden: un toque y queda en el ticket.
import React, { useMemo } from 'react';
import type { Categoria, Producto, Venta } from '../../../types';

// Colores pastel de Nuno-Baños, siempre en el mismo orden
const PASTELES = ['#a6dcd4', '#b8b5e1', '#fadadd', '#f6d066'];
import { formatCOP } from '../../../utils/formatters';

const DIAS = 60;

/** Los productos más vendidos de los últimos 60 días (si no hay ventas, los primeros con unidades). */
export const masVendidos = (productos: Producto[], ventas: Venta[], cuantos: number, hoy = Date.now()): Producto[] => {
  const desde = hoy - DIAS * 86_400_000;
  const veces = new Map<string, number>();
  for (const v of ventas) {
    if (v.estado !== 'completada' || new Date(v.fecha_hora).getTime() < desde) continue;
    for (const i of v.items) veces.set(i.producto_id, (veces.get(i.producto_id) ?? 0) + i.cantidad);
  }
  const activos = productos.filter((p) => p.activo);
  return [...activos]
    .sort((a, b) => (veces.get(b.id) ?? 0) - (veces.get(a.id) ?? 0) || Number(b.stock_actual > 0) - Number(a.stock_actual > 0) || a.nombre.localeCompare(b.nombre))
    .slice(0, cuantos);
};

export const Rapidos: React.FC<{
  productos: Producto[];
  ventas: Venta[];
  categorias: Categoria[];
  enTicket: (id: string) => number;
  onElegir: (p: Producto) => void;
  /** Esconde el panel para que el ticket tenga todo el espacio. */
  onEsconder?: () => void;
  /** Contadores de arriba: ventas de hoy, unidades en el ticket y tickets abiertos. */
  resumen?: { ventasHoy: number; enTicket: number; tickets: number };
}> = ({ productos, ventas, enTicket, onElegir, onEsconder, resumen }) => {
  const lista = useMemo(() => masVendidos(productos, ventas, 12), [productos, ventas]);

  return (
    <section className="h-full min-h-0 bg-white rounded-[32px] p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display font-semibold text-2xl text-[#1c1c1e] leading-tight">Lo que más se vende</h3>
          <p className="text-[13px] text-[#6e6e76] mt-0.5">Toca uno para agregarlo</p>
        </div>
        {onEsconder && (
          <button
            type="button"
            onClick={onEsconder}
            title="Esconder este panel (el ticket se ve más grande)"
            aria-label="Esconder lo que más se vende"
            className="shrink-0 w-11 h-11 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] flex items-center justify-center text-[#1c1c1e] cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">right_panel_close</span>
          </button>
        )}
      </div>
      {resumen && (
        <div className="grid grid-cols-3 gap-2">
          {[
            { n: resumen.ventasHoy, t: 'Ventas hoy', c: 'bg-[#b8b5e1] text-[#1c1c1e]' },
            { n: resumen.enTicket, t: 'En el ticket', c: 'bg-[#a6dcd4] text-[#1c1c1e]' },
            { n: resumen.tickets, t: resumen.tickets === 1 ? 'Ticket' : 'Tickets', c: 'bg-[#1c1c1e] text-white' },
          ].map((x) => (
            <div key={x.t} className={`rounded-[22px] py-2.5 px-1 text-center ${x.c}`}>
              <b className="block font-display text-2xl font-semibold leading-tight">{x.n}</b>
              <span className="text-[11px] font-semibold">{x.t}</span>
            </div>
          ))}
        </div>
      )}
      {lista.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 text-gray-500">
          <span className="material-symbols-outlined text-3xl text-gray-300">inventory_2</span>
          <p className="text-sm">Aún no hay productos en el inventario.</p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] auto-rows-min gap-2.5 pr-0.5">
          {lista.map((p, i) => {
            const agotado = p.stock_actual <= 0;
            const ya = enTicket(p.id);
            return (
              <button
                key={p.id}
                type="button"
                disabled={agotado}
                onClick={() => onElegir(p)}
                title={agotado ? `${p.nombre}: agotado` : `Agregar ${p.nombre}`}
                style={{ ['--i' as string]: Math.min(i, 8), backgroundColor: PASTELES[i % PASTELES.length] } as React.CSSProperties}
                className="anim-subir levantar relative text-left rounded-[26px] hover:brightness-[1.04] hover:shadow-md p-2 pb-3 flex flex-col gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:shadow-none"
              >
                <span className="aspect-[4/3] w-full rounded-[20px] overflow-hidden flex items-center justify-center bg-white">
                  {p.imagen_url ? (
                    <img src={p.imagen_url} alt="" loading="lazy" className="w-full h-full object-contain" onError={(e) => (e.currentTarget.style.display = 'none')} />
                  ) : (
                    <span className="material-symbols-outlined text-3xl text-[#1c1c1e]/30">pets</span>
                  )}
                </span>
                <span className="px-1.5 text-sm font-medium text-[#1c1c1e] leading-tight line-clamp-2 min-h-[2.4em]">{p.nombre}</span>
                <span className="px-1.5 flex items-end justify-between gap-1">
                  <span className="text-base font-bold text-[#1c1c1e] leading-none">{formatCOP(p.precio_venta)}</span>
                  <span className="text-[10px] font-semibold text-[#1c1c1e]/60">{agotado ? 'Agotado' : `Quedan ${p.stock_actual}`}</span>
                </span>
                {ya > 0 && (
                  <span className="anim-pop absolute top-3 right-3 min-w-6 h-6 px-1.5 rounded-full bg-[#1c1c1e] text-white text-xs font-bold flex items-center justify-center">
                    {ya}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
