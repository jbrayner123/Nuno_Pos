import React from 'react';
import { InterruptorAtajos } from '../caja/partes/verAtajos';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { formatCOP } from '../../utils/formatters';
import { BotonRecordatorios } from './Recordatorios';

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
  const hoy = (() => {
    const t = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
    return t.charAt(0).toUpperCase() + t.slice(1).replace(',', '');
  })();

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-[#f5f6fa]/90 backdrop-blur-md border-b border-[#ecedf2] pl-4 pr-32 sm:pr-36 md:pl-7 md:pr-40 h-[76px] md:h-[86px] flex items-center justify-between gap-3 font-body">
      {/* Mobile toggle & Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center flex-shrink-0"
        >
          <span className="material-symbols-outlined text-xl">menu</span>
        </button>

        <div className="flex items-center gap-3.5 min-w-0">
          <h2 className="font-display font-semibold text-2xl md:text-[28px] text-[#1c1c1e] tracking-tight leading-tight truncate md:overflow-visible md:whitespace-nowrap md:shrink-0" title={currentTabInfo.subtitle}>
            {currentTabInfo.title}
          </h2>
          {/* La fecha solo en pantallas anchas: así el título nunca se corta */}
          <span className="hidden 2xl:inline-flex bg-white rounded-full px-4 py-2 text-sm font-medium text-[#1c1c1e] whitespace-nowrap">{hoy}</span>
        </div>
      </div>

      {/* Right Area: Turno Info, Alerts & Metrics */}
      <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
        {activeTab === 'caja' && (
          <div className="hidden xl:block">
            <InterruptorAtajos compacto />
          </div>
        )}
        {/* Turno Action button */}
        {isShiftOpen ? (
          <button
            onClick={onOpenShiftModal}
            className="bg-[#a6dcd4] hover:bg-[#8fcfc6] text-[#1c1c1e] rounded-full px-4 sm:px-5 h-11 text-[15px] font-semibold flex items-center gap-2 cursor-pointer"
            title="Ver detalles o cerrar turno"
          >
            <span className="w-[9px] h-[9px] rounded-full bg-[#489898] inline-block" />
            <span className="hidden sm:inline">Caja abierta</span>
            <span className="sm:hidden">Turno</span>
          </button>
        ) : (
          <button
            onClick={onOpenShiftModal}
            className="bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white rounded-full px-4 sm:px-5 h-11 text-[15px] font-semibold flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg">lock_open</span>
            <span>Abrir caja</span>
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
          className="relative bg-white hover:bg-[#fadadd] rounded-full h-11 min-w-11 px-2.5 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          title="Ver productos con pocas unidades"
        >
          <motion.span
            animate={stockAlerts.length > 0 ? { rotate: [0, -10, 10, -10, 0] } : {}}
            transition={{ repeat: Infinity, repeatDelay: 3, duration: 0.6 }}
            className="material-symbols-outlined text-[#1c1c1e] text-[22px]"
          >
            notifications
          </motion.span>
          <span className="font-mono text-xs font-bold hidden 2xl:inline">Alertas</span>
          {stockAlerts.length > 0 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 15 }}
              className="bg-[#d9534f] text-white text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full"
            >
              {stockAlerts.length}
            </motion.span>
          )}
        </motion.button>

        {/* Quick Debt Pill if there's active debt */}
        {totalFiados > 0 && currentUser?.rol === 'administrador' && (
          <div
            onClick={() => {}}
            className="hidden lg:flex items-center gap-1.5 bg-[#f6d066] rounded-full px-4 h-11 text-sm font-semibold text-[#1c1c1e]"
          >
            <span className="material-symbols-outlined text-sm">attach_money</span>
            <span>Fiados: {formatCOP(totalFiados)}</span>
          </div>
        )}

        {/* Recordatorios (Telegram, Windows y aquí), a la derecha de Fiados */}
        <BotonRecordatorios />
      </div>
    </header>
  );
};
