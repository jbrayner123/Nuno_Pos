import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Producto, TipoMovimientoStock } from '../../types';
import { formatCOP, plural } from '../../utils/formatters';
import { usarBuscadorListo } from '../../hooks/usarBuscadorListo';

interface InventarioViewProps {
  onOpenCreateProduct: () => void;
  onOpenEditProduct?: (product: Producto) => void;
}

export const InventarioView: React.FC<InventarioViewProps> = ({
  onOpenCreateProduct,
  onOpenEditProduct,
}) => {
  const {
    productos,
    categorias,
    currentUser,
    ajustarStock,
    toggleProductoActivo,
    getStockStatus,
  } = useApp();

  const isAdmin = currentUser?.rol === 'administrador';
  const isCajero = currentUser?.rol === 'cajero';
  const canAdjustStock = isAdmin || isCajero;

  // Search and filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoria, setSelectedCategoria] = useState('');
  const [selectedStockStatus, setSelectedStockStatus] = useState('');

  // Custom Dropdowns State
  const [isCatDropdownOpen, setIsCatDropdownOpen] = useState(false);
  const catDropdownRef = useRef<HTMLDivElement>(null);

  const [isStockDropdownOpen, setIsStockDropdownOpen] = useState(false);
  const stockDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (catDropdownRef.current && !catDropdownRef.current.contains(t)) {
        setIsCatDropdownOpen(false);
      }
      if (stockDropdownRef.current && !stockDropdownRef.current.contains(t)) {
        setIsStockDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Stock adjustment modal state
  const [adjustModalProduct, setAdjustModalProduct] = useState<Producto | null>(null);
  const [adjustType, setAdjustType] = useState<'+' | '-'>('+');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustReason, setAdjustReason] = useState<TipoMovimientoStock>('compra');
  const [adjustNote, setAdjustNote] = useState('');

  // View detail modal
  const [detailProduct, setDetailProduct] = useState<Producto | null>(null);

  // Close modals on Escape key
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAdjustModalProduct(null);
        setDetailProduct(null);
        setIsCatDropdownOpen(false);
        setIsStockDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  // Busca por nombre, código de barras o SKU
  const filteredProductos = productos.filter((p) => {
    // If not admin, show only active products
    if (!isAdmin && !p.activo) return false;

    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.nombre.toLowerCase().includes(q) ||
      (p.codigo_barras || '').toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q);

    const matchesCat = !selectedCategoria || p.categoria_id === selectedCategoria;

    const status = getStockStatus(p);
    const matchesStatus =
      !selectedStockStatus ||
      (selectedStockStatus === 'optimo' && status === 'optimo') ||
      (selectedStockStatus === 'alerta' && status === 'alerta') ||
      (selectedStockStatus === 'agotado' && status === 'agotado');

    return matchesSearch && matchesCat && matchesStatus;
  });

  const getCategoryInfo = (catId: string) => {
    return (
      categorias.find((c) => c.id === catId) || {
        nombre: 'General',
        color_etiqueta: '#fbcfe8',
      }
    );
  };

  const [abiertoPorCodigo, setAbiertoPorCodigo] = useState('');
  const handleOpenAdjust = (prod: Producto, type: '+' | '-') => {
    setAbiertoPorCodigo('');
    setAdjustModalProduct(prod);
    setAdjustType(type);
    setAdjustQty('1');
    setAdjustReason(type === '+' ? 'compra' : 'merma');
    setAdjustNote('');
  };

  // Código escaneado (pistola, celular o Enter): si es exacto, se abre la ficha del producto
  const buscarRef = useRef<HTMLInputElement>(null);
  const abrirPorCodigo = (codigo: string) => {
    const q = codigo.trim().toLowerCase();
    if (!q) return;
    setSearchTerm(codigo.trim());
    const exacto = productos.find(
      (p) =>
        (isAdmin || p.activo) &&
        ((p.codigo_barras || '').trim().toLowerCase() === q || (p.sku || '').trim().toLowerCase() === q || p.id.toLowerCase() === q),
    );
    if (!exacto) return;
    // Acceso rápido: se abre de una vez el panel para sumar o sacar unidades
    if (canAdjustStock && exacto.activo) {
      handleOpenAdjust(exacto, '+');
      setAbiertoPorCodigo(codigo.trim());
    }
    else setDetailProduct(exacto);
  };
  usarBuscadorListo(buscarRef, { onCodigo: abrirPorCodigo, activo: !adjustModalProduct && !detailProduct });

  const handleConfirmAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModalProduct) return;
    const qty = parseInt(adjustQty, 10);
    if (isNaN(qty) || qty <= 0) return;

    const delta = adjustType === '+' ? qty : -qty;
    const finalReason = adjustNote.trim() ? `${adjustReason}: ${adjustNote}` : adjustReason;
    ajustarStock(adjustModalProduct.id, delta, finalReason, adjustReason);
    setAdjustModalProduct(null);
  };

  return (
    <div className="flex flex-col gap-6 font-body">
      {/* Header & Filter Bar matching Image 11.jpeg */}
      <div className="bg-white border-[3px] border-[#0e1c2e] neo-shadow p-4 sm:p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h2 className="font-display font-black text-xl text-[#0e1c2e] uppercase tracking-tight">
            Tus productos
          </h2>
        </div>

        <div className="flex flex-wrap gap-2.5 items-center w-full lg:w-auto">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[220px]">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#0e1c2e]/60 text-lg">
              search
            </span>
            <input
              ref={buscarRef}
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  abrirPorCodigo(searchTerm);
                } else if (e.key === 'Escape' && searchTerm) {
                  setSearchTerm('');
                }
              }}
              placeholder="Busca por nombre o escanea el código..."
              aria-label="Buscar producto por nombre o código"
              data-scanner-ignore="true"
              className="w-full pl-9 pr-3 py-2 bg-[#FBFBF9] border-2 border-[#0e1c2e] neo-shadow-sm font-body text-xs focus:outline-none focus:ring-2 focus:ring-[#006a61]"
            />
          </div>

          {/* Custom Category Dropdown ("Tipo de Alimento") */}
          <div ref={catDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setIsCatDropdownOpen(!isCatDropdownOpen);
                setIsStockDropdownOpen(false);
              }}
              className={`py-2 px-3 bg-[#FBFBF9] border-2 border-[#0e1c2e] neo-shadow-sm font-mono text-xs cursor-pointer flex items-center justify-between gap-2 transition-all ${
                isCatDropdownOpen ? 'ring-2 ring-[#006a61] bg-white' : 'hover:bg-white'
              }`}
            >
              <div className="flex items-center gap-1.5 truncate max-w-[180px]">
                <span className="material-symbols-outlined text-sm text-[#006a61] shrink-0">pets</span>
                <span className="truncate font-semibold">
                  {selectedCategoria ? getCategoryInfo(selectedCategoria).nombre : 'Todos los tipos'}
                </span>
              </div>
              <span className={`material-symbols-outlined text-sm text-gray-600 transition-transform ${isCatDropdownOpen ? 'rotate-180' : ''}`}>
                expand_more
              </span>
            </button>

            {isCatDropdownOpen && (
              <div className="absolute top-full left-0 mt-1 min-w-[230px] bg-white border-2 border-[#0e1c2e] neo-shadow-md z-40 max-h-64 overflow-y-auto divide-y divide-[#0e1c2e]/10">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategoria('');
                    setIsCatDropdownOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs font-mono flex items-center justify-between cursor-pointer transition-colors ${
                    !selectedCategoria ? 'bg-[#86f2e4]/30 font-bold border-l-4 border-[#006a61]' : 'hover:bg-[#f0f3ff]'
                  }`}
                >
                  <span>Todos los tipos</span>
                  {!selectedCategoria && (
                    <span className="material-symbols-outlined text-sm text-[#006a61] font-black">check</span>
                  )}
                </button>
                {categorias.map((c) => {
                  const isSelected = selectedCategoria === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoria(c.id);
                        setIsCatDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs font-mono flex items-center justify-between cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#86f2e4]/30 font-bold border-l-4 border-[#006a61]' : 'hover:bg-[#f0f3ff]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          style={{ backgroundColor: c.color_etiqueta }}
                          className="w-3 h-3 rounded-full border border-[#0e1c2e] inline-block shrink-0"
                        />
                        <span>{c.nombre}</span>
                      </div>
                      {isSelected && (
                        <span className="material-symbols-outlined text-sm text-[#006a61] font-black">check</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Custom Stock Status Dropdown */}
          <div ref={stockDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setIsStockDropdownOpen(!isStockDropdownOpen);
                setIsCatDropdownOpen(false);
              }}
              className={`py-2 px-3 bg-[#FBFBF9] border-2 border-[#0e1c2e] neo-shadow-sm font-mono text-xs cursor-pointer flex items-center justify-between gap-2 transition-all ${
                isStockDropdownOpen ? 'ring-2 ring-[#006a61] bg-white' : 'hover:bg-white'
              }`}
            >
              <div className="flex items-center gap-1.5 truncate max-w-[170px]">
                <span className="material-symbols-outlined text-sm text-[#006a61] shrink-0">inventory_2</span>
                <span className="truncate font-semibold">
                  {selectedStockStatus === 'optimo'
                    ? 'Hay suficientes'
                    : selectedStockStatus === 'alerta'
                    ? 'Quedan pocos'
                    : selectedStockStatus === 'agotado'
                    ? 'Agotados'
                    : 'Todo el stock'}
                </span>
              </div>
              <span className={`material-symbols-outlined text-sm text-gray-600 transition-transform ${isStockDropdownOpen ? 'rotate-180' : ''}`}>
                expand_more
              </span>
            </button>

            {isStockDropdownOpen && (
              <div className="absolute top-full left-0 sm:left-auto sm:right-0 mt-1 min-w-[210px] bg-white border-2 border-[#0e1c2e] neo-shadow-md z-40 divide-y divide-[#0e1c2e]/10">
                {[
                  { id: '', label: 'Todo el stock', color: '#0e1c2e' },
                  { id: 'optimo', label: 'Hay suficientes', color: '#22c55e' },
                  { id: 'alerta', label: 'Quedan pocos', color: '#eab308' },
                  { id: 'agotado', label: 'Agotados', color: '#ef4444' },
                ].map((s) => {
                  const isSelected = selectedStockStatus === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedStockStatus(s.id);
                        setIsStockDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs font-mono flex items-center justify-between cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#86f2e4]/30 font-bold border-l-4 border-[#006a61]' : 'hover:bg-[#f0f3ff]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {s.id && (
                          <span
                            style={{ backgroundColor: s.color }}
                            className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                          />
                        )}
                        <span>{s.label}</span>
                      </div>
                      {isSelected && (
                        <span className="material-symbols-outlined text-sm text-[#006a61] font-black">check</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Admin CTA */}
          {isAdmin && (
            <button
              onClick={onOpenCreateProduct}
              className="py-2 px-3.5 bg-[#fbcfe8] hover:bg-[#ffd8ed] text-[#2c1325] border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-bold text-xs uppercase flex items-center gap-1.5 transition-all"
            >
              <span className="material-symbols-outlined text-base">add</span>
              <span>Nuevo producto</span>
            </button>
          )}
        </div>
      </div>

      {/* Neobrutalist Table */}
      <div className="bg-white border-[3px] border-[#0e1c2e] neo-shadow overflow-x-auto">
        <table className="w-full min-w-full text-left border-collapse min-w-[850px]">
          <thead>
            <tr className="bg-[#006a61] text-white font-headline text-xs uppercase border-b-[3px] border-[#0e1c2e]">
              <th className="p-3 border-r-2 border-[#0e1c2e] w-[36%]">Producto</th>
              <th className="p-3 border-r-2 border-[#0e1c2e] w-[20%]">Tipo</th>
              <th className="p-3 border-r-2 border-[#0e1c2e] text-center w-[12%]">Unidad</th>
              <th className="p-3 border-r-2 border-[#0e1c2e] text-right w-[14%]">Precio</th>
              <th className="p-3 border-r-2 border-[#0e1c2e] text-center w-[10%]">Unidades</th>
              <th className="p-3 text-center w-[8%] min-w-[130px]">Acciones</th>
            </tr>
          </thead>
          <tbody className="text-xs font-body">
            {filteredProductos.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-12 text-center w-full">
                  <div className="flex flex-col items-center justify-center gap-3 max-w-md mx-auto text-center">
                    <div className="w-14 h-14 bg-[#f0f3ff] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center">
                      <span className="material-symbols-outlined text-3xl text-[#006a61]">inventory_2</span>
                    </div>
                    <div>
                      <p className="font-display font-black text-base text-[#0e1c2e] uppercase">
                        {productos.length === 0 ? 'Todavía no hay productos' : 'No se encontraron productos'}
                      </p>
                      <p className="font-mono text-xs text-gray-500 mt-0.5">
                        {productos.length === 0
                          ? 'Toca "Nuevo producto" para agregar el primero.'
                          : 'Prueba con otra búsqueda o filtro.'}
                      </p>
                    </div>
                    {productos.length === 0 && onOpenCreateProduct && (
                      <button
                        type="button"
                        onClick={onOpenCreateProduct}
                        className="mt-1 bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] border-2 border-[#0e1c2e] px-4 py-2 font-headline font-black text-xs uppercase neo-shadow-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-base">add</span>
                        <span>Agregar el primero</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filteredProductos.map((prod) => {
                const cat = getCategoryInfo(prod.categoria_id);
                const status = getStockStatus(prod);
                const costo = prod.precio_compra ?? prod.costo ?? 0;
                const ganancia = prod.precio_venta - costo;
                const margen = prod.precio_venta > 0 ? ((ganancia / prod.precio_venta) * 100).toFixed(1) : '0';

                return (
                  <tr
                    key={prod.id}
                    className={`border-b-2 border-[#0e1c2e] hover:bg-[#f9f9ff] transition-colors ${
                      !prod.activo ? 'opacity-60 bg-gray-100' : ''
                    }`}
                  >
                    {/* Nombre con su imagen (sin subtítulos ni códigos) */}
                    <td className="p-3 border-r-2 border-[#0e1c2e]">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 border-2 border-[#0e1c2e] bg-[#f0f3ff] overflow-hidden flex-shrink-0 flex items-center justify-center neo-shadow-sm">
                          {prod.imagen_url ? (
                            <img
                              src={prod.imagen_url}
                              alt={prod.nombre}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="material-symbols-outlined text-[#006a61] text-2xl">pets</span>
                          )}
                        </div>
                        <div>
                          <p className="font-display font-black text-sm text-[#0e1c2e] leading-snug">
                            {prod.nombre}
                          </p>
                          {!prod.activo && (
                            <span className="text-red-500 font-mono text-[10px] font-bold block">
                              (Oculto)
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Tipo de Alimento con color pastel personalizado */}
                    <td className="p-3 border-r-2 border-[#0e1c2e]">
                      <span
                        style={{ backgroundColor: prod.color_etiqueta || cat.color_etiqueta }}
                        className="border-2 border-[#0e1c2e] px-2.5 py-1 font-headline text-xs font-black text-[#0e1c2e] inline-block uppercase neo-shadow-sm transition-colors"
                      >
                        {cat.nombre}
                      </span>
                    </td>

                    {/* Unidad de Medida */}
                    <td className="p-3 border-r-2 border-[#0e1c2e] text-center font-mono font-bold text-xs capitalize text-[#0e1c2e]">
                      {prod.unidad_medida}
                    </td>

                    {/* Precio Venta */}
                    <td className="p-3 border-r-2 border-[#0e1c2e] text-right">
                      <span className="font-display font-black text-sm text-[#0e1c2e] block">
                        {formatCOP(prod.precio_venta)}
                      </span>
                    </td>

                    {/* Stock Actual sincronizado con Caja */}
                    <td className="p-3 border-r-2 border-[#0e1c2e] text-center font-display font-black">
                      <div
                        className={`inline-flex flex-col items-center min-w-[72px] px-3 py-1.5 rounded-2xl ${
                          status === 'optimo'
                            ? 'bg-[#22C55E]/15 text-[#15803d]'
                            : status === 'alerta'
                            ? 'bg-[#EAB308]/20 text-[#854d0e]'
                            : 'bg-[#EF4444]/15 text-[#b91c1c]'
                        }`}
                      >
                        <span className="text-base leading-tight">{prod.stock_actual}</span>
                        <span className="text-[9px] font-mono font-bold uppercase opacity-90">
                          {status === 'optimo' ? 'Hay' : status === 'alerta' ? 'Pocos' : 'Agotado'}
                        </span>
                      </div>
                    </td>

                    {/* Acciones */}
                    <td className="p-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {canAdjustStock && (
                          <>
                            <button
                              onClick={() => handleOpenAdjust(prod, '+')}
                              title="Agregar unidades"
                              className="w-7 h-7 bg-white hover:bg-[#86f2e4] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center font-bold text-sm cursor-pointer"
                            >
                              +
                            </button>
                            {/* Cashiers can add stock but not take it out */}
                            {isAdmin && (
                              <button
                                onClick={() => handleOpenAdjust(prod, '-')}
                                disabled={prod.stock_actual <= 0}
                                title="Sacar unidades"
                                className="w-7 h-7 bg-white hover:bg-[#ffdad6] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center font-bold text-sm disabled:opacity-40 cursor-pointer"
                              >
                                -
                              </button>
                            )}
                          </>
                        )}

                        {/* Botón de Edición de Producto (Precios, Categoría, Costos) */}
                        {isAdmin && (
                          <button
                            onClick={() => onOpenEditProduct && onOpenEditProduct(prod)}
                            title="Editar producto"
                            className="w-7 h-7 bg-white hover:bg-[#86f2e4] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center text-[#0e1c2e] cursor-pointer transition-colors"
                          >
                            <span className="material-symbols-outlined text-sm">edit</span>
                          </button>
                        )}

                        <button
                          onClick={() => setDetailProduct(prod)}
                          title="Ver detalle"
                          className="w-7 h-7 bg-white hover:bg-[#f8db42] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-sm">visibility</span>
                        </button>

                        {isAdmin && (
                          <button
                            onClick={() => toggleProductoActivo(prod.id)}
                            title={prod.activo ? 'Ocultar producto' : 'Volver a mostrar'}
                            className={`w-7 h-7 border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center cursor-pointer ${
                              prod.activo
                                ? 'bg-[#ffdad6] hover:bg-[#EF4444] hover:text-white text-[#ba1a1a]'
                                : 'bg-[#86f2e4] text-[#006a61]'
                            }`}
                          >
                            <span className="material-symbols-outlined text-sm">
                              {prod.activo ? 'delete' : 'check'}
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ADJUST STOCK MODAL (INV-05) */}
      {adjustModalProduct && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustModalProduct(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 cursor-pointer"
        >
          {(() => {
            const isAdd = adjustType === '+';
            const stockNow = adjustModalProduct.stock_actual;
            const qtyNum = Math.max(0, parseInt(adjustQty, 10) || 0);
            const maxQty = isAdd ? 9999 : stockNow;
            const stockAfter = isAdd ? stockNow + qtyNum : Math.max(0, stockNow - qtyNum);
            const setQty = (n: number) => setAdjustQty(String(Math.min(maxQty, Math.max(1, n))));
            const reasons: { id: TipoMovimientoStock; label: string; hint: string; icon: string }[] = isAdd
              ? [
                  { id: 'compra', label: 'Llegó mercancía', hint: 'Compra al proveedor', icon: 'local_shipping' },
                  { id: 'conteo', label: 'Conté y había más', hint: 'Sobraban unidades', icon: 'fact_check' },
                  { id: 'ajuste', label: 'Corrección', hint: 'Arreglar un error', icon: 'tune' },
                ]
              : [
                  { id: 'merma', label: 'Se dañó o venció', hint: 'Ya no se puede vender', icon: 'heart_broken' },
                  { id: 'conteo', label: 'Conté y había menos', hint: 'Faltaban unidades', icon: 'fact_check' },
                  { id: 'ajuste', label: 'Corrección', hint: 'Arreglar un error', icon: 'tune' },
                ];

            return (
              <div className="w-full max-w-md bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl flex flex-col cursor-default">
                {/* Cabecera: el producto es lo principal, para saber bien cuál se está cambiando */}
                {(() => {
                  const cat = getCategoryInfo(adjustModalProduct.categoria_id);
                  const codigo = adjustModalProduct.codigo_barras || adjustModalProduct.sku;
                  return (
                    <div className={`relative px-6 pt-5 pb-5 ${isAdd ? 'bg-[#86f2e4]/25' : 'bg-[#ffdad6]/50'}`}>
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full pl-2 pr-3 py-1 text-xs font-bold ${
                            isAdd ? 'bg-[#86f2e4] text-[#00201d]' : 'bg-[#ffdad6] text-[#93000a]'
                          }`}
                        >
                          <span className="material-symbols-outlined text-base">{isAdd ? 'add_circle' : 'remove_circle'}</span>
                          {isAdd ? 'Agregar unidades a' : 'Sacar unidades de'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAdjustModalProduct(null)}
                          className="w-9 h-9 rounded-full bg-white hover:bg-[#ffdad6] text-[#0e1c2e] flex items-center justify-center shadow-sm cursor-pointer shrink-0"
                          title="Cerrar"
                          aria-label="Cerrar"
                        >
                          <span className="material-symbols-outlined text-base">close</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="w-20 h-20 rounded-2xl border-2 border-[#0e1c2e] bg-white overflow-hidden shrink-0 flex items-center justify-center">
                          {adjustModalProduct.imagen_url ? (
                            <img src={adjustModalProduct.imagen_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span className="material-symbols-outlined text-[#006a61] text-4xl">pets</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-display font-bold text-xl leading-tight text-[#0e1c2e] line-clamp-2" title={adjustModalProduct.nombre}>
                            {adjustModalProduct.nombre}
                          </h3>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#0e1c2e]/70">
                            {codigo && <span className="font-mono">{codigo}</span>}
                            <span className="rounded-md px-1.5 py-0.5 font-semibold text-[#0e1c2e]" style={{ background: cat.color_etiqueta }}>
                              {cat.nombre}
                            </span>
                            <span className="font-mono font-semibold text-[#0e1c2e]">{formatCOP(adjustModalProduct.precio_venta)}</span>
                          </div>
                        </div>
                      </div>
                      {abiertoPorCodigo && (
                        <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1 text-xs font-semibold text-[#006a61]">
                          <span className="material-symbols-outlined text-sm">barcode_reader</span>
                          Encontrado por el código <span className="font-mono">{abiertoPorCodigo}</span>
                        </p>
                      )}
                    </div>
                  );
                })()}

                <form onSubmit={handleConfirmAdjust} className="px-6 pb-6 pt-4 flex flex-col gap-5 text-sm">
                  {/* Add / remove switch (only admins can take stock out) */}
                  {isAdmin && (
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#f5f7fb] rounded-full">
                    {(['+', '-'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setAdjustType(t);
                          setAdjustReason(t === '+' ? 'compra' : 'merma');
                          if (t === '-' && qtyNum > stockNow) setAdjustQty(String(Math.max(1, stockNow)));
                          // El cursor vuelve a la cantidad para escribir de una vez
                          setTimeout(() => document.getElementById('ajuste-cantidad')?.focus(), 0);
                        }}
                        disabled={t === '-' && stockNow <= 0}
                        className={`rounded-full py-2 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 ${
                          adjustType === t
                            ? t === '+'
                              ? 'bg-white text-[#006a61] shadow-sm'
                              : 'bg-white text-[#ba1a1a] shadow-sm'
                            : 'text-gray-500 hover:text-[#0e1c2e]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-base">{t === '+' ? 'add' : 'remove'}</span>
                        {t === '+' ? 'Agregar' : 'Sacar'}
                      </button>
                    ))}
                  </div>
                  )}

                  {/* Quantity stepper */}
                  <div className="flex flex-col items-center gap-3">
                    <span className="text-xs font-semibold text-gray-500">¿Cuántas unidades?</span>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setQty(qtyNum - 1)}
                        className="w-12 h-12 rounded-full bg-[#f5f7fb] hover:bg-[#ffdad6] text-[#0e1c2e] flex items-center justify-center cursor-pointer"
                        title="Una menos"
                      >
                        <span className="material-symbols-outlined">remove</span>
                      </button>
                      <input
                        type="number"
                        min="1"
                        max={maxQty}
                        required
                        value={adjustQty}
                        onChange={(e) => setAdjustQty(e.target.value)}
                        id="ajuste-cantidad"
                        autoFocus
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label="Cuántas unidades"
                        className="w-28 h-16 rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] text-center font-display font-bold text-3xl text-[#0e1c2e] focus:outline-none focus:ring-2 focus:ring-[#86f2e4]"
                      />
                      <button
                        type="button"
                        onClick={() => setQty(qtyNum + 1)}
                        disabled={!isAdd && qtyNum >= stockNow}
                        className="w-12 h-12 rounded-full bg-[#f5f7fb] hover:bg-[#86f2e4] text-[#0e1c2e] flex items-center justify-center cursor-pointer disabled:opacity-40"
                        title="Una más"
                      >
                        <span className="material-symbols-outlined">add</span>
                      </button>
                    </div>
                    {isAdd && (
                      <div className="flex gap-2">
                        {[5, 10, 20].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setQty(n)}
                            className="rounded-full px-3 py-1 text-xs font-semibold bg-[#f0f3ff] hover:bg-[#86f2e4]/50 text-[#0e1c2e] cursor-pointer"
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Live preview */}
                  <div className="flex items-center justify-center gap-3 rounded-2xl bg-[#f5f7fb] py-3 px-4">
                    <div className="text-center">
                      <span className="block text-[11px] text-gray-500">Ahora tienes</span>
                      <strong className="font-display text-xl text-[#0e1c2e]">{stockNow}</strong>
                    </div>
                    <span className="material-symbols-outlined text-gray-400">arrow_forward</span>
                    <div className="text-center">
                      <span className="block text-[11px] text-gray-500">Te quedarán</span>
                      <strong className={`font-display text-xl ${isAdd ? 'text-[#006a61]' : 'text-[#ba1a1a]'}`}>
                        {stockAfter}
                      </strong>
                    </div>
                  </div>

                  {/* Reason as chips (no native select) */}
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold text-gray-500">¿Por qué?</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {reasons.map((r) => {
                        const isSel = adjustReason === r.id;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setAdjustReason(r.id)}
                            className={`rounded-2xl p-3 text-left flex sm:flex-col items-center sm:items-start gap-2 cursor-pointer transition-all border ${
                              isSel
                                ? 'bg-[#86f2e4]/30 border-[#86f2e4] shadow-sm'
                                : 'bg-white border-[#e6e9f0] hover:bg-[#f5f7fb]'
                            }`}
                          >
                            <span className={`material-symbols-outlined text-xl ${isSel ? 'text-[#006a61]' : 'text-gray-400'}`}>
                              {r.icon}
                            </span>
                            <span>
                              <span className="block text-xs font-semibold text-[#0e1c2e] leading-tight">{r.label}</span>
                              <span className="block text-[11px] text-gray-500 leading-tight mt-0.5">{r.hint}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Note */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-gray-500">Nota (opcional)</span>
                    <textarea
                      rows={2}
                      value={adjustNote}
                      onChange={(e) => setAdjustNote(e.target.value)}
                      placeholder="Ej: factura 123, lote vencido..."
                      className="w-full rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#86f2e4]"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAdjustModalProduct(null)}
                      className="px-5 py-3 rounded-full bg-[#f5f7fb] hover:bg-[#eef0f5] font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className={`flex-1 py-3 rounded-full text-white font-semibold shadow-md cursor-pointer transition-colors ${
                        isAdd ? 'bg-[#006a61] hover:bg-[#005049]' : 'bg-[#ba1a1a] hover:bg-[#93000a]'
                      }`}
                    >
                      {isAdd ? `Agregar ${qtyNum || ''} al stock` : `Sacar ${qtyNum || ''} del stock`}
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}
        </div>
      )}

      {/* PRODUCT DETAIL MODAL */}
      {detailProduct && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailProduct(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/65 backdrop-blur-sm p-4 cursor-pointer overflow-y-auto"
        >
          <div className="w-full max-w-lg bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-5 sm:p-6 flex flex-col gap-4 cursor-default font-body max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex justify-between items-start border-b-2 border-[#0e1c2e] pb-3 gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 border-2 border-[#0e1c2e] bg-[#f0f3ff] overflow-hidden flex-shrink-0 flex items-center justify-center neo-shadow-sm">
                  {detailProduct.imagen_url ? (
                    <img
                      src={detailProduct.imagen_url}
                      alt={detailProduct.nombre}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="material-symbols-outlined text-2xl sm:text-3xl text-[#006a61]">pets</span>
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-black text-base sm:text-lg text-[#0e1c2e] leading-snug truncate" title={detailProduct.nombre}>
                    {detailProduct.nombre}
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    <span
                      style={{ backgroundColor: detailProduct.color_etiqueta || getCategoryInfo(detailProduct.categoria_id).color_etiqueta }}
                      className="border-2 border-[#0e1c2e] px-2 py-0.5 text-[10px] font-headline font-black text-[#0e1c2e] uppercase inline-block neo-shadow-xs"
                    >
                      {getCategoryInfo(detailProduct.categoria_id).nombre}
                    </span>
                    <span className="border-2 border-[#0e1c2e] px-2 py-0.5 text-[10px] font-mono font-bold bg-[#f0f3ff] text-[#0e1c2e] uppercase neo-shadow-xs">
                      {detailProduct.unidad_medida}
                    </span>
                    {!detailProduct.activo && (
                      <span className="border-2 border-[#ba1a1a] bg-[#ffdad6] text-[#ba1a1a] px-2 py-0.5 text-[10px] font-mono font-bold uppercase">
                        Inactivo
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setDetailProduct(null)}
                className="w-8 h-8 border-2 border-[#0e1c2e] flex items-center justify-center font-black cursor-pointer hover:bg-[#ba1a1a] hover:text-white transition-colors flex-shrink-0 neo-shadow-xs"
                title="Cerrar ventana"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>

            {/* Ficha Comercial (Visible para todos: cajero y administrador) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
              <div className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-xs flex flex-col justify-between">
                <span className="text-gray-500 text-[10px] uppercase font-bold block">Precio</span>
                <span className="font-display font-black text-base sm:text-lg text-[#006a61] mt-0.5 block">
                  {formatCOP(detailProduct.precio_venta)}
                </span>
                <span className="text-[10px] text-gray-400 mt-0.5">Lo que paga el cliente</span>
              </div>

              <div className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-xs flex flex-col justify-between">
                <span className="text-gray-500 text-[10px] uppercase font-bold block">Unidades en tienda</span>
                <span className="font-display font-black text-base sm:text-lg text-[#0e1c2e] mt-0.5 block">
                  {detailProduct.stock_actual}{' '}
                  <span className="text-xs font-mono font-normal text-gray-500">
                    / {detailProduct.stock_minimo} {detailProduct.unidad_medida}s
                  </span>
                </span>
                <span className={`text-[10px] font-bold mt-0.5 ${detailProduct.stock_actual <= detailProduct.stock_minimo ? 'text-[#ba1a1a]' : 'text-[#006a61]'}`}>
                  {detailProduct.stock_actual <= 0 ? 'Agotado' : detailProduct.stock_actual <= detailProduct.stock_minimo ? 'Quedan pocas' : 'Hay suficientes'}
                </span>
              </div>

              <div className="p-3 bg-[#f0f3ff] border-2 border-[#0e1c2e] neo-shadow-xs flex flex-col justify-between col-span-2 sm:col-span-1">
                <div>
                  <span className="text-gray-500 text-[10px] uppercase font-bold block">Código de barras</span>
                  <span className="font-mono text-xs font-bold text-[#0e1c2e] truncate block mt-0.5">
                    {detailProduct.codigo_barras || 'Sin código'}
                  </span>
                </div>
                <div className="mt-1.5 pt-1 border-t border-[#0e1c2e]/10">
                  <span className="text-gray-500 text-[9px] uppercase font-semibold block">Proveedor</span>
                  <span className="font-bold text-[#0e1c2e] text-[11px] truncate block">
                    {detailProduct.proveedor || 'Sin proveedor'}
                  </span>
                </div>
              </div>
            </div>

            {/* Panel de Rentabilidad y Proyección Financiera a Futuro (SOLO ADMINISTRADOR) */}
            {isAdmin && (() => {
              const costo = detailProduct.precio_compra ?? detailProduct.costo ?? 0;
              const gananciaUni = detailProduct.precio_venta - costo;
              const margen = detailProduct.precio_venta > 0 ? ((gananciaUni / detailProduct.precio_venta) * 100).toFixed(1) : '0';
              const gananciaTotal = gananciaUni * detailProduct.stock_actual;
              const valorTotalStock = detailProduct.precio_venta * detailProduct.stock_actual;
              const inversionTotal = costo * detailProduct.stock_actual;
              const markup = costo > 0 ? ((gananciaUni / costo) * 100).toFixed(0) : null;

              if (costo <= 0)
                return (
                  <div className="rounded-2xl bg-[#fff4cc] text-[#5c4300] px-4 py-3 flex gap-2.5 items-start">
                    <span className="material-symbols-outlined text-lg">help</span>
                    <div className="text-sm">
                      <p className="font-semibold">Falta el costo</p>
                      <p className="text-xs mt-0.5">Para saber cuánto ganas con este producto, edítalo y escribe cuánto te costó cada unidad.</p>
                    </div>
                  </div>
                );

              return (
                <div className="bg-[#fffbeb] border-[3px] border-[#0e1c2e] neo-shadow-sm overflow-hidden flex flex-col">
                  {/* Encabezado del bloque */}
                  <div className="bg-[#f8db42] border-b-2 border-[#0e1c2e] px-3.5 py-2 flex items-center">
                    <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#0e1c2e]">
                      <span className="material-symbols-outlined text-sm font-bold">trending_up</span>
                      <span>¿Cuánto ganas?</span>
                    </div>
                  </div>

                  <div className="p-3.5 flex flex-col gap-3 font-mono">
                    {/* Ganancia por Unidad */}
                    <div>
                      <span className="text-[10px] font-bold text-[#78350f] uppercase tracking-wider block mb-1.5">
                        Por cada unidad
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {/* Costo Adquisición */}
                        <div className="bg-white border-2 border-[#0e1c2e] p-2 neo-shadow-xs">
                          <span className="text-[10px] text-gray-500 block">Te costó</span>
                          <strong className="text-sm text-gray-800 font-display block mt-0.5">
                            {costo > 0 ? formatCOP(costo) : '$0'}
                          </strong>
                          <span className="text-[9px] text-gray-500 block mt-0.5">Lo que pagaste</span>
                        </div>

                        {/* Ganancia Neta por Unidad */}
                        <div className="bg-[#86f2e4]/35 border-2 border-[#0e1c2e] p-2 neo-shadow-xs">
                          <span className="text-[10px] text-[#004d47] font-bold block">Ganas</span>
                          <strong className={`text-base font-display font-black block mt-0.5 ${gananciaUni >= 0 ? 'text-[#006a61]' : 'text-[#ba1a1a]'}`}>
                            {gananciaUni >= 0 ? `+${formatCOP(gananciaUni)}` : formatCOP(gananciaUni)}
                          </strong>
                          <span className="text-[9px] text-[#006a61] block font-semibold mt-0.5">{margen}% del precio</span>
                        </div>

                        {/* Retorno / Markup */}
                        <div className="bg-white border-2 border-[#0e1c2e] p-2 neo-shadow-xs">
                          <span className="text-[10px] text-gray-500 block">Ganancia</span>
                          <strong className="text-sm font-display font-black text-[#0e1c2e] block mt-0.5">
                            {markup !== null ? `${Number(markup) > 0 ? '+' : ''}${markup}%` : '—'}
                          </strong>
                          <span className="text-[9px] text-gray-500 block mt-0.5">sobre lo que pagaste</span>
                        </div>
                      </div>
                    </div>

                    {/* Proyección Financiera a Futuro */}
                    <div className="pt-2 border-t border-[#0e1c2e]/15">
                      <span className="text-[10px] font-bold text-[#78350f] uppercase tracking-wider block mb-1.5">
                        Si vendes {detailProduct.stock_actual === 1 ? 'la única unidad' : `las ${detailProduct.stock_actual} unidades`}
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {/* Ganancia Total Proyectada */}
                        <div className="bg-[#22c55e]/15 border-2 border-[#0e1c2e] p-2.5 neo-shadow-xs flex items-center gap-2.5">
                          <div className="w-9 h-9 bg-[#22c55e] text-white border-2 border-[#0e1c2e] flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined text-lg">savings</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#14532d] uppercase font-bold block">
                              Ganarías
                            </span>
                            <span className="font-display font-black text-base text-[#15803d] block leading-tight">
                              {formatCOP(Math.max(0, gananciaTotal))}
                            </span>
                            <span className="text-[9px] text-[#14532d]/80 block">
                              Al vender todo
                            </span>
                          </div>
                        </div>

                        {/* Ingreso Bruto vs Capital Invertido */}
                        <div className="bg-white border-2 border-[#0e1c2e] p-2 neo-shadow-xs flex flex-col justify-between text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-gray-500 text-[10px]">Te entraría:</span>
                            <strong className="text-[#0e1c2e] font-display font-black">{formatCOP(valorTotalStock)}</strong>
                          </div>
                          <div className="flex items-center justify-between mt-1 pt-1 border-t border-dashed border-[#0e1c2e]/20">
                            <span className="text-gray-500 text-[10px]">Pagaste:</span>
                            <strong className="text-gray-700">{formatCOP(inversionTotal)}</strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {detailProduct.descripcion && (
              <div className="p-3 bg-[#FBFBF9] border-2 border-[#0e1c2e] text-xs">
                <p className="font-bold font-mono text-[10px] uppercase text-gray-500 mb-0.5">Descripción:</p>
                <p className="text-gray-700 leading-relaxed">{detailProduct.descripcion}</p>
              </div>
            )}

            {/* Acciones */}
            <div className="flex gap-2.5 pt-1">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const p = detailProduct;
                    setDetailProduct(null);
                    if (onOpenEditProduct) onOpenEditProduct(p);
                  }}
                  className="flex-1 py-2.5 bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-black uppercase text-xs flex items-center justify-center gap-1.5 cursor-pointer active:translate-x-[1px] active:translate-y-[1px] transition-all"
                >
                  <span className="material-symbols-outlined text-base">edit</span>
                  <span>Editar producto</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="flex-1 py-2.5 bg-[#006a61] hover:bg-[#005049] text-white border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-bold uppercase text-xs cursor-pointer active:translate-x-[1px] active:translate-y-[1px] transition-all"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
