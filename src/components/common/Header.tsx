import React from 'react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { formatCOP } from '../../utils/formatters';

interface HeaderProps {
  onOpenShiftModal?: () => void;
  onOpenMobileMenu?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenShiftModal, onOpenMobileMenu }) => {
  const {
    activeTab,
    currentUser,
    turnoActual,
    stockAlerts,
    setActiveAlertModal,
    setActiveTab,
    getTotalSaldoFiadoPendiente,
  } = useApp();

  const tabTitles: Record<string, { title: string; subtitle: string; icon: string }> = {
    inventario: {
      title: 'Inventario',
      subtitle: 'Tus productos y cuántas unidades quedan',
      icon: 'inventory_2',
    },
    caja: {
      title: 'Caja',
      subtitle: 'Vende, cobra y cuadra la caja',
      icon: 'point_of_sale',
    },
    agenda: {
      title: 'Agenda',
      subtitle: 'Baños, cortes y citas de las mascotas',
      icon: 'calendar_month',
    },
    clientes: {
      title: 'Clientes',
      subtitle: 'Tus clientes, sus mascotas y lo que deben',
      icon: 'group',
    },
    fiados: {
      title: 'Fiados',
      subtitle: 'Quién te debe y cuánto',
      icon: 'payments',
    },
    cuadre: {
      title: 'Cuadre del día',
      subtitle: 'Lo que entró, lo que salió y si la caja cuadra',
      icon: 'calculate',
    },
    transferencias: {
      title: 'Transferencias',
      subtitle: 'Revisa si llegó la plata de cada transferencia',
      icon: 'account_balance',
    },
    dashboard: {
      title: 'Dashboard',
      subtitle: 'Cómo van las ventas, los baños y los gastos',
      icon: 'monitoring',
    },
    lector: {
      title: 'Lector celular',
      subtitle: 'Escanea con el celular y entra solo a la Caja',
      icon: 'barcode_reader',
    },
    administracion: {
      title: 'Administración',
      subtitle: 'Tu equipo, copias de seguridad y movimientos',
      icon: 'admin_panel_settings',
    },
  };

  const currentTabInfo = tabTitles[activeTab] || tabTitles.inventario;
  const isShiftOpen = turnoActual && turnoActual.estado === 'abierto';
  const totalFiados = getTotalSaldoFiadoPendiente();

  return (
    <header className="sticky top-0 z-30 bg-[#FBFBF9]/85 backdrop-blur-md pl-4 pr-32 sm:pr-36 md:pl-8 md:pr-40 py-4 md:py-5 flex items-center justify-between gap-3 font-body">
      {/* Mobile toggle & Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center flex-shrink-0"
        >
          <span className="material-symbols-outlined text-xl">menu</span>
        </button>

        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden sm:flex w-11 h-11 rounded-2xl bg-[#86f2e4]/40 items-center justify-center flex-shrink-0">
            <span className="material-symbols-outlined text-[#006a61] text-xl fill-1">
              {currentTabInfo.icon}
            </span>
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg sm:text-xl md:text-2xl text-[#006a61] tracking-tight leading-tight truncate">
              {currentTabInfo.title}
            </h2>
            <p className="text-xs text-[#0e1c2e]/55 hidden md:block truncate mt-0.5">
              {currentTabInfo.subtitle}
            </p>
          </div>
        </div>
      </div>

      {/* Right Area: Turno Info, Alerts & Metrics */}
      <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
        {/* Turno Action button */}
        {isShiftOpen ? (
          <button
            onClick={onOpenShiftModal}
            className="bg-[#86f2e4]/60 hover:bg-[#86f2e4] text-[#00201d] rounded-full px-3 sm:px-4 py-2 font-mono text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Ver detalles o cerrar turno"
          >
            <span className="w-2 h-2 rounded-full bg-[#006a61] inline-block" />
            <span className="hidden sm:inline">Caja abierta</span>
            <span className="sm:hidden">Turno</span>
          </button>
        ) : (
          <button
            onClick={onOpenShiftModal}
            className="bg-[#ffdad6] hover:bg-[#ffb4ab] text-[#93000a] rounded-full px-3 sm:px-4 py-2 font-mono text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-xs">lock_open</span>
            <span>Abrir Caja</span>
          </button>
        )}

        {/* Stock Alert simulation launcher button with Spring Motion */}
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.93 }}
          transition={{ type: 'spring', stiffness: 400, damping: 17 }}
          onClick={() => {
            setActiveAlertModal('stock_bajo');
            setActiveTab('administracion');
          }}
          className="relative bg-white hover:bg-[#fbcfe8] rounded-full p-2 sm:px-3.5 sm:py-2 shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
          title="Ver productos con pocas unidades"
        >
          <motion.span
            animate={stockAlerts.length > 0 ? { rotate: [0, -10, 10, -10, 0] } : {}}
            transition={{ repeat: Infinity, repeatDelay: 3, duration: 0.6 }}
            className="material-symbols-outlined text-[#765469] text-base fill-1"
          >
            notifications
          </motion.span>
          <span className="font-mono text-xs font-bold hidden 2xl:inline">Alertas</span>
          {stockAlerts.length > 0 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 15 }}
              className="bg-[#ba1a1a] text-white text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full"
            >
              {stockAlerts.length}
            </motion.span>
          )}
        </motion.button>

        {/* Quick Debt Pill if there's active debt */}
        {totalFiados > 0 && currentUser?.rol === 'administrador' && (
          <div
            onClick={() => {}}
            className="hidden lg:flex items-center gap-1.5 bg-[#f8db42]/70 rounded-full px-4 py-2 font-mono text-xs font-semibold text-[#0e1c2e]"
          >
            <span className="material-symbols-outlined text-sm">attach_money</span>
            <span>Fiados: {formatCOP(totalFiados)}</span>
          </div>
        )}
      </div>
    </header>
  );
};
