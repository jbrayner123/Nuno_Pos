import React, { useState } from 'react';
import { plural } from '../../utils/formatters';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { ViewTab, Role } from '../../types';
import nunoLogo from '../../assets/nuno-logo.png';
import { AvatarModal } from './AvatarModal';
import { resolveAvatarUrl } from '../../utils/avatarHelper';
import { celularesConectados, usarEstadoLector } from '../../services/lector';
import { usarTransferencias } from '../../hooks/usarTransferencias';

interface SidebarProps {
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onQuickNewSale?: () => void;
  onOpenNewProduct?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed: controlledCollapsed,
  onToggleCollapse,
  onQuickNewSale,
  onOpenNewProduct,
}) => {
  const {
    currentUser,
    logout,
    activeTab,
    setActiveTab,
    switchRole,
    stockAlerts,
    setActiveAlertModal,
  } = useApp();

  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const toggleCollapse = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      setInternalCollapsed(!internalCollapsed);
    }
  };

  const [estadoLector] = usarEstadoLector();
  const celulares = celularesConectados(estadoLector);
  const porRevisar = usarTransferencias().resumen.pendientes.cuantas;

  const isAdmin = currentUser?.rol === 'administrador';
  const brandName = isAdmin ? 'NUNO Admin' : 'NUNO Pet Shop';

  // Main button changes with the tab; the open view listens for 'nuno:quick-action'
  const QUICK_ACTIONS: Partial<Record<ViewTab, { label: string; icon: string; color: string }>> = {
    agenda: { label: 'Agendar cita', icon: 'event', color: 'bg-[#86f2e4] hover:bg-[#a0f5ea]' },
    clientes: { label: 'Nuevo cliente', icon: 'person_add', color: 'bg-[#86f2e4] hover:bg-[#a0f5ea]' },
    fiados: { label: 'Anotar fiado', icon: 'edit_note', color: 'bg-[#86f2e4] hover:bg-[#a0f5ea]' },
    ...(isAdmin
      ? { administracion: { label: 'Agregar al equipo', icon: 'group_add', color: 'bg-[#86f2e4] hover:bg-[#a0f5ea]' } }
      : {}),
  };

  const navItems: { id: ViewTab; label: string; icon: string; adminOnly?: boolean }[] = [
    { id: 'caja', label: 'Caja', icon: 'point_of_sale' },
    { id: 'inventario', label: 'Inventario', icon: 'inventory_2' },
    { id: 'agenda', label: 'Agenda', icon: 'calendar_month' },
    { id: 'clientes', label: 'Clientes', icon: 'group' },
    { id: 'fiados', label: 'Fiados', icon: 'payments' },
    { id: 'cuadre', label: 'Cuadre del día', icon: 'calculate' },
    { id: 'transferencias', label: 'Transferencias', icon: 'account_balance' },
    { id: 'dashboard', label: 'Dashboard', icon: 'monitoring', adminOnly: true },
    { id: 'lector', label: 'Lector celular', icon: 'barcode_reader' },
    { id: 'administracion', label: 'Administración', icon: 'admin_panel_settings' },
  ];

  return (
    <motion.aside
      animate={{ width: isCollapsed ? 80 : 256 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className="bg-[#006a61] text-white flex flex-col p-3 md:p-4 md:pt-6 z-40 h-screen sticky top-0 font-body select-none overflow-hidden"
    >
      {/* Brand Header & Collapse Toggle */}
      <div className={`mb-6 flex items-center ${isCollapsed ? 'justify-center flex-col gap-2' : 'justify-between gap-2'}`}>
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div
            onClick={toggleCollapse}
            title={brandName}
            className="w-11 h-11 bg-[#fbcfe8] rounded-2xl ring-2 ring-white/30 shadow-lg flex items-center justify-center flex-shrink-0 cursor-pointer hover:scale-105 transition-transform overflow-hidden"
          >
            <img
              src={nunoLogo}
              alt="NUNO Pet Shop"
              className="w-full h-full object-cover select-none [image-rendering:pixelated]"
            />
          </div>

          <AnimatePresence>
            {!isCollapsed && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 'auto' }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.18 }}
                className="overflow-hidden flex-1 min-w-0"
              >
                <h1 className="font-display font-bold text-lg text-white tracking-tight leading-tight truncate">
                  {brandName}
                </h1>
                <p className="font-mono text-[11px] text-white/65 truncate">
                  {isAdmin ? 'Panel de administración' : 'Tienda'}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Collapse Button */}
        <button
          type="button"
          onClick={toggleCollapse}
          title={isCollapsed ? 'Expandir menú lateral' : 'Encoger menú lateral'}
          className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">
            {isCollapsed ? 'chevron_right' : 'chevron_left'}
          </span>
        </button>
      </div>

      {/* Quick Action Button */}
      <div className="mb-4">
        {isAdmin && activeTab === 'inventario' ? (
          <button
            onClick={onOpenNewProduct}
            title="Nuevo Producto"
            className={`w-full bg-[#fbcfe8] hover:bg-[#ffd8ed] text-[#2c1325] rounded-2xl shadow-lg shadow-black/10 font-headline font-semibold text-xs flex items-center justify-center gap-2 hover:-translate-y-0.5 transition-all ${
              isCollapsed ? 'py-3 px-0' : 'py-3 px-3'
            }`}
          >
            <span className="material-symbols-outlined text-lg">add</span>
            {!isCollapsed && <span className="truncate">Nuevo producto</span>}
          </button>
        ) : QUICK_ACTIONS[activeTab] ? (
          <button
            onClick={() =>
              window.dispatchEvent(new CustomEvent('nuno:quick-action', { detail: activeTab }))
            }
            title={QUICK_ACTIONS[activeTab]!.label}
            className={`w-full ${QUICK_ACTIONS[activeTab]!.color} text-[#00201d] rounded-2xl shadow-lg shadow-black/10 font-headline font-semibold text-xs flex items-center justify-center gap-2 hover:-translate-y-0.5 transition-all ${
              isCollapsed ? 'py-3 px-0' : 'py-3 px-3'
            }`}
          >
            <span className="material-symbols-outlined text-lg">{QUICK_ACTIONS[activeTab]!.icon}</span>
            {!isCollapsed && <span className="truncate">{QUICK_ACTIONS[activeTab]!.label}</span>}
          </button>
        ) : (
          <button
            onClick={() => {
              setActiveTab('caja');
              onQuickNewSale?.();
            }}
            title="Nueva Venta"
            className={`w-full bg-[#86f2e4] hover:bg-[#a0f5ea] text-[#00201d] rounded-2xl shadow-lg shadow-black/10 font-headline font-semibold text-xs flex items-center justify-center gap-2 hover:-translate-y-0.5 transition-all ${
              isCollapsed ? 'py-3 px-0' : 'py-3 px-3'
            }`}
          >
            <span className="material-symbols-outlined text-lg">add_shopping_cart</span>
            {!isCollapsed && <span className="truncate">Nueva venta</span>}
          </button>
        )}
      </div>

      {/* Navigation Links - Clean, without ugly scrollbars */}
      <nav className="flex-1 flex flex-col gap-1.5 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden pr-0.5 -ml-3 pl-3 md:-ml-4 md:pl-4">
        {navItems.map((item) => {
          if (item.adminOnly && !isAdmin) return null;

          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              title={isCollapsed ? item.label : undefined}
              className={`relative flex items-center rounded-2xl font-headline text-sm transition-all cursor-pointer before:absolute before:-left-3 md:before:-left-4 before:top-1/2 before:-translate-y-1/2 before:w-1.5 before:rounded-r-full before:bg-white before:transition-all ${
                isCollapsed ? 'justify-center p-3' : 'justify-between px-4 py-3'
              } ${
                isActive
                  ? 'bg-white/15 text-white font-bold before:h-8'
                  : 'bg-transparent text-white/75 font-medium before:h-0 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={`material-symbols-outlined text-xl ${isActive ? 'fill-1' : ''}`}>
                  {item.icon}
                </span>

                <AnimatePresence>
                  {!isCollapsed && (
                    <motion.span
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: 'auto' }}
                      exit={{ opacity: 0, width: 0 }}
                      transition={{ duration: 0.15 }}
                      className="whitespace-nowrap overflow-hidden"
                    >
                      {item.label}
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>

              {/* Transferencias que faltan por revisar */}
              {item.id === 'transferencias' && porRevisar > 0 && (
                <span
                  title={`${plural(porRevisar, 'transferencia')} por revisar`}
                  className={`bg-[#f8db42] text-[#3d2e00] rounded-full font-mono font-bold ${isCollapsed ? 'w-2 h-2 p-0' : 'px-2 py-0.5 text-[10px]'}`}
                >
                  {!isCollapsed && porRevisar}
                </span>
              )}

              {/* Celulares conectados al lector */}
              {item.id === 'lector' && celulares > 0 && (
                <span
                  title={celulares === 1 ? '1 celular conectado' : `${celulares} celulares conectados`}
                  className={`bg-[#86f2e4] text-[#00201d] rounded-full font-mono font-bold ${isCollapsed ? 'w-2 h-2 p-0' : 'px-2 py-0.5 text-[10px]'}`}
                >
                  {!isCollapsed && celulares}
                </span>
              )}

              {/* Stock alert pill */}
              {item.id === 'inventario' && stockAlerts.length > 0 && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveAlertModal('stock_bajo');
                    setActiveTab('administracion');
                  }}
                  title={`${plural(stockAlerts.length, 'producto')} con pocas unidades`}
                  className={`bg-[#EF4444] text-white rounded-full font-mono font-bold cursor-pointer hover:scale-110 transition-transform ${
                    isCollapsed
                      ? 'w-2 h-2 p-0'
                      : 'px-2 py-0.5 text-[10px]'
                  }`}
                >
                  {!isCollapsed && stockAlerts.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>



      {/* User Info & Logout */}
      <div className="pt-3 border-t border-white/15 flex flex-col gap-2.5">
        <div className={`flex items-center gap-2.5 ${isCollapsed ? 'justify-center' : 'px-1'}`}>
          {/* Avatar with hover pencil overlay and zoom click */}
          <div
            onClick={() => setIsAvatarModalOpen(true)}
            title="Haz clic para ver foto ampliada o cambiarla"
            className="relative w-10 h-10 rounded-full ring-2 ring-white/40 overflow-hidden bg-[#ffd8ed] text-[#0e1c2e] flex-shrink-0 cursor-pointer group/useravatar"
          >
            {currentUser?.avatar_url ? (
              <img
                src={resolveAvatarUrl(currentUser.avatar_url, currentUser.id)}
                alt={(currentUser.nombre_completo || '').replace(/^doña\s+/i, '')}
                className="w-full h-full object-cover transition-transform group-hover/useravatar:scale-110"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center font-bold text-xs">
                {(currentUser?.nombre_completo || '').replace(/^doña\s+/i, '').slice(0, 2).toUpperCase()}
              </div>
            )}

            {/* Pencil icon overlay on hover */}
            <div
              className="absolute inset-0 bg-[#0e1c2e]/65 opacity-0 group-hover/useravatar:opacity-100 transition-opacity flex items-center justify-center text-white"
              title="Cambiar foto de perfil"
            >
              <span className="material-symbols-outlined text-[15px]">edit</span>
            </div>
          </div>

          <AnimatePresence>
            {!isCollapsed && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 'auto' }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.15 }}
                onClick={() => setIsAvatarModalOpen(true)}
                className="overflow-hidden flex-1 min-w-0 cursor-pointer"
                title="Ver foto y perfil"
              >
                <p className="font-headline font-semibold text-sm text-white truncate hover:text-[#86f2e4] transition-colors">
                  {(currentUser?.nombre_completo || '').replace(/^doña\s+/i, '')}
                </p>
                <p className="font-mono text-[11px] text-white/60 capitalize truncate">
                  {currentUser?.rol}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          onClick={logout}
          title="Cerrar Sesión"
          className={`flex items-center justify-center gap-2 rounded-2xl bg-white/10 hover:bg-[#ffdad6] hover:text-[#ba1a1a] text-white font-headline font-semibold text-xs transition-colors cursor-pointer ${
            isCollapsed ? 'w-full py-2.5 px-0' : 'w-full py-2.5 px-3'
          }`}
        >
          <span className="material-symbols-outlined text-base">logout</span>
          {!isCollapsed && <span className="truncate">Salir</span>}
        </button>
      </div>

      {/* Enlarged Avatar & Edit Modal */}
      <AvatarModal
        isOpen={isAvatarModalOpen}
        onClose={() => setIsAvatarModalOpen(false)}
        empleado={currentUser}
      />
    </motion.aside>
  );
};
