import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Producto, TipoMovimientoStock } from '../../types';
import { formatCOP, plural } from '../../utils/formatters';
import { usarBuscadorListo } from '../../hooks/usarBuscadorListo';
import { pinCorrecto } from '../../utils/pin';
import { guardarBloqueo, leerBloqueo, quedan, registrarFallo, reiniciarBloqueo, segundosQueFaltan, textoEspera } from '../../utils/bloqueoPin';
import { Ventana } from '../common/formulario';

/** Pide el PIN de la administradora que está en la caja para mostrar lo que vale el inventario. */
const PedirPinValor: React.FC<{ pinGuardado?: string; onBien: () => void; onCerrar: () => void }> = ({ pinGuardado, onBien, onCerrar }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const probar = (valor: string) => {
    const espera = segundosQueFaltan(leerBloqueo('valor-inventario'), Date.now());
    if (espera > 0) return setError(`Muchos intentos equivocados. Espera ${textoEspera(espera)}.`);
    if (pinCorrecto(pinGuardado, valor)) {
      reiniciarBloqueo('valor-inventario');
      return onBien();
    }
    const estado = registrarFallo(leerBloqueo('valor-inventario'), Date.now());
    guardarBloqueo('valor-inventario', estado);
    setPin('');
    const seg = segundosQueFaltan(estado, Date.now());
    setError(seg > 0 ? `Muchos intentos equivocados. Espera ${textoEspera(seg)}.` : `PIN equivocado. ${quedan(estado) === 1 ? 'Te queda 1 intento' : `Te quedan ${quedan(estado)} intentos`}.`);
  };
  return (
    <Ventana titulo="Ver lo que vale el inventario" subtitulo="Escribe tu PIN de administradora." icono="lock" onCerrar={onCerrar} ancho="max-w-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          probar(pin);
        }}
        className="flex flex-col gap-3"
      >
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          maxLength={4}
          aria-label="Tu PIN"
          value={pin}
          data-scanner-ignore="true"
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 4);
            setPin(v);
            setError('');
            if (v.length === 4) probar(v);
          }}
          placeholder="••••"
          className="h-16 rounded-full bg-white border-[1.6px] border-transparent text-center text-3xl tracking-[0.5em] font-bold focus:outline-none focus:border-[#489898]"
        />
        {error && (
          <p role="alert" className="px-3 text-sm font-medium text-[#c0392b] flex items-center gap-1.5">
            <span className="material-symbols-outlined text-lg">error</span>
            {error}
          </p>
        )}
        <button type="submit" disabled={pin.length < 4} className="h-14 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white font-bold cursor-pointer disabled:opacity-50">
          Ver el valor
        </button>
      </form>
    </Ventana>
  );
};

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
    empleados,
    ajustarStock,
    toggleProductoActivo,
    getStockStatus,
  } = useApp();

  const isAdmin = currentUser?.rol === 'administrador';
  const isCajero = currentUser?.rol === 'cajero';
  const canAdjustStock = isAdmin || isCajero;

  // Lo que vale el inventario: siempre con asteriscos; solo una administradora lo destapa con su PIN (1 minuto)
  const [verValor, setVerValor] = useState(false);
  const [pidiendoPin, setPidiendoPin] = useState(false);
  useEffect(() => {
    if (!verValor) return;
    const t = setTimeout(() => setVerValor(false), 60_000);
    return () => clearTimeout(t);
  }, [verValor]);
  const pinDeEsta = empleados.find((e) => e.id === currentUser?.id)?.password;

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
        color_etiqueta: '#fadadd',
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
      {/* Contadores de arriba (como el boceto) */}
      {(() => {
        const visibles = productos.filter((p) => isAdmin || p.activo);
        const pocos = visibles.filter((p) => p.activo && getStockStatus(p) === 'alerta').length;
        const agotados = visibles.filter((p) => p.activo && getStockStatus(p) === 'agotado').length;
        const vale = visibles.reduce((acc, p) => acc + Math.max(0, p.stock_actual) * (p.precio_compra ?? p.costo ?? 0), 0);
        const corto = (n: number) =>
          n >= 1_000_000 ? `$ ${(n / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M` : formatCOP(n);
        const tarjetas = [
          { t: 'Productos', v: String(visibles.length), c: 'bg-[#1c1c1e] text-white', f: '' },
          { t: 'Lo que vale el inventario', v: isAdmin && verValor ? corto(vale) : '$ ••••••', c: 'bg-[#a6dcd4] text-[#1c1c1e]', f: 'valor' },
          { t: 'Poco stock', v: String(pocos), c: 'bg-[#f6d066] text-[#1c1c1e]', f: 'alerta' },
          { t: 'Agotados', v: String(agotados), c: 'bg-[#fadadd] text-[#1c1c1e]', f: 'agotado' },
        ];
        const pildoras = [
          { id: '', label: 'Todos', n: visibles.length },
          { id: 'alerta', label: 'Poco stock', n: pocos },
          { id: 'agotado', label: 'Agotados', n: agotados },
        ];
        return (
          <>
            {pidiendoPin && (
              <PedirPinValor
                pinGuardado={pinDeEsta}
                onCerrar={() => setPidiendoPin(false)}
                onBien={() => {
                  setPidiendoPin(false);
                  setVerValor(true);
                }}
              />
            )}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              {tarjetas.map((x) => (
                <button
                  key={x.t}
                  type="button"
                  onClick={() => {
                    if (x.f === 'valor') {
                      if (!isAdmin) return;
                      if (verValor) setVerValor(false);
                      else setPidiendoPin(true);
                    } else if (x.f) setSelectedStockStatus(selectedStockStatus === x.f ? '' : x.f);
                  }}
                  title={x.f === 'valor' ? (isAdmin ? (verValor ? 'Volver a esconder' : 'Toca y escribe tu PIN para verlo') : 'Solo la administradora puede verlo') : undefined}
                  className={`text-left rounded-[34px] px-6 py-5 ${x.c} ${x.f && (x.f !== 'valor' || isAdmin) ? 'cursor-pointer hover:brightness-[1.03]' : 'cursor-default'}`}
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                    {x.t}
                    {x.f === 'valor' && <span className="material-symbols-outlined text-lg">{isAdmin && verValor ? 'visibility_off' : 'lock'}</span>}
                  </span>
                  <span className="block font-display font-semibold text-4xl mt-1.5 leading-none">{x.v}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[260px]">
                <span className="material-symbols-outlined absolute left-5 top-1/2 -translate-y-1/2 text-[#6e6e76] text-[22px]">search</span>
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
                  className="w-full h-14 pl-14 pr-5 rounded-full bg-white border-[1.6px] border-transparent text-[15px] placeholder:text-[#a0a0a8] focus:outline-none focus:border-[#489898]"
                />
              </div>

              {/* Tipo de producto */}
              <div ref={catDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setIsCatDropdownOpen(!isCatDropdownOpen);
                    setIsStockDropdownOpen(false);
                  }}
                  className={`h-14 pl-5 pr-4 rounded-full text-[15px] font-medium flex items-center gap-2 cursor-pointer transition-colors ${selectedCategoria ? 'bg-[#1c1c1e] text-white' : 'bg-[#e8e9ef] hover:bg-[#dfe0e8] text-[#1c1c1e]'}`}
                >
                  <span className="material-symbols-outlined text-xl">pets</span>
                  <span className="truncate max-w-[170px]">{selectedCategoria ? getCategoryInfo(selectedCategoria).nombre : 'Todos los tipos'}</span>
                  <span className={`material-symbols-outlined text-lg transition-transform ${isCatDropdownOpen ? 'rotate-180' : ''}`}>expand_more</span>
                </button>
                {isCatDropdownOpen && (
                  <div className="anim-subir absolute top-full left-0 mt-2 min-w-[240px] bg-white rounded-3xl shadow-xl border border-[#ecedf2] p-1.5 z-40 max-h-72 overflow-y-auto">
                    {[{ id: '', nombre: 'Todos los tipos', color_etiqueta: '' }, ...categorias].map((c) => {
                      const isSelected = selectedCategoria === c.id;
                      return (
                        <button
                          key={c.id || 'todos'}
                          type="button"
                          onClick={() => {
                            setSelectedCategoria(c.id);
                            setIsCatDropdownOpen(false);
                          }}
                          className={`w-full px-3 py-2.5 rounded-2xl text-left text-sm flex items-center justify-between gap-2 cursor-pointer ${isSelected ? 'bg-[#a6dcd4]/50 font-semibold' : 'hover:bg-[#f5f6fa]'}`}
                        >
                          <span className="flex items-center gap-2">
                            {c.color_etiqueta && <span style={{ backgroundColor: c.color_etiqueta }} className="w-3 h-3 rounded-full inline-block shrink-0" />}
                            {c.nombre}
                          </span>
                          {isSelected && <span className="material-symbols-outlined text-base">check</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {pildoras.map((f) => {
                const on = selectedStockStatus === f.id;
                return (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => setSelectedStockStatus(f.id)}
                    className={`h-14 pl-5 pr-2 rounded-full text-[15px] font-medium flex items-center gap-3 cursor-pointer transition-colors ${on ? 'bg-[#1c1c1e] text-white' : 'bg-[#e8e9ef] hover:bg-[#dfe0e8] text-[#1c1c1e]'}`}
                  >
                    {f.label}
                    <span className="min-w-10 h-10 px-2 rounded-full bg-white text-[#1c1c1e] text-sm font-bold flex items-center justify-center">{f.n}</span>
                  </button>
                );
              })}
            </div>
          </>
        );
      })()}

      {/* Lista de productos: cada uno en su tarjeta */}
      <div className="flex flex-col gap-2.5">
        {filteredProductos.length > 0 && (
          <div className={`hidden lg:grid ${isAdmin ? 'grid-cols-[minmax(0,2.4fr)_1fr_1fr_1fr_minmax(140px,1fr)_auto]' : 'grid-cols-[minmax(0,2.4fr)_1fr_1fr_minmax(140px,1fr)_auto]'} gap-4 pl-[104px] pr-5 text-sm font-medium text-[#6e6e76]`}>
            <span>Producto</span>
            <span>Precio</span>
            {isAdmin && <span>Costo</span>}
            <span>Unidades</span>
            <span>Estado</span>
            <span className="w-[176px] text-right">Acciones</span>
          </div>
        )}
        {filteredProductos.length === 0 ? (
          <div className="bg-white rounded-[32px] p-12 flex flex-col items-center justify-center gap-3 text-center">
            <span className="material-symbols-outlined w-16 h-16 rounded-full bg-[#f5f6fa] flex items-center justify-center text-3xl text-[#2f7d7d]">inventory_2</span>
            <p className="font-display font-semibold text-xl text-[#1c1c1e]">{productos.length === 0 ? 'Todavía no hay productos' : 'No se encontraron productos'}</p>
            <p className="text-sm text-[#6e6e76]">{productos.length === 0 ? 'Toca "Nuevo producto" para agregar el primero.' : 'Prueba con otra búsqueda o filtro.'}</p>
            {productos.length === 0 && onOpenCreateProduct && (
              <button type="button" onClick={onOpenCreateProduct} className="mt-1 h-12 px-6 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white font-bold text-sm flex items-center gap-2 cursor-pointer">
                <span className="material-symbols-outlined text-lg">add</span>
                Agregar el primero
              </button>
            )}
          </div>
        ) : (
          filteredProductos.map((prod, i) => {
            const cat = getCategoryInfo(prod.categoria_id);
            const status = getStockStatus(prod);
            const costo = prod.precio_compra ?? prod.costo ?? 0;
            const estado =
              !prod.activo
                ? { t: 'Oculto', c: 'bg-[#e8e9ef] text-[#6e6e76]' }
                : status === 'agotado'
                ? { t: 'Agotado', c: 'bg-[#e8e9ef] text-[#1c1c1e]' }
                : status === 'alerta'
                ? { t: 'Poco', c: 'bg-[#f6d066] text-[#1c1c1e]' }
                : isAdmin && costo <= 0
                ? { t: 'Falta el costo', c: 'bg-[#fadadd] text-[#1c1c1e]' }
                : { t: 'Bien', c: 'bg-[#a6dcd4] text-[#1c1c1e]' };
            const redondo = 'w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors shrink-0';
            return (
              <div
                key={prod.id}
                style={{ ['--i' as string]: Math.min(i, 10) } as React.CSSProperties}
                className={`anim-subir bg-white rounded-[30px] p-3 pr-5 grid grid-cols-[auto_minmax(0,1fr)] ${isAdmin ? 'lg:grid-cols-[auto_minmax(0,2.4fr)_1fr_1fr_1fr_minmax(140px,1fr)_auto]' : 'lg:grid-cols-[auto_minmax(0,2.4fr)_1fr_1fr_minmax(140px,1fr)_auto]'} items-center gap-x-4 gap-y-2 ${!prod.activo ? 'opacity-60' : ''}`}
              >
                <div className="w-[76px] h-[76px] rounded-[22px] bg-[#f5f6fa] overflow-hidden flex items-center justify-center row-span-2 lg:row-span-1">
                  {prod.imagen_url ? (
                    <img src={prod.imagen_url} alt={prod.nombre} className="w-full h-full object-contain" />
                  ) : (
                    <span className="material-symbols-outlined text-[#2f7d7d] text-3xl">pets</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[17px] font-semibold text-[#1c1c1e] leading-snug truncate">{prod.nombre}</p>
                  <p className="text-sm text-[#6e6e76] flex items-center gap-1.5 truncate">
                    <span style={{ backgroundColor: prod.color_etiqueta || cat.color_etiqueta }} className="w-2.5 h-2.5 rounded-full inline-block shrink-0" />
                    {cat.nombre} · <span className="capitalize">{prod.unidad_medida}</span>
                  </p>
                </div>
                <span className="text-lg font-bold text-[#1c1c1e] hidden lg:block">{formatCOP(prod.precio_venta)}</span>
                {isAdmin && <span className="text-lg text-[#6e6e76] hidden lg:block">{costo > 0 ? formatCOP(costo) : '—'}</span>}
                <span className="text-lg font-bold text-[#1c1c1e] hidden lg:block">{prod.stock_actual} und.</span>
                <span className="hidden lg:block">
                  <span className={`inline-block whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold ${estado.c}`}>{estado.t}</span>
                </span>
                {/* En pantallas angostas los datos van debajo del nombre */}
                <div className="lg:hidden col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <b>{formatCOP(prod.precio_venta)}</b>
                  <span>{prod.stock_actual} und.</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${estado.c}`}>{estado.t}</span>
                </div>
                <div className="col-span-2 lg:col-span-1 flex items-center justify-end gap-1.5 lg:w-[176px]">
                  {canAdjustStock && (
                    <>
                      <button onClick={() => handleOpenAdjust(prod, '+')} title="Agregar unidades" aria-label="Agregar unidades" className={`${redondo} bg-[#f5f6fa] hover:bg-[#a6dcd4] text-lg font-bold`}>
                        +
                      </button>
                      {isAdmin && (
                        <button onClick={() => handleOpenAdjust(prod, '-')} disabled={prod.stock_actual <= 0} title="Sacar unidades" aria-label="Sacar unidades" className={`${redondo} bg-[#f5f6fa] hover:bg-[#ffdad6] text-lg font-bold disabled:opacity-40`}>
                          −
                        </button>
                      )}
                    </>
                  )}
                  {isAdmin && (
                    <button onClick={() => onOpenEditProduct && onOpenEditProduct(prod)} title="Editar producto" className={`${redondo} bg-[#f5f6fa] hover:bg-[#a6dcd4]`}>
                      <span className="material-symbols-outlined text-lg">edit</span>
                    </button>
                  )}
                  <button onClick={() => setDetailProduct(prod)} title="Ver detalle" className={`${redondo} bg-[#f5f6fa] hover:bg-[#f6d066]`}>
                    <span className="material-symbols-outlined text-lg">chevron_right</span>
                  </button>
                  {isAdmin && (
                    <button
                      onClick={() => toggleProductoActivo(prod.id)}
                      title={prod.activo ? 'Ocultar producto' : 'Volver a mostrar'}
                      className={`${redondo} ${prod.activo ? 'text-[#a0a0a8] hover:bg-[#ffdad6] hover:text-[#d9534f]' : 'bg-[#a6dcd4] text-[#1c1c1e]'}`}
                    >
                      <span className="material-symbols-outlined text-lg">{prod.activo ? 'delete' : 'check'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ADJUST STOCK MODAL (INV-05) */}
      {adjustModalProduct && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustModalProduct(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/60 backdrop-blur-sm p-4 cursor-pointer"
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
              <div className="w-full max-w-md bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl flex flex-col cursor-default">
                {/* Cabecera: el producto es lo principal, para saber bien cuál se está cambiando */}
                {(() => {
                  const cat = getCategoryInfo(adjustModalProduct.categoria_id);
                  const codigo = adjustModalProduct.codigo_barras || adjustModalProduct.sku;
                  return (
                    <div className={`relative px-6 pt-5 pb-5 ${isAdd ? 'bg-[#a6dcd4]/25' : 'bg-[#ffdad6]/50'}`}>
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full pl-2 pr-3 py-1 text-xs font-bold ${
                            isAdd ? 'bg-[#a6dcd4] text-[#1c1c1e]' : 'bg-[#ffdad6] text-[#93000a]'
                          }`}
                        >
                          <span className="material-symbols-outlined text-base">{isAdd ? 'add_circle' : 'remove_circle'}</span>
                          {isAdd ? 'Agregar unidades a' : 'Sacar unidades de'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAdjustModalProduct(null)}
                          className="w-9 h-9 rounded-full bg-white hover:bg-[#ffdad6] text-[#1c1c1e] flex items-center justify-center shadow-sm cursor-pointer shrink-0"
                          title="Cerrar"
                          aria-label="Cerrar"
                        >
                          <span className="material-symbols-outlined text-base">close</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="w-20 h-20 rounded-2xl border-2 border-[#1c1c1e] bg-white overflow-hidden shrink-0 flex items-center justify-center">
                          {adjustModalProduct.imagen_url ? (
                            <img src={adjustModalProduct.imagen_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span className="material-symbols-outlined text-[#2f7d7d] text-4xl">pets</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-display font-bold text-xl leading-tight text-[#1c1c1e] line-clamp-2" title={adjustModalProduct.nombre}>
                            {adjustModalProduct.nombre}
                          </h3>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#1c1c1e]/70">
                            {codigo && <span className="font-mono">{codigo}</span>}
                            <span className="rounded-md px-1.5 py-0.5 font-semibold text-[#1c1c1e]" style={{ background: cat.color_etiqueta }}>
                              {cat.nombre}
                            </span>
                            <span className="font-mono font-semibold text-[#1c1c1e]">{formatCOP(adjustModalProduct.precio_venta)}</span>
                          </div>
                        </div>
                      </div>
                      {abiertoPorCodigo && (
                        <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1 text-xs font-semibold text-[#2f7d7d]">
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
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#f5f6fa] rounded-full">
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
                              ? 'bg-white text-[#2f7d7d] shadow-sm'
                              : 'bg-white text-[#d9534f] shadow-sm'
                            : 'text-gray-500 hover:text-[#1c1c1e]'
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
                        className="w-12 h-12 rounded-full bg-[#f5f6fa] hover:bg-[#ffdad6] text-[#1c1c1e] flex items-center justify-center cursor-pointer"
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
                        className="w-28 h-16 rounded-2xl bg-[#f5f6fa] border border-[#ecedf2] text-center font-display font-bold text-3xl text-[#1c1c1e] focus:outline-none focus:ring-2 focus:ring-[#a6dcd4]"
                      />
                      <button
                        type="button"
                        onClick={() => setQty(qtyNum + 1)}
                        disabled={!isAdd && qtyNum >= stockNow}
                        className="w-12 h-12 rounded-full bg-[#f5f6fa] hover:bg-[#a6dcd4] text-[#1c1c1e] flex items-center justify-center cursor-pointer disabled:opacity-40"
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
                            className="rounded-full px-3 py-1 text-xs font-semibold bg-[#f2f3f8] hover:bg-[#a6dcd4]/50 text-[#1c1c1e] cursor-pointer"
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Live preview */}
                  <div className="flex items-center justify-center gap-3 rounded-2xl bg-[#f5f6fa] py-3 px-4">
                    <div className="text-center">
                      <span className="block text-[11px] text-gray-500">Ahora tienes</span>
                      <strong className="font-display text-xl text-[#1c1c1e]">{stockNow}</strong>
                    </div>
                    <span className="material-symbols-outlined text-gray-400">arrow_forward</span>
                    <div className="text-center">
                      <span className="block text-[11px] text-gray-500">Te quedarán</span>
                      <strong className={`font-display text-xl ${isAdd ? 'text-[#2f7d7d]' : 'text-[#d9534f]'}`}>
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
                                ? 'bg-[#a6dcd4]/30 border-[#a6dcd4] shadow-sm'
                                : 'bg-white border-[#ecedf2] hover:bg-[#f5f6fa]'
                            }`}
                          >
                            <span className={`material-symbols-outlined text-xl ${isSel ? 'text-[#2f7d7d]' : 'text-gray-400'}`}>
                              {r.icon}
                            </span>
                            <span>
                              <span className="block text-xs font-semibold text-[#1c1c1e] leading-tight">{r.label}</span>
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
                      className="w-full rounded-2xl bg-[#f5f6fa] border border-[#ecedf2] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#a6dcd4]"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAdjustModalProduct(null)}
                      className="px-5 py-3 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className={`flex-1 py-3 rounded-full text-white font-semibold shadow-md cursor-pointer transition-colors ${
                        isAdd ? 'bg-[#1c1c1e] hover:bg-[#3a3a3e]' : 'bg-[#d9534f] hover:bg-[#93000a]'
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/65 backdrop-blur-sm p-4 cursor-pointer overflow-y-auto"
        >
          <div className="w-full max-w-lg bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl p-5 sm:p-6 flex flex-col gap-4 cursor-default font-body max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex justify-between items-start border-b-2 border-[#1c1c1e] pb-3 gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 border-2 border-[#1c1c1e] bg-[#f2f3f8] overflow-hidden flex-shrink-0 flex items-center justify-center neo-shadow-sm">
                  {detailProduct.imagen_url ? (
                    <img
                      src={detailProduct.imagen_url}
                      alt={detailProduct.nombre}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="material-symbols-outlined text-2xl sm:text-3xl text-[#2f7d7d]">pets</span>
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-black text-base sm:text-lg text-[#1c1c1e] leading-snug truncate" title={detailProduct.nombre}>
                    {detailProduct.nombre}
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    <span
                      style={{ backgroundColor: detailProduct.color_etiqueta || getCategoryInfo(detailProduct.categoria_id).color_etiqueta }}
                      className="border-2 border-[#1c1c1e] px-2 py-0.5 text-[10px] font-headline font-black text-[#1c1c1e] uppercase inline-block neo-shadow-xs"
                    >
                      {getCategoryInfo(detailProduct.categoria_id).nombre}
                    </span>
                    <span className="border-2 border-[#1c1c1e] px-2 py-0.5 text-[10px] font-mono font-bold bg-[#f2f3f8] text-[#1c1c1e] uppercase neo-shadow-xs">
                      {detailProduct.unidad_medida}
                    </span>
                    {!detailProduct.activo && (
                      <span className="border-2 border-[#d9534f] bg-[#ffdad6] text-[#d9534f] px-2 py-0.5 text-[10px] font-mono font-bold uppercase">
                        Inactivo
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setDetailProduct(null)}
                className="w-8 h-8 border-2 border-[#1c1c1e] flex items-center justify-center font-black cursor-pointer hover:bg-[#d9534f] hover:text-white transition-colors flex-shrink-0 neo-shadow-xs"
                title="Cerrar ventana"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>

            {/* Ficha Comercial (Visible para todos: cajero y administrador) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
              <div className="p-3 bg-white border-2 border-[#1c1c1e] neo-shadow-xs flex flex-col justify-between">
                <span className="text-gray-500 text-[10px] uppercase font-bold block">Precio</span>
                <span className="font-display font-black text-base sm:text-lg text-[#1c1c1e] mt-0.5 block">
                  {formatCOP(detailProduct.precio_venta)}
                </span>
                <span className="text-[10px] text-gray-400 mt-0.5">Lo que paga el cliente</span>
              </div>

              <div className="p-3 bg-white border-2 border-[#1c1c1e] neo-shadow-xs flex flex-col justify-between">
                <span className="text-gray-500 text-[10px] uppercase font-bold block">Unidades en tienda</span>
                <span className="font-display font-black text-base sm:text-lg text-[#1c1c1e] mt-0.5 block">
                  {detailProduct.stock_actual}{' '}
                  <span className="text-xs font-mono font-normal text-gray-500">
                    / {detailProduct.stock_minimo} {detailProduct.unidad_medida}s
                  </span>
                </span>
                <span className={`text-[10px] font-bold mt-0.5 ${detailProduct.stock_actual <= detailProduct.stock_minimo ? 'text-[#d9534f]' : 'text-[#2f7d7d]'}`}>
                  {detailProduct.stock_actual <= 0 ? 'Agotado' : detailProduct.stock_actual <= detailProduct.stock_minimo ? 'Quedan pocas' : 'Hay suficientes'}
                </span>
              </div>

              <div className="p-3 bg-[#f2f3f8] border-2 border-[#1c1c1e] neo-shadow-xs flex flex-col justify-between col-span-2 sm:col-span-1">
                <div>
                  <span className="text-gray-500 text-[10px] uppercase font-bold block">Código de barras</span>
                  <span className="font-mono text-xs font-bold text-[#1c1c1e] truncate block mt-0.5">
                    {detailProduct.codigo_barras || 'Sin código'}
                  </span>
                </div>
                <div className="mt-1.5 pt-1 border-t border-[#1c1c1e]/10">
                  <span className="text-gray-500 text-[9px] uppercase font-semibold block">Proveedor</span>
                  <span className="font-bold text-[#1c1c1e] text-[11px] truncate block">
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
                <div className="bg-[#fffbeb] border-[3px] border-[#1c1c1e] neo-shadow-sm overflow-hidden flex flex-col">
                  {/* Encabezado del bloque */}
                  <div className="bg-[#f6d066] border-b-2 border-[#1c1c1e] px-3.5 py-2 flex items-center">
                    <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#1c1c1e]">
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
                        <div className="bg-white border-2 border-[#1c1c1e] p-2 neo-shadow-xs">
                          <span className="text-[10px] text-gray-500 block">Te costó</span>
                          <strong className="text-sm text-gray-800 font-display block mt-0.5">
                            {costo > 0 ? formatCOP(costo) : '$0'}
                          </strong>
                          <span className="text-[9px] text-gray-500 block mt-0.5">Lo que pagaste</span>
                        </div>

                        {/* Ganancia Neta por Unidad */}
                        <div className="bg-[#a6dcd4]/35 border-2 border-[#1c1c1e] p-2 neo-shadow-xs">
                          <span className="text-[10px] text-[#004d47] font-bold block">Ganas</span>
                          <strong className={`text-base font-display font-black block mt-0.5 ${gananciaUni >= 0 ? 'text-[#2f7d7d]' : 'text-[#d9534f]'}`}>
                            {gananciaUni >= 0 ? `+${formatCOP(gananciaUni)}` : formatCOP(gananciaUni)}
                          </strong>
                          <span className="text-[9px] text-[#2f7d7d] block font-semibold mt-0.5">{margen}% del precio</span>
                        </div>

                        {/* Retorno / Markup */}
                        <div className="bg-white border-2 border-[#1c1c1e] p-2 neo-shadow-xs">
                          <span className="text-[10px] text-gray-500 block">Ganancia</span>
                          <strong className="text-sm font-display font-black text-[#1c1c1e] block mt-0.5">
                            {markup !== null ? `${Number(markup) > 0 ? '+' : ''}${markup}%` : '—'}
                          </strong>
                          <span className="text-[9px] text-gray-500 block mt-0.5">sobre lo que pagaste</span>
                        </div>
                      </div>
                    </div>

                    {/* Proyección Financiera a Futuro */}
                    <div className="pt-2 border-t border-[#1c1c1e]/15">
                      <span className="text-[10px] font-bold text-[#78350f] uppercase tracking-wider block mb-1.5">
                        Si vendes {detailProduct.stock_actual === 1 ? 'la única unidad' : `las ${detailProduct.stock_actual} unidades`}
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {/* Ganancia Total Proyectada */}
                        <div className="bg-[#22c55e]/15 border-2 border-[#1c1c1e] p-2.5 neo-shadow-xs flex items-center gap-2.5">
                          <div className="w-9 h-9 bg-[#22c55e] text-white border-2 border-[#1c1c1e] flex items-center justify-center flex-shrink-0">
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
                        <div className="bg-white border-2 border-[#1c1c1e] p-2 neo-shadow-xs flex flex-col justify-between text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-gray-500 text-[10px]">Te entraría:</span>
                            <strong className="text-[#1c1c1e] font-display font-black">{formatCOP(valorTotalStock)}</strong>
                          </div>
                          <div className="flex items-center justify-between mt-1 pt-1 border-t border-dashed border-[#1c1c1e]/20">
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
              <div className="p-3 bg-[#f5f6fa] border-2 border-[#1c1c1e] text-xs">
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
                  className="flex-1 py-2.5 bg-[#a6dcd4] hover:bg-[#8fcfc6] text-[#1c1c1e] border-2 border-[#1c1c1e] neo-shadow-sm font-headline font-black uppercase text-xs flex items-center justify-center gap-1.5 cursor-pointer active:translate-x-[1px] active:translate-y-[1px] transition-all"
                >
                  <span className="material-symbols-outlined text-base">edit</span>
                  <span>Editar producto</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="flex-1 py-2.5 bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white border-2 border-[#1c1c1e] neo-shadow-sm font-headline font-bold uppercase text-xs cursor-pointer active:translate-x-[1px] active:translate-y-[1px] transition-all"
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
