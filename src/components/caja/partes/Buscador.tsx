// Buscador de productos (o lector de código) con la lista de resultados.
import React, { useEffect, useRef, useState } from 'react';
import type { Categoria, Producto } from '../../../types';
import { formatCOP } from '../../../utils/formatters';
import { NeoSelect } from '../../common/NeoSelect';
import { Tecla, usarVerAtajos } from './verAtajos';

export const coincide = (p: Producto, q: string) => {
  const t = q.trim().toLowerCase();
  return (
    !t ||
    p.nombre.toLowerCase().includes(t) ||
    (p.sku || '').toLowerCase().includes(t) ||
    (p.codigo_barras || '').toLowerCase().includes(t)
  );
};

export const Buscador: React.FC<{
  productos: Producto[];
  categorias: Categoria[];
  enTicket: (id: string) => number;
  cajaAbierta: boolean;
  estadoStock: (p: Producto) => string;
  texto: string;
  onTexto: (t: string) => void;
  onElegir: (p: Producto) => void;
  onEnter: (texto: string) => void;
  onProductoComun: () => void;
  /** Solo cuando el panel de lo que más se vende está escondido: lo vuelve a mostrar. */
  onMostrarRapidos?: () => void;
  onAtajos?: () => void;
}> = ({ productos, categorias, enTicket, cajaAbierta, estadoStock, texto, onTexto, onElegir, onEnter, onProductoComun, onMostrarRapidos, onAtajos }) => {
  const verTeclas = usarVerAtajos();
  const [categoria, setCategoria] = useState('all');
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fuera = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  const lista = productos.filter((p) => p.activo && (categoria === 'all' || p.categoria_id === categoria) && coincide(p, texto));
  const colorDe = (p: Producto) => p.color_etiqueta || categorias.find((c) => c.id === p.categoria_id)?.color_etiqueta || '#fadadd';

  return (
    <div ref={caja} className="relative z-30 shrink-0">
      <div className="flex flex-wrap gap-2.5 items-stretch">
        <div className="relative flex-1 min-w-[180px]">
          <span className="material-symbols-outlined absolute left-5 top-1/2 -translate-y-1/2 text-[#6e6e76] text-[22px] pointer-events-none">search</span>
          <input
            id="pos-buscar"
            value={texto}
            onChange={(e) => {
              onTexto(e.target.value);
              setAbierto(true);
            }}
            onFocus={() => setAbierto(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAbierto(false);
              if ((e.key === 'Enter' || e.key === 'Tab') && texto.trim()) {
                e.preventDefault();
                onEnter(texto.trim());
              }
            }}
            placeholder="Busca o escanea un producto…"
            title="Buscar (F10)"
            aria-label="Buscar producto"
            className={`w-full h-14 pl-12 ${verTeclas && !texto ? 'pr-24' : 'pr-12'} rounded-full bg-white border-[1.6px] border-transparent text-[15px] text-[#1c1c1e] placeholder:text-[#a0a0a8] focus:outline-none focus:border-[#489898]`}
          />
          {!texto && <Tecla k="F10" className="absolute right-12 top-1/2 -translate-y-1/2" />}
          {!texto && onAtajos && (
            <button
              type="button"
              onClick={onAtajos}
              title="Atajos de teclado (F1)"
              aria-label="Ver los atajos de teclado"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-[#ecedf2] text-gray-400 hover:text-[#1c1c1e] flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">keyboard</span>
            </button>
          )}
          {texto && (
            <button
              type="button"
              onClick={() => onTexto('')}
              title="Borrar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full hover:bg-[#ecedf2] text-gray-500 flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          )}
        </div>
        <NeoSelect
          value={categoria}
          onChange={(v) => {
            setCategoria(v);
            setAbierto(true);
          }}
          className="w-48 xl:w-60"
          size="lg"
          icon="pets"
          options={[{ value: 'all', label: 'Todas las categorías' }, ...categorias.map((c) => ({ value: c.id, label: c.nombre }))]}
        />
        <button
          type="button"
          onClick={onProductoComun}
          title="Vender algo que no está en el inventario (Ctrl + P)"
          className="h-14 px-6 rounded-full bg-[#f6d066] hover:bg-[#f2c544] text-[#1c1c1e] text-[15px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
        >
          <span className="material-symbols-outlined text-lg">post_add</span>
          Producto común
          <Tecla k="Ctrl+P" />
        </button>
        {onMostrarRapidos && (
          <button
            type="button"
            onClick={onMostrarRapidos}
            title="Mostrar lo que más se vende"
            aria-label="Mostrar lo que más se vende"
            className="h-14 px-5 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] text-[#1c1c1e] text-[15px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <span className="material-symbols-outlined text-lg">right_panel_open</span>
            Lo más vendido
          </button>
        )}
      </div>

      {abierto && (texto.trim() !== '' || categoria !== 'all') && (
        <div className="anim-subir absolute left-0 right-0 top-full mt-2 bg-white rounded-3xl border border-[#ecedf2] shadow-xl p-2 max-h-[min(440px,60vh)] overflow-y-auto">
          {lista.length === 0 ? (
            <div className="py-8 flex flex-col items-center gap-1 text-center">
              <span className="material-symbols-outlined text-3xl text-gray-300">search_off</span>
              <span className="text-sm font-semibold text-[#1c1c1e]">No encontramos ese producto</span>
              <span className="text-xs text-gray-500">Prueba con otro nombre o código</span>
            </div>
          ) : (
            lista.slice(0, 60).map((p) => {
              const agotado = p.stock_actual <= 0;
              const estado = estadoStock(p);
              const ya = enTicket(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={agotado}
                  onClick={() => {
                    onElegir(p);
                    setAbierto(false);
                    document.getElementById('pos-buscar')?.focus();
                  }}
                  title={agotado ? 'Agotado' : cajaAbierta ? 'Agregar al ticket' : 'Primero abre la caja'}
                  className="w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 cursor-pointer transition-colors hover:bg-[#f5f6fa] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: colorDe(p) }} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-[#1c1c1e] truncate">{p.nombre}</span>
                    <span className="block text-[11px] text-gray-500 truncate">
                      {categorias.find((c) => c.id === p.categoria_id)?.nombre ?? 'Sin tipo'} · {p.unidad_medida}
                      {ya > 0 && <span className="text-[#2f7d7d] font-semibold"> · {ya} en el ticket</span>}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      agotado || estado === 'agotado' ? 'bg-[#ffdad6] text-[#93000a]' : estado === 'alerta' ? 'bg-[#fef9c3] text-[#854d0e]' : 'bg-[#dcfce7] text-[#166534]'
                    }`}
                  >
                    {agotado ? 'Agotado' : `Quedan ${p.stock_actual}`}
                  </span>
                  <span className="shrink-0 w-24 text-right font-bold text-sm text-[#1c1c1e]">{formatCOP(p.precio_venta)}</span>
                  <span className="material-symbols-outlined shrink-0 w-9 h-9 rounded-full bg-[#a6dcd4] text-[#1c1c1e] flex items-center justify-center text-lg">
                    add_shopping_cart
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
