import React, { useState, useEffect } from 'react';
import { textoMovimiento } from '../../utils/textoMovimiento';
import { AjustesCuadre } from './AjustesCuadre';
import { AjustesTelegram } from './AjustesTelegram';
import { Destacado, tarjeta } from '../cuadre/piezasVisuales';
import { avisosPrendidos } from '../../utils/avisosTelegram';
import { CopiasAutomaticas } from './CopiasAutomaticas';
import { ReciboImpresora } from './ReciboImpresora';
import { CajonMonedero } from './CajonMonedero';
import { DetalleCierre } from './DetalleCierre';
import { gananciaDe } from '../../utils/ganancia';
import { useApp } from '../../context/AppContext';
import { Role, TurnoCaja, Empleado } from '../../types';
import { formatCOP, formatDateConHora, formatHoraSolo, formatFechaLegible, formatDuracionTurno, formatDateCorto } from '../../utils/formatters';
import { MascotBadge } from '../common/MascotBadge';
import { esAdmin, tieneAccesoTotal } from '../../utils/permissions';
import { AvatarModal } from '../common/AvatarModal';
import { confirmar } from '../../utils/dialogos';

export const AdminView: React.FC = () => {
  const {
    empleados,
    addEmpleado,
    toggleEmpleadoActivo,
    auditoria,
    activeAlertModal,
    setActiveAlertModal,
    stockAlerts,
    productos,
    categorias,
    setActiveTab,
    turnos,
    ventas,
    devoluciones,
    clientes,
    exportarCopiaSeguridad,
    importarCopiaSeguridad,
    currentUser,
    configuracion,
    updateConfiguracion,
  } = useApp();
  const [nuevoPin, setNuevoPin] = useState('');

  // Access levels: owners see everything; other admins only their own closing of today;
  // cashiers get no backups and no cash closings.
  const isAdminUser = esAdmin(currentUser);
  const isOwner = tieneAccesoTotal(currentUser);

  // Employee Form State
  const [empNombre, setEmpNombre] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empUsername, setEmpUsername] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empRol, setEmpRol] = useState<Role>('cajero');

  // Backup state
  const [backupStatus, setBackupStatus] = useState<{ tipo: 'success' | 'error'; texto: string } | null>(null);
  const [selectedAvatarEmp, setSelectedAvatarEmp] = useState<Empleado | null>(null);
  const [isEmpModalOpen, setIsEmpModalOpen] = useState(false);

  // Sidebar "Agregar al equipo" button
  useEffect(() => {
    const onQuick = (e: Event) => {
      if ((e as CustomEvent).detail === 'administracion') setIsEmpModalOpen(true);
    };
    window.addEventListener('nuno:quick-action', onQuick);
    return () => window.removeEventListener('nuno:quick-action', onQuick);
  }, []);

  // Sub-tabs
  const [activeAdminTab, setActiveAdminTab] = useState<'operaciones' | 'cajas' | 'alertas'>('operaciones');
  const [alertSubTab, setAlertSubTab] = useState<'stock_bajo' | 'agotados' | 'plantillas'>('stock_bajo');
  const [expandedProdId, setExpandedProdId] = useState<string | null>(null);

  // El botón de alertas (arriba o en el menú) abre esta pestaña
  useEffect(() => {
    if (!activeAlertModal) return;
    setActiveAdminTab('alertas');
    setAlertSubTab(activeAlertModal === 'agotado' ? 'agotados' : 'stock_bajo');
    setActiveAlertModal(null);
  }, [activeAlertModal, setActiveAlertModal]);

  // Cajas History Admin State
  const [filtroPeriodoCajas, setFiltroPeriodoCajas] = useState<'todos' | 'hoy' | 'ayer' | 'semana'>('todos');
  const [cajaSearch, setCajaSearch] = useState('');
  const [selectedTurnoDetail, setSelectedTurnoDetail] = useState<TurnoCaja | null>(null);
  const [selectedTurnoObs, setSelectedTurnoObs] = useState<TurnoCaja | null>(null);

  // Filtered turnos by period & search query
  const visibleTurnos = isOwner
    ? turnos
    : isAdminUser
    ? turnos.filter(
        (t) => t.empleado_id === currentUser?.id && new Date(t.abierto_en).toDateString() === new Date().toDateString()
      )
    : [];

  const filteredTurnos = visibleTurnos.filter((t) => {
    // Period filter
    const date = new Date(t.abierto_en);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (filtroPeriodoCajas === 'hoy' && !isToday) return false;

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = date.toDateString() === yesterday.toDateString();
    if (filtroPeriodoCajas === 'ayer' && !isYesterday) return false;

    if (filtroPeriodoCajas === 'semana') {
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
      if (date < sevenDaysAgo) return false;
    }

    // Search filter
    if (cajaSearch.trim()) {
      const q = cajaSearch.toLowerCase().trim();
      const emp = empleados.find((e) => e.id === t.empleado_id);
      const empName = emp ? emp.nombre_completo.toLowerCase() : '';
      const turnoId = t.id.toLowerCase();
      return turnoId.includes(q) || empName.includes(q);
    }

    return true;
  });

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTurnoDetail(null);
        setSelectedTurnoObs(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const lowStockProds = productos.filter((p) => p.activo && p.stock_actual > 0 && p.stock_actual <= p.stock_minimo);
  const outOfStockProds = productos.filter((p) => p.activo && p.stock_actual === 0);

  const getCategory = (catId: string) =>
    categorias.find((c) => c.id === catId) || {
      nombre: 'General',
      color_etiqueta: '#f2f3f8',
    };

  const activeEmployees = empleados.filter((e) => e.activo);

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empNombre.trim() || !/^\d{4}$/.test(empPassword)) return;
    const cleanEmail = empEmail.trim() || `${empNombre.toLowerCase().replace(/\s+/g, '.')}@nunopetshop.com`;
    addEmpleado({
      nombre_completo: empNombre.trim(),
      email: cleanEmail,
      rol: empRol,
      username: empUsername.trim().toLowerCase() || undefined,
      password: empPassword,
    });
    setEmpNombre('');
    setEmpEmail('');
    setEmpUsername('');
    setEmpPassword('');
  };

  const handleBackupExport = async () => {
    const res = await exportarCopiaSeguridad();
    if (res.cancelado) return;
    setBackupStatus(
      res.success
        ? { tipo: 'success', texto: 'Copia de seguridad guardada (.zip con datos e imágenes).' }
        : { tipo: 'error', texto: res.error || 'No se pudo guardar la copia de seguridad.' }
    );
    setTimeout(() => setBackupStatus(null), 6000);
  };

  const handleBackupImport = async () => {
    const ok = await confirmar(
      'Esto reemplazará todos los datos de este equipo por los del respaldo. Se guardará una copia de los actuales.',
      { titulo: '¿Cargar la copia de seguridad?', aceptar: 'Sí, cargar', peligro: true }
    );
    if (!ok) return;
    const res = await importarCopiaSeguridad();
    if (res.cancelado) return;
    if (!res.success) {
      setBackupStatus({ tipo: 'error', texto: res.error || 'No se pudo recuperar la copia de seguridad.' });
      setTimeout(() => setBackupStatus(null), 7000);
    }
    // Si sale bien se cierra la sesión y se vuelve a entrar con los datos recuperados
  };

  const card = tarjeta;
  const field =
    'w-full h-11 rounded-2xl bg-[#f5f6fa] border border-[#ecedf2] px-4 text-sm text-[#1c1c1e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#a6dcd4] transition-colors';
  const label = 'text-xs font-semibold text-gray-500 mb-1.5 block';
  const cardTitle = (icon: string, title: string, tint: string, extra?: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tint}`}>
          <span className="material-symbols-outlined text-xl">{icon}</span>
        </span>
        <h3 className="font-display font-bold text-[17px] text-[#1c1c1e] truncate">{title}</h3>
      </div>
      {extra}
    </div>
  );
  const initialsOf = (name: string) =>
    name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

  const tabs: { id: 'operaciones' | 'cajas' | 'alertas'; label: string; icon: string; count?: number; alert?: boolean }[] = [
    { id: 'operaciones', label: 'Equipo y movimientos', icon: 'badge' },
    { id: 'cajas', label: 'Cierres de caja', icon: 'account_balance_wallet', count: visibleTurnos.length },
    { id: 'alertas', label: 'Avisos de stock', icon: 'notifications_active', count: stockAlerts.length, alert: stockAlerts.length > 0 },
  ];

  const renderStockList = (list: typeof productos, agotado: boolean) =>
    list.length === 0 ? (
      <div className="py-12 flex flex-col items-center gap-2 text-center">
        <span className="w-14 h-14 rounded-full bg-[#dcfce7] text-[#15803d] flex items-center justify-center">
          <span className="material-symbols-outlined text-3xl">check_circle</span>
        </span>
        <p className="font-semibold text-[#1c1c1e]">{agotado ? 'No hay nada agotado' : 'Todo tiene buen stock'}</p>
      </div>
    ) : (
      <div className="flex flex-col gap-2">
        {list.map((prod) => {
          const isExpanded = expandedProdId === prod.id;
          const cat = getCategory(prod.categoria_id);
          const percent = Math.min(100, Math.round((prod.stock_actual / Math.max(1, prod.stock_minimo)) * 100));
          return (
            <div
              key={prod.id}
              className={`rounded-2xl border transition-colors ${
                isExpanded ? 'border-[#dcdaf2] bg-[#f5f6fa]' : 'border-[#ecedf2] bg-white hover:bg-[#f5f6fa]'
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedProdId(isExpanded ? null : prod.id)}
                className="w-full p-3 flex items-center gap-3 text-left cursor-pointer"
              >
                <div className="w-12 h-12 rounded-xl bg-[#f5f6fa] overflow-hidden shrink-0 flex items-center justify-center">
                  {prod.imagen_url ? (
                    <img src={prod.imagen_url} alt={prod.nombre} className="w-full h-full object-cover" />
                  ) : (
                    <MascotBadge type={agotado ? 'cat' : 'dog'} size="sm" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-semibold text-sm text-[#1c1c1e] truncate">{prod.nombre}</h4>
                    <span
                      style={{ backgroundColor: cat.color_etiqueta }}
                      className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-[#1c1c1e]"
                    >
                      {cat.nombre}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 w-28 rounded-full bg-[#e8e9ef] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${agotado ? 'bg-[#ef4444]' : 'bg-[#f6d066]'}`}
                        style={{ width: `${agotado ? 100 : percent}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-gray-500">Mínimo {prod.stock_minimo}</span>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                    agotado ? 'bg-[#ffdad6] text-[#d9534f]' : 'bg-[#fef9c3] text-[#854d0e]'
                  }`}
                >
                  {agotado ? 'Agotado' : `Quedan ${prod.stock_actual}`}
                </span>
                <span className={`material-symbols-outlined text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}>
                  expand_more
                </span>
              </button>

              {isExpanded && (
                <div className="px-3 pb-3 flex flex-col md:flex-row gap-4">
                  <div className="w-full md:w-36 h-36 rounded-2xl bg-white overflow-hidden shrink-0 flex items-center justify-center">
                    {prod.imagen_url ? (
                      <img src={prod.imagen_url} alt={prod.nombre} className="w-full h-full object-cover" />
                    ) : (
                      <MascotBadge type={agotado ? 'cat' : 'dog'} size="lg" />
                    )}
                  </div>
                  <div className="flex-1 flex flex-col gap-3 min-w-0">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { k: 'Precio', v: formatCOP(prod.precio_venta), c: 'text-[#2f7d7d]' },
                        { k: 'Te costó', v: formatCOP(prod.costo || prod.precio_compra || 0), c: 'text-[#1c1c1e]' },
                        { k: 'Proveedor', v: prod.proveedor || 'Sin proveedor', c: 'text-[#1c1c1e]' },
                        { k: 'Código', v: prod.codigo_barras || 'Sin código', c: 'text-[#1c1c1e]' },
                      ].map((d) => (
                        <div key={d.k} className="rounded-xl bg-white border border-[#ecedf2] px-3 py-2 min-w-0">
                          <span className="text-[11px] text-gray-500 block">{d.k}</span>
                          <strong className={`text-sm truncate block ${d.c}`}>{d.v}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('inventario')}
                        className={`px-4 py-2 rounded-full text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                          agotado ? 'bg-[#d9534f] hover:bg-[#93000a] text-white' : 'bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white'
                        }`}
                      >
                        <span className="material-symbols-outlined text-base">inventory_2</span>
                        Reponer en Inventario
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );

  return (
    <div className="flex flex-col gap-6 font-body">
      {/* Section tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-full bg-white border border-[#ecedf2] shadow-sm self-start max-w-full overflow-x-auto">
        {tabs.filter((t) => t.id !== 'cajas' || isAdminUser).map((t) => {
          const isActive = activeAdminTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveAdminTab(t.id)}
              className={`px-4 py-2 rounded-full text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                isActive ? 'bg-[#a6dcd4] text-[#1c1c1e]' : 'text-gray-500 hover:text-[#1c1c1e] hover:bg-[#f5f6fa]'
              }`}
            >
              <span className="material-symbols-outlined text-lg">{t.icon}</span>
              {t.label}
              {t.count !== undefined && (
                <span
                  className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                    t.alert ? 'bg-[#d9534f] text-white' : isActive ? 'bg-white/70 text-[#1c1c1e]' : 'bg-[#e8e9ef] text-gray-600'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Backup status */}
      {backupStatus && (
        <div
          className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-sm font-semibold ${
            backupStatus.tipo === 'success' ? 'bg-[#dcfce7] text-[#166534]' : 'bg-[#ffdad6] text-[#d9534f]'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">
              {backupStatus.tipo === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{backupStatus.texto}</span>
          </div>
          <button onClick={() => setBackupStatus(null)} className="w-7 h-7 rounded-full hover:bg-white/60 flex items-center justify-center cursor-pointer">
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>
      )}

      {/* TAB: EQUIPO Y MOVIMIENTOS */}
      {activeAdminTab === 'operaciones' && (
        <div className="flex flex-col gap-6">
          {/* Resumen de colores */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <Destacado fondo="#b8b5e1" chip="#ffffff" icono="badge" titulo="Equipo" valor={String(activeEmployees.length)} nota={activeEmployees.length === 1 ? 'persona activa' : 'personas activas'} />
            <Destacado fondo="#a6dcd4" chip="#ffffff" icono="history" titulo="Movimientos" valor={String(auditoria.length)} nota="Lo que ha pasado en la tienda" />
            {isAdminUser && (
              <button type="button" onClick={() => setActiveAdminTab('cajas')} className="text-left rounded-[30px] cursor-pointer transition-transform hover:-translate-y-0.5">
                <Destacado fondo="#1c1c1e" tinta="#ffffff" chip="#a6dcd4" icono="account_balance_wallet" titulo="Cierres de caja" valor={String(visibleTurnos.length)} nota="Toca para verlos" />
              </button>
            )}
            <button type="button" onClick={() => setActiveAdminTab('alertas')} className="text-left rounded-[30px] cursor-pointer transition-transform hover:-translate-y-0.5">
              <Destacado
                fondo={stockAlerts.length ? '#fadadd' : '#d8f5ef'}
                chip="#ffffff"
                icono={stockAlerts.length ? 'notifications_active' : 'verified'}
                titulo="Avisos de stock"
                valor={String(stockAlerts.length)}
                nota={stockAlerts.length ? 'Productos por revisar · toca para verlos' : 'Todo con unidades'}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className={`${isAdminUser ? 'lg:col-span-8' : 'lg:col-span-12'} flex flex-col gap-6`}>
            {/* Team */}
            <section className={`${card} p-5 flex flex-col gap-4`}>
              {cardTitle(
                'badge',
                'Equipo',
                'bg-[#b8b5e1] text-[#1c1c1e]',
                <span className="rounded-full bg-[#f5f6fa] px-3 py-1 text-xs font-semibold text-gray-600">
                  {activeEmployees.length} activos
                </span>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {empleados.map((emp) => (
                  <div
                    key={emp.id}
                    className={`rounded-2xl border border-[#ecedf2] p-3 flex items-center gap-3 ${
                      emp.activo ? 'bg-[#fbfcfe]' : 'bg-[#f5f6fa] opacity-60'
                    }`}
                  >
                    <div
                      onClick={() => (isOwner || emp.id === currentUser?.id) && setSelectedAvatarEmp(emp)}
                      className={`w-12 h-12 rounded-full flex items-center justify-center font-display font-bold text-sm shrink-0 overflow-hidden relative group/avatar ${(isOwner || emp.id === currentUser?.id) ? 'cursor-pointer' : ''} ${
                        emp.rol === 'administrador' ? 'bg-[#a6dcd4]' : 'bg-[#fadadd]'
                      }`}
                      title={isOwner || emp.id === currentUser?.id ? 'Ver o cambiar foto' : emp.nombre_completo}
                    >
                      {emp.avatar_url ? (
                        <img
                          src={emp.avatar_url}
                          alt={emp.nombre_completo}
                          className="w-full h-full object-cover transition-transform group-hover/avatar:scale-110"
                        />
                      ) : (
                        initialsOf(emp.nombre_completo)
                      )}
                      {(isOwner || emp.id === currentUser?.id) && (
                      <div className="absolute inset-0 bg-[#1c1c1e]/55 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <span className="material-symbols-outlined text-sm">edit</span>
                      </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-semibold text-sm text-[#1c1c1e] truncate">{emp.nombre_completo}</h4>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            emp.rol === 'administrador' ? 'bg-[#a6dcd4]/50 text-[#1c1c1e]' : 'bg-[#fadadd]/70 text-[#765469]'
                          }`}
                        >
                          {emp.rol === 'administrador' ? 'Administrador' : 'Cajero'}
                        </span>
                        {emp.username && <span className="text-[11px] text-gray-400 truncate">@{emp.username}</span>}
                      </div>
                    </div>
                    {/* Only owners can turn accounts on/off, never their own */}
                    {isOwner && emp.id !== currentUser?.id && (
                      <button
                        onClick={() => toggleEmpleadoActivo(emp.id)}
                        title={emp.activo ? 'Desactivar' : 'Reactivar'}
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          emp.activo
                            ? 'text-gray-400 hover:bg-[#ffdad6] hover:text-[#d9534f]'
                            : 'bg-[#dcfce7] text-[#15803d] hover:bg-[#bbf7d0]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-lg">{emp.activo ? 'person_off' : 'check'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Activity log */}
            <section className={`${card} p-5 flex flex-col gap-4`}>
              {cardTitle(
                'receipt_long',
                'Movimientos',
                'bg-[#fadadd] text-[#1c1c1e]',
                <span className="rounded-full bg-[#f5f6fa] px-3 py-1 text-xs font-semibold text-gray-600">
                  {auditoria.length}
                </span>
              )}
              {auditoria.length === 0 ? (
                <div className="py-10 flex flex-col items-center gap-2 text-center">
                  <span className="material-symbols-outlined text-4xl text-gray-300">history</span>
                  <p className="text-sm text-gray-500">Aún no hay movimientos</p>
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-[#eef0f4] max-h-[560px] overflow-y-auto -mr-2 pr-2 [scrollbar-width:thin]">
                  {auditoria.map((aud) => {
                    const isNegative = aud.monto !== undefined && aud.monto < 0;
                    return (
                      <div key={aud.id} className="py-3 flex items-center gap-3">
                        <span className="w-9 h-9 rounded-full bg-[#f2f3f8] text-[#1c1c1e] text-xs font-bold flex items-center justify-center shrink-0">
                          {initialsOf(aud.empleado_nombre || '?')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#1c1c1e] leading-snug">{textoMovimiento(aud.detalle)}</p>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {aud.empleado_nombre} · {formatDateConHora(aud.creado_en)}
                          </p>
                        </div>
                        {aud.monto !== undefined && (
                          <span
                            className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                              isNegative ? 'bg-[#ffdad6] text-[#d9534f]' : 'bg-[#dcfce7] text-[#166534]'
                            }`}
                          >
                            {formatCOP(aud.monto)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
            </div>
            {isAdminUser && (
              <div className="lg:col-span-4 flex flex-col gap-6">
            {/* Backup (admins only) */}
            <section className={`${card} p-5 flex flex-col gap-4`}>
              {cardTitle('save', 'Copia de seguridad', 'bg-[#a6dcd4] text-[#1c1c1e]')}
              <p className="text-sm text-gray-500 leading-relaxed">
                Guarda todo en un archivo .zip: productos con sus fotos, ventas, clientes, fiados, citas y equipo.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleBackupExport}
                  className="w-full py-2.5 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] text-[#1c1c1e] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">download</span>
                  Guardar copia
                </button>
                <button
                  type="button"
                  onClick={handleBackupImport}
                  className="w-full py-2.5 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] text-[#1c1c1e] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">upload_file</span>
                  Recuperar desde una copia
                </button>
              </div>
            </section>

            <CopiasAutomaticas />
              </div>
            )}
          </div>

          {isAdminUser && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3 px-1">
                <span className="w-10 h-10 rounded-full bg-[#1c1c1e] text-white flex items-center justify-center">
                  <span className="material-symbols-outlined text-xl">tune</span>
                </span>
                <div>
                  <h2 className="font-display font-bold text-xl text-[#1c1c1e] leading-tight">Ajustes del programa</h2>
                  <p className="text-xs text-gray-500">Impresora, cajón, PIN, base de la caja y Nuno-Baños</p>
                </div>
              </div>
              <div className="columns-1 md:columns-2 2xl:columns-3 gap-6 [&>*]:break-inside-avoid [&>*]:mb-6">
                <ReciboImpresora />
                <CajonMonedero />
            {/* Fiados PIN for cashiers */}
            <section className={`${card} p-5 flex flex-col gap-4`}>
              {cardTitle('lock', 'PIN de fiados', 'bg-[#f6d066] text-[#1c1c1e]')}
              <p className="text-sm text-gray-500 leading-relaxed">
                Los cajeros lo escriben para entrar a Fiados.
                {!configuracion?.pin_fiados && ' Ahora es 1234: cámbialo.'}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (nuevoPin.length < 4) return;
                  updateConfiguracion({ pin_fiados: nuevoPin });
                  setNuevoPin('');
                  setBackupStatus({ tipo: 'success', texto: 'PIN de fiados cambiado.' });
                  setTimeout(() => setBackupStatus(null), 4000);
                }}
                className="flex gap-2"
              >
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  minLength={4}
                  maxLength={8}
                  required
                  value={nuevoPin}
                  onChange={(e) => setNuevoPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="Nuevo PIN"
                  title="De 4 a 8 números"
                  className={`${field} flex-1 tracking-widest`}
                />
                <button
                  type="submit"
                  className="px-4 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white text-sm font-semibold cursor-pointer shrink-0"
                >
                  Guardar
                </button>
              </form>
            </section>

                <AjustesCuadre />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: AVISOS DE STOCK */}
      {activeAdminTab === 'alertas' && (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {([
              { id: 'stock_bajo', label: 'Quedan pocos', value: lowStockProds.length, icon: 'warning', tint: 'bg-[#fef9c3] text-[#854d0e]', ring: 'ring-[#f6d066]' },
              { id: 'agotados', label: 'Agotados', value: outOfStockProds.length, icon: 'error', tint: 'bg-[#ffdad6] text-[#d9534f]', ring: 'ring-[#fca5a5]' },
              { id: 'plantillas', label: 'Avisos por Telegram', value: Object.values(avisosPrendidos(configuracion.telegram_avisos)).filter(Boolean).length, icon: 'send', tint: 'bg-[#229ED9]/15 text-[#1c7fb3]', ring: 'ring-[#229ED9]' },
            ] as const).map((s) => {
              const isActive = alertSubTab === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setAlertSubTab(s.id);
                    setExpandedProdId(null);
                  }}
                  className={`${card} p-4 flex items-center gap-4 text-left cursor-pointer transition-all ${
                    isActive ? `ring-2 ${s.ring}` : 'hover:-translate-y-0.5'
                  }`}
                >
                  <span className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${s.tint}`}>
                    <span className="material-symbols-outlined text-2xl">{s.icon}</span>
                  </span>
                  <span>
                    <span className="block text-xs font-semibold text-gray-500">{s.label}</span>
                    <span className="block font-display font-bold text-2xl text-[#1c1c1e]">{s.value}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <section className={`${card} p-5 flex flex-col gap-4`}>
            {alertSubTab !== 'plantillas' ? (
              <>
                {cardTitle(
                  alertSubTab === 'agotados' ? 'error' : 'warning',
                  alertSubTab === 'agotados' ? 'Agotados' : 'Quedan pocos',
                  alertSubTab === 'agotados' ? 'bg-[#ffdad6] text-[#d9534f]' : 'bg-[#fef9c3] text-[#854d0e]',
                  <button
                    type="button"
                    onClick={() => setActiveTab('inventario')}
                    className="px-4 py-2 rounded-full bg-[#f5f6fa] hover:bg-[#a6dcd4]/50 text-sm font-semibold text-[#1c1c1e] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    Ir a Inventario
                    <span className="material-symbols-outlined text-base">arrow_forward</span>
                  </button>
                )}
                {alertSubTab === 'agotados'
                  ? renderStockList(outOfStockProds, true)
                  : renderStockList(lowStockProds, false)}
              </>
            ) : (
              <>
                <AjustesTelegram />
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB: CIERRES DE CAJA */}
      {activeAdminTab === 'cajas' && isAdminUser && (() => {
        const difTotal = visibleTurnos.reduce((acc, t) => acc + (t.diferencia || 0), 0);
        const exactos = visibleTurnos.filter((t) => (t.diferencia || 0) === 0).length;
        // Ganancia de las ventas de las cajas que se están viendo (precio menos costo)
        const idsTurnos = new Set(visibleTurnos.map((t) => t.id));
        const gan = gananciaDe(ventas.filter((v) => idsTurnos.has(v.turno_id)), productos, '0000-01-01', '9999-12-31', devoluciones);
        const stats = [
          {
            label: 'Cierres',
            value: String(visibleTurnos.length),
            sub: `${visibleTurnos.filter((t) => t.estado === 'abierto').length} abierta · ${visibleTurnos.filter((t) => t.estado === 'cerrado').length} cerradas`,
            icon: 'history',
            tint: 'bg-[#dcdaf2]/60 text-[#1c1c1e]',
            color: 'text-[#1c1c1e]',
          },
          {
            label: 'Cuadraron exacto',
            value: `${exactos} de ${visibleTurnos.length}`,
            sub: visibleTurnos.length > 0 ? `${Math.round((exactos / visibleTurnos.length) * 100)}% sin diferencias` : 'Sin cierres',
            icon: 'verified',
            tint: 'bg-[#dcfce7] text-[#15803d]',
            color: 'text-[#15803d]',
          },
          {
            label: 'Ganancia',
            value: formatCOP(gan.ganancia),
            sub: gan.sinCosto > 0 ? `${formatCOP(Math.round(gan.sinCosto))} sin costo aparte` : 'Lo vendido menos lo que costó',
            icon: 'savings',
            tint: 'bg-[#fef9c3] text-[#854d0e]',
            color: 'text-[#2f7d7d]',
          },
          {
            label: 'Diferencia total',
            value: difTotal === 0 ? '$0' : difTotal > 0 ? `+${formatCOP(difTotal)}` : formatCOP(difTotal),
            sub: difTotal === 0 ? 'Todo cuadra' : difTotal > 0 ? 'Sobró plata' : 'Faltó plata',
            icon: difTotal === 0 ? 'check_circle' : difTotal > 0 ? 'arrow_upward' : 'arrow_downward',
            tint: difTotal === 0 ? 'bg-[#dcfce7] text-[#15803d]' : difTotal > 0 ? 'bg-[#fef9c3] text-[#854d0e]' : 'bg-[#ffdad6] text-[#d9534f]',
            color: difTotal === 0 ? 'text-[#15803d]' : difTotal > 0 ? 'text-[#854d0e]' : 'text-[#d9534f]',
          },
        ];

        return (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {stats.map((s) => (
                <div key={s.label} className={`${card} p-4 flex items-center gap-4`}>
                  <span className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${s.tint}`}>
                    <span className="material-symbols-outlined text-2xl">{s.icon}</span>
                  </span>
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold text-gray-500">{s.label}</span>
                    <span className={`block font-display font-bold text-xl truncate ${s.color}`}>{s.value}</span>
                    <span className="block text-[11px] text-gray-500 truncate">{s.sub}</span>
                  </div>
                </div>
              ))}
            </div>

            <section className={`${card} flex flex-col overflow-hidden`}>
              <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#e8e9ef]">
                <div className="flex gap-1 p-1 rounded-full bg-[#f5f6fa]">
                  {[
                    { id: 'todos', label: 'Todas' },
                    { id: 'hoy', label: 'Hoy' },
                    { id: 'ayer', label: 'Ayer' },
                    { id: 'semana', label: 'Esta semana' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltroPeriodoCajas(f.id as any)}
                      className={`px-3.5 py-1.5 rounded-full text-sm font-semibold cursor-pointer transition-all ${
                        filtroPeriodoCajas === f.id ? 'bg-white text-[#2f7d7d] shadow-sm' : 'text-gray-500 hover:text-[#1c1c1e]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-72">
                  <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-lg pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={cajaSearch}
                    onChange={(e) => setCajaSearch(e.target.value)}
                    placeholder="Busca por persona o número..."
                    className={`${field} pl-10 pr-9`}
                  />
                  {cajaSearch && (
                    <button
                      type="button"
                      onClick={() => setCajaSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-[#e8e9ef] text-gray-400 flex items-center justify-center"
                    >
                      <span className="material-symbols-outlined text-sm">close</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[860px]">
                  <thead>
                    <tr className="bg-[#f5f6fa] text-xs font-semibold text-gray-500 whitespace-nowrap">
                      <th className="px-4 py-3">Caja</th>
                      <th className="px-4 py-3">Horario</th>
                      <th className="px-4 py-3">Quién</th>
                      <th className="px-4 py-3 text-right">Empezó con</th>
                      <th className="px-4 py-3 text-right">Debía haber</th>
                      <th className="px-4 py-3 text-right">Se contó</th>
                      <th className="px-4 py-3 text-center">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTurnos.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center text-gray-500">
                          No hay cierres para este filtro
                        </td>
                      </tr>
                    ) : (
                      filteredTurnos.map((t) => {
                        const dif = t.diferencia || 0;
                        const emp = empleados.find((e) => e.id === t.empleado_id);
                        const cajeroNombre = emp ? emp.nombre_completo : 'Cajero';
                        return (
                          <tr key={t.id} className="border-t border-[#e8e9ef] hover:bg-[#f5f6fa] transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTurnoDetail(t)}
                                  title="Ver el cierre completo"
                                  className="font-semibold text-[#1c1c1e] hover:text-[#2f7d7d] flex items-center gap-1 cursor-pointer group whitespace-nowrap"
                                >
                                  Caja del {formatDateCorto(t.abierto_en)}
                                  <span className="material-symbols-outlined text-sm text-gray-400 group-hover:text-[#2f7d7d]">open_in_new</span>
                                </button>
                                {t.estado === 'abierto' ? (
                                  <span className="rounded-full bg-[#dcfce7] text-[#15803d] px-2 py-0.5 text-[11px] font-semibold flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#15803d] animate-pulse" />
                                    Abierta
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-[#f5f6fa] text-gray-500 px-2 py-0.5 text-[11px] font-semibold">Cerrada</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="block font-semibold text-[#1c1c1e]">{formatFechaLegible(t.abierto_en)}</span>
                              <span className="block text-xs text-gray-500 whitespace-nowrap">
                                {formatHoraSolo(t.abierto_en)} → {t.cerrado_en ? formatHoraSolo(t.cerrado_en) : 'ahora'}
                                {' · '}
                                {formatDuracionTurno(t.abierto_en, t.cerrado_en || undefined)}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="w-8 h-8 rounded-full bg-[#a6dcd4]/50 text-[#1c1c1e] text-[11px] font-bold flex items-center justify-center shrink-0">
                                  {initialsOf(cajeroNombre)}
                                </span>
                                <span className="font-semibold text-[#1c1c1e]">{cajeroNombre}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right text-gray-600">{formatCOP(t.monto_inicial)}</td>
                            <td className="px-4 py-3 text-right text-gray-600">
                              {t.efectivo_esperado !== undefined ? formatCOP(t.efectivo_esperado) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-[#2f7d7d]">
                              {t.efectivo_contado !== undefined ? formatCOP(t.efectivo_contado) : '—'}
                            </td>
                            <td className="px-4 py-3 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedTurnoObs(t)}
                                title={t.notas_cierre ? `Notas: "${t.notas_cierre}"` : 'Ver notas y cuadre'}
                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                                  t.estado === 'abierto'
                                    ? 'bg-[#eff6ff] text-[#1e40af] hover:bg-[#dbeafe]'
                                    : dif === 0
                                    ? 'bg-[#dcfce7] text-[#166534] hover:bg-[#bbf7d0]'
                                    : dif > 0
                                    ? 'bg-[#fef9c3] text-[#854d0e] hover:bg-[#fef08a]'
                                    : 'bg-[#ffdad6] text-[#d9534f] hover:bg-[#fecaca]'
                                }`}
                              >
                                <span className="material-symbols-outlined text-sm">
                                  {t.estado === 'abierto' ? 'sync' : dif === 0 ? 'check_circle' : dif > 0 ? 'arrow_upward' : 'arrow_downward'}
                                </span>
                                {t.estado === 'abierto'
                                  ? 'En curso'
                                  : dif === 0
                                  ? 'Exacto'
                                  : dif > 0
                                  ? `Sobró ${formatCOP(dif)}`
                                  : `Faltó ${formatCOP(Math.abs(dif))}`}
                                {t.notas_cierre && <span className="material-symbols-outlined text-sm">comment</span>}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        );
      })()}

      {/* ADD TEAM MEMBER WINDOW (opened from the sidebar button) */}
      {isEmpModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsEmpModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/55 backdrop-blur-sm p-4 cursor-pointer"
        >
          <div className="w-full max-w-md bg-white rounded-[28px] neo-shadow-xl p-6 flex flex-col gap-4 cursor-default">
            {cardTitle(
              'person_add',
              'Agregar al equipo',
              'bg-[#fadadd]/60 text-[#765469]',
              <button
                type="button"
                onClick={() => setIsEmpModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#f5f6fa] hover:bg-[#ffdad6] text-[#1c1c1e] flex items-center justify-center cursor-pointer"
                title="Cerrar"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            )}
            <form
              onSubmit={(e) => {
                handleAddEmployee(e);
                setIsEmpModalOpen(false);
              }}
              className="flex flex-col gap-3">
              <div>
                <label className={label}>Nombre completo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Ana Pérez"
                  value={empNombre}
                  onChange={(e) => setEmpNombre(e.target.value)}
                  className={field}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={label}>Usuario</label>
                  <input
                    type="text"
                    placeholder="anacaja"
                    value={empUsername}
                    onChange={(e) => setEmpUsername(e.target.value)}
                    className={field}
                  />
                </div>
                <div>
                  <label className={label}>PIN (4 números)</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    required
                    title="PIN de 4 números para entrar"
                    placeholder="••••"
                    value={empPassword}
                    onChange={(e) => setEmpPassword(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className={field}
                  />
                </div>
              </div>
              <div>
                <label className={label}>Correo (opcional)</label>
                <input
                  type="email"
                  placeholder="ana@nunopetshop.com"
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  className={field}
                />
              </div>
              <div>
                <label className={label}>Rol *</label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#f5f6fa]">
                  {([
                    { v: 'cajero', l: 'Cajero' },
                    { v: 'administrador', l: 'Administrador' },
                  ] as { v: Role; l: string }[]).map((r) => (
                    <button
                      key={r.v}
                      type="button"
                      onClick={() => setEmpRol(r.v)}
                      className={`rounded-full py-2 text-sm font-semibold cursor-pointer transition-all ${
                        empRol === r.v ? 'bg-white text-[#2f7d7d] shadow-sm' : 'text-gray-500 hover:text-[#1c1c1e]'
                      }`}
                    >
                      {r.l}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-gray-500 mt-1.5 px-1">
                  {empRol === 'administrador'
                    ? 'En Cierres de caja solo verá su propio cierre del día.'
                    : 'Sin copias de seguridad ni cierres de caja. Puede agregar unidades al inventario, pero no sacarlas.'}
                </p>
              </div>
              <button
                type="submit"
                className="mt-1 w-full py-3 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg">person_add</span>
                Agregar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE OBSERVACIONES Y CUADRE DE CAJA */}
      {selectedTurnoObs && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedTurnoObs(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/70 backdrop-blur-sm p-4 font-body cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl max-w-lg w-full cursor-default flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Modal Header */}
            <div className="bg-[#1c1c1e] text-white p-4 border-b-[3px] border-[#1c1c1e] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-[#fadadd] border-2 border-white text-[#1c1c1e] flex items-center justify-center">
                  <span className="material-symbols-outlined text-xl">speaker_notes</span>
                </div>
                <div>
                  <h3 className="font-display font-black text-sm uppercase">
                    Notas del cierre
                  </h3>
                  <p className="font-mono text-[11px] text-gray-300">
                    Caja del {formatFechaLegible(selectedTurnoObs.abierto_en)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTurnoObs(null)}
                className="w-8 h-8 bg-white text-[#1c1c1e] border-2 border-white font-black text-sm hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 flex flex-col gap-4">
              {/* Cajero & Horario Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#f2f3f8] border-2 border-[#1c1c1e]">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 bg-[#a6dcd4] border border-[#1c1c1e] rounded-full flex items-center justify-center font-display font-black text-[11px] text-[#1c1c1e]">
                    {(empleados.find((e) => e.id === selectedTurnoObs.empleado_id)?.nombre_completo || 'Cajero')
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .substring(0, 2)
                      .toUpperCase()}
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-500 font-bold block uppercase">Quién cerró</span>
                    <strong className="text-xs text-[#1c1c1e]">
                      {empleados.find((e) => e.id === selectedTurnoObs.empleado_id)?.nombre_completo || 'Cajero'}
                    </strong>
                  </div>
                </div>

                <div className="text-right font-mono text-[11px]">
                  <span className="text-[10px] text-gray-500 font-bold block uppercase">Horario</span>
                  <span className="font-bold text-[#1c1c1e]">
                    {formatHoraSolo(selectedTurnoObs.abierto_en)} → {selectedTurnoObs.cerrado_en ? formatHoraSolo(selectedTurnoObs.cerrado_en) : 'En curso'}
                  </span>
                </div>
              </div>

              {/* Resumen del Cuadre */}
              <div className="grid grid-cols-3 gap-2 font-mono text-center">
                <div className="p-2.5 bg-[#f5f6fa] border-2 border-[#1c1c1e]">
                  <span className="text-[10px] text-gray-500 uppercase font-bold block">Esperado</span>
                  <strong className="text-xs text-[#1c1c1e]">
                    {selectedTurnoObs.efectivo_esperado !== undefined ? formatCOP(selectedTurnoObs.efectivo_esperado) : '—'}
                  </strong>
                </div>
                <div className="p-2.5 bg-[#f0fdf4] border-2 border-[#16a34a]">
                  <span className="text-[10px] text-[#166534] uppercase font-bold block">Contado</span>
                  <strong className="text-xs text-[#15803d]">
                    {selectedTurnoObs.efectivo_contado !== undefined ? formatCOP(selectedTurnoObs.efectivo_contado) : '—'}
                  </strong>
                </div>
                <div className={`p-2.5 border-2 ${
                  selectedTurnoObs.estado === 'abierto'
                    ? 'bg-[#eff6ff] border-[#3b82f6]'
                    : (selectedTurnoObs.diferencia || 0) === 0
                    ? 'bg-[#dcfce7] border-[#16a34a]'
                    : (selectedTurnoObs.diferencia || 0) > 0
                    ? 'bg-[#fef9c3] border-[#ca8a04]'
                    : 'bg-[#fee2e2] border-[#dc2626]'
                }`}>
                  <span className="text-[10px] uppercase font-bold block">Diferencia</span>
                  <strong className="text-xs">
                    {selectedTurnoObs.estado === 'abierto'
                      ? 'En Curso'
                      : (selectedTurnoObs.diferencia || 0) === 0
                      ? 'Exacto ($0)'
                      : (selectedTurnoObs.diferencia || 0) > 0
                      ? `+${formatCOP(selectedTurnoObs.diferencia || 0)}`
                      : formatCOP(selectedTurnoObs.diferencia || 0)}
                  </strong>
                </div>
              </div>

              {/* Observaciones del Cajero */}
              <div className="bg-[#fffbeb] border-[3px] border-[#1c1c1e] p-3.5 neo-shadow-sm">
                <div className="flex items-center gap-1.5 mb-2 text-[#92400e]">
                  <span className="material-symbols-outlined text-base">chat_bubble</span>
                  <h4 className="font-headline font-black text-xs uppercase tracking-wider">
                    Lo que anotaron al cerrar:
                  </h4>
                </div>

                {selectedTurnoObs.notas_cierre ? (
                  <div className="bg-white p-3 border-2 border-[#1c1c1e] font-body text-xs text-[#1c1c1e] font-medium leading-relaxed">
                    "{selectedTurnoObs.notas_cierre}"
                  </div>
                ) : (
                  <div className="bg-white/80 p-3 border border-[#1c1c1e]/30 text-gray-500 font-mono text-xs italic text-center">
                    No dejaron notas.
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t-2 border-[#1c1c1e]">
                <button
                  type="button"
                  onClick={() => {
                    const t = selectedTurnoObs;
                    setSelectedTurnoObs(null);
                    setSelectedTurnoDetail(t);
                  }}
                  className="px-3.5 py-2 bg-[#a6dcd4] hover:bg-[#6be8d8] text-[#1c1c1e] border-2 border-[#1c1c1e] neo-shadow-xs font-headline font-black text-xs uppercase cursor-pointer flex items-center gap-1.5 transition-transform active:translate-x-0.5 active:translate-y-0.5"
                >
                  <span className="material-symbols-outlined text-base">receipt_long</span>
                  <span>Ver el cierre completo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTurnoObs(null)}
                  className="px-4 py-2 bg-[#f2f3f8] hover:bg-gray-200 text-[#1c1c1e] border-2 border-[#1c1c1e] neo-shadow-xs font-headline font-bold text-xs uppercase cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DETALLE COMPLETO DE ARQUEO Y VENTAS DE TURNO (ADMIN-ONLY MODAL) */}
      {selectedTurnoDetail && <DetalleCierre turno={selectedTurnoDetail} onCerrar={() => setSelectedTurnoDetail(null)} />}
      {/* Avatar Enlarged & Edit Modal */}
      <AvatarModal
        isOpen={Boolean(selectedAvatarEmp)}
        onClose={() => setSelectedAvatarEmp(null)}
        empleado={selectedAvatarEmp}
      />
    </div>
  );
};
