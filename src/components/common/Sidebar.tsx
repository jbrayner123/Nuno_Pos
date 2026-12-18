import React, { useMemo, useState } from 'react';
import { plural } from '../../utils/formatters';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { ViewTab, Role } from '../../types';
import nunoLogo from '../../assets/nuno-logo.png';
import { AvatarModal } from './AvatarModal';
import { resolveAvatarUrl } from '../../utils/avatarHelper';
import { celularesConectados, usarEstadoLector } from '../../services/lector';
import { usarTransferencias } from '../../hooks/usarTransferencias';
import { fiadosParaAvisar } from '../../utils/fiadosVencidos';
import { diaColombia } from '../../utils/clientesInactivos';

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
    clientes,
    movimientosFiado,
    getClienteSaldoFiado,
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
  // Personas que deben un fiado, y cuántas llevan 15 días o más sin pagar
  const fiados = useMemo(() => {
    const conMovs = new Set(movimientosFiado.map((m) => m.cliente_id));
    const deben = clientes.filter((c) => conMovs.has(c.id) && getClienteSaldoFiado(c.id) > 0).length;
    const atrasados = deben ? fiadosParaAvisar({ clientes, movimientos: movimientosFiado, hoy: diaColombia(new Date()) }, true).length : 0;
    return { deben, atrasados };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientes, movimientosFiado]);
  const textoFiados =
    `${fiados.deben === 1 ? '1 persona debe' : `${fiados.deben} personas deben`}` +
    (fiados.atrasados ? ` · ${fiados.atrasados === 1 ? '1 lleva' : `${fiados.atrasados} llevan`} 15 días o más sin pagar` : '');

  const isAdmin = currentUser?.rol === 'administrador';
  const brandName = isAdmin ? 'NUNO Admin' : 'NUNO Pet Shop';

  // Main button changes with the tab; the open view listens for 'nuno:quick-action'
  const QUICK_ACTIONS: Partial<Record<ViewTab, { label: string; icon: string; color: string }>> = {
    agenda: { label: 'Agendar cita', icon: 'event', color: 'bg-[#1c1c1e] hover:bg-[#3a3a3e]' },
    clientes: { label: 'Nuevo cliente', icon: 'person_add', color: 'bg-[#1c1c1e] hover:bg-[#3a3a3e]' },
    fiados: { label: 'Anotar fiado', icon: 'edit_note', color: 'bg-[#1c1c1e] hover:bg-[#3a3a3e]' },
    ...(isAdmin
      ? { administracion: { label: 'Agregar al equipo', icon: 'group_add', color: 'bg-[#1c1c1e] hover:bg-[#3a3a3e]' } }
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
      animate={{ width: isCollapsed ? 88 : 276 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className="bg-white text-[#1c1c1e] border-r border-[#ecedf2] flex flex-col p-3 md:p-5 md:pt-5 z-40 h-screen sticky top-0 font-body select-none overflow-hidden"
    >
      {/* Brand Header & Collapse Toggle */}
      <div className={`mb-5 flex items-center ${isCollapsed ? 'justify-center flex-col gap-2' : 'justify-between gap-2'}`}>
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div
            onClick={toggleCollapse}
            title={brandName}
            className="w-[50px] h-[50px] bg-[#fadadd] rounded-full shadow-[0_6px_16px_-6px_rgba(0,0,0,0.25)] flex items-center justify-center flex-shrink-0 cursor-pointer hover:scale-105 transition-transform overflow-hidden"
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
                <h1 className="font-display font-semibold text-lg text-[#1c1c1e] tracking-tight leading-tight truncate">
                  {brandName}
                </h1>
                <p className="text-[13px] text-[#6e6e76] truncate">
                  {isAdmin ? 'Panel de administración' : 'Caja de la tienda'}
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
          className="w-[38px] h-[38px] rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] text-[#1c1c1e] flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">
            {isCollapsed ? 'keyboard_double_arrow_right' : 'keyboard_double_arrow_left'}
          </span>
        </button>
      </div>

      {/* Quick Action Button */}
      <div className="mb-5">
        {isAdmin && activeTab === 'inventario' ? (
          <button
            onClick={onOpenNewProduct}
            title="Nuevo Producto"
            className={`w-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white rounded-full font-headline font-bold text-[15px] h-[54px] flex items-center justify-center gap-2 hover:-translate-y-0.5 transition-all ${
              isCollapsed ? 'px-0' : 'px-4'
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
            className={`w-full ${QUICK_ACTIONS[activeTab]!.color} text-white rounded-full font-headline font-bold text-[15px] h-[54px] flex items-center justify-center gap-2 hover:-translate-y-0.5 transition-all ${
              isCollapsed ? 'px-0' : 'px-4'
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
            className={`w-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white rounded-full font-headline font-bold text-[15px] h-[54px] flex items-center justify-center gap-2 hover:-translate-y-0.5 transition-all ${
              isCollapsed ? 'px-0' : 'px-4'
            }`}
          >
            <span className="material-symbols-outlined text-[22px]">add_shopping_cart</span>
            {!isCollapsed && <span className="truncate">Nueva venta</span>}
          </button>
        )}
      </div>

      {/* Navigation Links - Clean, without ugly scrollbars */}
      <nav className="flex-1 flex flex-col gap-1.5 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden pr-0.5 -ml-3 pl-3 md:-ml-4 md:pl-4">
        {navItems.map((item) => {
          if (item.adminOnly && !isAdmin) return null;

          const isActive = activeTab === item.id;
          // Aviso del apartado: con el menú encogido el círculo se rellena de su color
          const aviso =
            item.id === 'inventario' && stockAlerts.length > 0
              ? { fondo: '#d9534f', tinta: '#ffffff', texto: `${plural(stockAlerts.length, 'producto')} con pocas unidades` }
              : item.id === 'transferencias' && porRevisar > 0
                ? { fondo: '#f6d066', tinta: '#3d2e00', texto: `${plural(porRevisar, 'transferencia')} por revisar` }
                : item.id === 'fiados' && fiados.deben > 0
                  ? fiados.atrasados
                    ? { fondo: '#f28b82', tinta: '#3b0a06', texto: textoFiados }
                    : { fondo: '#fadadd', tinta: '#5c1a33', texto: textoFiados }
                : item.id === 'lector' && celulares > 0
                  ? { fondo: '#a6dcd4', tinta: '#1c1c1e', texto: celulares === 1 ? '1 celular conectado' : `${celulares} celulares conectados` }
                  : null;
          const relleno = isCollapsed && aviso && !isActive;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              title={isCollapsed ? (aviso ? `${item.label}: ${aviso.texto}` : item.label) : undefined}
              data-aviso={isCollapsed && aviso ? item.id : undefined}
              style={
                relleno
                  ? { backgroundColor: aviso.fondo }
                  : isCollapsed && aviso && isActive
                    ? { boxShadow: `inset 0 0 0 3px ${aviso.fondo}` }
                    : undefined
              }
              className={`relative flex items-center rounded-full text-[15px] transition-all cursor-pointer min-h-[48px] ${
                isCollapsed ? 'justify-center p-3' : 'justify-between px-5'
              } ${
                isActive
                  ? 'bg-[#a6dcd4] text-[#1c1c1e] font-bold'
                  : relleno
                    ? 'font-medium hover:brightness-95'
                    : 'bg-transparent text-[#4a4a52] font-medium hover:bg-[#f5f6fa] hover:text-[#1c1c1e]'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <span
                  className={`material-symbols-outlined text-[21px] ${isActive ? 'text-[#1c1c1e]' : relleno ? '' : 'text-[#5a5a62]'}`}
                  style={relleno ? { color: aviso.tinta } : undefined}
                >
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
              {!isCollapsed && item.id === 'transferencias' && porRevisar > 0 && (
                <span
                  title={`${plural(porRevisar, 'transferencia')} por revisar`}
                  className={`bg-[#f6d066] text-[#3d2e00] rounded-full font-mono font-bold ${isCollapsed ? 'w-2 h-2 p-0' : 'px-2 py-0.5 text-[10px]'}`}
                >
                  {!isCollapsed && porRevisar}
                </span>
              )}

              {/* Personas que deben fiado (rojo si alguien lleva 15 días o más sin pagar) */}
              {!isCollapsed && item.id === 'fiados' && fiados.deben > 0 && (
                <span
                  data-aviso-fiados
                  title={textoFiados}
                  className={`rounded-full font-mono font-bold px-2 py-0.5 text-[10px] flex items-center gap-1 ${
                    fiados.atrasados ? 'bg-[#f28b82] text-[#3b0a06]' : 'bg-[#fadadd] text-[#5c1a33]'
                  }`}
                >
                  {fiados.atrasados > 0 && <span className="material-symbols-outlined text-[12px] leading-none">schedule</span>}
                  {fiados.deben}
                </span>
              )}

              {/* Celulares conectados al lector */}
              {!isCollapsed && item.id === 'lector' && celulares > 0 && (
                <span
                  title={celulares === 1 ? '1 celular conectado' : `${celulares} celulares conectados`}
                  className={`bg-[#a6dcd4] text-[#1c1c1e] rounded-full font-mono font-bold ${isCollapsed ? 'w-2 h-2 p-0' : 'px-2 py-0.5 text-[10px]'}`}
                >
                  {!isCollapsed && celulares}
                </span>
              )}

              {/* Stock alert pill */}
              {!isCollapsed && item.id === 'inventario' && stockAlerts.length > 0 && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveAlertModal('stock_bajo');
                    setActiveTab('administracion');
                  }}
                  title={`${plural(stockAlerts.length, 'producto')} con pocas unidades`}
                  className={`bg-[#d9534f] text-white rounded-full font-mono font-bold cursor-pointer hover:scale-110 transition-transform ${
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
      <div className="pt-3 flex flex-col gap-2.5">
        <div className={`flex items-center gap-3 bg-[#f5f6fa] rounded-[28px] ${isCollapsed ? 'justify-center p-2' : 'px-3.5 py-3'}`}>
          {/* Avatar with hover pencil overlay and zoom click */}
          <div
            onClick={() => setIsAvatarModalOpen(true)}
            title="Haz clic para ver foto ampliada o cambiarla"
            className="relative w-[46px] h-[46px] rounded-full overflow-hidden bg-[#ffd8ed] text-[#1c1c1e] flex-shrink-0 cursor-pointer group/useravatar"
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
              className="absolute inset-0 bg-[#1c1c1e]/65 opacity-0 group-hover/useravatar:opacity-100 transition-opacity flex items-center justify-center text-white"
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
                <p className="font-semibold text-[15px] text-[#1c1c1e] truncate hover:text-[#2f7d7d] transition-colors">
                  {(currentUser?.nombre_completo || '').replace(/^doña\s+/i, '')}
                </p>
                <p className="text-[13px] text-[#6e6e76] capitalize truncate">
                  {currentUser?.rol}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          onClick={logout}
          title="Cerrar Sesión"
          className={`flex items-center justify-center gap-2 rounded-full bg-transparent hover:bg-[#ffdad6] hover:text-[#d9534f] text-[#6e6e76] font-semibold text-[13px] transition-colors cursor-pointer ${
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
