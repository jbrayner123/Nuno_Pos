// Se escaneó (o se buscó) un producto que según el sistema no tiene unidades,
// pero está en la mano del cliente. En vez de solo avisar, se pregunta cuántas
// llegaron: se suman al inventario y el producto entra al ticket.
import React, { useState } from 'react';
import type { Producto } from '../../../types';
import { formatCOP } from '../../../utils/formatters';
import { Ventana, botonPrincipal, botonSuave } from '../../common/formulario';

const RAPIDOS = [1, 2, 5, 10, 12, 24];

export const FaltanUnidades: React.FC<{
  producto: Producto;
  enTicket: number;
  onCerrar: () => void;
  onAgregar: (unidades: number) => void;
}> = ({ producto: p, enTicket, onCerrar, onAgregar }) => {
  const faltan = Math.max(1, enTicket + 1 - p.stock_actual);
  const [n, setN] = useState(faltan);
  const cambiar = (v: number) => setN(Math.max(faltan, Math.min(9999, Math.round(v) || faltan)));
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    onAgregar(n);
  };

  return (
    <Ventana titulo="No hay unidades en el sistema" subtitulo="Si lo tienes en la mano, di cuántas hay y se vende de una vez" icono="inventory" onCerrar={onCerrar} ancho="max-w-md">
      <form onSubmit={enviar} className="flex flex-col gap-4" data-faltan-unidades>
        <div className="flex items-center gap-3 rounded-[22px] bg-[#fff4cc] p-3.5">
          {p.imagen_url ? (
            <img src={p.imagen_url} alt="" className="w-14 h-14 rounded-2xl object-cover bg-white shrink-0" />
          ) : (
            <span className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[28px] text-[#5c4300]">pets</span>
            </span>
          )}
          <div className="min-w-0 flex-1">
            <strong className="block font-display text-[17px] leading-snug text-[#1c1c1e] break-words">{p.nombre}</strong>
            <span className="text-[13px] text-[#5c4300]">
              {formatCOP(p.precio_venta)} · el sistema dice que {p.stock_actual <= 0 ? 'no quedan' : `quedan ${p.stock_actual}`}
              {enTicket > 0 ? ` (ya hay ${enTicket} en el ticket)` : ''}
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="faltan-cantidad" className="block text-sm font-semibold text-[#1c1c1e] mb-2 text-center">
            ¿Cuántas unidades hay?
          </label>
          <div className="flex items-center justify-center gap-3">
            <button type="button" aria-label="Una menos" disabled={n <= faltan} onClick={() => cambiar(n - 1)} className="w-14 h-14 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] text-2xl font-bold cursor-pointer disabled:opacity-30">
              −
            </button>
            <input
              id="faltan-cantidad"
              autoFocus
              inputMode="numeric"
              value={n}
              onChange={(e) => cambiar(Number(e.target.value.replace(/\D/g, '')))}
              onFocus={(e) => e.target.select()}
              className="w-28 h-16 rounded-[20px] bg-[#f5f6fa] text-center font-display text-[34px] font-bold text-[#1c1c1e] focus:outline-none focus:ring-2 focus:ring-[#489898]"
            />
            <button type="button" aria-label="Una más" onClick={() => cambiar(n + 1)} className="w-14 h-14 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] text-2xl font-bold cursor-pointer">
              +
            </button>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5 mt-3">
            {RAPIDOS.filter((r) => r >= faltan).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setN(r)}
                className={`h-9 min-w-11 px-3 rounded-full text-sm font-semibold cursor-pointer ${n === r ? 'bg-[#1c1c1e] text-white' : 'bg-[#f5f6fa] hover:bg-[#e8e9ef] text-[#1c1c1e]'}`}
              >
                {r}
              </button>
            ))}
          </div>
          <p className="text-[12px] text-[#5b6577] text-center mt-3">
            Se suman {n} {n === 1 ? 'unidad' : 'unidades'} al inventario y 1 entra al ticket.
          </p>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={onCerrar} className={`${botonSuave} flex-1`}>
            Cancelar
          </button>
          <button type="submit" className={`${botonPrincipal} flex-[1.6]`}>
            <span className="material-symbols-outlined text-[20px]">add_shopping_cart</span>
            Agregar {n} y vender
          </button>
        </div>
      </form>
    </Ventana>
  );
};
