import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Producto, MetodoPago, Venta, TurnoCaja } from '../../types';
import { formatCOP, formatFechaLargaCaja, formatDateConHora } from '../../utils/formatters';
import { DogIcon, CatIcon, PetSpeciesIcon } from '../common/PetIcons';
import { NeoSelect } from '../common/NeoSelect';
import { avisar, confirmar } from '../../utils/dialogos';
import { CampoConSugerencias } from '../common/CampoConSugerencias';

interface CartItem {
  producto: Producto;
  cantidad: number;
  descuento?: number; // COP off this line
}

interface POSCuenta {
  id: string;
  numero: number;
  cart: CartItem[];
  selectedClienteId: string;
  domicilioFee: number;
  descuentoTotal?: number; // COP off the whole ticket
}

// Discount amount typed either as money ($) or as any percentage (%) of `base`
const DiscountInput: React.FC<{ base: number; value: number; onChange: (amount: number) => void }> = ({
  base,
  value,
  onChange,
}) => {
  const [mode, setMode] = React.useState<'%' | '$'>('%');
  const [pctText, setPctText] = React.useState('');

  // Keep the % box in sync when the amount changes from outside (quick chips, quantity)
  React.useEffect(() => {
    if (mode !== '%') return;
    const fromText = Math.round((base * (parseFloat(pctText) || 0)) / 100);
    if (fromText !== value) setPctText(value > 0 && base > 0 ? String(Math.round((value / base) * 1000) / 10) : '');
  }, [value, base, mode]);

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex p-0.5 rounded-full bg-white border border-[#e6e9f0] shrink-0">
        {(['%', '$'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`w-8 h-8 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              mode === m ? 'bg-[#765469] text-white' : 'text-gray-500 hover:text-[#765469]'
            }`}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="relative flex-1">
        <input
          type="number"
          min="0"
          max={mode === '%' ? 100 : base}
          step="any"
          value={mode === '%' ? pctText : value > 0 ? value : ''}
          onChange={(e) => {
            if (mode === '%') {
              const raw = e.target.value;
              const pct = Math.min(100, Math.max(0, parseFloat(raw) || 0));
              setPctText(raw === '' ? '' : String(Math.min(100, Math.max(0, parseFloat(raw) || 0))));
              onChange(Math.round((base * pct) / 100));
            } else {
              onChange(Math.min(base, Math.max(0, Number(e.target.value) || 0)));
            }
          }}
          placeholder={mode === '%' ? 'Ej: 40' : 'Ej: 5000'}
          className="w-full h-9 rounded-full bg-white border border-[#e6e9f0] pl-3 pr-8 text-xs font-semibold text-[#0e1c2e] focus:outline-none focus:ring-2 focus:ring-[#fbcfe8]"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-400 pointer-events-none">
          {mode}
        </span>
      </div>
    </div>
  );
};

interface ComunHistorialItem {
  id: string;
  nombre: string;
  precio: number;
  usado_count: number;
  fecha: string;
}

const DEFAULT_COMUN_HISTORIAL: ComunHistorialItem[] = [];

export const CajaView: React.FC = () => {
  const {
    productos,
    categorias,
    clientes,
    mascotas,
    empleados,
    addCliente,
    addMascota,
    turnoActual,
    registrarVenta,
    anularVenta,
    registrarDevolucion,
    currentUser,
    getStockStatus,
    setActiveAlertModal,
    getClienteSaldoFiado,
  } = useApp();

  const isShiftOpen = turnoActual && turnoActual.estado === 'abierto';
  const isAdmin = currentUser?.rol === 'administrador';

  // Layout only: make the POS area fill the visible window height so the
  // ticket total and the pay button are always on screen.
  const posAreaRef = useRef<HTMLDivElement>(null);
  const [posAreaHeight, setPosAreaHeight] = useState(640);
  useEffect(() => {
    const measure = () => {
      const el = posAreaRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      setPosAreaHeight(Math.max(440, Math.floor(window.innerHeight - top - 44)));
    };
    measure();
    const t = setTimeout(measure, 400);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Search & Categories in POS
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [isResultsOpen, setIsResultsOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) setIsResultsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  // Quick Client Add Modal State (with multiple pets support)
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientPets, setNewClientPets] = useState<{ nombre: string; especie: 'perro' | 'gato'; raza: string }[]>([
    { nombre: '', especie: 'perro', raza: '' },
  ]);

  // Domicilio Delivery Fee Expand State
  const [isDomicilioExpanded, setIsDomicilioExpanded] = useState<boolean>(false);

  // Discount editors (one product line, or the whole ticket)
  const [discountEditId, setDiscountEditId] = useState<string | null>(null);
  const [isDescuentoExpanded, setIsDescuentoExpanded] = useState(false);

  // Helper for current Colombian date YYYY-MM-DD
  const getTodayDateStr = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = (now.getMonth() + 1).toString().padStart(2, '0');
    const d = now.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Multiple POS Accounts / Cuentas en Espera (Ventas en Pausa) - Con reinicio diario a #1
  const [cuentas, setCuentas] = useState<POSCuenta[]>(() => {
    try {
      const todayStr = getTodayDateStr();
      const savedDate = sessionStorage.getItem('nuno_pos_cuentas_fecha');
      if (savedDate === todayStr) {
        const saved = sessionStorage.getItem('nuno_pos_cuentas');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } else {
        // Different day! Reset accounts and counter to fresh Caja #1
        sessionStorage.removeItem('nuno_pos_cuentas');
        sessionStorage.removeItem('nuno_pos_active_cuenta');
        sessionStorage.setItem('nuno_pos_cuentas_fecha', todayStr);
      }
    } catch {
      // ignore
    }
    return [
      {
        id: 'cta-1',
        numero: 1,
        cart: [],
        selectedClienteId: '',
        domicilioFee: 0,
      },
    ];
  });

  const [activeCuentaId, setActiveCuentaId] = useState<string>(() => {
    try {
      const todayStr = getTodayDateStr();
      const savedDate = sessionStorage.getItem('nuno_pos_cuentas_fecha');
      if (savedDate === todayStr) {
        const saved = sessionStorage.getItem('nuno_pos_active_cuenta');
        if (saved) return saved;
      }
    } catch {
      // ignore
    }
    return 'cta-1';
  });

  const [holdToast, setHoldToast] = useState<string>('');

  // Persist cuentas and active cuenta to sessionStorage with current date
  useEffect(() => {
    try {
      const todayStr = getTodayDateStr();
      sessionStorage.setItem('nuno_pos_cuentas', JSON.stringify(cuentas));
      sessionStorage.setItem('nuno_pos_cuentas_fecha', todayStr);
    } catch {
      // ignore
    }
  }, [cuentas]);

  useEffect(() => {
    try {
      sessionStorage.setItem('nuno_pos_active_cuenta', activeCuentaId);
    } catch {
      // ignore
    }
  }, [activeCuentaId]);

  // Auto-scroll tab container so active tab is always centered and followed
  const tabsContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const activeTabEl = document.getElementById(`pos-tab-${activeCuentaId}`);
    if (activeTabEl && tabsContainerRef.current) {
      const container = tabsContainerRef.current;
      const tabCenter = activeTabEl.offsetLeft + activeTabEl.offsetWidth / 2;
      const containerHalf = container.clientWidth / 2;
      container.scrollTo({
        left: Math.max(0, tabCenter - containerHalf),
        behavior: 'smooth',
      });
    }
  }, [activeCuentaId, cuentas.length]);

  // Resolve current active cuenta
  const activeCuenta =
    cuentas.find((c) => c.id === activeCuentaId) ||
    cuentas[0] || {
      id: 'cta-1',
      numero: 1,
      cart: [],
      selectedClienteId: '',
      domicilioFee: 0,
    };

  const cart = activeCuenta.cart;
  const selectedClienteId = activeCuenta.selectedClienteId;
  const domicilioFee = activeCuenta.domicilioFee;

  const setCart = (updater: CartItem[] | ((prev: CartItem[]) => CartItem[])) => {
    setCuentas((prev) =>
      prev.map((c) => {
        if (c.id === activeCuenta.id) {
          const nextCart = typeof updater === 'function' ? updater(c.cart) : updater;
          return { ...c, cart: nextCart };
        }
        return c;
      })
    );
  };

  const setSelectedClienteId = (valOrUpdater: string | ((prev: string) => string)) => {
    setCuentas((prev) =>
      prev.map((c) => {
        if (c.id === activeCuenta.id) {
          const nextVal = typeof valOrUpdater === 'function' ? valOrUpdater(c.selectedClienteId) : valOrUpdater;
          return { ...c, selectedClienteId: nextVal };
        }
        return c;
      })
    );
  };

  const setDomicilioFee = (valOrUpdater: number | ((prev: number) => number)) => {
    setCuentas((prev) =>
      prev.map((c) => {
        if (c.id === activeCuenta.id) {
          const nextVal = typeof valOrUpdater === 'function' ? valOrUpdater(c.domicilioFee) : valOrUpdater;
          return { ...c, domicilioFee: nextVal };
        }
        return c;
      })
    );
  };

  // Discounts: per product line and for the whole ticket
  const setLineDiscount = (prodId: string, monto: number) => {
    setCart((prev) =>
      prev.map((i) => (i.producto.id === prodId ? { ...i, descuento: Math.max(0, Math.round(monto || 0)) } : i))
    );
  };

  const setDescuentoTotal = (monto: number) => {
    setCuentas((prev) =>
      prev.map((c) => (c.id === activeCuenta.id ? { ...c, descuentoTotal: Math.max(0, Math.round(monto || 0)) } : c))
    );
  };

  // Helper actions for accounts
  const getNextAvailableCuentaNumero = (currentCuentas: POSCuenta[]) => {
    const existing = new Set(currentCuentas.map((c) => c.numero));
    let n = 1;
    while (existing.has(n)) {
      n++;
    }
    return n;
  };

  const handleCrearCuenta = () => {
    const nextNum = getNextAvailableCuentaNumero(cuentas);
    const newId = `cta-${Date.now()}`;
    const nueva: POSCuenta = {
      id: newId,
      numero: nextNum,
      cart: [],
      selectedClienteId: '',
      domicilioFee: 0,
    };
    setCuentas((prev) => [...prev, nueva]);
    setActiveCuentaId(newId);
    setHoldToast(`Nueva Cuenta #${nextNum} abierta.`);
  };

  // Reset menu: only the open ticket, or all tickets
  const [isResetMenuOpen, setIsResetMenuOpen] = useState(false);
  const resetMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isResetMenuOpen) return;
    const close = (e: MouseEvent) => {
      if (resetMenuRef.current && !resetMenuRef.current.contains(e.target as Node)) setIsResetMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [isResetMenuOpen]);

  const handleResetTicketActual = () => {
    setIsResetMenuOpen(false);
    setCuentas((prev) =>
      prev.map((c) =>
        c.id === activeCuenta.id ? { ...c, cart: [], selectedClienteId: '', domicilioFee: 0, descuentoTotal: 0 } : c
      )
    );
    setHoldToast(`Caja ${activeCuenta.numero} vaciada.`);
  };

  const handleResetContadorDia = () => {
    const initial: POSCuenta = {
      id: 'cta-1',
      numero: 1,
      cart: [],
      selectedClienteId: '',
      domicilioFee: 0,
    };
    setCuentas([initial]);
    setActiveCuentaId('cta-1');
    sessionStorage.removeItem('nuno_pos_cuentas');
    sessionStorage.removeItem('nuno_pos_active_cuenta');
    sessionStorage.setItem('nuno_pos_cuentas_fecha', getTodayDateStr());
    setHoldToast('Tickets reiniciados. Empiezas de nuevo en Caja 1.');
  };

  const handleCerrarCuenta = async (cuentaId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = cuentas.find((c) => c.id === cuentaId);
    if (!target) return;

    if (cuentas.length <= 1) {
      setCart([]);
      setSelectedClienteId('');
      setDomicilioFee(0);
      setHoldToast('Ticket reiniciado.');
      return;
    }

    if (target.cart.length > 0) {
      const ok = await confirmar(
        `La Cuenta #${target.numero} tiene ${target.cart.length} producto(s) en espera. Si la descartas se pierden.`,
        { titulo: '¿Descartar la cuenta?', aceptar: 'Descartar', peligro: true }
      );
      if (!ok) return;
    }

    const remaining = cuentas.filter((c) => c.id !== cuentaId);
    setCuentas(remaining);
    if (activeCuentaId === cuentaId) {
      const withItems = remaining.find((c) => c.cart.length > 0);
      setActiveCuentaId(withItems ? withItems.id : remaining[0].id);
    }
  };

  const handlePrevTab = () => {
    const currentIndex = cuentas.findIndex((c) => c.id === activeCuenta.id);
    if (currentIndex > 0) {
      setActiveCuentaId(cuentas[currentIndex - 1].id);
    }
  };

  const handleNextTab = () => {
    const currentIndex = cuentas.findIndex((c) => c.id === activeCuenta.id);
    if (currentIndex < cuentas.length - 1) {
      setActiveCuentaId(cuentas[currentIndex + 1].id);
    }
  };

  // Custom Client Dropdown State (Ticket & Fiado)
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
  const [clientSearchFilter, setClientSearchFilter] = useState('');
  const clientDropdownRef = useRef<HTMLDivElement>(null);

  const [isFiadoDropdownOpen, setIsFiadoDropdownOpen] = useState(false);
  const [fiadoSearchFilter, setFiadoSearchFilter] = useState('');
  const fiadoDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (clientDropdownRef.current && !clientDropdownRef.current.contains(target)) {
        setIsClientDropdownOpen(false);
      }
      if (fiadoDropdownRef.current && !fiadoDropdownRef.current.contains(target)) {
        setIsFiadoDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Close dropdown when switching active cuenta
  useEffect(() => {
    setIsClientDropdownOpen(false);
  }, [activeCuentaId]);

  // Close any open modal or dropdown on Escape key
  useEffect(() => {
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCompletedSale(null);
        setIsProductoComunOpen(false);
        setIsClientModalOpen(false);
        setIsCheckoutOpen(false);
        setSaleForReturn(null);
        setSaleForCancel(null);
        setIsClientDropdownOpen(false);
        setIsFiadoDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleEscapeKey);
    return () => window.removeEventListener('keydown', handleEscapeKey);
  }, []);

  // Producto Común / Venta Libre State con Historial persistente
  const [isProductoComunOpen, setIsProductoComunOpen] = useState(false);
  const [comunNombre, setComunNombre] = useState('');
  const [comunPrecio, setComunPrecio] = useState('');
  const [comunCantidad, setComunCantidad] = useState('1');
  const [comunError, setComunError] = useState('');

  const [comunHistorial, setComunHistorial] = useState<ComunHistorialItem[]>(() => {
    try {
      const saved = localStorage.getItem('nuno_comun_historial');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_COMUN_HISTORIAL;
  });

  useEffect(() => {
    try {
      localStorage.setItem('nuno_comun_historial', JSON.stringify(comunHistorial));
    } catch {
      // ignore
    }
  }, [comunHistorial]);

  // Barcode Gun Global Scanner State
  const barcodeBufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);
  const scanStartTimeRef = useRef(0);
  const lastScanTimeRef = useRef(0);
  const lastScanCodeRef = useRef('');

  // Sound generator using Web Audio API (Supermarket POS Beep)
  const playBarcodeBeep = (type: 'success' | 'warning' | 'error' = 'success') => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (type === 'success') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1046, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.1);
      } else if (type === 'warning') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.22);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(260, ctx.currentTime);
        gain.gain.setValueAtTime(0.22, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.28);
      }
    } catch {
      // Audio context ignored if blocked before user gesture
    }
  };

  // Process Scanned Barcode or Manual Quick Code
  const handleProcessBarcode = (code: string) => {
    const clean = code.trim();
    if (!clean) return;

    // Deduplicate rapid dual events (within 300ms)
    const now = Date.now();
    if (lastScanCodeRef.current === clean && (now - lastScanTimeRef.current) < 300) {
      return;
    }
    lastScanTimeRef.current = now;
    lastScanCodeRef.current = clean;

    // First: exact barcode match or SKU/ID match
    let match = productos.find(
      (p) =>
        p.activo &&
        ((p.codigo_barras && p.codigo_barras.trim().toLowerCase() === clean.toLowerCase()) ||
          (p.sku || '').toLowerCase() === clean.toLowerCase() ||
          p.id.toLowerCase() === clean.toLowerCase())
    );

    // Second fallback: if user typed a name/sku and there is an exact single result
    if (!match) {
      const candidates = productos.filter(
        (p) =>
          p.activo &&
          (p.nombre.toLowerCase().includes(clean.toLowerCase()) ||
            (p.sku || '').toLowerCase().includes(clean.toLowerCase()) ||
            (p.codigo_barras && p.codigo_barras.toLowerCase().includes(clean.toLowerCase())))
      );
      if (candidates.length === 1) {
        match = candidates[0];
      }
    }

    if (!match) {
      playBarcodeBeep('error');
      setSearchQuery(clean);
      return;
    }

    if (match.stock_actual <= 0) {
      playBarcodeBeep('warning');
      setSearchQuery('');
      return;
    }

    // Add to cart with success beep & reset search
    playBarcodeBeep('success');
    addToCart(match);
    setSearchQuery('');
  };

  // Payment Checkout Modal State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [metodoPagoSeleccionado, setMetodoPagoSeleccionado] = useState<'efectivo' | 'transferencia' | 'datafono' | 'mixto' | 'fiado'>('efectivo');
  const [pagoEfectivo, setPagoEfectivo] = useState<string>('');
  const [efectivoRecibido, setEfectivoRecibido] = useState<string>('');
  const [pagoTransferencia, setPagoTransferencia] = useState<string>('');
  const [transfRef, setTransfRef] = useState<string>('');
  // En pago mixto, la parte que no es efectivo puede ir por transferencia o por datáfono
  const [mixtoOtro, setMixtoOtro] = useState<'transferencia' | 'datafono'>('transferencia');
  const [pagoFiado, setPagoFiado] = useState<string>('');
  const [checkoutError, setCheckoutError] = useState('');
  const [completedSale, setCompletedSale] = useState<Venta | null>(null);

  // Return and Cancel Sale Modals
  const [saleForReturn, setSaleForReturn] = useState<Venta | null>(null);
  const [returnMotivo, setReturnMotivo] = useState('producto defectuoso');
  const [returnRefundMethod, setReturnRefundMethod] = useState<'efectivo' | 'transferencia' | 'descuento_fiado'>('efectivo');
  const [returnItemsQty, setReturnItemsQty] = useState<Record<string, number>>({});
  const [returnItemsDestino, setReturnItemsDestino] = useState<Record<string, 'reingresa' | 'merma'>>({});

  const [saleForCancel, setSaleForCancel] = useState<Venta | null>(null);
  const [cancelMotivo, setCancelMotivo] = useState('');

  const getCategoryInfo = (catId: string) => {
    return (
      categorias.find((c) => c.id === catId) || {
        nombre: 'Alimento',
        color_etiqueta: '#fbcfe8',
      }
    );
  };

  // Cart calculations
  const lineBruto = (item: CartItem) => item.producto.precio_venta * item.cantidad;
  const lineDiscount = (item: CartItem) => Math.min(lineBruto(item), Math.max(0, item.descuento || 0));
  const itemsBruto = cart.reduce((acc, item) => acc + lineBruto(item), 0);
  const descuentoLineas = cart.reduce((acc, item) => acc + lineDiscount(item), 0);
  const descuentoTicket = Math.min(itemsBruto - descuentoLineas, Math.max(0, activeCuenta.descuentoTotal || 0));
  const descuentoTotal = descuentoLineas + descuentoTicket;
  const cartTotal = itemsBruto - descuentoTotal;
  const totalConDomicilio = cartTotal + domicilioFee;

  // Add product to cart
  const addToCart = (prod: Producto) => {
    if (prod.stock_actual <= 0) return;

    setCart((prev) => {
      const existing = prev.find((i) => i.producto.id === prod.id);
      if (existing) {
        if (existing.cantidad >= prod.stock_actual) return prev; // Cannot exceed stock
        return prev.map((i) =>
          i.producto.id === prod.id ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      return [...prev, { producto: prod, cantidad: 1 }];
    });
  };

  // Add Producto Común (Venta Libre sin inventario rígido)
  const handleOpenProductoComun = () => {
    setComunNombre('');
    setComunPrecio('');
    setComunCantidad('1');
    setComunError('');
    setIsProductoComunOpen(true);
  };

  const handleAddProductoComun = (e: React.FormEvent) => {
    e.preventDefault();
    if (!comunNombre.trim()) {
      setComunError('Por favor ingresa un nombre o descripción para el producto.');
      return;
    }
    const precio = parseInt(comunPrecio.replace(/\D/g, '') || '0', 10);
    if (precio <= 0) {
      setComunError('El precio debe ser mayor a $0 COP.');
      return;
    }
    const cantidad = Math.max(1, parseInt(comunCantidad.replace(/\D/g, '') || '1', 10));

    const nuevoComun: Producto = {
      id: `comun-${Date.now()}`,
      nombre: comunNombre.trim(),
      categoria_id: 'comun',
      unidad_medida: 'unidad',
      precio_venta: precio,
      stock_actual: 9999,
      stock_minimo: 0,
      activo: true,
      sku: 'COMUN',
      creado_en: new Date().toISOString(),
    };

    // Actualizar historial de producto común para futuras ventas
    const cleanNombre = comunNombre.trim();
    setComunHistorial((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.nombre.toLowerCase() === cleanNombre.toLowerCase()
      );
      let updated: ComunHistorialItem[];
      if (existingIndex >= 0) {
        const existing = prev[existingIndex];
        const updatedItem: ComunHistorialItem = {
          ...existing,
          nombre: cleanNombre,
          precio: precio,
          usado_count: (existing.usado_count || 1) + 1,
          fecha: new Date().toISOString(),
        };
        updated = [updatedItem, ...prev.filter((_, idx) => idx !== existingIndex)];
      } else {
        const newItem: ComunHistorialItem = {
          id: `comun-h-${Date.now()}`,
          nombre: cleanNombre,
          precio: precio,
          usado_count: 1,
          fecha: new Date().toISOString(),
        };
        updated = [newItem, ...prev];
      }
      return updated.slice(0, 15);
    });

    setCart((prev) => [...prev, { producto: nuevoComun, cantidad }]);
    setIsProductoComunOpen(false);
    setComunNombre('');
    setComunPrecio('');
    setComunCantidad('1');
    setComunError('');
  };

  const updateCartQty = (prodId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.producto.id === prodId) {
            const nextQty = item.cantidad + delta;
            if (nextQty <= 0) return null;
            // Producto común no tiene restricción de stock
            if (!item.producto.id.startsWith('comun-') && nextQty > item.producto.stock_actual) {
              return item;
            }
            return { ...item, cantidad: nextQty };
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const removeFromCart = (prodId: string) => {
    setCart((prev) => prev.filter((i) => i.producto.id !== prodId));
  };

  // Barcode / Quick search Enter handler
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      if (searchQuery.trim()) {
        handleProcessBarcode(searchQuery.trim());
      }
    }
  };

  // Global Barcode Scanner Gun Listener
  useEffect(() => {
    let scanTimeout: any = null;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is inside an open modal
      if (
        isCheckoutOpen ||
        isClientModalOpen ||
        isProductoComunOpen ||
        saleForReturn ||
        saleForCancel
      ) {
        return;
      }

      // Check if user is typing in an input/textarea
      const activeEl = document.activeElement as HTMLElement | null;
      const isInputActive =
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable);

      // Keyboard Arrow Navigation between Cajas
      // 1. Alt + ArrowLeft / ArrowRight (funciona incluso dentro de inputs)
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        if (e.key === 'ArrowLeft') {
          handlePrevTab();
        } else {
          handleNextTab();
        }
        return;
      }

      // 2. Teclas de Flechas directas (ArrowLeft / ArrowRight) cuando no se escribe en un input
      if (!isInputActive && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        if (e.key === 'ArrowLeft') {
          handlePrevTab();
        } else {
          handleNextTab();
        }
        return;
      }

      if (isInputActive && activeEl.getAttribute('data-scanner-ignore') === 'true') {
        return;
      }

      const now = Date.now();
      const interval = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Start of a new scan burst
      if (interval > 250 || barcodeBufferRef.current.length === 0) {
        barcodeBufferRef.current = '';
        scanStartTimeRef.current = now;
      }

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (scanTimeout) clearTimeout(scanTimeout);
        const scanned = barcodeBufferRef.current.trim();
        barcodeBufferRef.current = '';

        if (scanned.length >= 3) {
          e.preventDefault();
          handleProcessBarcode(scanned);
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        barcodeBufferRef.current += e.key;

        // Auto fallback if gun doesn't send Enter/Tab
        if (scanTimeout) clearTimeout(scanTimeout);
        scanTimeout = setTimeout(() => {
          const scanned = barcodeBufferRef.current.trim();
          if (scanned.length >= 4) {
            barcodeBufferRef.current = '';
            handleProcessBarcode(scanned);
          }
        }, 110);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      if (scanTimeout) clearTimeout(scanTimeout);
    };
  }, [
    productos,
    isCheckoutOpen,
    isClientModalOpen,
    isProductoComunOpen,
    saleForReturn,
    saleForCancel,
    cuentas,
    activeCuenta.id,
  ]);

  // Filter products for display
  const activeProducts = productos.filter((p) => {
    if (!p.activo) return false;
    const matchesCat = selectedCatId === 'all' || p.categoria_id === selectedCatId;
    const matchesQuery =
      !searchQuery ||
      p.nombre.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.sku || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.codigo_barras && p.codigo_barras.includes(searchQuery));
    return matchesCat && matchesQuery;
  });


  // Open Checkout
  const handleOpenCheckout = () => {
    if (cart.length === 0) return;
    setIsCheckoutOpen(true);
    setCheckoutError('');
    setMetodoPagoSeleccionado('efectivo');
    // Default to total in cash (including delivery fee)
    setPagoEfectivo(totalConDomicilio.toString());
    setEfectivoRecibido(totalConDomicilio.toString());
    setPagoTransferencia('0');
    setTransfRef('');
    setPagoFiado('0');
    setMixtoOtro('transferencia');
  };

  // Switch Payment Method Tab
  const handleSelectMetodo = (m: 'efectivo' | 'transferencia' | 'datafono' | 'mixto' | 'fiado') => {
    setMetodoPagoSeleccionado(m);
    setCheckoutError('');
    if (m === 'efectivo') {
      setPagoEfectivo(totalConDomicilio.toString());
      setEfectivoRecibido(totalConDomicilio.toString());
      setPagoTransferencia('0');
      setPagoFiado('0');
    } else if (m === 'transferencia' || m === 'datafono') {
      setPagoTransferencia(totalConDomicilio.toString());
      setPagoEfectivo('0');
      setEfectivoRecibido('0');
      setPagoFiado('0');
    } else if (m === 'mixto') {
      const half = Math.round(totalConDomicilio / 2);
      setPagoEfectivo(half.toString());
      setPagoTransferencia((totalConDomicilio - half).toString());
      setEfectivoRecibido(half.toString());
      setPagoFiado('0');
    } else if (m === 'fiado') {
      setPagoFiado(totalConDomicilio.toString());
      setPagoEfectivo('0');
      setEfectivoRecibido('0');
      setPagoTransferencia('0');
    }
  };

  // Confirm Checkout
  const handleConfirmCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');

    let efVal = 0;
    let trVal = 0;
    let fiVal = 0;

    if (metodoPagoSeleccionado === 'efectivo') {
      efVal = totalConDomicilio;
      const rec = parseInt(efectivoRecibido.replace(/\D/g, '') || '0', 10);
      if (rec < totalConDomicilio) {
        setCheckoutError(
          `El efectivo entregado (${formatCOP(rec)}) no puede ser menor al total (${formatCOP(totalConDomicilio)}).`
        );
        return;
      }
    } else if (metodoPagoSeleccionado === 'transferencia' || metodoPagoSeleccionado === 'datafono') {
      trVal = totalConDomicilio;
    } else if (metodoPagoSeleccionado === 'mixto') {
      efVal = parseInt(pagoEfectivo.replace(/\D/g, '') || '0', 10);
      trVal = parseInt(pagoTransferencia.replace(/\D/g, '') || '0', 10);

      if (efVal + trVal !== totalConDomicilio) {
        setCheckoutError(
          `La suma de efectivo (${formatCOP(efVal)}) y ${mixtoOtro === 'datafono' ? 'datáfono' : 'transferencia'} (${formatCOP(trVal)}) debe ser igual al total a cobrar (${formatCOP(totalConDomicilio)}).`
        );
        return;
      }
      if (efVal > 0 && efectivoRecibido) {
        const rec = parseInt(efectivoRecibido.replace(/\D/g, '') || '0', 10);
        if (rec > 0 && rec < efVal) {
          setCheckoutError(
            `El efectivo entregado (${formatCOP(rec)}) no puede ser menor al monto acordado en efectivo (${formatCOP(efVal)}).`
          );
          return;
        }
      }
    } else if (metodoPagoSeleccionado === 'fiado') {
      fiVal = totalConDomicilio;
      if (!selectedClienteId) {
        setCheckoutError('Para registrar venta a Fiado es obligatorio asociar un cliente.');
        return;
      }
    }

    const totalPagos = efVal + trVal + fiVal;
    if (totalPagos !== totalConDomicilio) {
      setCheckoutError(
        `La suma de pagos (${formatCOP(totalPagos)}) debe ser exactamente igual al total con domicilio (${formatCOP(totalConDomicilio)}).`
      );
      return;
    }

    const pagos: { metodo: MetodoPago; monto: number; referencia?: string }[] = [];
    if (efVal > 0) pagos.push({ metodo: 'efectivo', monto: efVal });
    const metodoOtro: MetodoPago =
      metodoPagoSeleccionado === 'datafono' || (metodoPagoSeleccionado === 'mixto' && mixtoOtro === 'datafono')
        ? 'datafono'
        : 'transferencia';
    if (trVal > 0) pagos.push({ metodo: metodoOtro, monto: trVal, referencia: transfRef });
    if (fiVal > 0) pagos.push({ metodo: 'fiado', monto: fiVal });

    const items = cart.map((i) => ({
      producto_id: i.producto.id,
      cantidad: i.cantidad,
      precio_unitario: i.producto.precio_venta,
      nombre_producto: i.producto.nombre,
      descuento: lineDiscount(i),
    }));

    const result = registrarVenta({
      items,
      pagos,
      cliente_id: selectedClienteId || undefined,
      domicilio: domicilioFee,
      descuento: descuentoTotal,
    });

    if (!result.success) {
      setCheckoutError(result.error || 'Error al procesar la venta.');
      return;
    }

    // Success! Clear cart, reset domicilio & show receipt
    setCompletedSale(result.venta || null);
    setIsCheckoutOpen(false);

    if (cuentas.length > 1) {
      const remaining = cuentas.filter((c) => c.id !== activeCuenta.id);
      setCuentas(remaining);
      const pausedOne = remaining.find((c) => c.cart.length > 0);
      const nextActive = pausedOne || remaining[0];
      setActiveCuentaId(nextActive.id);
      if (pausedOne) {
        setHoldToast(`Venta finalizada con éxito. Se reanudó automáticamente la Cuenta #${nextActive.numero} que estaba en pausa.`);
      } else {
        setHoldToast(`Venta finalizada con éxito. Pasaste a la Cuenta #${nextActive.numero}.`);
      }
    } else {
      // Single account finished - reset to fresh Caja #1
      const freshCuenta: POSCuenta = {
        id: 'cta-1',
        numero: 1,
        cart: [],
        selectedClienteId: '',
        domicilioFee: 0,
      };
      setCuentas([freshCuenta]);
      setActiveCuentaId('cta-1');
      setIsDomicilioExpanded(false);
      setHoldToast('Venta registrada con éxito. Ticket listo en Caja #1.');
    }
  };

  // Quick client create with multiple pets
  const handleQuickAddClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName.trim() || !newClientPhone.trim()) return;
    const nuevo = addCliente({
      nombre_completo: newClientName.trim(),
      telefono: newClientPhone.trim(),
    });

    newClientPets.forEach((p) => {
      if (p.nombre.trim()) {
        addMascota({
          cliente_id: nuevo.id,
          nombre: p.nombre.trim(),
          especie: p.especie,
          raza: p.raza.trim() || 'Criollo',
        });
      }
    });

    setSelectedClienteId(nuevo.id);
    setIsClientModalOpen(false);
    setNewClientName('');
    setNewClientPhone('');
    setNewClientPets([{ nombre: '', especie: 'perro', raza: '' }]);
  };

  return (
    <div className="flex flex-col gap-4 font-body">
      {/* POS TERMINAL VIEW: products | draggable divider | ticket (fits the window height) */}
      <div
        ref={posAreaRef}
        className="lg:h-[var(--pos-h)]"
        style={{ ['--pos-h' as string]: `${posAreaHeight}px` }}
      >
      <div className="h-full flex flex-col gap-4">
        {/* Search & toolbar: results drop down as a list, the ticket fills the rest */}
        <div
          ref={searchBoxRef}
          className="relative z-30 shrink-0 bg-white border-[3px] border-[#0e1c2e] p-3 neo-shadow"
        >
          <div className="flex flex-wrap gap-3 items-stretch">
            <div className="relative flex-1 min-w-[240px] flex items-center">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[#0e1c2e]/60 text-xl pointer-events-none select-none">
                search
              </span>
              <input
                id="pos-search-barcode-input"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsResultsOpen(true);
                }}
                onFocus={() => setIsResultsOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setIsResultsOpen(false);
                  handleSearchKeyDown(e);
                }}
                placeholder="Busca o escanea un producto..."
                className="w-full h-11 pl-11 pr-10 bg-[#FBFBF9] border-2 border-[#0e1c2e] neo-shadow-sm text-xs font-semibold placeholder:text-[#0e1c2e]/50 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#006a61] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-gray-200 hover:bg-gray-300 text-gray-700 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                  title="Limpiar búsqueda"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex flex-1 sm:flex-none items-center gap-2">
              <NeoSelect
                value={selectedCatId}
                onChange={(v) => {
                  setSelectedCatId(v);
                  setIsResultsOpen(true);
                }}
                className="w-52"
                icon="pets"
                options={[
                  { value: 'all', label: 'Todas las categorías' },
                  ...categorias.map((c) => ({ value: c.id, label: c.nombre })),
                ]}
              />

              <button
                type="button"
                onClick={handleOpenProductoComun}
                className="h-11 px-4 bg-[#f8db42] hover:bg-[#e9cd37] text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-black text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap active:translate-x-0.5 active:translate-y-0.5 transition-all"
                title="Vender producto común o artículo sin inventario"
              >
                <span className="material-symbols-outlined text-base">post_add</span>
                <span>+ Producto común</span>
              </button>
            </div>
          </div>

          {/* Search results (text list, no pictures) */}
          {isResultsOpen && (searchQuery.trim() !== '' || selectedCatId !== 'all') && (
            <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-3xl border border-[#e6e9f0] neo-shadow-lg p-2 max-h-[min(440px,60vh)] overflow-y-auto">
              {activeProducts.length === 0 ? (
                <div className="py-8 flex flex-col items-center gap-1 text-center">
                  <span className="material-symbols-outlined text-3xl text-gray-300">search_off</span>
                  <span className="text-sm font-semibold text-[#0e1c2e]">No encontramos ese producto</span>
                  <span className="text-xs text-gray-500">Prueba con otro nombre o código</span>
                </div>
              ) : (
                activeProducts.slice(0, 60).map((prod) => {
                  const status = getStockStatus(prod);
                  const isOutOfStock = prod.stock_actual <= 0;
                  const cat = getCategoryInfo(prod.categoria_id);
                  const inCart = cart.find((i) => i.producto.id === prod.id)?.cantidad || 0;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      disabled={isOutOfStock}
                      onClick={() => {
                        if (!isShiftOpen) {
                          void avisar('Ábrela con el botón "Abrir Caja" de arriba para empezar a vender.', { titulo: 'La caja está cerrada' });
                          return;
                        }
                        addToCart(prod);
                        setSearchQuery('');
                        document.getElementById('pos-search-barcode-input')?.focus();
                      }}
                      title={isOutOfStock ? 'Agotado' : !isShiftOpen ? 'Caja cerrada' : 'Agregar al ticket'}
                      className="w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 cursor-pointer transition-colors hover:bg-[#f5f7fb] disabled:opacity-50 disabled:cursor-not-allowed group"
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: prod.color_etiqueta || cat.color_etiqueta }}
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold text-[#0e1c2e] truncate">{prod.nombre}</span>
                        <span className="block text-[11px] text-gray-500 truncate capitalize">
                          {cat.nombre} · {prod.unidad_medida}
                          {inCart > 0 && <span className="text-[#006a61] font-semibold"> · {inCart} en el ticket</span>}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          status === 'optimo'
                            ? 'bg-[#dcfce7] text-[#166534]'
                            : status === 'alerta'
                            ? 'bg-[#fef9c3] text-[#854d0e]'
                            : 'bg-[#ffdad6] text-[#ba1a1a]'
                        }`}
                      >
                        {isOutOfStock ? 'Agotado' : `Quedan ${prod.stock_actual}`}
                      </span>
                      <span className="shrink-0 w-24 text-right font-display font-bold text-sm text-[#0e1c2e]">
                        {formatCOP(prod.precio_venta)}
                      </span>
                      <span
                        className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                          isOutOfStock
                            ? 'bg-gray-100 text-gray-400'
                            : !isShiftOpen
                            ? 'bg-[#ffdad6] text-[#93000a]'
                            : 'bg-[#86f2e4] text-[#00201d] group-hover:bg-[#6bd8cb]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-lg">
                          {isOutOfStock ? 'block' : !isShiftOpen ? 'lock' : 'add_shopping_cart'}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0">
          <div className="lg:h-full max-h-[85vh] lg:max-h-none bg-white border-[3px] border-[#0e1c2e] neo-shadow-lg flex flex-col font-body">
            {/* PESTAÑAS DE CAJAS SIMULTÁNEAS */}
            <div className="shrink-0 rounded-t-[26px] bg-[#f0f3ff] border-b-[3px] border-[#0e1c2e] p-2.5 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1 flex-1 min-w-0">
                {/* Flecha Anterior */}
                <button
                  type="button"
                  onClick={handlePrevTab}
                  disabled={cuentas.findIndex((c) => c.id === activeCuenta.id) <= 0}
                  className="w-7 h-7 bg-white hover:bg-[#86f2e4] disabled:opacity-25 disabled:hover:bg-white border-2 border-[#0e1c2e] flex items-center justify-center font-bold text-xs neo-shadow-sm cursor-pointer disabled:cursor-not-allowed shrink-0 transition-all"
                  title="Caja anterior (Flecha Izquierda o Alt+Izquierda)"
                >
                  <span className="material-symbols-outlined text-base">chevron_left</span>
                </button>

                {/* Listado de Cajas con seguimiento automático sin barra de desplazamiento */}
                <div
                  ref={tabsContainerRef}
                  className="relative flex items-center gap-1.5 overflow-x-auto flex-1 min-w-0 py-0.5 scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden scroll-smooth"
                >
                  {cuentas.map((c) => {
                    const isActive = c.id === activeCuenta.id;
                    const totalItems = c.cart.reduce((acc, i) => acc + i.cantidad, 0);
                    const clientObj = clientes.find((cli) => cli.id === c.selectedClienteId);
                    const label = clientObj
                      ? `Caja ${c.numero} (${clientObj.nombre_completo.split(' ')[0]})`
                      : `Caja ${c.numero}`;

                    return (
                      <button
                        key={c.id}
                        id={`pos-tab-${c.id}`}
                        type="button"
                        onClick={() => setActiveCuentaId(c.id)}
                        className={`flex items-center justify-center gap-1 py-1.5 border-2 border-[#0e1c2e] font-headline font-bold text-xs uppercase transition-all cursor-pointer ${
                          cuentas.length <= 3 ? 'flex-1 min-w-0 px-1.5' : 'shrink-0 px-2.5'
                        } ${
                          isActive
                            ? 'bg-[#86f2e4] text-[#00201d] neo-shadow-sm -translate-y-0.5 font-black ring-2 ring-[#0e1c2e]'
                            : totalItems > 0
                            ? 'bg-[#fef08a] hover:bg-[#fde047] text-[#713f12] neo-shadow-sm'
                            : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                        }`}
                        title={`Caja #${c.numero}${totalItems > 0 ? ` (${totalItems} artículos)` : ''}`}
                      >
                        <span className="material-symbols-outlined text-xs shrink-0">
                          {totalItems > 0 && !isActive ? 'pause_circle' : 'point_of_sale'}
                        </span>
                        <span className="truncate">{label}</span>
                        {totalItems > 0 && (
                          <span className="font-mono font-black text-xs shrink-0">
                            ({totalItems})
                          </span>
                        )}
                        {cuentas.length > 1 && (
                          <span
                            onClick={(e) => handleCerrarCuenta(c.id, e)}
                            className="ml-0.5 text-xs text-gray-500 hover:text-red-700 hover:bg-[#ffdad6] rounded px-0.5 font-bold cursor-pointer transition-colors shrink-0"
                            title="Cerrar esta caja"
                          >
                            ✕
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Flecha Siguiente */}
                <button
                  type="button"
                  onClick={handleNextTab}
                  disabled={cuentas.findIndex((c) => c.id === activeCuenta.id) >= cuentas.length - 1}
                  className="w-7 h-7 bg-white hover:bg-[#86f2e4] disabled:opacity-25 disabled:hover:bg-white border-2 border-[#0e1c2e] flex items-center justify-center font-bold text-xs neo-shadow-sm cursor-pointer disabled:cursor-not-allowed shrink-0 transition-all"
                  title="Caja siguiente (Flecha Derecha o Alt+Derecha)"
                >
                  <span className="material-symbols-outlined text-base">chevron_right</span>
                </button>
              </div>

              {/* Reset: only this ticket or all of them */}
              <div ref={resetMenuRef} className="relative group shrink-0">
                <button
                  type="button"
                  onClick={() => setIsResetMenuOpen((v) => !v)}
                  aria-label="Reiniciar ticket"
                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    isResetMenuOpen ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-white hover:bg-[#ffdad6] text-[#0e1c2e]'
                  }`}
                >
                  <span className="material-symbols-outlined text-lg">restart_alt</span>
                </button>
                {!isResetMenuOpen && <span className="pos-tip">Reiniciar ticket</span>}
                {isResetMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 z-40 w-60 bg-white rounded-2xl border border-[#e6e9f0] neo-shadow-md p-1.5">
                    <button
                      type="button"
                      onClick={handleResetTicketActual}
                      className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#f5f7fb] flex items-center gap-3 cursor-pointer"
                    >
                      <span className="w-8 h-8 rounded-full bg-[#86f2e4]/40 text-[#006a61] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-lg">receipt_long</span>
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-[#0e1c2e]">Solo este ticket</span>
                        <span className="block text-[11px] text-gray-500">Vacía la Caja {activeCuenta.numero}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsResetMenuOpen(false);
                        handleResetContadorDia();
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#ffdad6]/60 flex items-center gap-3 cursor-pointer"
                    >
                      <span className="w-8 h-8 rounded-full bg-[#ffdad6] text-[#ba1a1a] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-lg">restart_alt</span>
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-[#0e1c2e]">Todos los tickets</span>
                        <span className="block text-[11px] text-gray-500">Borra todos y vuelve a Caja 1</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* New ticket */}
              <div className="relative group shrink-0">
                <button
                  type="button"
                  onClick={handleCrearCuenta}
                  aria-label="Crear otro ticket"
                  className="w-8 h-8 rounded-full bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">add</span>
                </button>
                <span className="pos-tip">Crear otro ticket</span>
              </div>
            </div>

            {/* Alerta de Pausa integrada */}
            {holdToast && (
              <div className="shrink-0 mx-3 mt-3 rounded-2xl bg-[#dcfce7] px-3 py-2 text-[#166534] text-xs font-semibold flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">check_circle</span>
                  <span>{holdToast}</span>
                </div>
                <button type="button" onClick={() => setHoldToast('')} className="nuno-close !w-7 !h-7" title="Cerrar aviso">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            )}

            {/* Client Selector (CAJ-03) Personalizado con Estilo del Sistema */}
            <div className="shrink-0 p-3 bg-[#f0f3ff] border-b-2 border-[#0e1c2e] flex gap-2 items-center relative z-20">
              <div ref={clientDropdownRef} className="relative flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsClientDropdownOpen(!isClientDropdownOpen);
                    setClientSearchFilter('');
                  }}
                  className={`w-full bg-white border-2 border-[#0e1c2e] py-1.5 px-2.5 text-xs font-body flex items-center justify-between gap-1.5 cursor-pointer neo-shadow-sm hover:bg-[#FBFBF9] transition-all text-left ${
                    isClientDropdownOpen ? 'ring-2 ring-[#006a61]' : ''
                  }`}
                  title="Seleccionar cliente para esta venta"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`material-symbols-outlined text-base shrink-0 ${
                        selectedClienteId ? 'text-[#006a61]' : 'text-gray-500'
                      }`}
                    >
                      {selectedClienteId ? 'person' : 'storefront'}
                    </span>
                    <div className="truncate font-semibold">
                      {(() => {
                        const client = clientes.find((c) => c.id === selectedClienteId);
                        if (client) {
                          return (
                            <span className="text-[#0e1c2e]">
                              {client.nombre_completo}{' '}
                              <span className="font-mono text-[10px] text-gray-500 font-normal">
                                ({client.telefono})
                              </span>
                            </span>
                          );
                        }
                        return <span className="text-gray-700">Cliente de paso</span>;
                      })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-1">
                    {selectedClienteId && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedClienteId('');
                        }}
                        className="text-gray-400 hover:text-red-600 hover:bg-[#ffdad6] rounded p-0.5 text-xs font-bold leading-none cursor-pointer"
                        title="Restablecer a Cliente General"
                      >
                        ✕
                      </span>
                    )}
                    <span
                      className={`material-symbols-outlined text-base text-gray-600 transition-transform duration-150 ${
                        isClientDropdownOpen ? 'rotate-180' : ''
                      }`}
                    >
                      expand_more
                    </span>
                  </div>
                </button>

                {/* Popover Personalizado Neo-Brutalista */}
                {isClientDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border-2 border-[#0e1c2e] neo-shadow-md z-50 flex flex-col overflow-hidden max-h-72">
                    {/* Buscador Rápido de Clientes */}
                    <div className="p-2 bg-[#f0f3ff] border-b-2 border-[#0e1c2e] flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm text-gray-500 shrink-0">search</span>
                      <input
                        type="text"
                        value={clientSearchFilter}
                        onChange={(e) => setClientSearchFilter(e.target.value)}
                        placeholder="Buscar cliente o teléfono..."
                        autoFocus
                        className="w-full bg-white border border-[#0e1c2e] px-2 py-1 text-xs font-body focus:outline-none"
                      />
                      {clientSearchFilter && (
                        <button
                          type="button"
                          onClick={() => setClientSearchFilter('')}
                          className="text-gray-400 hover:text-black text-xs font-bold px-1"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Opciones */}
                    <div className="overflow-y-auto max-h-52 divide-y divide-[#0e1c2e]/10">
                      {/* Opción Mostrador */}
                      {(!clientSearchFilter ||
                        'cliente general mostrador'.includes(clientSearchFilter.toLowerCase())) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClienteId('');
                            setIsClientDropdownOpen(false);
                          }}
                          className={`w-full px-2.5 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            !selectedClienteId
                              ? 'bg-[#86f2e4]/30 font-bold border-l-4 border-[#006a61]'
                              : 'hover:bg-[#f0f3ff]'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-base text-[#006a61]">storefront</span>
                            <div>
                              <span className="font-headline font-bold text-[#0e1c2e]">
                                Cliente de paso
                              </span>
                              <span className="block text-[10px] font-mono text-gray-500">
                                Sin registrar
                              </span>
                            </div>
                          </div>
                          {!selectedClienteId && (
                            <span className="material-symbols-outlined text-sm text-[#006a61] font-black">
                              check
                            </span>
                          )}
                        </button>
                      )}

                      {/* Lista de Clientes Registrados */}
                      {clientes
                        .filter((c) => {
                          if (!clientSearchFilter) return true;
                          const q = clientSearchFilter.toLowerCase().trim();
                          return (
                            c.nombre_completo.toLowerCase().includes(q) ||
                            c.telefono.toLowerCase().includes(q)
                          );
                        })
                        .map((c) => {
                          const isSelected = selectedClienteId === c.id;
                          const saldo = getClienteSaldoFiado(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setSelectedClienteId(c.id);
                                setIsClientDropdownOpen(false);
                              }}
                              className={`w-full px-2.5 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#86f2e4]/30 font-bold border-l-4 border-[#006a61]'
                                  : 'hover:bg-[#f0f3ff]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="material-symbols-outlined text-base text-[#765469] shrink-0">
                                  person
                                </span>
                                <div className="min-w-0 truncate">
                                  <span className="font-headline font-bold text-[#0e1c2e] block truncate">
                                    {c.nombre_completo}
                                  </span>
                                  <div className="flex items-center gap-2 text-[10px] font-mono text-gray-500">
                                    <span>{c.telefono}</span>
                                    {saldo > 0 && (
                                      <span className="text-[#ba1a1a] font-bold bg-[#ffdad6] px-1 py-0.2 border border-[#ba1a1a]/30 rounded-xs">
                                        Debe: {formatCOP(saldo)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              {isSelected && (
                                <span className="material-symbols-outlined text-sm text-[#006a61] font-black shrink-0 ml-2">
                                  check
                                </span>
                              )}
                            </button>
                          );
                        })}

                      {/* Si no hay resultados de búsqueda */}
                      {clientes.filter((c) => {
                        if (!clientSearchFilter) return true;
                        const q = clientSearchFilter.toLowerCase().trim();
                        return (
                          c.nombre_completo.toLowerCase().includes(q) ||
                          c.telefono.toLowerCase().includes(q)
                        );
                      }).length === 0 &&
                        !(
                          !clientSearchFilter ||
                          'cliente general mostrador'.includes(clientSearchFilter.toLowerCase())
                        ) && (
                          <div className="p-3 text-center text-xs font-mono text-gray-500">
                            No se encontraron clientes coincidentes
                          </div>
                        )}
                    </div>

                    {/* Botón directo para crear cliente */}
                    <div className="p-2 bg-[#f0f3ff] border-t-2 border-[#0e1c2e] flex justify-between items-center">
                      <span className="text-[10px] font-mono text-gray-500">
                        {clientes.length} cliente(s)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsClientDropdownOpen(false);
                          setIsClientModalOpen(true);
                        }}
                        className="text-[11px] font-headline font-bold text-[#765469] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">person_add</span>
                        + Nuevo cliente
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsClientModalOpen(true)}
                title="Registrar nuevo cliente rápido"
                className="w-8 h-8 bg-[#fbcfe8] hover:bg-[#ffd8ed] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center text-[#2c1325] shrink-0 cursor-pointer active:translate-x-0.5 active:translate-y-0.5"
              >
                <span className="material-symbols-outlined text-base">person_add</span>
              </button>
            </div>

            {/* Cart Items List (takes all the free height; totals and pay button stay visible) */}
            <div className="flex-1 min-h-[96px] overflow-y-auto p-3 flex flex-col gap-2 bg-[#FBFBF9]">
              {cart.length === 0 ? (
                <div className="py-10 text-center text-gray-500 font-mono text-xs">
                  <span className="material-symbols-outlined text-3xl mb-1 text-gray-400">
                    shopping_basket
                  </span>
                  <p>Aún no hay productos en el ticket.</p>
                </div>
              ) : (
                cart.map((item) => {
                  const isComun = item.producto.id.startsWith('comun-');
                  return (
                    <div
                      key={item.producto.id}
                      className="bg-white border-2 border-[#0e1c2e] p-2.5 flex flex-col gap-2 relative neo-shadow-sm"
                    >
                      <div className="flex items-center gap-2.5 pr-6">
                        <div className={`w-10 h-10 rounded-full ${isComun ? 'bg-[#f8db42]' : 'bg-[#86f2e4]/40 text-[#006a61]'} flex-shrink-0 flex items-center justify-center`}>
                          <span className="material-symbols-outlined text-lg">{isComun ? 'local_offer' : 'pets'}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="font-display font-black text-xs text-[#0e1c2e] leading-tight block truncate">
                            {item.producto.nombre}
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-gray-600 mt-0.5">
                            {isComun ? (
                              <span className="bg-[#f8db42] text-[#0e1c2e] border border-[#0e1c2e] px-1.5 py-0.2 text-[9px] font-headline font-black uppercase">
                                Común
                              </span>
                            ) : (
                              <>
                                <span className="capitalize font-bold">{item.producto.unidad_medida}</span>
                                <span>·</span>
                                <span className="text-[#006a61] font-bold">Quedan: {item.producto.stock_actual}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className="text-right shrink-0">
                          {lineDiscount(item) > 0 && (
                            <span className="block font-mono text-[10px] text-gray-400 line-through">
                              {formatCOP(lineBruto(item))}
                            </span>
                          )}
                          <span className="block font-mono font-bold text-xs text-[#0e1c2e]">
                            {formatCOP(lineBruto(item) - lineDiscount(item))}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-dashed border-[#0e1c2e]/20">
                        {/* Quantity Controls */}
                        <div className="flex items-center border-2 border-[#0e1c2e] w-fit bg-[#f0f3ff]">
                          <button
                            onClick={() => updateCartQty(item.producto.id, -1)}
                            className="px-2 py-0.5 hover:bg-[#ffdad6] font-mono font-bold border-r border-[#0e1c2e] cursor-pointer"
                          >
                            -
                          </button>
                          <span className="px-2.5 font-mono font-bold text-xs">
                            {item.cantidad}
                          </span>
                          <button
                            onClick={() => updateCartQty(item.producto.id, 1)}
                            disabled={!isComun && item.cantidad >= item.producto.stock_actual}
                            className="px-2 py-0.5 hover:bg-[#86f2e4] font-mono font-bold border-l border-[#0e1c2e] disabled:opacity-40 cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDiscountEditId(discountEditId === item.producto.id ? null : item.producto.id)}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              lineDiscount(item) > 0
                                ? 'bg-[#fbcfe8] text-[#765469]'
                                : 'bg-[#f5f7fb] text-gray-500 hover:bg-[#fbcfe8]/60 hover:text-[#765469]'
                            }`}
                          >
                            <span className="material-symbols-outlined text-sm">sell</span>
                            {lineDiscount(item) > 0 ? `-${formatCOP(lineDiscount(item))}` : 'Descuento'}
                          </button>
                          <span className="text-[11px] font-mono text-gray-500">
                            {formatCOP(item.producto.precio_venta)} c/u
                          </span>
                        </div>
                      </div>

                      {/* Line discount editor */}
                      {discountEditId === item.producto.id && (
                        <div className="rounded-2xl bg-[#fbcfe8]/25 p-2.5 flex flex-col gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {[5, 10, 15, 20].map((pct) => {
                              const val = Math.round((lineBruto(item) * pct) / 100);
                              return (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => setLineDiscount(item.producto.id, val)}
                                  className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                                    lineDiscount(item) === val
                                      ? 'bg-[#765469] text-white'
                                      : 'bg-white text-[#765469] hover:bg-[#fbcfe8]'
                                  }`}
                                >
                                  {pct}%
                                </button>
                              );
                            })}
                            {lineDiscount(item) > 0 && (
                              <button
                                type="button"
                                onClick={() => setLineDiscount(item.producto.id, 0)}
                                className="rounded-full px-3 py-1 text-xs font-semibold text-[#ba1a1a] hover:bg-[#ffdad6] cursor-pointer"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                          <DiscountInput
                            base={lineBruto(item)}
                            value={lineDiscount(item)}
                            onChange={(amount) => setLineDiscount(item.producto.id, amount)}
                          />
                        </div>
                      )}

                      {/* Delete button */}
                      <button
                        onClick={() => removeFromCart(item.producto.id)}
                        className="absolute top-2 right-2 text-[#ba1a1a] hover:bg-[#ffdad6] p-0.5 cursor-pointer"
                        title="Quitar producto"
                      >
                        <span className="material-symbols-outlined text-sm">delete</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Totals Section */}
            <div className="shrink min-h-[96px] max-h-[45vh] overflow-y-auto border-t-[3px] border-[#0e1c2e] bg-[#f0f3ff] p-3.5 flex flex-col gap-2 font-mono text-xs">
              <div className="flex justify-between items-center text-gray-600">
                <span>Subtotal:</span>
                <span>{formatCOP(itemsBruto)}</span>
              </div>
              {descuentoLineas > 0 && (
                <div className="flex justify-between items-center text-[#765469]">
                  <span>Descuentos en productos:</span>
                  <span>-{formatCOP(descuentoLineas)}</span>
                </div>
              )}

              {/* Discount and delivery side by side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
              {/* Whole-ticket discount */}
              <div className="rounded-2xl bg-white border border-[#e6e9f0] p-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsDescuentoExpanded(!isDescuentoExpanded);
                    setIsDomicilioExpanded(false);
                  }}
                  className="w-full flex justify-between items-center text-left cursor-pointer select-none"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0e1c2e]">
                    <span className="material-symbols-outlined text-base text-[#765469]">sell</span>
                    Descuento al total
                    <span className={`material-symbols-outlined text-base transition-transform ${isDescuentoExpanded ? 'rotate-180' : ''}`}>
                      expand_more
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      descuentoTicket > 0 ? 'bg-[#fbcfe8] text-[#765469]' : 'bg-[#f5f7fb] text-gray-400'
                    }`}
                  >
                    {descuentoTicket > 0 ? `-${formatCOP(descuentoTicket)}` : '$0'}
                  </span>
                </button>
                {isDescuentoExpanded && (
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {[5, 10, 15, 20].map((pct) => {
                        const base = itemsBruto - descuentoLineas;
                        const val = Math.round((base * pct) / 100);
                        return (
                          <button
                            key={pct}
                            type="button"
                            disabled={base <= 0}
                            onClick={() => setDescuentoTotal(descuentoTicket === val ? 0 : val)}
                            className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                              descuentoTicket === val && val > 0
                                ? 'bg-[#765469] text-white'
                                : 'bg-[#fbcfe8]/40 text-[#765469] hover:bg-[#fbcfe8]'
                            }`}
                          >
                            {pct}%
                          </button>
                        );
                      })}
                      {descuentoTicket > 0 && (
                        <button
                          type="button"
                          onClick={() => setDescuentoTotal(0)}
                          className="rounded-full px-3 py-1 text-xs font-semibold text-[#ba1a1a] hover:bg-[#ffdad6] cursor-pointer"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                    <DiscountInput
                      base={itemsBruto - descuentoLineas}
                      value={descuentoTicket}
                      onChange={(amount) => setDescuentoTotal(amount)}
                    />
                  </div>
                )}
              </div>

              {/* Domicilio Expandible en el mismo cuadrado */}
              <div className="rounded-2xl bg-white border border-[#e6e9f0] p-2 flex flex-col gap-1.5 transition-all">
                <button
                  type="button"
                  onClick={() => {
                    setIsDomicilioExpanded(!isDomicilioExpanded);
                    setIsDescuentoExpanded(false);
                  }}
                  className="w-full flex justify-between items-center text-left font-bold cursor-pointer group select-none"
                  title="Clic para desplegar tarifas de domicilio"
                >
                  <div className="flex items-center gap-1.5 text-xs text-[#0e1c2e]">
                    <span className="material-symbols-outlined text-base text-[#006a61]">
                      moped
                    </span>
                    <span className="font-headline font-black uppercase">Domicilio:</span>
                    <span
                      className={`material-symbols-outlined text-base text-[#0e1c2e] transition-transform duration-200 ${
                        isDomicilioExpanded ? 'rotate-180' : 'rotate-0'
                      }`}
                    >
                      expand_more
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-mono font-black text-xs px-2 py-0.5 border ${
                        domicilioFee > 0
                          ? 'bg-[#86f2e4] text-[#00201d] border-[#0e1c2e]'
                          : 'bg-gray-100 text-gray-500 border-gray-300'
                      }`}
                    >
                      {domicilioFee > 0 ? formatCOP(domicilioFee) : '$0'}
                    </span>
                  </div>
                </button>

                {/* Contenido desplegable con tarifas rápidas y precio libre */}
                {isDomicilioExpanded && (
                  <div className="mt-1 pt-2 border-t border-dashed border-[#0e1c2e]/40 flex flex-col gap-2">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-mono text-gray-600">
                        Valores rápidos:
                      </span>
                      {domicilioFee > 0 && (
                        <button
                          type="button"
                          onClick={() => setDomicilioFee(0)}
                          className="text-[10px] text-red-600 font-bold hover:underline cursor-pointer"
                        >
                          Quitar ($0)
                        </button>
                      )}
                    </div>

                    {/* Botones 3, 4, 5, 6, 7, 8, 9, 10 */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {[3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                        const feeVal = num * 1000;
                        const isSelected = domicilioFee === feeVal;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setDomicilioFee(isSelected ? 0 : feeVal)}
                            className={`py-1.5 px-1 border-2 border-[#0e1c2e] font-display font-black text-xs text-center transition-all cursor-pointer neo-shadow-sm ${
                              isSelected
                                ? 'bg-[#f8db42] text-[#0e1c2e] -translate-y-0.5 shadow-none'
                                : 'bg-[#FBFBF9] hover:bg-[#86f2e4] text-[#0e1c2e]'
                            }`}
                            title={`$${num}.000 COP`}
                          >
                            ${num}k
                          </button>
                        );
                      })}
                    </div>

                    {/* Cuadro de precio libre */}
                    <div className="pt-2 border-t border-dashed border-[#0e1c2e]/25 flex flex-col gap-1">
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-gray-500">
                          $
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={
                            domicilioFee > 0
                              ? domicilioFee % 1000 === 0 && domicilioFee >= 1000
                                ? domicilioFee / 1000
                                : domicilioFee
                              : ''
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!raw) {
                              setDomicilioFee(0);
                              return;
                            }
                            const val = parseFloat(raw);
                            if (!isNaN(val) && val >= 0) {
                              const calculated = val < 1000 ? Math.round(val * 1000) : Math.round(val);
                              setDomicilioFee(calculated);
                            }
                          }}
                          placeholder="Otro valor..."
                          className="w-full pl-6 pr-14 py-1.5 bg-white border-2 border-[#0e1c2e] font-mono font-black text-xs text-[#006a61] focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[10px] text-gray-500 font-bold pointer-events-none">
                          mil COP
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              </div>

            </div>

            {/* Total + pay button (always visible) */}
            <div className="shrink-0 rounded-b-[26px] p-3 bg-white border-t-2 border-[#0e1c2e] flex flex-col gap-2">
              <div className="flex justify-between items-center px-1 font-display">
                <span className="font-black text-sm text-[#0e1c2e]">Total</span>
                <span className="font-black text-xl text-[#006a61]">{formatCOP(totalConDomicilio)}</span>
              </div>
              <button
                onClick={handleOpenCheckout}
                disabled={cart.length === 0 || !isShiftOpen}
                className="w-full bg-[#006a61] hover:bg-[#005049] disabled:bg-gray-300 disabled:text-gray-500 text-white border-[3px] border-[#0e1c2e] neo-shadow py-3 px-4 font-headline font-black text-sm uppercase flex items-center justify-center gap-2 cursor-pointer active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
              >
                <span className="material-symbols-outlined text-xl">payments</span>
                Cobrar
              </button>
            </div>
          </div>
        </div>
      </div>
      </div>


      {/* QUICK CLIENT ADD MODAL (z-[70] so it renders above checkout modal z-50) */}
      {isClientModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsClientModalOpen(false);
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0e1c2e]/70 backdrop-blur-sm p-4 font-body cursor-pointer"
        >
          <div className="w-full max-w-md bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl overflow-hidden flex flex-col cursor-default">
            <div className="bg-[#fbcfe8] border-b-[3px] border-[#0e1c2e] p-3.5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#765469] text-xl">person_add</span>
                <h3 className="font-display font-black text-sm text-[#2c1325] uppercase">
                  Nuevo cliente
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsClientModalOpen(false)}
                className="w-7 h-7 border-2 border-[#0e1c2e] bg-white flex items-center justify-center font-bold cursor-pointer hover:bg-[#ffdad6] text-xs"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleQuickAddClient} className="p-4 flex flex-col gap-3 text-xs">
              <div>
                <label className="font-mono font-bold block mb-1">Nombre Completo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Carolina Gómez"
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2"
                />
              </div>
              <div>
                <label className="font-mono font-bold block mb-1">Celular *</label>
                <div className="flex">
                  <span className="bg-[#e7eeff] border-2 border-r-0 border-[#0e1c2e] p-2 font-mono font-bold">
                    +57
                  </span>
                  <input
                    type="tel"
                    required
                    placeholder="300 123 4567"
                    value={newClientPhone}
                    onChange={(e) => setNewClientPhone(e.target.value)}
                    className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 font-mono"
                  />
                </div>
              </div>

              {/* Pet Info (Multiple pets support) */}
              <div className="p-2.5 bg-[#86f2e4]/15 border-2 border-[#0e1c2e] flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-headline font-bold text-xs uppercase flex items-center gap-1 text-[#006a61]">
                    <span className="material-symbols-outlined text-sm">pets</span>
                    Mascota(s) del Cliente ({newClientPets.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setNewClientPets((prev) => [...prev, { nombre: '', especie: 'perro', raza: '' }])
                    }
                    className="text-[10px] font-mono font-bold text-[#006a61] hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    + Agregar otra mascota
                  </button>
                </div>

                <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
                  {newClientPets.map((p, idx) => (
                    <div key={idx} className="p-2 bg-white border border-[#006a61] flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono font-bold text-gray-500 uppercase">
                          Mascota #{idx + 1}
                        </span>
                        {newClientPets.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setNewClientPets((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-gray-400 hover:text-red-600 text-xs font-bold"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-12 gap-1.5 items-center">
                        <div className="col-span-4 flex p-0.5 bg-[#FBFBF9] border border-[#0e1c2e]">
                          <button
                            type="button"
                            onClick={() => {
                              setNewClientPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, especie: 'perro' } : item))
                              );
                            }}
                            className={`flex-1 py-1 text-[11px] font-headline font-bold flex items-center justify-center gap-1 cursor-pointer ${
                              p.especie === 'perro'
                                ? 'bg-[#86f2e4] text-[#00201d] font-black'
                                : 'bg-transparent text-gray-500 hover:text-[#0e1c2e]'
                            }`}
                          >
                            <DogIcon className="w-3.5 h-3.5" />
                            <span>Can</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNewClientPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, especie: 'gato' } : item))
                              );
                            }}
                            className={`flex-1 py-1 text-[11px] font-headline font-bold flex items-center justify-center gap-1 cursor-pointer ${
                              p.especie === 'gato'
                                ? 'bg-[#fbcfe8] text-[#2c1325] font-black'
                                : 'bg-transparent text-gray-500 hover:text-[#0e1c2e]'
                            }`}
                          >
                            <CatIcon className="w-3.5 h-3.5" />
                            <span>Fel</span>
                          </button>
                        </div>
                        <div className="col-span-4">
                          <input
                            type="text"
                            placeholder="Nombre *"
                            value={p.nombre}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewClientPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, nombre: val } : item))
                              );
                            }}
                            className="w-full bg-[#FBFBF9] border border-[#0e1c2e] p-1.5 text-xs font-mono font-bold focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div className="col-span-4">
                          <input
                            type="text"
                            placeholder="Raza"
                            value={p.raza}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewClientPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, raza: val } : item))
                              );
                            }}
                            className="w-full bg-[#FBFBF9] border border-[#0e1c2e] p-1.5 text-xs font-mono focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsClientModalOpen(false)}
                  className="px-3 py-2 border-2 border-[#0e1c2e] font-headline font-bold uppercase text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#006a61] text-white border-2 border-[#0e1c2e] font-headline font-black uppercase text-xs neo-shadow-sm"
                >
                  Guardar cliente
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CHECKOUT PAYMENT MODAL */}
      {isCheckoutOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCheckoutOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto font-body cursor-pointer"
        >
          <div className="w-full max-w-2xl bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl overflow-hidden flex flex-col my-auto cursor-default">
            {/* Modal Header */}
            <div className="bg-[#86f2e4] border-b-[3px] border-[#0e1c2e] p-4 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#006a61] text-2xl">point_of_sale</span>
                <h3 className="font-display font-black text-lg text-[#00201d] uppercase tracking-tight">
                  Cobrar venta
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCheckoutOpen(false)}
                className="w-8 h-8 border-2 border-[#0e1c2e] bg-white flex items-center justify-center font-bold cursor-pointer hover:bg-[#ffdad6] neo-shadow-sm transition-colors text-xs"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 sm:p-6 flex flex-col gap-4 text-xs">
              {/* Total Banner */}
              <div className="bg-[#FBFBF9] border-2 border-[#0e1c2e] p-4 text-center neo-shadow-sm flex flex-col items-center justify-center">
                <span className="text-[11px] font-mono font-bold text-gray-500 uppercase tracking-wider block">
                  Total a cobrar
                </span>
                <span className="font-display font-black text-3xl text-[#006a61] tracking-tight my-1">
                  {formatCOP(totalConDomicilio)}
                </span>
                <div className="text-[11px] font-mono text-gray-600 flex items-center gap-2 flex-wrap justify-center">
                  <span>{cart.reduce((acc, i) => acc + i.cantidad, 0)} artículos</span>
                  {domicilioFee > 0 && (
                    <>
                      <span>·</span>
                      <span className="text-[#006a61] font-bold">Domicilio: {formatCOP(domicilioFee)}</span>
                    </>
                  )}
                  {selectedClienteId && (
                    <>
                      <span>·</span>
                      <span className="text-[#765469] font-bold">
                        Cliente: {clientes.find((c) => c.id === selectedClienteId)?.nombre_completo}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Error Message */}
              {checkoutError && (
                <div className="p-3 bg-[#ffdad6] border-2 border-[#ba1a1a] text-[#ba1a1a] text-xs font-mono font-bold flex items-center gap-2 neo-shadow-sm">
                  <span className="material-symbols-outlined text-base">error</span>
                  <span>{checkoutError}</span>
                </div>
              )}

              {/* Method Selector Tabs */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-mono font-bold text-[#0e1c2e] uppercase">
                  ¿Cómo va a pagar?
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {/* 1. Efectivo */}
                  <button
                    type="button"
                    onClick={() => handleSelectMetodo('efectivo')}
                    className={`p-2.5 border-2 border-[#0e1c2e] flex flex-col items-center justify-center gap-1 font-headline font-black text-xs uppercase cursor-pointer transition-all neo-shadow-sm ${
                      metodoPagoSeleccionado === 'efectivo'
                        ? 'bg-[#bbf7d0] text-[#052e16] -translate-y-0.5 shadow-none ring-2 ring-[#0e1c2e]'
                        : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-xl">payments</span>
                    <span>Efectivo</span>
                  </button>

                  {/* 2. Transferencia / Tarjeta */}
                  <button
                    type="button"
                    onClick={() => handleSelectMetodo('transferencia')}
                    className={`p-2.5 border-2 border-[#0e1c2e] flex flex-col items-center justify-center gap-1 font-headline font-black text-xs uppercase cursor-pointer transition-all neo-shadow-sm ${
                      metodoPagoSeleccionado === 'transferencia'
                        ? 'bg-[#bae6fd] text-[#082f49] -translate-y-0.5 shadow-none ring-2 ring-[#0e1c2e]'
                        : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-xl">account_balance</span>
                    <span className="leading-tight text-center">Transferencia</span>
                  </button>

                  {/* 2b. Datáfono */}
                  <button
                    type="button"
                    onClick={() => handleSelectMetodo('datafono')}
                    className={`p-2.5 border-2 border-[#0e1c2e] flex flex-col items-center justify-center gap-1 font-headline font-black text-xs uppercase cursor-pointer transition-all neo-shadow-sm ${
                      metodoPagoSeleccionado === 'datafono'
                        ? 'bg-[#ddd6fe] text-[#2e1065] -translate-y-0.5 shadow-none ring-2 ring-[#0e1c2e]'
                        : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-xl">credit_card</span>
                    <span>Datáfono</span>
                  </button>

                  {/* 3. Mixto */}
                  <button
                    type="button"
                    onClick={() => handleSelectMetodo('mixto')}
                    className={`p-2.5 border-2 border-[#0e1c2e] flex flex-col items-center justify-center gap-1 font-headline font-black text-xs uppercase cursor-pointer transition-all neo-shadow-sm ${
                      metodoPagoSeleccionado === 'mixto'
                        ? 'bg-[#f8db42] text-[#0e1c2e] -translate-y-0.5 shadow-none ring-2 ring-[#0e1c2e]'
                        : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-xl">sync_alt</span>
                    <span>Mixto</span>
                  </button>

                  {/* 4. Fiado */}
                  <button
                    type="button"
                    onClick={() => handleSelectMetodo('fiado')}
                    className={`p-2.5 border-2 border-[#0e1c2e] flex flex-col items-center justify-center gap-1 font-headline font-black text-xs uppercase cursor-pointer transition-all neo-shadow-sm ${
                      metodoPagoSeleccionado === 'fiado'
                        ? 'bg-[#fbcfe8] text-[#765469] -translate-y-0.5 shadow-none ring-2 ring-[#0e1c2e]'
                        : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-xl">credit_score</span>
                    <span>Fiado</span>
                  </button>
                </div>
              </div>

              <form onSubmit={handleConfirmCheckout} className="flex flex-col gap-3">
                {/* === TAB 1: EFECTIVO === */}
                {metodoPagoSeleccionado === 'efectivo' && (
                  <div className="p-3.5 border-2 border-[#0e1c2e] bg-[#FBFBF9] neo-shadow-sm flex flex-col gap-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#0e1c2e]/20">
                      <span className="font-mono text-xs font-bold text-[#14532d] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">payments</span>
                        Paga todo en efectivo:
                      </span>
                      <span className="font-mono font-black text-sm text-[#0e1c2e]">
                        {formatCOP(totalConDomicilio)}
                      </span>
                    </div>

                    <div>
                      <label className="font-mono text-xs font-bold text-[#0e1c2e] block mb-1">
                        ¿Con cuánto paga?
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-gray-500">
                          $
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={efectivoRecibido}
                          onChange={(e) => setEfectivoRecibido(e.target.value)}
                          placeholder="Monto entregado por el cliente"
                          className="w-full bg-white border-2 border-[#0e1c2e] neo-shadow-sm py-2.5 pl-7 pr-3 font-mono font-bold text-base text-right focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                        />
                      </div>
                    </div>

                    {/* Change / Vuelto Box */}
                    {(() => {
                      const rec = parseInt(efectivoRecibido.replace(/\D/g, '') || '0', 10);
                      const cambio = rec - totalConDomicilio;

                      if (rec >= totalConDomicilio) {
                        return (
                          <div className="p-3 bg-[#bbf7d0] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-between text-[#052e16]">
                            <span className="font-mono text-xs font-bold uppercase flex items-center gap-1">
                              <span className="material-symbols-outlined text-base">savings</span>
                              Devuélvele:
                            </span>
                            <span className="font-display font-black text-xl text-[#052e16]">
                              {formatCOP(cambio)}
                            </span>
                          </div>
                        );
                      } else if (rec > 0) {
                        return (
                          <div className="p-2.5 bg-[#fef08a] border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-between text-[#713f12]">
                            <span className="font-mono text-xs font-bold flex items-center gap-1">
                              <span className="material-symbols-outlined text-base">warning</span>
                              Le falta:
                            </span>
                            <span className="font-mono font-black text-sm text-[#713f12]">
                              {formatCOP(totalConDomicilio - rec)}
                            </span>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}

                {/* === TAB 2: TRANSFERENCIA / TARJETA === */}
                {(metodoPagoSeleccionado === 'transferencia' || metodoPagoSeleccionado === 'datafono') && (
                  <div className="p-3.5 border-2 border-[#0e1c2e] bg-[#FBFBF9] neo-shadow-sm flex flex-col gap-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#0e1c2e]/20">
                      <span className="font-mono text-xs font-bold text-[#0369a1] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">
                          {metodoPagoSeleccionado === 'datafono' ? 'credit_card' : 'account_balance'}
                        </span>
                        {metodoPagoSeleccionado === 'datafono' ? 'Paga con tarjeta en el datáfono:' : 'Paga por transferencia:'}
                      </span>
                      <span className="font-mono font-black text-sm text-[#0e1c2e]">
                        {formatCOP(totalConDomicilio)}
                      </span>
                    </div>

                    <div>
                      <label className="font-mono text-xs font-bold text-[#0e1c2e] block mb-1">
                        Número del comprobante (opcional):
                      </label>
                      <input
                        type="text"
                        placeholder="Ej. Aprobación #5432 o Comprobante..."
                        value={transfRef}
                        onChange={(e) => setTransfRef(e.target.value)}
                        className="w-full bg-white border-2 border-[#0e1c2e] neo-shadow-sm p-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                      />
                    </div>

                    <div className="p-2.5 bg-[#e7eeff] border-2 border-[#0e1c2e] neo-shadow-sm text-[11px] font-mono text-[#0e1c2e] flex items-center gap-2">
                      <span className="material-symbols-outlined text-base text-[#006a61]">verified</span>
                      <span>No hay que dar cambio. Confirma cuando el pago esté aprobado.</span>
                    </div>
                  </div>
                )}

                {/* === TAB 3: PAGO MIXTO === */}
                {metodoPagoSeleccionado === 'mixto' && (
                  <div className="p-3.5 border-2 border-[#0e1c2e] bg-[#FBFBF9] neo-shadow-sm flex flex-col gap-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#0e1c2e]/20">
                      <span className="font-mono text-xs font-bold text-[#92400e] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">sync_alt</span>
                        Parte en efectivo y parte por otro medio:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const half = Math.round(totalConDomicilio / 2);
                          setPagoEfectivo(half.toString());
                          setPagoTransferencia((totalConDomicilio - half).toString());
                          setEfectivoRecibido(half.toString());
                        }}
                        className="px-2 py-0.5 bg-[#f8db42] hover:bg-[#ebd039] border border-[#0e1c2e] neo-shadow-sm font-headline font-black text-[10px] uppercase cursor-pointer"
                      >
                        50% / 50%
                      </button>
                    </div>

                    {/* 1. Efectivo parte */}
                    <div className="p-2.5 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-1.5">
                      <label className="font-mono text-[11px] font-bold text-[#0e1c2e] flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm text-green-700">payments</span>
                          ¿Cuánto en efectivo?
                        </span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={totalConDomicilio}
                        step="any"
                        value={pagoEfectivo}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPagoEfectivo(val);
                          const ef = Math.min(totalConDomicilio, Math.max(0, parseInt(val || '0', 10)));
                          setPagoTransferencia(Math.max(0, totalConDomicilio - ef).toString());
                        }}
                        placeholder="Monto en efectivo"
                        className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 font-mono font-bold text-sm text-right focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#006a61]"
                      />

                      {/* Vuelto opcional para la parte de efectivo */}
                      {parseInt(pagoEfectivo || '0', 10) > 0 && (
                        <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-gray-200 text-[11px] font-mono">
                          <div>
                            <span className="text-[10px] text-gray-500 block">Te entregó:</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={efectivoRecibido}
                              onChange={(e) => setEfectivoRecibido(e.target.value)}
                              placeholder="Entregado"
                              className="w-full bg-white border border-[#0e1c2e] p-1 font-mono text-right text-xs"
                            />
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-gray-500 block">Devuélvele:</span>
                            <strong className="text-sm font-bold text-[#006a61]">
                              {formatCOP(
                                Math.max(
                                  0,
                                  parseInt(efectivoRecibido || '0', 10) -
                                    parseInt(pagoEfectivo || '0', 10)
                                )
                              )}
                            </strong>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 2. Tarjeta / Transferencia parte */}
                    <div className="p-2.5 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-1.5">
                      <label className="font-mono text-[11px] font-bold text-[#0e1c2e] flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm text-blue-700">
                            {mixtoOtro === 'datafono' ? 'credit_card' : 'account_balance'}
                          </span>
                          {mixtoOtro === 'datafono' ? '¿Cuánto con datáfono?' : '¿Cuánto por transferencia?'}
                        </span>
                        <span className="flex gap-1">
                          {(['transferencia', 'datafono'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setMixtoOtro(m)}
                              className={`px-2 py-0.5 border border-[#0e1c2e] font-headline font-black text-[10px] uppercase cursor-pointer ${
                                mixtoOtro === m ? 'bg-[#0e1c2e] text-white' : 'bg-white text-[#0e1c2e]'
                              }`}
                            >
                              {m === 'datafono' ? 'Datáfono' : 'Transf.'}
                            </button>
                          ))}
                        </span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={totalConDomicilio}
                        step="any"
                        value={pagoTransferencia}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPagoTransferencia(val);
                          const tr = Math.min(totalConDomicilio, Math.max(0, parseInt(val || '0', 10)));
                          setPagoEfectivo(Math.max(0, totalConDomicilio - tr).toString());
                        }}
                        placeholder="Monto en tarjeta / transf."
                        className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 font-mono font-bold text-sm text-right focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#006a61]"
                      />
                    </div>

                    {/* Balance Check */}
                    {(() => {
                      const ef = parseInt(pagoEfectivo || '0', 10);
                      const tr = parseInt(pagoTransferencia || '0', 10);
                      const diff = totalConDomicilio - (ef + tr);

                      if (diff === 0) {
                        return (
                          <div className="p-2.5 bg-[#bbf7d0] border-2 border-[#0e1c2e] neo-shadow-sm text-[#052e16] font-mono text-[11px] font-bold flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <span className="material-symbols-outlined text-xs">check_circle</span>
                              <span>¡Cuadra exacto!</span>
                            </span>
                            <span>{formatCOP(ef)} + {formatCOP(tr)} = {formatCOP(totalConDomicilio)}</span>
                          </div>
                        );
                      } else {
                        return (
                          <div className="p-2.5 bg-[#fee2e2] border-2 border-[#0e1c2e] neo-shadow-sm text-[#7f1d1d] font-mono text-[11px] font-bold flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <span className="material-symbols-outlined text-xs">warning</span>
                              <span>Falta:</span>
                            </span>
                            <span>{formatCOP(diff)}</span>
                          </div>
                        );
                      }
                    })()}
                  </div>
                )}

                {/* === TAB 4: FIADO (CRÉDITO) === */}
                {metodoPagoSeleccionado === 'fiado' && (
                  <div className="p-3.5 border-2 border-[#0e1c2e] bg-[#FBFBF9] neo-shadow-sm flex flex-col gap-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#0e1c2e]/20">
                      <span className="font-mono text-xs font-bold text-[#831843] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">credit_score</span>
                        Se lo fiamos:
                      </span>
                      <span className="font-mono font-black text-sm text-[#831843]">
                        {formatCOP(totalConDomicilio)}
                      </span>
                    </div>

                    {/* Client Selector & Quick Add Button */}
                    <div className="flex flex-col gap-1.5">
                      <label className="font-mono text-xs font-bold text-[#0e1c2e] flex items-center justify-between">
                        <span>¿A quién le fiamos? *</span>
                        {selectedClienteId && (
                          <button
                            type="button"
                            onClick={() => setSelectedClienteId('')}
                            className="text-[10px] text-red-600 hover:underline font-bold cursor-pointer"
                          >
                            ✕ Quitar cliente
                          </button>
                        )}
                      </label>
                      <div className="flex gap-2 items-stretch">
                        <div ref={fiadoDropdownRef} className="relative flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              setIsFiadoDropdownOpen(!isFiadoDropdownOpen);
                              setFiadoSearchFilter('');
                            }}
                            className={`w-full bg-white border-2 border-[#0e1c2e] neo-shadow-sm px-3 py-2.5 font-mono text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-all text-left ${
                              isFiadoDropdownOpen ? 'ring-2 ring-[#006a61]' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0 truncate">
                              <span className="material-symbols-outlined text-base text-[#831843] shrink-0">
                                {selectedClienteId ? 'person' : 'search'}
                              </span>
                              <span className="truncate">
                                {(() => {
                                  const c = clientes.find((cli) => cli.id === selectedClienteId);
                                  if (c) {
                                    const saldo = getClienteSaldoFiado(c.id);
                                    const cliPets = mascotas.filter((m) => m.cliente_id === c.id);
                                    const petNames = cliPets.length > 0 ? ` · Mascotas: ${cliPets.map((m) => m.nombre).join(', ')}` : '';
                                    return (
                                      <span>
                                        {c.nombre_completo}
                                        {isAdmin ? ` (${c.telefono})` : petNames}
                                        {saldo > 0 ? ` · Debe: ${formatCOP(saldo)}` : ' · Sin deuda'}
                                      </span>
                                    );
                                  }
                                  return (
                                    <span className="text-gray-500 font-normal">
                                      Elige un cliente ({clientes.length})
                                    </span>
                                  );
                                })()}
                              </span>
                            </div>
                            <span
                              className={`material-symbols-outlined text-base text-gray-600 transition-transform duration-150 shrink-0 ${
                                isFiadoDropdownOpen ? 'rotate-180' : ''
                              }`}
                            >
                              expand_more
                            </span>
                          </button>

                          {/* Popover Personalizado para Fiado */}
                          {isFiadoDropdownOpen && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border-2 border-[#0e1c2e] neo-shadow-md z-50 flex flex-col overflow-hidden max-h-72">
                              <div className="p-2 bg-[#f0f3ff] border-b-2 border-[#0e1c2e] flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-sm text-gray-500 shrink-0">search</span>
                                <input
                                  type="text"
                                  value={fiadoSearchFilter}
                                  onChange={(e) => setFiadoSearchFilter(e.target.value)}
                                  placeholder="Filtrar por nombre o teléfono..."
                                  autoFocus
                                  className="w-full bg-white border border-[#0e1c2e] px-2 py-1 text-xs font-body focus:outline-none"
                                />
                                {fiadoSearchFilter && (
                                  <button
                                    type="button"
                                    onClick={() => setFiadoSearchFilter('')}
                                    className="text-gray-400 hover:text-black text-xs font-bold px-1"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>

                              <div className="overflow-y-auto max-h-52 divide-y divide-[#0e1c2e]/10">
                                {clientes
                                  .filter((c) => {
                                    if (!fiadoSearchFilter) return true;
                                    const q = fiadoSearchFilter.toLowerCase().trim();
                                    return (
                                      c.nombre_completo.toLowerCase().includes(q) ||
                                      c.telefono.toLowerCase().includes(q)
                                    );
                                  })
                                  .map((c) => {
                                    const isSelected = selectedClienteId === c.id;
                                    const saldo = getClienteSaldoFiado(c.id);
                                    return (
                                      <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => {
                                          setSelectedClienteId(c.id);
                                          setIsFiadoDropdownOpen(false);
                                        }}
                                        className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                                          isSelected
                                            ? 'bg-[#86f2e4]/30 font-bold border-l-4 border-[#006a61]'
                                            : 'hover:bg-[#f0f3ff]'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="material-symbols-outlined text-base text-[#765469] shrink-0">
                                            person
                                          </span>
                                          <div className="min-w-0 truncate">
                                            <span className="font-headline font-bold text-[#0e1c2e] block truncate">
                                              {c.nombre_completo}
                                            </span>
                                            <div className="flex items-center gap-2 text-[10px] font-mono text-gray-500">
                                              {isAdmin ? (
                                                <span>{c.telefono}</span>
                                              ) : (
                                                <span className="text-[#006a61] flex items-center gap-1 font-semibold">
                                                  <span className="material-symbols-outlined text-[12px]">pets</span>
                                                  <span>
                                                    {mascotas.filter((m) => m.cliente_id === c.id).map((m) => m.nombre).join(', ') || 'Sin mascota'}
                                                  </span>
                                                </span>
                                              )}
                                              {saldo > 0 ? (
                                                <span className="text-[#ba1a1a] font-bold bg-[#ffdad6] px-1 py-0.2 border border-[#ba1a1a]/30 rounded-xs">
                                                  Debe: {formatCOP(saldo)}
                                                </span>
                                              ) : (
                                                <span className="text-[#006a61] font-bold">Sin deuda</span>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                        {isSelected && (
                                          <span className="material-symbols-outlined text-sm text-[#006a61] font-black shrink-0 ml-2">
                                            check
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}

                                {clientes.filter((c) => {
                                  if (!fiadoSearchFilter) return true;
                                  const q = fiadoSearchFilter.toLowerCase().trim();
                                  return (
                                    c.nombre_completo.toLowerCase().includes(q) ||
                                    c.telefono.toLowerCase().includes(q)
                                  );
                                }).length === 0 && (
                                  <div className="p-3 text-center text-xs font-mono text-gray-500">
                                    No se encontraron clientes para fiar
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsClientModalOpen(true)}
                          className="shrink-0 px-3.5 py-2.5 bg-[#fbcfe8] hover:bg-[#ffd8ed] text-[#765469] border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-black text-xs uppercase flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:translate-x-0.5 active:translate-y-0.5 transition-all"
                          title="Crear un nuevo cliente"
                        >
                          <span className="material-symbols-outlined text-base">person_add</span>
                          <span>+ Nuevo</span>
                        </button>
                      </div>
                    </div>

                    {selectedClienteId ? (
                      <div className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-1.5 font-mono text-xs">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-600 font-bold">Cliente:</span>
                          <strong className="text-[#0e1c2e] text-sm">
                            {clientes.find((c) => c.id === selectedClienteId)?.nombre_completo}
                          </strong>
                        </div>
                        <div className="flex justify-between items-center text-[11px]">
                          <span className="text-gray-500">Mascota(s):</span>
                          <span className="font-bold text-[#0e1c2e]">
                            {mascotas.filter((m) => m.cliente_id === selectedClienteId).map((m) => m.nombre).join(', ') || 'Sin mascota registrada'}
                          </span>
                        </div>
                        {isAdmin && (
                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-gray-500">Teléfono:</span>
                            <span>{clientes.find((c) => c.id === selectedClienteId)?.telefono}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center text-[11px] pt-1 border-t border-gray-100">
                          <span className="text-gray-500">Ya debe:</span>
                          <span className="font-bold text-red-600">
                            {formatCOP(getClienteSaldoFiado(selectedClienteId))}
                          </span>
                        </div>
                        <div className="flex justify-between items-center text-[11px]">
                          <span className="text-gray-500">Quedaría debiendo:</span>
                          <strong className="text-[#006a61]">
                            {formatCOP(getClienteSaldoFiado(selectedClienteId) + totalConDomicilio)}
                          </strong>
                        </div>
                        <div className="p-2 bg-[#fdf2f8] border border-[#f472b6] text-[11px] text-[#831843] mt-1 font-bold">
                          Esta compra se suma a lo que ya debe.
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 bg-[#fef08a] border-2 border-[#0e1c2e] neo-shadow-sm text-[#713f12] font-mono text-xs flex items-center gap-2">
                        <span className="material-symbols-outlined text-base">info</span>
                        <span>Elige un cliente de la lista o toca "+ Nuevo".</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Modal Action Buttons */}
                <div className="flex gap-2 pt-2 border-t-2 border-[#0e1c2e]">
                  <button
                    type="button"
                    onClick={() => setIsCheckoutOpen(false)}
                    className="px-4 py-2.5 bg-white hover:bg-gray-100 border-2 border-[#0e1c2e] neo-shadow-sm font-headline font-bold uppercase text-xs cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={metodoPagoSeleccionado === 'fiado' && !selectedClienteId}
                    className="flex-1 py-2.5 bg-[#006a61] hover:bg-[#005049] disabled:bg-gray-300 disabled:text-gray-500 text-white border-2 border-[#0e1c2e] neo-shadow font-headline font-black uppercase text-xs flex items-center justify-center gap-2 cursor-pointer active:translate-x-0.5 active:translate-y-0.5 transition-all"
                  >
                    <span className="material-symbols-outlined text-base">check_circle</span>
                    {metodoPagoSeleccionado === 'efectivo'
                      ? 'Listo, cobrar en efectivo'
                      : metodoPagoSeleccionado === 'transferencia'
                      ? 'Listo, cobrar por transferencia'
                      : metodoPagoSeleccionado === 'datafono'
                      ? 'Listo, cobrar con datáfono'
                      : metodoPagoSeleccionado === 'mixto'
                      ? 'Listo, cobrar'
                      : 'Listo, fiar'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* COMPLETED SALE RECEIPT MODAL */}
      {completedSale && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setCompletedSale(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto cursor-pointer"
        >
          <div className="w-full max-w-sm bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-6 flex flex-col gap-4 font-mono text-xs my-auto relative cursor-default">
            {/* Top Close Button (✕) */}
            <button
              type="button"
              onClick={() => setCompletedSale(null)}
              className="absolute top-3 right-3 w-7 h-7 border-2 border-[#0e1c2e] bg-white hover:bg-[#ffdad6] text-[#ba1a1a] flex items-center justify-center font-bold cursor-pointer neo-shadow-sm text-xs transition-colors"
              title="Cerrar recibo"
            >
              ✕
            </button>

            <div className="text-center pb-3 border-b-2 border-dashed border-[#0e1c2e]">
              <span className="font-display font-black text-xl text-[#006a61]">NUNO PET SHOP</span>
              <p className="text-[10px] text-gray-500">NIT: 900.876.543-1 · Bogotá D.C.</p>
              <h4 className="font-bold text-sm mt-1">Recibo #{completedSale.numero}</h4>
              <p className="text-[10px] text-gray-600">{formatDateConHora(completedSale.fecha_hora)}</p>
            </div>

            <div className="flex flex-col gap-1 border-b-2 border-dashed border-[#0e1c2e] pb-3">
              {completedSale.items.map((item, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>
                    {item.cantidad}x {item.nombre_producto}
                  </span>
                  <strong>
                    {item.descuento ? (
                      <span className="text-[10px] text-[#765469] font-normal mr-1">(-{formatCOP(item.descuento)})</span>
                    ) : null}
                    {formatCOP(item.subtotal)}
                  </strong>
                </div>
              ))}
              {(() => {
                const ticketDesc =
                  (completedSale.descuento || 0) - completedSale.items.reduce((a, i) => a + (i.descuento || 0), 0);
                return ticketDesc > 0 ? (
                  <div className="flex justify-between text-[#765469] pt-1.5 border-t border-dashed border-gray-300 font-bold">
                    <span className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm">sell</span>
                      <span>Descuento:</span>
                    </span>
                    <strong>-{formatCOP(ticketDesc)}</strong>
                  </div>
                ) : null;
              })()}
              {completedSale.domicilio && completedSale.domicilio > 0 ? (
                <div className="flex justify-between text-[#006a61] pt-1.5 border-t border-dashed border-gray-300 font-bold">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm">local_shipping</span>
                    <span>Domicilio / Envío:</span>
                  </span>
                  <strong>{formatCOP(completedSale.domicilio)}</strong>
                </div>
              ) : null}
            </div>

            <div className="flex justify-between items-center text-sm font-bold">
              <span>TOTAL:</span>
              <span className="text-[#006a61]">{formatCOP(completedSale.total)}</span>
            </div>

            <div className="bg-[#f0f3ff] p-2 border border-[#0e1c2e] text-[11px]">
              <span className="block font-bold text-gray-600">Pagó con:</span>
              {completedSale.pagos.map((p, idx) => (
                <div key={idx} className="flex justify-between">
                  <span className="capitalize">{p.metodo === 'datafono' ? 'datáfono' : p.metodo}:</span>
                  <span>{formatCOP(p.monto)}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCompletedSale(null)}
                className="px-3 py-2.5 border-2 border-[#0e1c2e] font-headline font-bold uppercase text-xs hover:bg-gray-100 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => setCompletedSale(null)}
                className="flex-1 py-2.5 bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] border-2 border-[#0e1c2e] neo-shadow font-headline font-bold uppercase text-xs cursor-pointer active:translate-x-0.5 active:translate-y-0.5"
              >
                Nueva Venta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RETURN MODAL (CAJ-08) */}
      {saleForReturn && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSaleForReturn(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto cursor-pointer"
        >
          <div className="w-full max-w-lg bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-5 sm:p-6 flex flex-col gap-4 my-auto text-xs cursor-default">
            <div className="flex justify-between items-center border-b-2 border-[#0e1c2e] pb-2">
              <h3 className="font-display font-black text-base uppercase">
                Devolver venta #{saleForReturn.numero}
              </h3>
              <button
                onClick={() => setSaleForReturn(null)}
                className="w-7 h-7 border-2 border-[#0e1c2e] flex items-center justify-center font-bold cursor-pointer hover:bg-[#ffdad6]"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <div>
                <label className="font-mono font-bold block mb-1">¿Por qué la devuelven? *</label>
                <NeoSelect
                  value={returnMotivo}
                  onChange={setReturnMotivo}
                  options={[
                    { value: 'producto defectuoso', label: 'Llegó dañado o defectuoso' },
                    { value: 'error de venta', label: 'Nos equivocamos al vender' },
                    { value: 'cliente no conforme', label: 'Al cliente no le gustó' },
                    { value: 'otro', label: 'Otro motivo' },
                  ]}
                />
              </div>

              <div>
                <label className="font-mono font-bold block mb-1">¿Cómo le devolvemos la plata? *</label>
                <NeoSelect
                  value={returnRefundMethod}
                  onChange={(v) => setReturnRefundMethod(v as any)}
                  options={[
                    { value: 'efectivo', label: 'En efectivo' },
                    { value: 'transferencia', label: 'Por transferencia' },
                    ...(saleForReturn.pagos.some((p) => p.metodo === 'fiado')
                      ? [{ value: 'descuento_fiado', label: 'Se le resta de lo que debe (fiado)' }]
                      : []),
                  ]}
                />
              </div>

              {/* Items to return */}
              <div className="border-2 border-[#0e1c2e] p-3 flex flex-col gap-2">
                <span className="font-bold font-mono">¿Qué devuelve?</span>
                {saleForReturn.items.map((it) => (
                  <div
                    key={it.id}
                    className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 p-2 bg-[#f0f3ff] border border-[#0e1c2e]"
                  >
                    <div>
                      <strong className="block">{it.nombre_producto}</strong>
                      <span className="text-[10px] text-gray-500">
                        Comprado: {it.cantidad} | {formatCOP(it.precio_unitario)} c/u
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div>
                        <span className="text-[10px] block">Cant:</span>
                        <input
                          type="number"
                          min="0"
                          max={it.cantidad}
                          value={returnItemsQty[it.id] ?? 0}
                          onChange={(e) =>
                            setReturnItemsQty({
                              ...returnItemsQty,
                              [it.id]: parseInt(e.target.value || '0', 10),
                            })
                          }
                          className="w-14 bg-white border border-[#0e1c2e] p-1 text-center font-mono"
                        />
                      </div>

                      <div>
                        <span className="text-[10px] block">Destino:</span>
                        <NeoSelect
                          size="sm"
                          className="w-44"
                          value={returnItemsDestino[it.id] || 'reingresa'}
                          onChange={(v) =>
                            setReturnItemsDestino({
                              ...returnItemsDestino,
                              [it.id]: v as 'reingresa' | 'merma',
                            })
                          }
                          options={[
                            { value: 'reingresa', label: 'Vuelve al stock' },
                            { value: 'merma', label: 'Se bota (dañado)' },
                          ]}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaleForReturn(null)}
                  className="px-4 py-2 border-2 border-[#0e1c2e] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const items = saleForReturn.items
                      .map((it) => ({
                        venta_item_id: it.id,
                        producto_id: it.producto_id,
                        cantidad: returnItemsQty[it.id] || 0,
                        destino: returnItemsDestino[it.id] || 'reingresa',
                      }))
                      .filter((i) => i.cantidad > 0);

                    if (items.length === 0) {
                      void avisar('Selecciona al menos 1 unidad para devolver.', { titulo: 'Falta un dato' });
                      return;
                    }

                    registrarDevolucion(
                      saleForReturn.id,
                      returnMotivo,
                      returnRefundMethod,
                      items
                    );
                    setSaleForReturn(null);
                  }}
                  className="flex-1 py-2 bg-[#f8db42] text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow font-headline font-bold uppercase"
                >
                  Hacer devolución
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CANCEL SALE MODAL (CAJ-09) */}
      {saleForCancel && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSaleForCancel(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 cursor-pointer"
        >
          <div className="w-full max-w-sm bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-5 flex flex-col gap-3 text-xs cursor-default">
            <h3 className="font-display font-black text-base text-[#ba1a1a] uppercase">
              Anular venta #{saleForCancel.numero}
            </h3>
            <p className="text-gray-600 leading-tight">
              Los productos vuelven al inventario y la venta deja de contar en la caja.
            </p>

            <div>
              <label className="font-mono font-bold block mb-1">¿Por qué la anulas? *</label>
              <textarea
                required
                rows={2}
                value={cancelMotivo}
                onChange={(e) => setCancelMotivo(e.target.value)}
                placeholder="Ej. Venta duplicada por error en datáfono..."
                className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSaleForCancel(null)}
                className="px-3 py-2 border-2 border-[#0e1c2e]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!cancelMotivo.trim()}
                onClick={() => {
                  anularVenta(saleForCancel.id, cancelMotivo);
                  setSaleForCancel(null);
                }}
                className="flex-1 py-2 bg-[#ba1a1a] text-white border-2 border-[#0e1c2e] neo-shadow font-headline font-bold uppercase disabled:opacity-50"
              >
                Sí, anular
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRODUCTO COMÚN / VENTA LIBRE MODAL */}
      {isProductoComunOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsProductoComunOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto cursor-pointer"
        >
          <div className="w-full max-w-md bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-5 sm:p-6 flex flex-col gap-4 my-auto cursor-default">
            <div className="flex justify-between items-center border-b-2 border-[#0e1c2e] pb-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded bg-[#f8db42] border-2 border-[#0e1c2e] flex items-center justify-center text-[#0e1c2e]">
                  <span className="material-symbols-outlined text-lg">post_add</span>
                </span>
                <div>
                  <h3 className="font-display font-black text-base uppercase">Producto Común</h3>
                  <p className="text-[11px] font-mono text-gray-500">Algo que no está en el inventario</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsProductoComunOpen(false)}
                className="w-7 h-7 border-2 border-[#0e1c2e] flex items-center justify-center font-bold cursor-pointer hover:bg-[#ffdad6]"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>

            {comunError && (
              <div className="p-2.5 bg-[#ffdad6] border-2 border-[#ba1a1a] text-[#ba1a1a] text-xs font-mono font-bold">
                {comunError}
              </div>
            )}

            {/* Historial de Productos Comunes y Frecuentes */}
            {comunHistorial.length > 0 && (
              <div className="bg-[#f0f3ff] border-2 border-[#0e1c2e] p-3 neo-shadow-sm flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[11px] text-[#0e1c2e] uppercase flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[#006a61]">history</span>
                    Usados antes:
                  </span>
                  <span className="text-[10px] font-mono text-gray-500">
                    Toca uno para usarlo
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {comunHistorial.map((hist) => {
                    const isSelected =
                      comunNombre.trim().toLowerCase() === hist.nombre.toLowerCase();
                    return (
                      <div
                        key={hist.id}
                        onClick={() => {
                          setComunNombre(hist.nombre);
                          setComunPrecio(hist.precio.toString());
                          setComunError('');
                        }}
                        className={`border-2 border-[#0e1c2e] px-2.5 py-1 flex items-center gap-2 cursor-pointer transition-all active:translate-x-0.5 active:translate-y-0.5 group select-none ${
                          isSelected
                            ? 'bg-[#86f2e4] neo-shadow-sm ring-2 ring-[#006a61] font-bold -translate-y-0.5'
                            : 'bg-white hover:bg-[#fff9db] neo-shadow-xs'
                        }`}
                        title={`Reusar "${hist.nombre}" (${formatCOP(hist.precio)})`}
                      >
                        <span className="material-symbols-outlined text-xs text-[#006a61]">
                          {isSelected ? 'check_circle' : 'sell'}
                        </span>
                        <span className="font-headline font-bold text-xs text-[#0e1c2e]">
                          {hist.nombre}
                        </span>
                        <span className="font-mono font-black text-[11px] bg-[#f8db42] text-[#0e1c2e] px-1.5 py-0.5 border border-[#0e1c2e] rounded-xs">
                          {formatCOP(hist.precio)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setComunHistorial((prev) => prev.filter((item) => item.id !== hist.id));
                          }}
                          className="text-gray-400 hover:text-red-600 hover:bg-[#ffdad6] rounded p-0.5 text-xs font-bold leading-none cursor-pointer"
                          title="Eliminar del historial"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <form onSubmit={handleAddProductoComun} className="flex flex-col gap-3 text-xs">
              <div>
                <label className="font-mono font-bold block mb-1">
                  ¿Qué vas a vender? *
                </label>
                <CampoConSugerencias
                  type="text"
                  required
                  autoFocus
                  id="comun-nombre"
                  placeholder="Ej. Juguete artesanal, Snack a granel, Servicio..."
                  value={comunNombre}
                  sugerencias={comunHistorial.map((h) => ({ valor: h.nombre, detalle: formatCOP(h.precio) }))}
                  onChange={(val) => {
                    setComunNombre(val);
                    const match = comunHistorial.find((h) => h.nombre.toLowerCase() === val.trim().toLowerCase());
                    if (match && !comunPrecio) {
                      setComunPrecio(match.precio.toString());
                    }
                  }}
                  className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2.5 font-body text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-mono font-bold block mb-1">
                    Precio *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="any"
                    placeholder="0"
                    value={comunPrecio}
                    onChange={(e) => setComunPrecio(e.target.value)}
                    className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 font-mono font-bold text-right text-sm focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                  />
                </div>

                <div>
                  <label className="font-mono font-bold block mb-1">
                    Cantidad *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    value={comunCantidad}
                    onChange={(e) => setComunCantidad(e.target.value)}
                    className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 font-mono font-bold text-center text-sm focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                  />
                </div>
              </div>

              {/* Subtotal Preview */}
              {(() => {
                const p = parseInt(comunPrecio.replace(/\D/g, '') || '0', 10);
                const q = Math.max(1, parseInt(comunCantidad.replace(/\D/g, '') || '1', 10));
                const sub = p * q;
                return (
                  <div className="p-3 bg-[#f0f3ff] border-2 border-[#0e1c2e] flex justify-between items-center">
                    <span className="font-mono text-xs text-gray-600 font-bold">Subtotal:</span>
                    <strong className="font-display font-black text-base text-[#006a61]">
                      {formatCOP(sub)}
                    </strong>
                  </div>
                );
              })()}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsProductoComunOpen(false)}
                  className="px-4 py-2.5 border-2 border-[#0e1c2e] font-bold cursor-pointer hover:bg-gray-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-[#f8db42] hover:bg-[#e9cd37] text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow font-headline font-black uppercase text-xs flex items-center justify-center gap-1.5 cursor-pointer active:translate-x-0.5 active:translate-y-0.5"
                >
                  <span className="material-symbols-outlined text-base">add_shopping_cart</span>
                  Agregar al ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}




    </div>
  );
};


