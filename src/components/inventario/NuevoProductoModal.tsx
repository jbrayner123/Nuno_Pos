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

// 12 Curated Pastel Swatches matching NUNO brand & Neobrutalism
const PASTEL_PALETTE = [
  { name: 'Rosa Nuno', hex: '#fbcfe8' },
  { name: 'Turquesa Menta', hex: '#86f2e4' },
  { name: 'Amarillo Canario', hex: '#f8db42' },
  { name: 'Lavanda Azul', hex: '#cddbf4' },
  { name: 'Durazno Suave', hex: '#fed7aa' },
  { name: 'Pistacho Menta', hex: '#d9f99d' },
  { name: 'Matcha Verde', hex: '#bbf7d0' },
  { name: 'Cielo Pastel', hex: '#bae6fd' },
  { name: 'Lila Claro', hex: '#e9d5ff' },
  { name: 'Frambuesa Pastel', hex: '#fecdd3' },
  { name: 'Coral Claro', hex: '#fca5a5' },
  { name: 'Crema Vainilla', hex: '#fef9c3' },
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
    const nueva = addCategoria(clean, colorEtiqueta || '#fbcfe8');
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
        const nueva = addCategoria(cleanCat, colorEtiqueta || '#fbcfe8');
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
  const currentTagColor = colorEtiqueta || selectedCategory?.color_etiqueta || '#fbcfe8';


  const fieldClass =
    'w-full h-11 rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] px-4 text-sm font-semibold text-[#0e1c2e] placeholder:text-gray-400 placeholder:font-normal focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#86f2e4] transition-colors';
  const labelClass = 'text-xs font-semibold text-gray-500';
  const linkBtnClass =
    'h-6 px-2 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors';
  const sectionTitle = (icon: string, title: string, tint: string) => (
    <div className="flex items-center gap-2.5">
      <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${tint}`}>
        <span className="material-symbols-outlined text-[18px]">{icon}</span>
      </span>
      <span className="font-display font-bold text-sm text-[#0e1c2e]">{title}</span>
    </div>
  );
  const hasPrices = pVentaNum > 0 && pCompraNum > 0;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/55 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto font-body cursor-pointer"
    >
      <div className="w-full max-w-4xl bg-white rounded-[28px] neo-shadow-xl overflow-hidden flex flex-col my-auto max-h-[94vh] cursor-default">
        {/* Header */}
        <div
          className={`px-6 pt-6 pb-4 flex justify-between items-start gap-3 shrink-0 ${
            isEditing ? 'bg-[#cddbf4]/45' : 'bg-[#86f2e4]/25'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                isEditing ? 'bg-[#cddbf4] text-[#0e1c2e]' : 'bg-[#86f2e4] text-[#00201d]'
              }`}
            >
              <span className="material-symbols-outlined text-2xl">
                {isEditing ? 'edit_square' : 'add_box'}
              </span>
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-lg text-[#0e1c2e]">
                {isEditing ? 'Editar producto' : 'Nuevo producto'}
              </h3>
              <p className="text-xs text-[#0e1c2e]/60 truncate">
                {isEditing ? productToEdit?.nombre : 'Llena los datos y listo'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white hover:bg-[#ffdad6] text-[#0e1c2e] flex items-center justify-center shadow-sm cursor-pointer shrink-0 transition-colors"
            title="Cerrar ventana (Esc)"
          >
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 text-sm">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 grid grid-cols-1 md:grid-cols-[250px_minmax(0,1fr)] gap-5">
            {/* LEFT: photo, look & color */}
            <div className="flex flex-col gap-4">
              {/* Photo */}
              <div className="flex flex-col gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`relative aspect-square rounded-3xl overflow-hidden flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors border-2 border-dashed group ${
                    isDragging
                      ? 'border-[#006a61] bg-[#86f2e4]/30'
                      : imagenUrl
                        ? 'border-transparent bg-[#f5f7fb]'
                        : 'border-[#cddbf4] bg-[#f5f7fb] hover:bg-[#f0f3ff]'
                  }`}
                  title={imagenUrl ? 'Clic para cambiar foto' : 'Subir foto'}
                >
                  {imagenUrl ? (
                    <>
                      <img src={imagenUrl} alt="Preview" className="w-full h-full object-cover" />
                      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#0e1c2e] shadow-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm">photo_camera</span>
                        Cambiar foto
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="w-14 h-14 rounded-full bg-white text-[#006a61] flex items-center justify-center shadow-sm">
                        <span className="material-symbols-outlined text-3xl">add_photo_alternate</span>
                      </span>
                      <span className="text-sm font-semibold text-[#0e1c2e]">Subir foto</span>
                      <span className="text-[11px] text-gray-500 text-center px-6">
                        Arrástrala aquí o haz clic
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setInputMode(inputMode === 'upload' ? 'url' : 'upload')}
                    className={`${linkBtnClass} text-[#006a61] hover:bg-[#86f2e4]/30`}
                  >
                    <span className="material-symbols-outlined text-sm">
                      {inputMode === 'upload' ? 'link' : 'upload_file'}
                    </span>
                    <span>{inputMode === 'upload' ? 'Usar un enlace' : 'Subir foto'}</span>
                  </button>
                  {imagenUrl && (
                    <button
                      type="button"
                      onClick={() => setImagenUrl('')}
                      className={`${linkBtnClass} text-[#ba1a1a] hover:bg-[#ffdad6]`}
                    >
                      <span className="material-symbols-outlined text-sm">delete</span>
                      <span>Quitar</span>
                    </button>
                  )}
                </div>
                {inputMode === 'url' && (
                  <input
                    type="url"
                    value={imagenUrl}
                    onChange={(e) => setImagenUrl(e.target.value)}
                    placeholder="https://ejemplo.com/foto.jpg"
                    className={fieldClass}
                  />
                )}
                {uploadError && (
                  <p className="rounded-2xl bg-[#ffdad6] text-[#ba1a1a] text-xs font-semibold px-3 py-2">
                    {uploadError}
                  </p>
                )}
              </div>

              {/* Tag color */}
              <div className="rounded-3xl bg-[#f5f7fb] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={labelClass}>Color de la etiqueta</span>
                  {colorEtiqueta && (
                    <button
                      type="button"
                      onClick={() => setColorEtiqueta('')}
                      className={`${linkBtnClass} text-[#ba1a1a] hover:bg-[#ffdad6]`}
                      title="Volver al color del tipo"
                    >
                      Restablecer
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {PASTEL_PALETTE.map((swatch) => {
                    const isSelected = (colorEtiqueta || currentTagColor).toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => setColorEtiqueta(swatch.hex)}
                        style={{ backgroundColor: swatch.hex }}
                        className={`aspect-square rounded-full flex items-center justify-center text-[#0e1c2e] cursor-pointer transition-all ${
                          isSelected
                            ? 'ring-2 ring-offset-2 ring-offset-[#f5f7fb] ring-[#006a61] scale-105'
                            : 'hover:scale-110'
                        }`}
                        title={swatch.name}
                      >
                        {isSelected && <span className="material-symbols-outlined text-sm">check</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live preview */}
              <div className="rounded-3xl border border-[#e6e9f0] p-4 flex flex-col gap-2">
                <span className={labelClass}>Así se verá</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    style={{ backgroundColor: currentTagColor }}
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-[#0e1c2e] transition-colors"
                  >
                    {selectedCategory?.nombre || 'Alimento'}
                  </span>
                  <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#f0f3ff] text-[#0e1c2e] capitalize">
                    {unidadMedida}
                  </span>
                </div>
                <span className="font-semibold text-[#0e1c2e] leading-snug break-words">
                  {nombre.trim() || 'Nombre del producto'}
                </span>
                <span className="font-display font-bold text-lg text-[#006a61]">
                  {formatCOP(pVentaNum)}
                </span>
              </div>
            </div>

            {/* RIGHT: data */}
            <div className="flex flex-col gap-4 min-w-0">
              {/* 1. Basic info */}
              <section className="rounded-3xl border border-[#e6e9f0] p-5 flex flex-col gap-4">
                {sectionTitle('info', '¿Qué producto es?', 'bg-[#86f2e4]/40 text-[#006a61]')}

                <div className="flex flex-col gap-1.5">
                  <label className={labelClass}>Nombre *</label>
                  <input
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
                    <div className="flex items-center justify-between h-6">
                      <label className={labelClass}>Tipo *</label>
                      {!isAddingNewCat ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingNewCat(true);
                            setIsCatDropdownOpen(false);
                          }}
                          className={`${linkBtnClass} text-[#006a61] hover:bg-[#86f2e4]/30`}
                        >
                          <span className="material-symbols-outlined text-sm leading-none">add</span>
                          <span>Nuevo tipo</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsAddingNewCat(false)}
                          className={`${linkBtnClass} text-gray-500 hover:bg-[#f5f7fb]`}
                        >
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
                          className={`${fieldClass} flex items-center justify-between gap-2 cursor-pointer ${
                            isCatDropdownOpen ? 'bg-white ring-2 ring-[#86f2e4]' : 'hover:bg-white'
                          }`}
                        >
                          {categoriaId ? (
                            <span className="flex items-center gap-2 truncate">
                              <span
                                className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: selectedCategory?.color_etiqueta || '#fbcfe8' }}
                              />
                              <span className="truncate">{selectedCategory?.nombre || 'Seleccionado'}</span>
                            </span>
                          ) : (
                            <span className="text-gray-400 font-normal">Elige un tipo...</span>
                          )}
                          <span
                            className={`material-symbols-outlined text-base text-gray-500 transition-transform ${
                              isCatDropdownOpen ? 'rotate-180' : ''
                            }`}
                          >
                            expand_more
                          </span>
                        </button>

                        {isCatDropdownOpen && (
                          <div className="absolute z-30 top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-[#e6e9f0] neo-shadow-md p-1.5 max-h-56 overflow-y-auto text-sm">
                            {categorias.map((c) => (
                              <div
                                key={c.id}
                                onClick={() => {
                                  setCategoriaId(c.id);
                                  setIsCatDropdownOpen(false);
                                }}
                                className={`px-3 py-2 rounded-xl flex items-center gap-2 cursor-pointer transition-colors ${
                                  categoriaId === c.id ? 'bg-[#86f2e4]/30 font-semibold' : 'hover:bg-[#f5f7fb]'
                                }`}
                              >
                                <span
                                  className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                                  style={{ backgroundColor: c.color_etiqueta }}
                                />
                                <span className="truncate">{c.nombre}</span>
                                {categoriaId === c.id && (
                                  <span className="material-symbols-outlined text-sm text-[#006a61] ml-auto">check</span>
                                )}
                              </div>
                            ))}
                            <div
                              onClick={() => {
                                setIsAddingNewCat(true);
                                setIsCatDropdownOpen(false);
                              }}
                              className="mt-1 px-3 py-2 rounded-xl flex items-center gap-2 cursor-pointer hover:bg-[#86f2e4]/30 font-semibold text-[#006a61]"
                            >
                              <span className="material-symbols-outlined text-sm">add</span>
                              <span>Crear otro tipo...</span>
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
                          placeholder="Ej: Snacks, Dieta Barf..."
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
                          className="h-11 px-4 rounded-full bg-[#fbcfe8] hover:bg-[#f9a8d4] font-semibold text-xs text-[#2c1325] disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                        >
                          Guardar
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Unidad */}
                  <div ref={unitDropdownRef} className="flex flex-col gap-1.5 relative">
                    <div className="flex items-center justify-between h-6">
                      <label className={labelClass}>¿Cómo se vende? *</label>
                      {!isAddingNewUnit ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingNewUnit(true);
                            setIsUnitDropdownOpen(false);
                          }}
                          className={`${linkBtnClass} text-[#006a61] hover:bg-[#86f2e4]/30`}
                        >
                          <span className="material-symbols-outlined text-sm leading-none">add</span>
                          <span>Nueva unidad</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsAddingNewUnit(false)}
                          className={`${linkBtnClass} text-gray-500 hover:bg-[#f5f7fb]`}
                        >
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
                          className={`${fieldClass} flex items-center justify-between gap-2 cursor-pointer ${
                            isUnitDropdownOpen ? 'bg-white ring-2 ring-[#86f2e4]' : 'hover:bg-white'
                          }`}
                        >
                          <span className="capitalize">{unidadMedida}</span>
                          <span
                            className={`material-symbols-outlined text-base text-gray-500 transition-transform ${
                              isUnitDropdownOpen ? 'rotate-180' : ''
                            }`}
                          >
                            expand_more
                          </span>
                        </button>

                        {isUnitDropdownOpen && (
                          <div className="absolute z-30 top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-[#e6e9f0] neo-shadow-md p-1.5 max-h-56 overflow-y-auto text-sm">
                            {unidadesMedida.map((u) => (
                              <div
                                key={u}
                                onClick={() => {
                                  setUnidadMedida(u as UnidadMedida);
                                  setIsUnitDropdownOpen(false);
                                }}
                                className={`px-3 py-2 rounded-xl flex items-center justify-between cursor-pointer capitalize transition-colors ${
                                  unidadMedida === u ? 'bg-[#86f2e4]/30 font-semibold' : 'hover:bg-[#f5f7fb]'
                                }`}
                              >
                                <span>{u}</span>
                                {unidadMedida === u && (
                                  <span className="material-symbols-outlined text-sm text-[#006a61]">check</span>
                                )}
                              </div>
                            ))}
                            <div
                              onClick={() => {
                                setIsAddingNewUnit(true);
                                setIsUnitDropdownOpen(false);
                              }}
                              className="mt-1 px-3 py-2 rounded-xl flex items-center gap-2 cursor-pointer hover:bg-[#86f2e4]/30 font-semibold text-[#006a61]"
                            >
                              <span className="material-symbols-outlined text-sm">add</span>
                              <span>Crear otra unidad...</span>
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
                          placeholder="Ej: blíster, frasco, kg..."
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
                          className="h-11 px-4 rounded-full bg-[#86f2e4] hover:bg-[#6bd8cb] font-semibold text-xs text-[#00201d] disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                        >
                          Guardar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* 2. Prices */}
              <section className="rounded-3xl bg-[#f0f3ff]/70 p-5 flex flex-col gap-4">
                {sectionTitle('payments', 'Precios', 'bg-white text-[#006a61]')}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className={`${labelClass} flex items-center gap-1.5`}>
                      <span className="material-symbols-outlined text-sm text-[#765469]">shopping_cart</span>
                      Te costó *
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-gray-400">$</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        required={isAdmin}
                        value={conPuntos(soloDigitos(precioCompra))}
                        onChange={(e) => setPrecioCompra(soloDigitos(e.target.value))}
                        placeholder="0"
                        className={`${fieldClass} bg-white pl-8 text-right text-base font-bold`}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className={`${labelClass} flex items-center gap-1.5`}>
                      <span className="material-symbols-outlined text-sm text-[#006a61]">point_of_sale</span>
                      Lo vendes a *
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-gray-400">$</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={conPuntos(soloDigitos(precioVenta))}
                        onChange={(e) => setPrecioVenta(soloDigitos(e.target.value))}
                        placeholder="0"
                        className={`${fieldClass} bg-white pl-8 text-right text-base font-bold`}
                      />
                    </div>
                  </div>
                </div>

                {hasPrices && (
                  <div
                    className={`rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap ${
                      gananciaUnitaria >= 0 ? 'bg-[#dcfce7] text-[#166534]' : 'bg-[#ffdad6] text-[#ba1a1a]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <span className="material-symbols-outlined text-base">
                        {gananciaUnitaria >= 0 ? 'trending_up' : 'trending_down'}
                      </span>
                      {gananciaUnitaria >= 0 ? 'Ganas por cada una' : 'Pierdes por cada una'}
                    </span>
                    <span className="font-display font-bold">
                      {formatCOP(Math.abs(gananciaUnitaria))}{' '}
                      <span className="text-xs font-semibold opacity-75">({margenPorcentaje}%)</span>
                    </span>
                  </div>
                )}
              </section>

              {/* 3. Units */}
              <section className="rounded-3xl border border-[#e6e9f0] p-5 flex flex-col gap-4">
                {sectionTitle('inventory_2', 'Unidades', 'bg-[#f8db42]/40 text-[#6b5a00]')}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass}>¿Cuántas tienes? *</label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        required
                        value={stockActual}
                        onChange={(e) => setStockActual(e.target.value)}
                        className={`${fieldClass} text-right`}
                      />
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs text-gray-400 capitalize pointer-events-none">
                        {unidadMedida}s
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass}>Avisarme cuando queden</label>
                    <div className="relative">
                      <input
                        type="number"
                        min="1"
                        value={stockMinimo}
                        onChange={(e) => setStockMinimo(e.target.value)}
                        className={`${fieldClass} text-right`}
                      />
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs text-gray-400 capitalize pointer-events-none">
                        {unidadMedida}s
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* 4. Barcode */}
              <section className="rounded-3xl border border-[#e6e9f0] p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {sectionTitle('barcode_scanner', 'Código de barras', 'bg-[#fbcfe8]/60 text-[#765469]')}
                  <span className="text-[11px] text-gray-400">Escáner o a mano</span>
                </div>
                <div className="relative">
                  <input
                    id="barcode-scanner-input"
                    type="text"
                    value={codigoBarras}
                    onChange={(e) => setCodigoBarras(e.target.value)}
                    placeholder="Escanéalo o escríbelo..."
                    className={`${fieldClass} pr-11 tracking-wide`}
                  />
                  {codigoBarras ? (
                    <button
                      type="button"
                      onClick={() => setCodigoBarras('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-gray-400 hover:text-[#ba1a1a] hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer"
                      title="Borrar código"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  ) : (
                    <span className="material-symbols-outlined absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-lg pointer-events-none">
                      barcode_scanner
                    </span>
                  )}
                </div>
              </section>

              {/* 5. Optional details */}
              <details className="rounded-3xl border border-[#e6e9f0] px-5 py-4 group">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-2 select-none">
                  {sectionTitle('tune', 'Más detalles', 'bg-[#f5f7fb] text-gray-500')}
                  <span className="flex items-center gap-1 text-[11px] text-gray-400">
                    Proveedor y notas · opcional
                    <span className="material-symbols-outlined text-base transition-transform group-open:rotate-180">
                      expand_more
                    </span>
                  </span>
                </summary>

                <div className="flex flex-col gap-4 pt-4">
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass}>Proveedor</label>
                    <input
                      type="text"
                      value={proveedor}
                      onChange={(e) => setProveedor(e.target.value)}
                      placeholder="Ej: Purina Colombia / Pet Nutrition"
                      className={fieldClass}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass}>Notas</label>
                    <textarea
                      rows={2}
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      placeholder="Ingredientes, receta o instrucciones..."
                      className="w-full rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] p-3 text-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#86f2e4]"
                    />
                  </div>
                </div>
              </details>
            </div>
          </div>

          {/* Footer */}
          <div className="shrink-0 flex justify-end gap-2 px-5 sm:px-6 py-4 border-t border-[#e6e9f0] bg-white">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-full bg-[#f5f7fb] hover:bg-[#eef0f5] font-semibold cursor-pointer transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-6 py-3 rounded-full bg-[#006a61] hover:bg-[#005049] text-white font-semibold shadow-md flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-base">{isEditing ? 'save' : 'add_circle'}</span>
              <span>{isEditing ? 'Guardar cambios' : 'Guardar producto'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
