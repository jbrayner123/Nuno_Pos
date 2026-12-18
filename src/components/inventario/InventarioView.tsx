import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Producto, TipoMovimientoStock } from '../../types';
import { formatCOP, plural } from '../../utils/formatters';
import { usarBuscadorListo } from '../../hooks/usarBuscadorListo';
import { pinCorrecto } from '../../utils/pin';
import { guardarBloqueo, leerBloqueo, quedan, registrarFallo, reiniciarBloqueo, segundosQueFaltan, textoEspera } from '../../utils/bloqueoPin';
import { Ventana } from '../common/formulario';
import { AjustarStock } from './AjustarStock';
import { FichaProducto } from './FichaProducto';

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
    updateProducto,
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
  const [selectedStockStatus, setSelectedStockStatus] = useState(() => {
    // Desde el aviso "Llegó un producto del celular" se abre con ese filtro
    try {
      const f = sessionStorage.getItem('nuno_inventario_filtro');
      sessionStorage.removeItem('nuno_inventario_filtro');
      return f || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    const alPedir = (e: Event) => setSelectedStockStatus(String((e as CustomEvent<string>).detail || ''));
    window.addEventListener('nuno:inventario-filtro', alPedir);
    return () => window.removeEventListener('nuno:inventario-filtro', alPedir);
  }, []);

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
      (selectedStockStatus === 'agotado' && status === 'agotado') ||
      (selectedStockStatus === 'celular' && !!p.por_revisar);

    return matchesSearch && matchesCat && matchesStatus;
  });

  // Al cambiar la búsqueda o un filtro, se vuelve a mostrar desde el principio
  useEffect(() => {
    setCuantosVer(60);
  }, [searchTerm, selectedCategoria, selectedStockStatus]);

  const getCategoryInfo = (catId: string) => {
    return (
      categorias.find((c) => c.id === catId) || {
        nombre: 'General',
        color_etiqueta: '#fadadd',
      }
    );
  };

  const [abiertoPorCodigo, setAbiertoPorCodigo] = useState('');
  const [cuantosVer, setCuantosVer] = useState(60);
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
        const delCelular = visibles.filter((p) => p.por_revisar).length;
        const pildoras = [
          { id: '', label: 'Todos', n: visibles.length },
          ...(delCelular ? [{ id: 'celular', label: 'Del celular', n: delCelular }] : []),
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
                    data-pildora={f.id || 'todos'}
                    className={`h-14 pl-5 pr-2 rounded-full text-[15px] font-medium flex items-center gap-3 cursor-pointer transition-colors ${
                      on ? 'bg-[#1c1c1e] text-white' : f.id === 'celular' ? 'bg-[#e9e8f7] hover:bg-[#dcdaf2] text-[#1c1c1e] ring-1 ring-[#b8b5e1]' : 'bg-[#e8e9ef] hover:bg-[#dfe0e8] text-[#1c1c1e]'
                    }`}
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
          <div className={`hidden lg:grid ${isAdmin ? 'grid-cols-[minmax(0,2.4fr)_1fr_1fr_1fr_minmax(140px,1fr)_auto]' : 'grid-cols-[minmax(0,2.4fr)_1fr_1fr_minmax(140px,1fr)_auto]'} gap-4 pl-[84px] pr-4 text-sm font-medium text-[#6e6e76]`}>
            <span>Producto</span>
            <span>Precio</span>
            {isAdmin && <span>Costo</span>}
            <span>Unidades</span>
            <span>Estado</span>
            <span className="w-[216px] text-right">Acciones</span>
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
          filteredProductos.slice(0, cuantosVer).map((prod, i) => {
            const cat = getCategoryInfo(prod.categoria_id);
            const status = getStockStatus(prod);
            const costo = prod.precio_compra ?? prod.costo ?? 0;
            const estado =
              !prod.activo
                ? { t: 'Oculto', c: 'bg-[#e8e9ef] text-[#6e6e76]' }
                : prod.por_revisar
                ? { t: 'Del celular', c: 'bg-[#e9e8f7] text-[#4b4790]' }
                : status === 'agotado'
                ? { t: 'Agotado', c: 'bg-[#e8e9ef] text-[#1c1c1e]' }
                : status === 'alerta'
                ? { t: 'Poco', c: 'bg-[#f6d066] text-[#1c1c1e]' }
                : isAdmin && costo <= 0
                ? { t: 'Sin costo', c: 'bg-[#fadadd] text-[#1c1c1e]' }
                : { t: 'Bien', c: 'bg-[#a6dcd4] text-[#1c1c1e]' };
            const redondo = 'w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors shrink-0';
            return (
              <div
                key={prod.id}
                style={{ ['--i' as string]: Math.min(i, 10) } as React.CSSProperties}
                data-producto={prod.id}
                className={`anim-subir ${prod.por_revisar ? 'bg-[#f6f5fd] ring-2 ring-[#b8b5e1]' : 'bg-white'} rounded-[24px] p-2.5 pr-4 grid grid-cols-[auto_minmax(0,1fr)] ${isAdmin ? 'lg:grid-cols-[auto_minmax(0,2.4fr)_1fr_1fr_1fr_minmax(140px,1fr)_auto]' : 'lg:grid-cols-[auto_minmax(0,2.4fr)_1fr_1fr_minmax(140px,1fr)_auto]'} items-center gap-x-4 gap-y-2 ${!prod.activo ? 'opacity-60' : ''}`}
              >
                <div className="w-14 h-14 rounded-[18px] bg-[#f5f6fa] overflow-hidden flex items-center justify-center row-span-2 lg:row-span-1">
                  {prod.imagen_url ? (
                    <img src={prod.imagen_url} alt={prod.nombre} className="w-full h-full object-contain" />
                  ) : (
                    <span className="material-symbols-outlined text-[#2f7d7d] text-2xl">pets</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[16px] font-semibold text-[#1c1c1e] leading-snug truncate" title={prod.nombre}>{prod.nombre}</p>
                  <p className="text-sm text-[#6e6e76] flex items-center gap-1.5 truncate">
                    <span style={{ backgroundColor: prod.color_etiqueta || cat.color_etiqueta }} className="w-2.5 h-2.5 rounded-full inline-block shrink-0" />
                    {cat.nombre} · <span className="capitalize">{prod.unidad_medida}</span>
                  </p>
                </div>
                <span className="text-lg font-bold text-[#1c1c1e] hidden lg:block">{formatCOP(prod.precio_venta)}</span>
                {isAdmin && <span className="text-lg text-[#6e6e76] hidden lg:block">{costo > 0 ? formatCOP(costo) : '—'}</span>}
                <span className="text-lg font-bold text-[#1c1c1e] hidden lg:block">{prod.stock_actual} und.</span>
                <span className="hidden lg:block">
                  {prod.por_revisar ? (
                    <button
                      type="button"
                      onClick={() => setDetailProduct(prod)}
                      title="Lo agregaron desde el celular. Toca para revisarlo."
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold cursor-pointer hover:brightness-95 ${estado.c}`}
                    >
                      <span className="material-symbols-outlined text-base">smartphone</span>
                      Revisar
                    </button>
                  ) : (
                    <span className={`inline-block whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold ${estado.c}`}>{estado.t}</span>
                  )}
                </span>
                {/* En pantallas angostas los datos van debajo del nombre */}
                <div className="lg:hidden col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <b>{formatCOP(prod.precio_venta)}</b>
                  <span>{prod.stock_actual} und.</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${estado.c}`}>{estado.t}</span>
                </div>
                <div className="col-span-2 lg:col-span-1 flex items-center justify-end gap-1.5 lg:w-[216px]">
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
        {/* Con cientos de productos se muestran de a poco para que la pantalla no se ponga lenta */}
        {filteredProductos.length > cuantosVer && (
          <button
            type="button"
            onClick={() => setCuantosVer((n) => n + 60)}
            className="self-center mt-2 h-11 px-6 rounded-full bg-white text-sm font-semibold text-[#1c1c1e] hover:bg-[#e8e9ef] cursor-pointer"
          >
            Mostrar más ({filteredProductos.length - cuantosVer} más)
          </button>
        )}
      </div>

      {/* Agregar o sacar unidades */}
      {adjustModalProduct && (
        <AjustarStock
          producto={adjustModalProduct}
          categoria={getCategoryInfo(adjustModalProduct.categoria_id)}
          puedeSacar={isAdmin}
          tipo={adjustType}
          onTipo={setAdjustType}
          cantidad={adjustQty}
          onCantidad={setAdjustQty}
          motivo={adjustReason}
          onMotivo={setAdjustReason}
          nota={adjustNote}
          onNota={setAdjustNote}
          porCodigo={abiertoPorCodigo}
          onCerrar={() => setAdjustModalProduct(null)}
          onGuardar={handleConfirmAdjust}
        />
      )}

      {/* FICHA DEL PRODUCTO */}
      {detailProduct && (
        <FichaProducto
          producto={detailProduct}
          categoria={getCategoryInfo(detailProduct.categoria_id)}
          isAdmin={isAdmin}
          onCerrar={() => setDetailProduct(null)}
          onEditar={
            onOpenEditProduct
              ? () => {
                  const p = detailProduct;
                  setDetailProduct(null);
                  onOpenEditProduct(p);
                }
              : undefined
          }
          onAjustar={(tipo) => {
            const p = detailProduct;
            setDetailProduct(null);
            handleOpenAdjust(p, tipo);
          }}
          onRevisado={() => {
            updateProducto(detailProduct.id, { por_revisar: undefined });
            setDetailProduct({ ...detailProduct, por_revisar: undefined });
          }}
        />
      )}
    </div>
  );
};
