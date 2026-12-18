import React, { useState, useRef, useEffect } from 'react';
import { conPuntos, soloDigitos } from '../common/formulario';
import { useApp } from '../../context/AppContext';
import { Producto, UnidadMedida } from '../../types';
import { formatCOP } from '../../utils/formatters';

interface NuevoProductoModalProps {
  isOpen: boolean;
  onClose: () => void;
  productToEdit?: Producto | null;
}

// Colores de etiqueta: los mismos tonos suaves del resto del programa
const PASTEL_PALETTE = [
  { name: 'Menta', hex: '#a6dcd4' },
  { name: 'Lavanda', hex: '#b8b5e1' },
  { name: 'Rosa', hex: '#fadadd' },
  { name: 'Mantequilla', hex: '#f6d066' },
  { name: 'Durazno', hex: '#fed7aa' },
  { name: 'Cielo', hex: '#bae6fd' },
  { name: 'Hoja', hex: '#bbf7d0' },
  { name: 'Nube', hex: '#e8e9ef' },
];

export const NuevoProductoModal: React.FC<NuevoProductoModalProps> = ({
  isOpen,
  onClose,
  productToEdit,
}) => {
  const {
    categorias,
    addCategoria,
    addProducto,
    updateProducto,
    configuracion,
    unidadesMedida,
    addUnidadMedida,
    currentUser,
  } = useApp();

  const isAdmin = currentUser?.rol === 'administrador';
  const isEditing = Boolean(productToEdit);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form states
  const [nombre, setNombre] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [isAddingNewCat, setIsAddingNewCat] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');

  const [unidadMedida, setUnidadMedida] = useState<UnidadMedida>('bolsa');
  const [isAddingNewUnit, setIsAddingNewUnit] = useState(false);
  const [newUnitInput, setNewUnitInput] = useState('');

  // Prices & Profit (Compra / Costo y Venta)
  const [precioCompra, setPrecioCompra] = useState('');
  const [precioVenta, setPrecioVenta] = useState('');
  const [stockActual, setStockActual] = useState('10');
  const [stockMinimo, setStockMinimo] = useState('5');

  // Tag Color & Image
  const [colorEtiqueta, setColorEtiqueta] = useState<string>('');
  const [imagenUrl, setImagenUrl] = useState('');
  const [inputMode, setInputMode] = useState<'upload' | 'url'>('upload');
  const [uploadError, setUploadError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Additional Details
  const [descripcion, setDescripcion] = useState('');
  const [proveedor, setProveedor] = useState('');
  const [codigoBarras, setCodigoBarras] = useState('');

  // Dropdown states
  const [isCatDropdownOpen, setIsCatDropdownOpen] = useState(false);
  const [isUnitDropdownOpen, setIsUnitDropdownOpen] = useState(false);
  const catDropdownRef = useRef<HTMLDivElement>(null);
  const unitDropdownRef = useRef<HTMLDivElement>(null);

  // Populate data when opening or switching productToEdit
  useEffect(() => {
    if (!isOpen) return;

    if (productToEdit) {
      setNombre(productToEdit.nombre || '');
      setCategoriaId(productToEdit.categoria_id || '');
      setUnidadMedida(productToEdit.unidad_medida || 'bolsa');
      const costoVal = productToEdit.precio_compra ?? productToEdit.costo ?? 0;
      setPrecioCompra(costoVal > 0 ? String(Math.round(costoVal)) : '');
      setPrecioVenta(productToEdit.precio_venta ? String(Math.round(productToEdit.precio_venta)) : '');
      setStockActual(String(productToEdit.stock_actual ?? 0));
      setStockMinimo(String(productToEdit.stock_minimo ?? 5));
      setColorEtiqueta(productToEdit.color_etiqueta || '');
      setImagenUrl(productToEdit.imagen_url || '');
      setDescripcion(productToEdit.descripcion || '');
      setProveedor(productToEdit.proveedor || '');
      setCodigoBarras(productToEdit.codigo_barras || '');
    } else {
      setNombre('');
      setCategoriaId(categorias[0]?.id || '');
      setUnidadMedida('bolsa');
      setPrecioCompra('');
      setPrecioVenta('');
      setStockActual('10');
      setStockMinimo(
        configuracion?.stock_minimo_defecto !== undefined
          ? String(configuracion.stock_minimo_defecto)
          : '5'
      );
      setColorEtiqueta('');
      setImagenUrl('');
      setDescripcion('');
      setProveedor('');
      setCodigoBarras('');
    }
    setIsAddingNewCat(false);
    setIsAddingNewUnit(false);
    setUploadError('');
    setIsCatDropdownOpen(false);
    setIsUnitDropdownOpen(false);
  }, [isOpen, productToEdit, categorias, configuracion]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (catDropdownRef.current && !catDropdownRef.current.contains(target)) {
        setIsCatDropdownOpen(false);
      }
      if (unitDropdownRef.current && !unitDropdownRef.current.contains(target)) {
        setIsUnitDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close modal on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCatDropdownOpen) {
          setIsCatDropdownOpen(false);
          return;
        }
        if (isUnitDropdownOpen) {
          setIsUnitDropdownOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, isCatDropdownOpen, isUnitDropdownOpen]);

  // Barcode scanner listener
  const modalBarcodeBufferRef = useRef('');
  const modalLastKeyTimeRef = useRef(0);

  useEffect(() => {
    if (!isOpen) return;

    let scanTimer: any = null;

    const handleModalKeyDown = (e: KeyboardEvent) => {
      // Don't capture if focused on text input other than barcode
      const activeEl = document.activeElement;
      const isInput = activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;
      if (isInput && activeEl.id !== 'barcode-scanner-input') {
        return;
      }

      const now = Date.now();
      const interval = now - modalLastKeyTimeRef.current;
      modalLastKeyTimeRef.current = now;

      if (interval > 250) {
        modalBarcodeBufferRef.current = '';
      }

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (scanTimer) clearTimeout(scanTimer);
        const scanned = modalBarcodeBufferRef.current.trim();
        modalBarcodeBufferRef.current = '';
        if (scanned.length >= 3) {
          e.preventDefault();
          setCodigoBarras(scanned);
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        modalBarcodeBufferRef.current += e.key;

        if (scanTimer) clearTimeout(scanTimer);
        scanTimer = setTimeout(() => {
          const scanned = modalBarcodeBufferRef.current.trim();
          if (scanned.length >= 4) {
            modalBarcodeBufferRef.current = '';
            setCodigoBarras(scanned);
          }
        }, 120);
      }
    };

    window.addEventListener('keydown', handleModalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleModalKeyDown);
      if (scanTimer) clearTimeout(scanTimer);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Image handling
  const processFile = (file: File) => {
    setUploadError('');
    if (!file.type.startsWith('image/')) {
      setUploadError('El archivo debe ser una imagen (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('La imagen no debe superar los 5MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setImagenUrl(result);
    };
    reader.onerror = () => {
      setUploadError('Error al leer el archivo de imagen.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleSaveCustomCat = () => {
    const clean = newCatInput.trim();
    if (!clean) return;
    const existing = categorias.find((c) => c.nombre.toLowerCase() === clean.toLowerCase());
    if (existing) {
      setCategoriaId(existing.id);
      setIsAddingNewCat(false);
      setNewCatInput('');
      return;
    }
    const nueva = addCategoria(clean, colorEtiqueta || '#fadadd');
    setCategoriaId(nueva.id);
    setNewCatInput('');
    setIsAddingNewCat(false);
  };

  const handleSaveCustomUnit = () => {
    const clean = newUnitInput.trim().toLowerCase();
    if (!clean) return;
    addUnidadMedida(clean);
    setUnidadMedida(clean as UnidadMedida);
    setNewUnitInput('');
    setIsAddingNewUnit(false);
  };

  // Calculations for live profit intelligence
  const pVentaNum = parseInt(precioVenta.replace(/\D/g, '') || '0', 10);
  const pCompraNum = parseInt(precioCompra.replace(/\D/g, '') || '0', 10);
  const sActualNum = parseInt(stockActual || '0', 10);
  const gananciaUnitaria = pVentaNum - pCompraNum;
  const margenPorcentaje = pVentaNum > 0 ? ((gananciaUnitaria / pVentaNum) * 100).toFixed(1) : '0';
  const gananciaTotalStock = gananciaUnitaria * sActualNum;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    let finalCatId = categoriaId;
    if (isAddingNewCat && newCatInput.trim()) {
      const cleanCat = newCatInput.trim();
      const existing = categorias.find((c) => c.nombre.toLowerCase() === cleanCat.toLowerCase());
      if (existing) {
        finalCatId = existing.id;
      } else {
        const nueva = addCategoria(cleanCat, colorEtiqueta || '#fadadd');
        finalCatId = nueva.id;
      }
    }

    let finalUnidad = unidadMedida;
    if (isAddingNewUnit && newUnitInput.trim()) {
      const cleanUnit = newUnitInput.trim().toLowerCase();
      addUnidadMedida(cleanUnit);
      finalUnidad = cleanUnit as UnidadMedida;
    }

    if (!nombre.trim() || !finalCatId || !precioVenta) return;

    const sMinimoNum = parseInt(stockMinimo || '5', 10);

    if (productToEdit) {
      updateProducto(productToEdit.id, {
        nombre: nombre.trim(),
        categoria_id: finalCatId,
        unidad_medida: finalUnidad,
        precio_venta: pVentaNum,
        precio_compra: pCompraNum,
        costo: pCompraNum,
        color_etiqueta: colorEtiqueta || undefined,
        stock_actual: sActualNum,
        stock_minimo: sMinimoNum,
        imagen_url: imagenUrl.trim() || undefined,
        descripcion: descripcion.trim() || undefined,
        proveedor: proveedor.trim() || undefined,
        codigo_barras: codigoBarras.trim() || undefined,
        por_revisar: undefined, // al guardarlo una administradora, ya quedó revisado
      });
    } else {
      addProducto({
        nombre: nombre.trim(),
        categoria_id: finalCatId,
        unidad_medida: finalUnidad,
        precio_venta: pVentaNum,
        precio_compra: pCompraNum,
        costo: pCompraNum,
        color_etiqueta: colorEtiqueta || undefined,
        stock_actual: sActualNum,
        stock_minimo: sMinimoNum,
        imagen_url: imagenUrl.trim() || undefined,
        descripcion: descripcion.trim() || undefined,
        proveedor: proveedor.trim() || undefined,
        codigo_barras: codigoBarras.trim() || undefined,
      });
    }

    onClose();
  };

  const selectedCategory = categorias.find((c) => c.id === categoriaId);
  const currentTagColor = colorEtiqueta || selectedCategory?.color_etiqueta || '#fadadd';



  const fieldClass =
    'w-full h-12 rounded-full bg-white border-[1.6px] border-transparent px-5 text-[15px] font-semibold text-[#1c1c1e] placeholder:text-[#a0a0a8] placeholder:font-normal focus:outline-none focus:border-[#489898] transition-colors';
  const labelClass = 'text-[13px] font-semibold text-[#6e6e76]';
  const linkBtnClass =
    'h-7 px-2.5 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors';
  const seccion = 'rounded-[28px] bg-[#f5f6fa] p-5 flex flex-col gap-4';
  const sectionTitle = (icon: string, title: string, detalle?: string) => (
    <div className="flex items-center gap-3">
      <span className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0">
        <span className="material-symbols-outlined text-[20px] text-[#1c1c1e]">{icon}</span>
      </span>
      <span className="min-w-0">
        <span className="block font-display font-semibold text-[17px] text-[#1c1c1e] leading-tight">{title}</span>
        {detalle && <span className="block text-xs text-[#6e6e76]">{detalle}</span>}
      </span>
    </div>
  );
  const listaClass = 'absolute z-30 top-full left-0 right-0 mt-2 bg-white rounded-[22px] shadow-[0_12px_32px_-12px_rgba(28,28,30,0.35)] p-1.5 max-h-56 overflow-y-auto text-sm';
  const hasPrices = pVentaNum > 0 && pCompraNum > 0;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="anim-fondo fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/60 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto font-body"
    >
      <div data-ventana-nuno="" role="dialog" aria-modal="true" aria-label={isEditing ? 'Editar producto' : 'Nuevo producto'} className="anim-ventana w-full max-w-5xl bg-white rounded-[36px] overflow-hidden flex flex-col my-auto max-h-[94vh]">
        {/* Cabecera */}
        <div className="px-7 pt-6 pb-4 flex justify-between items-center gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-[28px] leading-tight text-[#1c1c1e]">
              {isEditing ? 'Editar producto' : 'Nuevo producto'}
            </h3>
            <p className="text-sm text-[#6e6e76] truncate">
              {isEditing ? productToEdit?.nombre : 'Llena los datos y mira cómo queda a la izquierda'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-full bg-[#f5f6fa] hover:bg-[#ecedf2] text-[#1c1c1e] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title="Cerrar ventana (Esc)"
            aria-label="Cerrar"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 text-sm">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 pb-5 grid grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)] gap-5">
            {/* IZQUIERDA: la tarjeta del producto (foto + cómo se verá) y su color */}
            <div className="flex flex-col gap-4 md:sticky md:top-0 self-start w-full">
              <input
                type="file"
                ref={fileInputRef}
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="rounded-[32px] p-3 flex flex-col gap-3 transition-colors" style={{ backgroundColor: currentTagColor }}>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`relative aspect-square rounded-[26px] overflow-hidden flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors group ${
                    isDragging ? 'bg-white ring-4 ring-[#489898]/40' : 'bg-white hover:bg-[#fbfbfd]'
                  }`}
                  title={imagenUrl ? 'Clic para cambiar foto' : 'Subir foto'}
                >
                  {imagenUrl ? (
                    <>
                      <img src={imagenUrl} alt="Foto del producto" className="w-full h-full object-contain p-3" />
                      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 h-8 rounded-full bg-[#1c1c1e] px-3.5 text-xs font-semibold text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-sm">photo_camera</span>
                        Cambiar foto
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="w-16 h-16 rounded-full bg-[#f5f6fa] flex items-center justify-center">
                        <span className="material-symbols-outlined text-[30px] text-[#1c1c1e]">photo_camera</span>
                      </span>
                      <span className="text-[15px] font-semibold text-[#1c1c1e]">Subir foto</span>
                      <span className="text-xs text-[#6e6e76] text-center px-6">Arrástrala aquí o haz clic</span>
                    </>
                  )}
                </div>
                <div className="px-2 pb-1 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="h-6 rounded-full px-2.5 text-[11px] font-semibold bg-white/80 text-[#1c1c1e] flex items-center">
                      {isAddingNewCat && newCatInput.trim() ? newCatInput.trim() : selectedCategory?.nombre || 'Tipo'}
                    </span>
                    <span className="h-6 rounded-full px-2.5 text-[11px] font-semibold bg-white/80 text-[#1c1c1e] capitalize flex items-center">
                      {unidadMedida}
                    </span>
                  </div>
                  <span className="font-semibold text-[15px] text-[#1c1c1e] leading-snug break-words">
                    {nombre.trim() || 'Nombre del producto'}
                  </span>
                  <span className="font-display font-bold text-2xl text-[#1c1c1e]">{formatCOP(pVentaNum)}</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setInputMode(inputMode === 'upload' ? 'url' : 'upload')}
                  className={`${linkBtnClass} bg-[#f5f6fa] hover:bg-[#ecedf2] text-[#1c1c1e]`}
                >
                  <span className="material-symbols-outlined text-sm">{inputMode === 'upload' ? 'link' : 'upload'}</span>
                  <span>{inputMode === 'upload' ? 'Usar un enlace' : 'Subir foto'}</span>
                </button>
                {imagenUrl && (
                  <button type="button" onClick={() => setImagenUrl('')} className={`${linkBtnClass} bg-[#f5f6fa] hover:bg-[#fadadd] text-[#1c1c1e]`}>
                    <span className="material-symbols-outlined text-sm">delete</span>
                    <span>Quitar foto</span>
                  </button>
                )}
              </div>
              {inputMode === 'url' && (
                <input
                  type="url"
                  value={imagenUrl}
                  onChange={(e) => setImagenUrl(e.target.value)}
                  placeholder="https://ejemplo.com/foto.jpg"
                  className={`${fieldClass} bg-[#f5f6fa]`}
                />
              )}
              {uploadError && <p className="rounded-2xl bg-[#fadadd] text-[#7a3b46] text-xs font-semibold px-3 py-2">{uploadError}</p>}

              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={labelClass}>Color de la tarjeta</span>
                  {colorEtiqueta && (
                    <button type="button" onClick={() => setColorEtiqueta('')} className={`${linkBtnClass} text-[#6e6e76] hover:bg-[#f5f6fa]`} title="Volver al color del tipo">
                      Usar el del tipo
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {PASTEL_PALETTE.map((swatch) => {
                    const isSelected = currentTagColor.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => setColorEtiqueta(swatch.hex)}
                        style={{ backgroundColor: swatch.hex }}
                        className={`aspect-square w-full rounded-full flex items-center justify-center text-[#1c1c1e] cursor-pointer transition-transform ${
                          isSelected ? 'ring-2 ring-offset-2 ring-[#1c1c1e]' : 'hover:scale-110'
                        }`}
                        title={swatch.name}
                        aria-label={`Color ${swatch.name}`}
                        aria-pressed={isSelected}
                      >
                        {isSelected && <span className="material-symbols-outlined text-base">check</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* DERECHA: los datos */}
            <div className="flex flex-col gap-4 min-w-0">
              {/* 1. Qué producto es */}
              <section className={seccion}>
                {sectionTitle('sell', '¿Qué producto es?')}

                <div className="flex flex-col gap-1.5">
                  <label className={labelClass} htmlFor="producto-nombre">Nombre *</label>
                  <input
                    id="producto-nombre"
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej: Feline Fuel Salmón y Batata 2.3kg"
                    className={fieldClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Tipo */}
                  <div ref={catDropdownRef} className="flex flex-col gap-1.5 relative">
                    <div className="flex items-center justify-between h-7">
                      <label className={labelClass}>Tipo *</label>
                      {!isAddingNewCat ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingNewCat(true);
                            setIsCatDropdownOpen(false);
                          }}
                          className={`${linkBtnClass} text-[#1c1c1e] hover:bg-white`}
                        >
                          <span className="material-symbols-outlined text-sm leading-none">add</span>
                          <span>Nuevo tipo</span>
                        </button>
                      ) : (
                        <button type="button" onClick={() => setIsAddingNewCat(false)} className={`${linkBtnClass} text-[#6e6e76] hover:bg-white`}>
                          <span className="material-symbols-outlined text-sm leading-none">arrow_back</span>
                          <span>Volver</span>
                        </button>
                      )}
                    </div>

                    {!isAddingNewCat ? (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setIsCatDropdownOpen(!isCatDropdownOpen);
                            setIsUnitDropdownOpen(false);
                          }}
                          className={`${fieldClass} flex items-center justify-between gap-2 cursor-pointer ${isCatDropdownOpen ? 'border-[#489898]' : ''}`}
                        >
                          {categoriaId ? (
                            <span className="flex items-center gap-2 truncate">
                              <span className="w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ backgroundColor: selectedCategory?.color_etiqueta || '#fadadd' }} />
                              <span className="truncate">{selectedCategory?.nombre || 'Seleccionado'}</span>
                            </span>
                          ) : (
                            <span className="text-[#a0a0a8] font-normal">Elige un tipo…</span>
                          )}
                          <span className={`material-symbols-outlined text-lg text-[#1c1c1e] transition-transform ${isCatDropdownOpen ? 'rotate-180' : ''}`}>expand_more</span>
                        </button>

                        {isCatDropdownOpen && (
                          <div className={listaClass}>
                            {categorias.map((c) => (
                              <div
                                key={c.id}
                                onClick={() => {
                                  setCategoriaId(c.id);
                                  setIsCatDropdownOpen(false);
                                }}
                                className={`px-3.5 py-2.5 rounded-2xl flex items-center gap-2 cursor-pointer transition-colors ${
                                  categoriaId === c.id ? 'bg-[#a6dcd4]/40 font-semibold' : 'hover:bg-[#f5f6fa]'
                                }`}
                              >
                                <span className="w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ backgroundColor: c.color_etiqueta }} />
                                <span className="truncate">{c.nombre}</span>
                                {categoriaId === c.id && <span className="material-symbols-outlined text-base ml-auto">check</span>}
                              </div>
                            ))}
                            <div
                              onClick={() => {
                                setIsAddingNewCat(true);
                                setIsCatDropdownOpen(false);
                              }}
                              className="mt-1 px-3.5 py-2.5 rounded-2xl flex items-center gap-2 cursor-pointer hover:bg-[#f5f6fa] font-semibold text-[#1c1c1e]"
                            >
                              <span className="material-symbols-outlined text-base">add</span>
                              <span>Crear otro tipo…</span>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newCatInput}
                          onChange={(e) => setNewCatInput(e.target.value)}
                          placeholder="Ej: Snacks, Dieta Barf…"
                          autoFocus
                          className={`${fieldClass} flex-1`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveCustomCat();
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={handleSaveCustomCat}
                          disabled={!newCatInput.trim()}
                          className="h-12 px-5 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] font-semibold text-[13px] text-white disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                        >
                          Guardar
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Unidad */}
                  <div ref={unitDropdownRef} className="flex flex-col gap-1.5 relative">
                    <div className="flex items-center justify-between h-7">
                      <label className={labelClass}>¿Cómo se vende? *</label>
                      {!isAddingNewUnit ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingNewUnit(true);
                            setIsUnitDropdownOpen(false);
                          }}
                          className={`${linkBtnClass} text-[#1c1c1e] hover:bg-white`}
                        >
                          <span className="material-symbols-outlined text-sm leading-none">add</span>
                          <span>Nueva unidad</span>
                        </button>
                      ) : (
                        <button type="button" onClick={() => setIsAddingNewUnit(false)} className={`${linkBtnClass} text-[#6e6e76] hover:bg-white`}>
                          <span className="material-symbols-outlined text-sm leading-none">arrow_back</span>
                          <span>Volver</span>
                        </button>
                      )}
                    </div>

                    {!isAddingNewUnit ? (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setIsUnitDropdownOpen(!isUnitDropdownOpen);
                            setIsCatDropdownOpen(false);
                          }}
                          className={`${fieldClass} flex items-center justify-between gap-2 cursor-pointer ${isUnitDropdownOpen ? 'border-[#489898]' : ''}`}
                        >
                          <span className="capitalize">{unidadMedida}</span>
                          <span className={`material-symbols-outlined text-lg text-[#1c1c1e] transition-transform ${isUnitDropdownOpen ? 'rotate-180' : ''}`}>expand_more</span>
                        </button>

                        {isUnitDropdownOpen && (
                          <div className={listaClass}>
                            {unidadesMedida.map((u) => (
                              <div
                                key={u}
                                onClick={() => {
                                  setUnidadMedida(u as UnidadMedida);
                                  setIsUnitDropdownOpen(false);
                                }}
                                className={`px-3.5 py-2.5 rounded-2xl flex items-center justify-between cursor-pointer capitalize transition-colors ${
                                  unidadMedida === u ? 'bg-[#a6dcd4]/40 font-semibold' : 'hover:bg-[#f5f6fa]'
                                }`}
                              >
                                <span>{u}</span>
                                {unidadMedida === u && <span className="material-symbols-outlined text-base">check</span>}
                              </div>
                            ))}
                            <div
                              onClick={() => {
                                setIsAddingNewUnit(true);
                                setIsUnitDropdownOpen(false);
                              }}
                              className="mt-1 px-3.5 py-2.5 rounded-2xl flex items-center gap-2 cursor-pointer hover:bg-[#f5f6fa] font-semibold text-[#1c1c1e]"
                            >
                              <span className="material-symbols-outlined text-base">add</span>
                              <span>Crear otra unidad…</span>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newUnitInput}
                          onChange={(e) => setNewUnitInput(e.target.value)}
                          placeholder="Ej: blíster, frasco, kg…"
                          autoFocus
                          className={`${fieldClass} flex-1`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveCustomUnit();
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={handleSaveCustomUnit}
                          disabled={!newUnitInput.trim()}
                          className="h-12 px-5 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] font-semibold text-[13px] text-white disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                        >
                          Guardar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* 2. Precios */}
              <section className={seccion}>
                {sectionTitle('payments', 'Precios', 'Lo que te costó y a cuánto lo vendes')}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass} htmlFor="producto-costo">Te costó {isAdmin ? '*' : ''}</label>
                    <div className="relative">
                      <span className="absolute left-5 top-1/2 -translate-y-1/2 font-semibold text-[#a0a0a8]">$</span>
                      <input
                        id="producto-costo"
                        type="text"
                        inputMode="numeric"
                        required={isAdmin}
                        value={conPuntos(soloDigitos(precioCompra))}
                        onChange={(e) => setPrecioCompra(soloDigitos(e.target.value))}
                        placeholder="0"
                        className={`${fieldClass} pl-9 text-right text-lg font-bold font-mono`}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass} htmlFor="producto-precio">Lo vendes a *</label>
                    <div className="relative">
                      <span className="absolute left-5 top-1/2 -translate-y-1/2 font-semibold text-[#a0a0a8]">$</span>
                      <input
                        id="producto-precio"
                        type="text"
                        inputMode="numeric"
                        required
                        value={conPuntos(soloDigitos(precioVenta))}
                        onChange={(e) => setPrecioVenta(soloDigitos(e.target.value))}
                        placeholder="0"
                        className={`${fieldClass} pl-9 text-right text-lg font-bold font-mono`}
                      />
                    </div>
                  </div>
                </div>

                {hasPrices && (
                  <div className={`rounded-full h-12 pl-5 pr-2 flex items-center justify-between gap-3 ${gananciaUnitaria >= 0 ? 'bg-[#a6dcd4]' : 'bg-[#fadadd]'}`}>
                    <span className="flex items-center gap-2 text-[13px] font-semibold text-[#1c1c1e]">
                      <span className="material-symbols-outlined text-lg">{gananciaUnitaria >= 0 ? 'trending_up' : 'trending_down'}</span>
                      {gananciaUnitaria >= 0 ? 'Ganas por cada una' : 'Pierdes por cada una'}
                    </span>
                    <span className="h-9 px-4 rounded-full bg-white flex items-center gap-1.5 font-mono font-bold text-[#1c1c1e]">
                      {formatCOP(Math.abs(gananciaUnitaria))}
                      <span className="text-xs font-semibold text-[#6e6e76]">{margenPorcentaje}%</span>
                    </span>
                  </div>
                )}
              </section>

              {/* 3. Unidades y código */}
              <section className={seccion}>
                {sectionTitle('inventory_2', 'Unidades y código')}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass} htmlFor="producto-stock">¿Cuántas tienes? *</label>
                    <div className="relative">
                      <input
                        id="producto-stock"
                        type="number"
                        min="0"
                        required
                        value={stockActual}
                        onChange={(e) => setStockActual(e.target.value)}
                        className={`${fieldClass} text-right font-mono`}
                      />
                      <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs text-[#a0a0a8] capitalize pointer-events-none">{unidadMedida}s</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass} htmlFor="producto-minimo">Avisarme cuando queden</label>
                    <div className="relative">
                      <input
                        id="producto-minimo"
                        type="number"
                        min="1"
                        value={stockMinimo}
                        onChange={(e) => setStockMinimo(e.target.value)}
                        className={`${fieldClass} text-right font-mono`}
                      />
                      <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs text-[#a0a0a8] capitalize pointer-events-none">{unidadMedida}s</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className={labelClass} htmlFor="barcode-scanner-input">Código de barras · escanéalo o escríbelo</label>
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-[#1c1c1e] text-xl pointer-events-none">barcode_scanner</span>
                    <input
                      id="barcode-scanner-input"
                      type="text"
                      value={codigoBarras}
                      onChange={(e) => setCodigoBarras(e.target.value)}
                      placeholder="Pasa el lector por el código…"
                      className={`${fieldClass} pl-12 pr-12 tracking-wide font-mono`}
                    />
                    {codigoBarras && (
                      <button
                        type="button"
                        onClick={() => setCodigoBarras('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full text-[#6e6e76] hover:bg-[#f5f6fa] flex items-center justify-center cursor-pointer"
                        title="Borrar código"
                      >
                        <span className="material-symbols-outlined text-base">close</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* 4. Más detalles (opcional) */}
              <details className="rounded-[28px] bg-[#f5f6fa] px-5 py-4 group">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-2 select-none">
                  {sectionTitle('notes', 'Más detalles', 'Proveedor y notas · opcional')}
                  <span className="w-9 h-9 rounded-full bg-white flex items-center justify-center">
                    <span className="material-symbols-outlined text-lg transition-transform group-open:rotate-180">expand_more</span>
                  </span>
                </summary>

                <div className="flex flex-col gap-4 pt-4">
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass} htmlFor="producto-proveedor">Proveedor</label>
                    <input
                      id="producto-proveedor"
                      type="text"
                      value={proveedor}
                      onChange={(e) => setProveedor(e.target.value)}
                      placeholder="Ej: Purina Colombia / Pet Nutrition"
                      className={fieldClass}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass} htmlFor="producto-notas">Notas</label>
                    <textarea
                      id="producto-notas"
                      rows={2}
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      placeholder="Ingredientes, receta o instrucciones…"
                      className="w-full rounded-[22px] bg-white border-[1.6px] border-transparent px-5 py-3 text-sm focus:outline-none focus:border-[#489898]"
                    />
                  </div>
                </div>
              </details>
            </div>
          </div>

          {/* Pie */}
          <div className="shrink-0 flex justify-end gap-2 px-5 sm:px-7 py-4 border-t border-[#ecedf2] bg-white">
            <button
              type="button"
              onClick={onClose}
              className="h-14 px-7 rounded-full bg-[#f5f6fa] hover:bg-[#ecedf2] text-[15px] font-semibold text-[#1c1c1e] cursor-pointer transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-14 px-8 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white text-[15px] font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-xl">check</span>
              <span>{isEditing ? 'Guardar cambios' : 'Guardar producto'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
