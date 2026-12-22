import React, { useState, useEffect } from 'react';
import { usarCopiasAutomaticas } from './components/admin/usarCopiasAutomaticas';
import { motion, AnimatePresence } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginView } from './components/login/LoginView';
import nunoLogo from './assets/nuno-logo.png';
import { Sidebar } from './components/common/Sidebar';
import { Header } from './components/common/Header';
import { AvisoCopias } from './components/common/AvisoCopias';
import { TurnoModal } from './components/common/TurnoModal';
import { usarClientesBanos } from './components/clientes/usarClientesBanos';
import { AvisosStockTelegram } from './components/common/AvisosStockTelegram';
import { RecordatorioClientesTelegram } from './components/common/RecordatorioClientesTelegram';
import { RecordatorioFiadosTelegram } from './components/common/RecordatorioFiadosTelegram';
import { MotorRecordatorios, AvisosRecordatorio } from './components/common/Recordatorios';
import { InventarioView } from './components/inventario/InventarioView';
import { NuevoProductoModal } from './components/inventario/NuevoProductoModal';
import { CajaView } from './components/caja/CajaView';
import { AgendaView } from './components/agenda/AgendaView';
import { ClientesView } from './components/clientes/ClientesView';
import { FiadosView } from './components/fiados/FiadosView';
import { AdminView } from './components/admin/AdminView';
import { CuadreView } from './components/cuadre/CuadreView';
import { DashboardView } from './components/cuadre/DashboardView';
import { LectorView } from './components/lector/LectorView';
import { TransferenciasView } from './components/transferencias/TransferenciasView';
import { RepartidorLector } from './components/lector/RepartidorLector';
import { RespondedorLector } from './components/lector/RespondedorLector';
import { AvisoProductoCelular } from './components/lector/AvisoProductoCelular';
import { EntradaCelular } from './components/lector/EntradaCelular';
import { hayVentanaEncima } from './components/caja/partes/atajos';
import { WindowControls } from './components/common/WindowControls';
import { ViewTab, Producto } from './types';

const TAB_ORDER: ViewTab[] = [
  'caja',
  'inventario',
  'agenda',
  'clientes',
  'fiados',
  'cuadre',
  'transferencias',
  'dashboard',
  'lector',
  'administracion',
];

// Spring Lateral Slide & Fade Animation Variants
const PAGE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction > 0 ? 40 : -40,
    opacity: 0,
    scale: 0.99,
  }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
    transition: {
      x: { type: 'spring' as const, stiffness: 320, damping: 28, mass: 0.8 },
      opacity: { duration: 0.22 },
      scale: { duration: 0.22 },
    },
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -40 : 40,
    opacity: 0,
    scale: 0.99,
    transition: {
      x: { type: 'spring' as const, stiffness: 320, damping: 28, mass: 0.8 },
      opacity: { duration: 0.18 },
      scale: { duration: 0.18 },
    },
  }),
};

// Pantalla mientras se cargan los datos, si no se abrió desde la app, o si falló la carga
const EstadoDatosView: React.FC = () => {
  const { estadoDatos, recargarDatos } = useApp();
  const textos = {
    cargando: { titulo: 'Cargando datos…', detalle: 'Un momento, estamos abriendo la información de la tienda.' },
    'sin-electron': {
      titulo: 'Abre NUNO Pet Shop desde la aplicación',
      detalle: 'Esta aplicación debe abrirse desde NUNO Pet Shop. Para desarrollo usa npm run electron:dev.',
    },
    error: { titulo: 'No se pudieron cargar los datos.', detalle: 'Intenta de nuevo. Si el problema sigue, reinicia la aplicación.' },
  } as const;
  const t = textos[estadoDatos as keyof typeof textos];

  return (
    <div className="min-h-screen bg-[#fadadd] flex items-center justify-center p-4 font-body">
      <div className="fixed top-3 right-4 z-[60] pointer-events-auto">
        <WindowControls />
      </div>
      <div className="bg-white rounded-[28px] shadow-xl p-8 max-w-md w-full flex flex-col items-center text-center gap-4">
        <div className="w-16 h-16 bg-[#fadadd] rounded-2xl flex items-center justify-center overflow-hidden">
          <img src={nunoLogo} alt="NUNO Logo" className="w-full h-full object-cover [image-rendering:pixelated]" />
        </div>
        <h1 className="font-display font-black text-xl text-[#1c1c1e]">{t.titulo}</h1>
        <p className="text-sm text-[#1c1c1e]/70">{t.detalle}</p>
        {estadoDatos === 'cargando' && (
          <span className="material-symbols-outlined text-[#2f7d7d] text-3xl animate-spin">progress_activity</span>
        )}
        {estadoDatos === 'error' && (
          <button
            onClick={() => recargarDatos()}
            className="bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white rounded-full px-6 py-2.5 font-headline font-semibold text-sm cursor-pointer"
          >
            Reintentar
          </button>
        )}
      </div>
    </div>
  );
};

const MainApp: React.FC = () => {
  const { currentUser, activeTab, setActiveTab, estadoDatos } = useApp();
  const [isTurnoModalOpen, setIsTurnoModalOpen] = useState(false);
  usarClientesBanos();
  usarCopiasAutomaticas();
  // Cualquier pantalla puede pedir abrir la caja (p. ej. la Caja cuando está cerrada)
  useEffect(() => {
    const abrir = () => setIsTurnoModalOpen(true);
    window.addEventListener('nuno:abrir-caja', abrir);
    return () => window.removeEventListener('nuno:abrir-caja', abrir);
  }, []);

  // Escape cierra la ventana de encima en todas las pantallas. Las ventanas nuevas lo hacen solas;
  // para las demás se "toca" el fondo oscuro, que es como ya se cerraban con el ratón.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[data-ventana-nuno], .nuno-dialogo, .nuno-flotante')) return;
      const fondos = Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0')).filter((el) => /bg-\[#1c1c1e\]\//.test(el.className));
      const arriba = fondos[fondos.length - 1];
      if (arriba) arriba.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
  // F3 = Inventario y F4 = Agenda, desde cualquier pantalla (si no hay una ventana encima)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      if (e.key !== 'F3' && e.key !== 'F4') return;
      if (!currentUser || hayVentanaEncima()) return;
      e.preventDefault();
      setActiveTab(e.key === 'F3' ? 'inventario' : 'agenda');
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [currentUser, setActiveTab]);
  const [isNuevoProductoOpen, setIsNuevoProductoOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Producto | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Direction tracking for lateral sliding
  const [direction, setDirection] = useState(1);
  const [prevTab, setPrevTab] = useState<ViewTab>(activeTab);

  // Each section opens scrolled to the top of the content panel
  const contentPanelRef = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    contentPanelRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    const prevIndex = TAB_ORDER.indexOf(prevTab);
    const currIndex = TAB_ORDER.indexOf(activeTab);
    if (prevIndex !== currIndex) {
      setDirection(currIndex > prevIndex ? 1 : -1);
      setPrevTab(activeTab);
    }
  }, [activeTab, prevTab]);

  if (estadoDatos !== 'listo') {
    return <EstadoDatosView />;
  }

  // If not logged in, render the login view with motion
  if (!currentUser) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="login"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        >
          <LoginView />
        </motion.div>
      </AnimatePresence>
    );
  }

  const isAdmin = currentUser.rol === 'administrador';

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-[#f5f6fa] md:bg-white text-[#1c1c1e] font-body flex flex-col md:flex-row antialiased relative">
      {/* Permanent Window Controls - Always firmly docked at the top-right corner */}
      <div className="fixed top-3 right-4 md:top-6 md:right-8 z-[60] pointer-events-auto">
        <WindowControls />
      </div>

      {/* Desktop Sidebar (Collapsible with Spring Motion) */}
      <div className="hidden md:flex flex-shrink-0">
        <Sidebar
          onQuickNewSale={() => setActiveTab('caja')}
          onOpenNewProduct={() => setIsNuevoProductoOpen(true)}
        />
      </div>

      {/* Mobile Drawer Navigation */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1c1c1e]/40 backdrop-blur-sm md:hidden flex"
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <div
            className="w-72 bg-[#1c1c1e] text-white h-full rounded-r-[28px] shadow-2xl p-4 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-4 border-b border-white/15 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-[#fadadd] rounded-xl ring-2 ring-white/30 flex items-center justify-center flex-shrink-0 overflow-hidden">
                  <img src={nunoLogo} alt="NUNO Logo" className="w-full h-full object-cover [image-rendering:pixelated]" />
                </div>
                <span className="font-display font-black text-lg">
                  {isAdmin ? 'NUNO Admin' : 'NUNO Pet Shop'}
                </span>
              </div>
              <button
                onClick={() => setIsMobileMenuOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center font-bold cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            <nav className="flex-1 flex flex-col gap-2">
              {[
                { id: 'caja', label: 'Caja', icon: 'point_of_sale' },
                { id: 'inventario', label: 'Inventario', icon: 'inventory_2' },
                { id: 'agenda', label: 'Agenda', icon: 'calendar_month' },
                { id: 'clientes', label: 'Clientes', icon: 'group' },
                { id: 'fiados', label: 'Fiados', icon: 'payments' },
                { id: 'cuadre', label: 'Cuadre del día', icon: 'calculate' },
                { id: 'transferencias', label: 'Transferencias', icon: 'account_balance' },
                ...(isAdmin ? [{ id: 'dashboard', label: 'Dashboard', icon: 'monitoring' }] : []),
                { id: 'lector', label: 'Lector celular', icon: 'barcode_reader' },
                { id: 'administracion', label: 'Administración', icon: 'admin_panel_settings' },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id as any);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-3 px-4 py-3 rounded-2xl font-headline font-semibold text-sm transition-colors ${
                    activeTab === item.id
                      ? 'bg-white/15 text-white'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="material-symbols-outlined">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div ref={contentPanelRef} className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0 overflow-x-hidden md:bg-[#f5f6fa] md:overflow-y-auto">
        <Header
          onOpenShiftModal={() => setIsTurnoModalOpen(true)}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

        <main className="flex-[1_0_auto] p-4 sm:p-6 md:p-8 max-w-7xl mx-auto w-full overflow-x-clip">
          <AvisoCopias />
          {/* Spring-powered Lateral Slide & Fade Global Transition Container */}
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={activeTab}
              custom={direction}
              variants={PAGE_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              className="w-full"
            >
              {activeTab === 'inventario' && (
                <InventarioView
                  onOpenCreateProduct={() => {
                    setProductToEdit(null);
                    setIsNuevoProductoOpen(true);
                  }}
                  onOpenEditProduct={(prod) => {
                    setProductToEdit(prod);
                    setIsNuevoProductoOpen(true);
                  }}
                />
              )}
              {activeTab === 'caja' && <CajaView />}
              {activeTab === 'agenda' && <AgendaView />}
              {activeTab === 'clientes' && <ClientesView />}
              {activeTab === 'fiados' && <FiadosView />}
              {activeTab === 'cuadre' && <CuadreView />}
              {activeTab === 'transferencias' && <TransferenciasView />}
              {activeTab === 'dashboard' && (isAdmin ? <DashboardView /> : <CuadreView />)}
              {activeTab === 'lector' && <LectorView />}
              {activeTab === 'administracion' && <AdminView />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Clean icons, no emojis) */}
      <nav className="md:hidden fixed bottom-3 left-3 right-3 bg-white rounded-full shadow-[0_10px_30px_-10px_rgba(14,28,46,0.35)] z-40 px-2 py-1.5 flex justify-around items-center">
        {[
          { id: 'caja', icon: 'point_of_sale', label: 'Caja' },
          { id: 'inventario', icon: 'inventory_2', label: 'Inventario' },
          { id: 'agenda', icon: 'calendar_month', label: 'Agenda' },
          { id: 'clientes', icon: 'group', label: 'Clientes' },
          { id: 'fiados', icon: 'payments', label: 'Fiados' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveTab(item.id as any)}
            className={`w-11 h-11 rounded-full flex flex-col items-center justify-center transition-all ${
              activeTab === item.id
                ? 'bg-[#1c1c1e] text-white shadow-md'
                : 'text-gray-500 hover:text-[#2f7d7d]'
            }`}
          >
            <span className="material-symbols-outlined text-xl">{item.icon}</span>
          </button>
        ))}
      </nav>

      {/* Global Modals */}
      <TurnoModal isOpen={isTurnoModalOpen} onClose={() => setIsTurnoModalOpen(false)} />
      <NuevoProductoModal
        isOpen={isNuevoProductoOpen}
        onClose={() => {
          setIsNuevoProductoOpen(false);
          setProductToEdit(null);
        }}
        productToEdit={productToEdit}
      />
      <RepartidorLector />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <RespondedorLector />
      <AvisoProductoCelular />
      <EntradaCelular />
      <AvisosStockTelegram />
      <RecordatorioClientesTelegram />
      <RecordatorioFiadosTelegram />
      <MotorRecordatorios />
      <AvisosRecordatorio />
      <MainApp />
    </AppProvider>
  );
}
