// Botones con los productos que más se venden: un toque y queda en el ticket.
import React, { useMemo } from 'react';
import type { Categoria, Producto, Venta } from '../../../types';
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
}> = ({ productos, ventas, categorias, enTicket, onElegir }) => {
  const lista = useMemo(() => masVendidos(productos, ventas, 12), [productos, ventas]);
  const colorDe = (p: Producto) => p.color_etiqueta || categorias.find((c) => c.id === p.categoria_id)?.color_etiqueta || '#fbcfe8';

  return (
    <section className="h-full min-h-0 bg-white rounded-[26px] shadow-sm p-4 flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h3 className="font-display font-bold text-base text-[#0e1c2e]">Lo que más se vende</h3>
        <span className="text-xs text-gray-500">Toca uno para agregarlo</span>
      </div>
      {lista.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 text-gray-500">
          <span className="material-symbols-outlined text-3xl text-gray-300">inventory_2</span>
          <p className="text-sm">Aún no hay productos en el inventario.</p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] auto-rows-min gap-2.5 pr-0.5">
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
                style={{ ['--i' as string]: Math.min(i, 8) } as React.CSSProperties}
                className="anim-subir levantar relative text-left rounded-2xl bg-[#f8fafc] hover:bg-white hover:shadow-md border border-[#eef0f5] p-2.5 flex flex-col gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:shadow-none"
              >
                <span className="aspect-[16/9] w-full rounded-xl overflow-hidden flex items-center justify-center" style={{ backgroundColor: `color-mix(in srgb, ${colorDe(p)} 45%, white)` }}>
                  {p.imagen_url ? (
                    <img src={p.imagen_url} alt="" loading="lazy" className="w-full h-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
                  ) : (
                    <span className="material-symbols-outlined text-3xl text-[#0e1c2e]/45">pets</span>
                  )}
                </span>
                <span className="text-[13px] font-semibold text-[#0e1c2e] leading-tight line-clamp-2 min-h-[2.2em]">{p.nombre}</span>
                <span className="flex items-center justify-between gap-1">
                  <span className="text-sm font-bold text-[#006a61]">{formatCOP(p.precio_venta)}</span>
                  <span className="text-[10px] text-gray-500">{agotado ? 'Agotado' : `Quedan ${p.stock_actual}`}</span>
                </span>
                {ya > 0 && (
                  <span className="anim-pop absolute top-1.5 right-1.5 min-w-6 h-6 px-1.5 rounded-full bg-[#0e1c2e] text-white text-xs font-bold flex items-center justify-center">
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
