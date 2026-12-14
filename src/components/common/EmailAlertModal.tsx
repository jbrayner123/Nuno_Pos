import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { formatCOP, formatDateConHora, plural } from '../../utils/formatters';
import { MascotBadge } from './MascotBadge';
import { CatIcon } from './PetIcons';
import { Producto } from '../../types';

export const EmailAlertModal: React.FC = () => {
  const {
    activeAlertModal,
    setActiveAlertModal,
    productos,
    categorias,
    setActiveTab,
    ventas,
    clientes,
    mascotas,
    empleados,
  } = useApp();
  const [activeTemplate, setActiveTemplate] = useState<'stock_bajo' | 'agotado' | 'resumen_venta'>(
    activeAlertModal || 'stock_bajo'
  );

  // Track expanded product tab for detailed info
  const [expandedProdId, setExpandedProdId] = useState<string | null>(null);
  const [expandedVentaId, setExpandedVentaId] = useState<string | null>(null);

  // Sync if opened with a specific modal type
  useEffect(() => {
    if (activeAlertModal) {
      setActiveTemplate(activeAlertModal);
      setExpandedProdId(null);
    }
  }, [activeAlertModal]);

  // Close on Escape key
  useEffect(() => {
    if (!activeAlertModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveAlertModal(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [activeAlertModal, setActiveAlertModal]);

  if (!activeAlertModal) return null;

  // Filter actual products for each alert type
  const lowStockProds = productos.filter(
    (p) => p.activo && p.stock_actual <= p.stock_minimo && p.stock_actual > 0
  );
  const outOfStockProds = productos.filter((p) => p.activo && p.stock_actual === 0);

  // Default product for email preview if none currently in alert
  const sampleLowStockProd = lowStockProds[0] || productos[0];
  const sampleOutOfStockProd = outOfStockProds[0] || productos.find((p) => p.stock_actual === 0) || productos[1];

  // Sales of the day sorted newest first
  const sortedVentas = [...ventas].sort(
    (a, b) => new Date(b.fecha_hora).getTime() - new Date(a.fecha_hora).getTime()
  );

  const totalFacturadoHoy = sortedVentas.reduce((acc, v) => acc + (v.total || 0), 0);
  const totalItemsVendidos = sortedVentas.reduce(
    (acc, v) => acc + (v.items?.reduce((iAcc, item) => iAcc + item.cantidad, 0) || 0),
    0
  );

  const getClientData = (clienteId?: string) => {
    if (!clienteId) return { nombre: 'Cliente Mostrador', mascota: null, especie: null };
    const cli = clientes.find((c) => c.id === clienteId);
    const masc = mascotas.find((m) => m.cliente_id === clienteId);
    return {
      nombre: cli ? cli.nombre_completo : 'Cliente Registrado',
      mascota: masc ? masc.nombre : null,
      especie: masc?.especie || null,
    };
  };

  const getEmpleadoName = (empId: string) => {
    const emp = empleados.find((e) => e.id === empId);
    return emp ? emp.nombre_completo : 'Cajero';
  };

  const getCategory = (catId: string) => {
    return (
      categorias.find((c) => c.id === catId) || {
        nombre: 'General',
        color_etiqueta: '#fbcfe8',
      }
    );
  };

  const handleNavigateToInventario = () => {
    setActiveAlertModal(null);
    setActiveTab('inventario');
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
        {/* Animated Backdrop (click outside to close) */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setActiveAlertModal(null)}
          className="fixed inset-0 bg-[#0e1c2e]/65 backdrop-blur-sm cursor-pointer"
        />

        {/* Modal Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 25 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 20 }}
          transition={{ type: 'spring', stiffness: 350, damping: 26 }}
          className="relative z-10 w-full max-w-4xl bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl overflow-hidden flex flex-col my-auto max-h-[92vh] cursor-default font-body"
        >
          {/* Modal Header & Tabs (NO ALE-0x labels) */}
          <div className="bg-[#f0f3ff] border-b-[3px] border-[#0e1c2e] p-3 sm:px-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#006a61] text-xl">notifications_active</span>
              <span className="font-display font-black text-sm uppercase text-[#0e1c2e]">
                Avisos de stock
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Tabs with clean names (ALE-0x removed) */}
              <div className="flex bg-white border-2 border-[#0e1c2e] neo-shadow-sm p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTemplate('stock_bajo');
                    setExpandedProdId(null);
                  }}
                  className={`px-3 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTemplate === 'stock_bajo'
                      ? 'bg-[#f8db42] text-[#0e1c2e]'
                      : 'text-[#0e1c2e]/70 hover:bg-[#f0f3ff]'
                  }`}
                >
                  <span className="material-symbols-outlined text-xs">warning</span>
                  <span>Stock Bajo</span>
                  <span className="bg-[#0e1c2e] text-white text-[10px] px-1 rounded-xs">
                    {lowStockProds.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTemplate('agotado');
                    setExpandedProdId(null);
                  }}
                  className={`px-3 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTemplate === 'agotado'
                      ? 'bg-[#EF4444] text-white'
                      : 'text-[#0e1c2e]/70 hover:bg-[#f0f3ff]'
                  }`}
                >
                  <span className="material-symbols-outlined text-xs">error</span>
                  <span>Agotado</span>
                  <span className="bg-white text-[#EF4444] font-black text-[10px] px-1 rounded-xs">
                    {outOfStockProds.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTemplate('resumen_venta');
                    setExpandedProdId(null);
                  }}
                  className={`px-3 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTemplate === 'resumen_venta'
                      ? 'bg-[#86f2e4] text-[#00201d]'
                      : 'text-[#0e1c2e]/70 hover:bg-[#f0f3ff]'
                  }`}
                >
                  <span className="material-symbols-outlined text-xs">receipt_long</span>
                  <span>Ventas del Día</span>
                  <span className="bg-[#0e1c2e] text-white text-[10px] px-1 rounded-xs">
                    {sortedVentas.length}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActiveAlertModal(null)}
                className="w-8 h-8 flex items-center justify-center bg-white hover:bg-[#ffdad6] text-[#ba1a1a] border-2 border-[#0e1c2e] neo-shadow-sm transition-colors cursor-pointer"
                title="Cerrar modal"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
          </div>

          {/* Modal Content */}
          <div className="p-4 sm:p-6 overflow-y-auto bg-[#FBFBF9] flex flex-col gap-6">
            {/* VIEW 1: STOCK BAJO */}
            {activeTemplate === 'stock_bajo' && (
              <div className="flex flex-col gap-5">
                {/* Intro summary banner */}
                <div className="bg-[#fef9c3] border-2 border-[#0e1c2e] p-4 neo-shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#f8db42] border-2 border-[#0e1c2e] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[#0e1c2e] text-xl">warning</span>
                    </div>
                    <div>
                      <h4 className="font-display font-black text-sm uppercase text-[#0e1c2e]">
                        Se están acabando ({lowStockProds.length})
                      </h4>
                      <p className="text-xs text-[#0e1c2e]/80">
                        Estos productos ya llegaron al mínimo. Toca uno para ver más.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleNavigateToInventario}
                    className="px-3.5 py-1.5 bg-white hover:bg-[#86f2e4] text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-bold text-xs uppercase cursor-pointer whitespace-nowrap"
                  >
                    Ir a reponer
                  </button>
                </div>

                {/* List of Products as Expandable Accordion Tabs */}
                <div className="flex flex-col gap-2.5">
                  <span className="text-xs font-mono font-bold text-[#0e1c2e] uppercase">
                    Productos:
                  </span>
                  {lowStockProds.length === 0 ? (
                    <div className="p-6 bg-white border-2 border-[#0e1c2e] text-center font-mono text-xs text-gray-500">
                      No hay productos con stock bajo en este momento. ¡El inventario está en orden!
                    </div>
                  ) : (
                    lowStockProds.map((prod) => renderProductAccordion(prod, 'stock_bajo'))
                  )}
                </div>

                {/* Simulated Email Preview for Stock Bajo */}
                <div className="mt-2 pt-4 border-t-2 border-dashed border-[#0e1c2e]/30">
                  <span className="font-mono text-xs font-bold text-gray-500 block mb-2">
                    Así se ve el correo de aviso:
                  </span>
                  <div className="bg-white border-[3px] border-[#0e1c2e] neo-shadow flex flex-col max-w-2xl mx-auto overflow-hidden">
                    <div className="bg-[#e7eeff] border-b-2 border-[#0e1c2e] px-4 py-2 flex justify-between items-center text-xs font-mono">
                      <span>De: <strong>alertas@nunopetshop.com</strong></span>
                      <span className="bg-white border border-[#0e1c2e] px-2 py-0.5 font-bold text-[#b45309]">
                        Alerta de Stock Bajo
                      </span>
                    </div>

                    <div className="bg-[#fbcfe8] border-b-[3px] border-[#0e1c2e] p-3.5 flex justify-between items-center">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 bg-[#0e1c2e] text-white flex items-center justify-center font-display font-black text-base border-2 border-[#0e1c2e]">
                          N
                        </div>
                        <h3 className="font-display font-black text-base text-[#0e1c2e]">NUNO Pet Shop</h3>
                      </div>
                      <span className="bg-white border-2 border-[#0e1c2e] px-2.5 py-0.5 font-mono text-[11px] font-bold">
                        Stock Bajo
                      </span>
                    </div>

                    <div className="p-4 flex flex-col gap-4">
                      {/* Product display with image preview */}
                      <div className="p-3 bg-[#FBFBF9] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center gap-4">
                        <div className="w-16 h-16 border-2 border-[#0e1c2e] bg-white overflow-hidden shrink-0 flex items-center justify-center">
                          {sampleLowStockProd?.imagen_url ? (
                            <img
                              src={sampleLowStockProd.imagen_url}
                              alt={sampleLowStockProd.nombre}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <MascotBadge type="dog" size="sm" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-display font-bold text-xs text-[#0e1c2e] truncate">
                            {sampleLowStockProd?.nombre}
                          </h4>
                          <span
                            style={{ backgroundColor: getCategory(sampleLowStockProd?.categoria_id || '').color_etiqueta }}
                            className="border border-[#0e1c2e] px-1.5 py-0.2 text-[9px] font-mono font-bold uppercase inline-block mt-1"
                          >
                            {getCategory(sampleLowStockProd?.categoria_id || '').nombre}
                          </span>
                          <div className="flex items-center gap-2 mt-1 text-xs font-mono">
                            <span className="text-gray-600">Stock restante:</span>
                            <strong className="text-[#b45309] font-black">
                              {sampleLowStockProd?.stock_actual} / {sampleLowStockProd?.stock_minimo} {sampleLowStockProd?.unidad_medida}s
                            </strong>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleNavigateToInventario}
                        className="w-full py-2.5 bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] border-2 border-[#0e1c2e] neo-shadow font-headline font-black text-xs uppercase cursor-pointer"
                      >
                        Ir a reponer
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* VIEW 2: PRODUCTOS AGOTADOS (STOCK CERO) */}
            {activeTemplate === 'agotado' && (
              <div className="flex flex-col gap-5">
                {/* Intro summary banner */}
                <div className="bg-[#fee2e2] border-2 border-[#ba1a1a] p-4 neo-shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-[#991b1b]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#EF4444] text-white border-2 border-[#0e1c2e] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-xl">error</span>
                    </div>
                    <div>
                      <h4 className="font-display font-black text-sm uppercase">
                        Se acabaron ({outOfStockProds.length})
                      </h4>
                      <p className="text-xs text-[#7f1d1d]">
                        Ya no queda ninguna unidad. Toca uno para ver más.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleNavigateToInventario}
                    className="px-3.5 py-1.5 bg-[#ba1a1a] text-white border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-bold text-xs uppercase cursor-pointer whitespace-nowrap hover:bg-[#991b1b]"
                  >
                    Pedir al proveedor
                  </button>
                </div>

                {/* List of Out of Stock Products as Expandable Accordion Tabs */}
                <div className="flex flex-col gap-2.5">
                  <span className="text-xs font-mono font-bold text-[#0e1c2e] uppercase">
                    Productos:
                  </span>
                  {outOfStockProds.length === 0 ? (
                    <div className="p-6 bg-white border-2 border-[#0e1c2e] text-center font-mono text-xs text-gray-500">
                      ¡Excelente! No hay ningún producto con stock en cero en este momento.
                    </div>
                  ) : (
                    outOfStockProds.map((prod) => renderProductAccordion(prod, 'agotado'))
                  )}
                </div>

                {/* Simulated Email Preview for Agotado */}
                <div className="mt-2 pt-4 border-t-2 border-dashed border-[#0e1c2e]/30">
                  <span className="font-mono text-xs font-bold text-gray-500 block mb-2">
                    Plantilla de notificación de agotamiento urgente:
                  </span>
                  <div className="max-w-2xl mx-auto bg-[#EF4444] border-[3px] border-[#0e1c2e] neo-shadow-lg p-5 text-white flex flex-col">
                    <div className="flex items-center justify-between border-b-2 border-white/40 pb-2.5 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-2xl">warning</span>
                        <h4 className="font-display font-black text-lg uppercase tracking-tight">
                          Stock Cero (Agotado)
                        </h4>
                      </div>
                      <span className="bg-[#0e1c2e] text-white px-2 py-0.5 font-mono text-[11px] font-bold border border-white">
                        URGENTE
                      </span>
                    </div>

                    {/* Image & Product presentation */}
                    <div className="bg-white text-[#0e1c2e] border-2 border-[#0e1c2e] p-3 neo-shadow-sm flex items-center gap-4 mb-3">
                      <div className="w-16 h-16 border-2 border-[#0e1c2e] bg-[#f0f3ff] overflow-hidden shrink-0 flex items-center justify-center">
                        {sampleOutOfStockProd?.imagen_url ? (
                          <img
                            src={sampleOutOfStockProd.imagen_url}
                            alt={sampleOutOfStockProd.nombre}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <MascotBadge type="cat" size="sm" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-headline font-bold text-xs truncate">
                          {sampleOutOfStockProd?.nombre}
                        </p>
                        <span
                          style={{ backgroundColor: getCategory(sampleOutOfStockProd?.categoria_id || '').color_etiqueta }}
                          className="border border-[#0e1c2e] px-1.5 py-0.2 text-[9px] font-mono font-bold uppercase inline-block mt-0.5"
                        >
                          {getCategory(sampleOutOfStockProd?.categoria_id || '').nombre}
                        </span>
                        <p className="font-mono text-xs text-[#ba1a1a] font-black mt-1">
                          0 UNIDADES DISPONIBLES
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleNavigateToInventario}
                      className="w-full py-2.5 bg-white text-[#0e1c2e] hover:bg-[#f0f3ff] border-2 border-[#0e1c2e] font-headline font-black text-xs uppercase cursor-pointer"
                    >
                      Pedir al proveedor
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* VIEW 3: VENTAS DEL DÍA & MÚLTIPLES CLIENTES */}
            {activeTemplate === 'resumen_venta' && (
              <div className="flex flex-col gap-6">
                {/* Intro summary banner */}
                <div className="bg-[#86f2e4]/30 border-2 border-[#0e1c2e] p-4 neo-shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#86f2e4] border-2 border-[#0e1c2e] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[#004f47] text-xl">receipt_long</span>
                    </div>
                    <div>
                      <h4 className="font-display font-black text-sm uppercase text-[#0e1c2e]">
                        Ventas de hoy ({sortedVentas.length} transacciones)
                      </h4>
                      <p className="text-xs text-[#0e1c2e]/80">
                        Qué se vendió, a quién y cómo pagaron.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveAlertModal(null);
                      setActiveTab('caja');
                    }}
                    className="px-3.5 py-1.5 bg-white hover:bg-[#86f2e4] text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-bold text-xs uppercase cursor-pointer whitespace-nowrap"
                  >
                    Ir a Caja
                  </button>
                </div>

                {/* KPI Metrics Summary Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-1">
                    <span className="text-[10px] font-mono text-gray-500 uppercase flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-emerald-600">payments</span>
                      <span>Total vendido</span>
                    </span>
                    <strong className="text-sm sm:text-base font-display font-black text-[#006a61]">
                      {formatCOP(totalFacturadoHoy)}
                    </strong>
                  </div>

                  <div className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-1">
                    <span className="text-[10px] font-mono text-gray-500 uppercase flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-blue-600">group</span>
                      <span>Clientes</span>
                    </span>
                    <strong className="text-sm sm:text-base font-display font-black text-[#0e1c2e]">
                      {plural(sortedVentas.length, 'cliente')}
                    </strong>
                  </div>

                  <div className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-1">
                    <span className="text-[10px] font-mono text-gray-500 uppercase flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-purple-600">shopping_bag</span>
                      <span>Productos vendidos</span>
                    </span>
                    <strong className="text-sm sm:text-base font-display font-black text-[#0e1c2e]">
                      {totalItemsVendidos} un.
                    </strong>
                  </div>

                  <div className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-1">
                    <span className="text-[10px] font-mono text-gray-500 uppercase flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-amber-600">warning</span>
                      <span>Por reponer</span>
                    </span>
                    <strong className="text-sm sm:text-base font-display font-black text-amber-700">
                      {plural(lowStockProds.length + outOfStockProds.length, 'producto')}
                    </strong>
                  </div>
                </div>

                {/* Multiple Clients Sales Cards List */}
                <div className="flex flex-col gap-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-mono font-bold text-[#0e1c2e] uppercase">
                      Clientes & Ventas Registradas Hoy:
                    </span>
                    <span className="text-[11px] font-mono text-gray-500">
                      Toca cualquier venta para ver u ocultar el desglose de productos
                    </span>
                  </div>

                  {sortedVentas.length === 0 ? (
                    <div className="p-6 bg-white border-2 border-[#0e1c2e] text-center font-mono text-xs text-gray-500">
                      No se han registrado ventas en la jornada de hoy.
                    </div>
                  ) : (
                    sortedVentas.map((venta) => {
                      const clientInfo = getClientData(venta.cliente_id);
                      const isExpanded = expandedVentaId === venta.id || expandedVentaId === null; // expanded by default or toggled
                      const mainPayment = venta.pagos?.[0]?.metodo || 'efectivo';

                      return (
                        <div
                          key={venta.id}
                          className="bg-white border-2 border-[#0e1c2e] neo-shadow-sm overflow-hidden transition-all"
                        >
                          {/* Sale Card Header (Click to toggle) */}
                          <div
                            onClick={() => setExpandedVentaId(expandedVentaId === venta.id ? 'none' : venta.id)}
                            className="p-3.5 bg-[#f8f9fa] hover:bg-[#f0f3ff] flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none border-b-2 border-[#0e1c2e]"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono text-xs font-bold bg-[#0e1c2e] text-white px-2 py-0.5">
                                #{venta.numero}
                              </span>

                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <strong className="font-display font-black text-xs sm:text-sm text-[#0e1c2e]">
                                    {clientInfo.nombre}
                                  </strong>
                                  {clientInfo.mascota && (
                                    <span className="bg-[#fbcfe8] text-[#765469] border border-[#0e1c2e] px-1.5 py-0.2 text-[10px] font-mono font-bold flex items-center gap-1">
                                      {clientInfo.especie === 'gato' ? (
                                        <CatIcon className="w-3 h-3 text-[#765469]" />
                                      ) : (
                                        <span className="material-symbols-outlined text-[11px]">
                                          pets
                                        </span>
                                      )}
                                      <span>Mascota: {clientInfo.mascota}</span>
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 text-[11px] font-mono text-gray-500 mt-0.5">
                                  <span>{formatDateConHora(venta.fecha_hora)}</span>
                                  <span>·</span>
                                  <span>Atendió: {getEmpleadoName(venta.empleado_id)}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              {/* Payment badge */}
                              <span
                                className={`font-mono text-[11px] font-bold px-2 py-0.5 border border-[#0e1c2e] uppercase ${
                                  mainPayment === 'efectivo'
                                    ? 'bg-[#dcfce7] text-[#166534]'
                                    : mainPayment === 'transferencia'
                                    ? 'bg-[#dbeafe] text-[#1e40af]'
                                    : 'bg-[#fef3c7] text-[#92400e]'
                                }`}
                              >
                                {mainPayment === 'transferencia'
                                  ? 'Transferencia'
                                  : mainPayment === 'datafono'
                                  ? 'Datáfono'
                                  : mainPayment === 'fiado'
                                  ? 'Fiado'
                                  : 'Efectivo'}
                              </span>

                              {/* Domicilio indicator */}
                              {Boolean(venta.domicilio) && (
                                <span className="bg-[#e0e7ff] text-[#3730a3] border border-[#0e1c2e] px-1.5 py-0.5 text-[10px] font-mono font-bold flex items-center gap-1">
                                  <span className="material-symbols-outlined text-xs">local_shipping</span>
                                  <span>Envío: {formatCOP(venta.domicilio || 0)}</span>
                                </span>
                              )}

                              <strong className="font-display font-black text-sm sm:text-base text-[#006a61]">
                                {formatCOP(venta.total)}
                              </strong>

                              <span className="material-symbols-outlined text-lg text-gray-500">
                                {isExpanded ? 'expand_less' : 'expand_more'}
                              </span>
                            </div>
                          </div>

                          {/* Items Breakdown */}
                          {isExpanded && (
                            <div className="p-3 sm:p-4 bg-white flex flex-col gap-2">
                              <span className="font-mono text-[11px] font-bold text-gray-500 uppercase">
                                Comprado ({plural(venta.items.reduce((a, i) => a + i.cantidad, 0), 'artículo')}):
                              </span>
                              <div className="divide-y divide-gray-100 border border-[#0e1c2e]/20">
                                {venta.items.map((it, idx) => {
                                  const prod = productos.find((p) => p.id === it.producto_id);
                                  const isLowStock = prod && prod.stock_actual <= prod.stock_minimo && prod.stock_actual > 0;
                                  const isDepleted = prod && prod.stock_actual === 0;

                                  return (
                                    <div
                                      key={idx}
                                      className="py-2 px-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs font-mono hover:bg-[#FBFBF9]"
                                    >
                                      <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 bg-white border border-[#0e1c2e] overflow-hidden shrink-0 flex items-center justify-center">
                                          {prod?.imagen_url ? (
                                            <img
                                              src={prod.imagen_url}
                                              alt={it.nombre_producto}
                                              className="w-full h-full object-cover"
                                            />
                                          ) : (
                                            <span className="material-symbols-outlined text-xs text-gray-400">pets</span>
                                          )}
                                        </div>
                                        <div>
                                          <span className="font-bold text-[#0e1c2e]">{it.nombre_producto}</span>
                                          <span className="text-gray-500 text-[11px] block sm:inline sm:ml-2">
                                            {it.cantidad} un. × {formatCOP(it.precio_unitario)}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2 self-end sm:self-center">
                                        {isDepleted && (
                                          <span className="bg-[#EF4444] text-white border border-[#0e1c2e] text-[9px] font-bold px-1.5 py-0.2">
                                            ¡Agotado tras esta venta!
                                          </span>
                                        )}
                                        {isLowStock && (
                                          <span className="bg-[#f8db42] text-[#0e1c2e] border border-[#0e1c2e] text-[9px] font-bold px-1.5 py-0.2">
                                            Quedan {prod?.stock_actual} un.
                                          </span>
                                        )}
                                        <strong className="font-bold text-[#0e1c2e]">{formatCOP(it.subtotal)}</strong>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Simulated Email Preview for Daily Digest */}
                <div className="mt-2 pt-4 border-t-2 border-dashed border-[#0e1c2e]/30">
                  <span className="font-mono text-xs font-bold text-gray-500 block mb-2">
                    Vista previa del reporte diario enviado automáticamente al cierre de jornada a gerencia:
                  </span>
                  <div className="bg-white border-[3px] border-[#0e1c2e] neo-shadow flex flex-col max-w-2xl mx-auto overflow-hidden">
                    <div className="bg-[#e7eeff] border-b-2 border-[#0e1c2e] px-4 py-2 flex justify-between items-center text-xs font-mono">
                      <span>De: <strong>ventas@nunopetshop.com</strong></span>
                      <span className="bg-white border border-[#0e1c2e] px-2 py-0.5 font-bold text-[#006a61]">
                        Cierre Diario de Ventas
                      </span>
                    </div>

                    <div className="bg-[#86f2e4] border-b-[3px] border-[#0e1c2e] p-3.5 flex justify-between items-center">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 bg-[#0e1c2e] text-white flex items-center justify-center font-display font-black text-base border-2 border-[#0e1c2e]">
                          N
                        </div>
                        <h3 className="font-display font-black text-base text-[#0e1c2e]">NUNO Pet Shop</h3>
                      </div>
                      <span className="bg-white border-2 border-[#0e1c2e] px-2.5 py-0.5 font-mono text-[11px] font-bold">
                        Reporte Diario Consolidado
                      </span>
                    </div>

                    <div className="p-4 flex flex-col gap-4 font-mono text-xs">
                      <div className="p-3 bg-[#FBFBF9] border-2 border-[#0e1c2e] flex justify-between items-center">
                        <div>
                          <span className="text-gray-500 block text-[10px]">TOTAL DEL DÍA</span>
                          <strong className="text-base text-emerald-700">{formatCOP(totalFacturadoHoy)}</strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block text-[10px]">TRANSACCIONES</span>
                          <strong className="text-sm text-[#0e1c2e]">{plural(sortedVentas.length, 'venta')}</strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block text-[10px]">ARTÍCULOS</span>
                          <strong className="text-sm text-[#0e1c2e]">{totalItemsVendidos} un.</strong>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="font-bold text-[11px] uppercase">Resumen por Cliente:</span>
                        <div className="border border-[#0e1c2e] divide-y divide-[#0e1c2e]">
                          {sortedVentas.slice(0, 4).map((v) => {
                            const cli = getClientData(v.cliente_id);
                            return (
                              <div key={v.id} className="p-2 flex justify-between items-center text-[11px] bg-white">
                                <div>
                                  <strong>{cli.nombre}</strong>
                                  <span className="text-gray-500 ml-1">({plural(v.items.reduce((a, i) => a + i.cantidad, 0), 'artículo')})</span>
                                </div>
                                <span className="font-bold text-[#006a61]">{formatCOP(v.total)}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="pt-2 flex gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveAlertModal(null);
                            setActiveTab('inventario');
                          }}
                          className="flex-1 py-2 bg-[#0e1c2e] text-white font-headline font-bold text-xs uppercase cursor-pointer hover:bg-[#0e1c2e]/90"
                        >
                          Revisar Inventario
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  // Helper to render an interactive expandable accordion tab for each product
  function renderProductAccordion(prod: Producto, tipo: 'stock_bajo' | 'agotado') {
    const isExpanded = expandedProdId === prod.id;
    const cat = getCategory(prod.categoria_id);
    const isOutOfStock = prod.stock_actual === 0;

    return (
      <div
        key={prod.id}
        className={`border-2 border-[#0e1c2e] neo-shadow-sm transition-all overflow-hidden ${
          isOutOfStock ? 'bg-[#ffdad6]/40' : 'bg-white'
        }`}
      >
        {/* Accordion Tab Header / Compact View */}
        <div
          onClick={() => setExpandedProdId(isExpanded ? null : prod.id)}
          className={`p-3 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
            isExpanded ? 'bg-[#f0f3ff]' : 'hover:bg-[#f9f9ff]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {/* Thumbnail */}
            <div className="w-12 h-12 border-2 border-[#0e1c2e] bg-white overflow-hidden shrink-0 flex items-center justify-center neo-shadow-sm">
              {prod.imagen_url ? (
                <img src={prod.imagen_url} alt={prod.nombre} className="w-full h-full object-cover" />
              ) : (
                <span className="material-symbols-outlined text-gray-400 text-lg">pets</span>
              )}
            </div>

            <div className="min-w-0">
              <h4 className="font-headline font-bold text-xs text-[#0e1c2e] truncate">{prod.nombre}</h4>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span
                  style={{ backgroundColor: cat.color_etiqueta }}
                  className="border border-[#0e1c2e] px-1.5 py-0.2 text-[9px] font-headline font-black uppercase"
                >
                  {cat.nombre}
                </span>
                <span className="text-[10px] font-mono text-gray-500">
                  Proveedor: <strong>{prod.proveedor || 'Sin asignar'}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Status Badge */}
            <span
              className={`px-2 py-1 font-mono font-bold text-xs border border-[#0e1c2e] ${
                isOutOfStock
                  ? 'bg-[#ba1a1a] text-white'
                  : 'bg-[#f8db42] text-[#0e1c2e]'
              }`}
            >
              {isOutOfStock ? '0 AGOTADO' : `${prod.stock_actual} BAJO (Mín: ${prod.stock_minimo})`}
            </span>

            <span
              className={`material-symbols-outlined text-base text-[#0e1c2e] transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : 'rotate-0'
              }`}
            >
              expand_more
            </span>
          </div>
        </div>

        {/* Accordion Expanded Details */}
        {isExpanded && (
          <div className="p-4 border-t-2 border-[#0e1c2e] bg-[#FBFBF9] flex flex-col sm:flex-row gap-4 items-start">
            {/* High-res Image Preview */}
            <div className="w-full sm:w-36 h-36 border-2 border-[#0e1c2e] bg-white overflow-hidden shrink-0 flex items-center justify-center neo-shadow-sm">
              {prod.imagen_url ? (
                <img
                  src={prod.imagen_url}
                  alt={prod.nombre}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-gray-400 text-center p-2">
                  <span className="material-symbols-outlined text-3xl">image_not_supported</span>
                  <span className="text-[9px] font-mono mt-1">Sin foto cargada</span>
                </div>
              )}
            </div>

            {/* Information Grid */}
            <div className="flex-1 flex flex-col gap-2.5 w-full text-xs font-mono">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div className="p-2 bg-white border border-[#0e1c2e]">
                  <span className="text-[10px] text-gray-500 block">Stock Actual:</span>
                  <strong className={`text-sm ${isOutOfStock ? 'text-red-600' : 'text-amber-600'}`}>
                    {prod.stock_actual} {prod.unidad_medida}s
                  </strong>
                </div>
                <div className="p-2 bg-white border border-[#0e1c2e]">
                  <span className="text-[10px] text-gray-500 block">Stock Mínimo (Alerta):</span>
                  <strong className="text-sm text-[#0e1c2e]">
                    {prod.stock_minimo} {prod.unidad_medida}s
                  </strong>
                </div>
                <div className="p-2 bg-white border border-[#0e1c2e]">
                  <span className="text-[10px] text-gray-500 block">Precio de Venta:</span>
                  <strong className="text-sm text-[#006a61]">{formatCOP(prod.precio_venta)}</strong>
                </div>
              </div>

              {prod.descripcion && (
                <div className="p-2 bg-white border border-[#0e1c2e] text-[11px] text-gray-600">
                  <span className="font-bold text-[#0e1c2e] block">Descripción:</span>
                  {prod.descripcion}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleNavigateToInventario}
                  className="px-3 py-1.5 bg-[#006a61] hover:bg-[#005049] text-white border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-bold text-xs uppercase cursor-pointer"
                >
                  Ir a reponer
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedProdId(null)}
                  className="px-3 py-1.5 bg-white border-2 border-[#0e1c2e] font-mono text-xs font-bold hover:bg-gray-100 cursor-pointer"
                >
                  Cerrar ficha
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
};
