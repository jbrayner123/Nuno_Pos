import React, { useState, useEffect } from 'react';
import { AjustesCuadre } from './AjustesCuadre';
import { useApp } from '../../context/AppContext';
import { Role, TurnoCaja, Empleado } from '../../types';
import { formatCOP, formatDateConHora, formatHoraSolo, formatFechaLegible, formatDuracionTurno } from '../../utils/formatters';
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
    setActiveAlertModal,
    stockAlerts,
    productos,
    categorias,
    setActiveTab,
    turnos,
    ventas,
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
      color_etiqueta: '#f0f3ff',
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

  const card =
    'bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_1px_2px_rgba(14,28,46,0.04),0_10px_28px_-16px_rgba(14,28,46,0.18)]';
  const field =
    'w-full h-11 rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] px-4 text-sm text-[#0e1c2e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#86f2e4] transition-colors';
  const label = 'text-xs font-semibold text-gray-500 mb-1.5 block';
  const cardTitle = (icon: string, title: string, tint: string, extra?: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tint}`}>
          <span className="material-symbols-outlined text-xl">{icon}</span>
        </span>
        <h3 className="font-display font-bold text-base text-[#0e1c2e] truncate">{title}</h3>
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
        <p className="font-semibold text-[#0e1c2e]">{agotado ? 'No hay nada agotado' : 'Todo tiene buen stock'}</p>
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
                isExpanded ? 'border-[#cddbf4] bg-[#f9fafe]' : 'border-[#e6e9f0] bg-white hover:bg-[#f9fafe]'
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedProdId(isExpanded ? null : prod.id)}
                className="w-full p-3 flex items-center gap-3 text-left cursor-pointer"
              >
                <div className="w-12 h-12 rounded-xl bg-[#f5f7fb] overflow-hidden shrink-0 flex items-center justify-center">
                  {prod.imagen_url ? (
                    <img src={prod.imagen_url} alt={prod.nombre} className="w-full h-full object-cover" />
                  ) : (
                    <MascotBadge type={agotado ? 'cat' : 'dog'} size="sm" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-semibold text-sm text-[#0e1c2e] truncate">{prod.nombre}</h4>
                    <span
                      style={{ backgroundColor: cat.color_etiqueta }}
                      className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-[#0e1c2e]"
                    >
                      {cat.nombre}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 w-28 rounded-full bg-[#eef0f5] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${agotado ? 'bg-[#ef4444]' : 'bg-[#f8db42]'}`}
                        style={{ width: `${agotado ? 100 : percent}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-gray-500">Mínimo {prod.stock_minimo}</span>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                    agotado ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-[#fef9c3] text-[#854d0e]'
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
                        { k: 'Precio', v: formatCOP(prod.precio_venta), c: 'text-[#006a61]' },
                        { k: 'Te costó', v: formatCOP(prod.costo || prod.precio_compra || 0), c: 'text-[#0e1c2e]' },
                        { k: 'Proveedor', v: prod.proveedor || 'Sin proveedor', c: 'text-[#0e1c2e]' },
                        { k: 'Código', v: prod.codigo_barras || 'Sin código', c: 'text-[#0e1c2e]' },
                      ].map((d) => (
                        <div key={d.k} className="rounded-xl bg-white border border-[#e6e9f0] px-3 py-2 min-w-0">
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
                          agotado ? 'bg-[#ba1a1a] hover:bg-[#93000a] text-white' : 'bg-[#006a61] hover:bg-[#005049] text-white'
                        }`}
                      >
                        <span className="material-symbols-outlined text-base">inventory_2</span>
                        Reponer en Inventario
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAlertModal(agotado ? 'agotado' : 'stock_bajo')}
                        className="px-4 py-2 rounded-full bg-white border border-[#e6e9f0] hover:bg-[#f5f7fb] text-sm font-semibold text-[#0e1c2e] flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-base">mail</span>
                        Ver correo de aviso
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
      <div className="flex flex-wrap gap-1 p-1 rounded-full bg-white border border-[#e6e9f0] shadow-sm self-start max-w-full overflow-x-auto">
        {tabs.filter((t) => t.id !== 'cajas' || isAdminUser).map((t) => {
          const isActive = activeAdminTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveAdminTab(t.id)}
              className={`px-4 py-2 rounded-full text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                isActive ? 'bg-[#86f2e4] text-[#00201d]' : 'text-gray-500 hover:text-[#0e1c2e] hover:bg-[#f5f7fb]'
              }`}
            >
              <span className="material-symbols-outlined text-lg">{t.icon}</span>
              {t.label}
              {t.count !== undefined && (
                <span
                  className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                    t.alert ? 'bg-[#ba1a1a] text-white' : isActive ? 'bg-white/70 text-[#00201d]' : 'bg-[#eef0f5] text-gray-600'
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
            backupStatus.tipo === 'success' ? 'bg-[#dcfce7] text-[#166534]' : 'bg-[#ffdad6] text-[#ba1a1a]'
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {isAdminUser && (
          <div className="lg:col-span-4 lg:order-2 flex flex-col gap-6">
            {/* Backup (admins only) */}
            <section className={`${card} p-5 flex flex-col gap-4`}>
              {cardTitle('save', 'Copia de seguridad', 'bg-[#86f2e4]/40 text-[#006a61]')}
              <p className="text-sm text-gray-500 leading-relaxed">
                Guarda todo en un archivo .zip: productos con sus fotos, ventas, clientes, fiados, citas y equipo.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleBackupExport}
                  className="w-full py-2.5 rounded-full bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">download</span>
                  Guardar copia
                </button>
                <button
                  type="button"
                  onClick={handleBackupImport}
                  className="w-full py-2.5 rounded-full bg-[#f5f7fb] hover:bg-[#eef0f5] text-[#0e1c2e] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">upload_file</span>
                  Recuperar desde una copia
                </button>
              </div>
            </section>

            {/* Fiados PIN for cashiers */}
            <section className={`${card} p-5 flex flex-col gap-4`}>
              {cardTitle('lock', 'PIN de fiados', 'bg-[#f8db42]/50 text-[#6b5a00]')}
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
                  className="px-4 rounded-full bg-[#006a61] hover:bg-[#005049] text-white text-sm font-semibold cursor-pointer shrink-0"
                >
                  Guardar
                </button>
              </form>
            </section>

            <AjustesCuadre />
          </div>
          )}

          <div className={`${isAdminUser ? 'lg:col-span-8' : 'lg:col-span-12'} lg:order-1 flex flex-col gap-6`}>
            {/* Team */}
            <section className={`${card} p-5 flex flex-col gap-4`}>
              {cardTitle(
                'badge',
                'Equipo',
                'bg-[#86f2e4]/40 text-[#006a61]',
                <span className="rounded-full bg-[#f5f7fb] px-3 py-1 text-xs font-semibold text-gray-600">
                  {activeEmployees.length} activos
                </span>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {empleados.map((emp) => (
                  <div
                    key={emp.id}
                    className={`rounded-2xl border border-[#e6e9f0] p-3 flex items-center gap-3 ${
                      emp.activo ? 'bg-[#fbfcfe]' : 'bg-[#f5f7fb] opacity-60'
                    }`}
                  >
                    <div
                      onClick={() => (isOwner || emp.id === currentUser?.id) && setSelectedAvatarEmp(emp)}
                      className={`w-12 h-12 rounded-full flex items-center justify-center font-display font-bold text-sm shrink-0 overflow-hidden relative group/avatar ${(isOwner || emp.id === currentUser?.id) ? 'cursor-pointer' : ''} ${
                        emp.rol === 'administrador' ? 'bg-[#86f2e4]' : 'bg-[#fbcfe8]'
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
                      <div className="absolute inset-0 bg-[#0e1c2e]/55 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <span className="material-symbols-outlined text-sm">edit</span>
                      </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-semibold text-sm text-[#0e1c2e] truncate">{emp.nombre_completo}</h4>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            emp.rol === 'administrador' ? 'bg-[#86f2e4]/50 text-[#00201d]' : 'bg-[#fbcfe8]/70 text-[#765469]'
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
                            ? 'text-gray-400 hover:bg-[#ffdad6] hover:text-[#ba1a1a]'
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
                'bg-[#cddbf4]/60 text-[#0e1c2e]',
                <span className="rounded-full bg-[#f5f7fb] px-3 py-1 text-xs font-semibold text-gray-600">
                  {auditoria.length}
                </span>
              )}
              {auditoria.length === 0 ? (
                <div className="py-10 flex flex-col items-center gap-2 text-center">
                  <span className="material-symbols-outlined text-4xl text-gray-300">history</span>
                  <p className="text-sm text-gray-500">Aún no hay movimientos</p>
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-[#eef0f5]">
                  {auditoria.map((aud) => {
                    const isNegative = aud.monto !== undefined && aud.monto < 0;
                    return (
                      <div key={aud.id} className="py-3 flex items-center gap-3">
                        <span className="w-9 h-9 rounded-full bg-[#f0f3ff] text-[#0e1c2e] text-xs font-bold flex items-center justify-center shrink-0">
                          {initialsOf(aud.empleado_nombre || '?')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#0e1c2e] leading-snug">{aud.detalle}</p>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {aud.empleado_nombre} · {formatDateConHora(aud.creado_en)}
                          </p>
                        </div>
                        {aud.monto !== undefined && (
                          <span
                            className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                              isNegative ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-[#dcfce7] text-[#166534]'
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
        </div>
      )}

      {/* TAB: AVISOS DE STOCK */}
      {activeAdminTab === 'alertas' && (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {([
              { id: 'stock_bajo', label: 'Quedan pocos', value: lowStockProds.length, icon: 'warning', tint: 'bg-[#fef9c3] text-[#854d0e]', ring: 'ring-[#f8db42]' },
              { id: 'agotados', label: 'Agotados', value: outOfStockProds.length, icon: 'error', tint: 'bg-[#ffdad6] text-[#ba1a1a]', ring: 'ring-[#fca5a5]' },
              { id: 'plantillas', label: 'Correos de aviso', value: 3, icon: 'mark_email_read', tint: 'bg-[#86f2e4]/40 text-[#006a61]', ring: 'ring-[#86f2e4]' },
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
                    <span className="block font-display font-bold text-2xl text-[#0e1c2e]">{s.value}</span>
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
                  alertSubTab === 'agotados' ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-[#fef9c3] text-[#854d0e]',
                  <button
                    type="button"
                    onClick={() => setActiveTab('inventario')}
                    className="px-4 py-2 rounded-full bg-[#f5f7fb] hover:bg-[#86f2e4]/50 text-sm font-semibold text-[#0e1c2e] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
                {cardTitle('mark_email_read', 'Correos de aviso', 'bg-[#86f2e4]/40 text-[#006a61]')}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    { modal: 'stock_bajo' as const, title: 'Quedan pocos', desc: 'Cuando un producto baja de su mínimo.', icon: 'warning', tint: 'bg-[#fef9c3]', fg: 'text-[#854d0e]' },
                    { modal: 'agotado' as const, title: 'Se agotó', desc: 'Cuando un producto llega a cero.', icon: 'error', tint: 'bg-[#ffdad6]', fg: 'text-[#ba1a1a]' },
                    { modal: 'resumen_venta' as const, title: 'Ventas del día', desc: 'Resumen diario de ventas y clientes.', icon: 'insights', tint: 'bg-[#86f2e4]/40', fg: 'text-[#006a61]' },
                  ].map((p) => (
                    <div key={p.modal} className={`rounded-2xl p-4 flex flex-col gap-3 ${p.tint}`}>
                      <span className={`w-10 h-10 rounded-full bg-white flex items-center justify-center ${p.fg}`}>
                        <span className="material-symbols-outlined">{p.icon}</span>
                      </span>
                      <div>
                        <h4 className="font-display font-bold text-[#0e1c2e]">{p.title}</h4>
                        <p className="text-sm text-[#0e1c2e]/70 mt-0.5">{p.desc}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveAlertModal(p.modal)}
                        className="mt-auto w-full py-2 rounded-full bg-white hover:bg-white/70 text-sm font-semibold text-[#0e1c2e] cursor-pointer transition-colors"
                      >
                        Ver ejemplo
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB: CIERRES DE CAJA */}
      {activeAdminTab === 'cajas' && isAdminUser && (() => {
        const difTotal = visibleTurnos.reduce((acc, t) => acc + (t.diferencia || 0), 0);
        const exactos = visibleTurnos.filter((t) => (t.diferencia || 0) === 0).length;
        const stats = [
          {
            label: 'Cierres',
            value: String(visibleTurnos.length),
            sub: `${visibleTurnos.filter((t) => t.estado === 'abierto').length} abierta · ${visibleTurnos.filter((t) => t.estado === 'cerrado').length} cerradas`,
            icon: 'history',
            tint: 'bg-[#cddbf4]/60 text-[#0e1c2e]',
            color: 'text-[#0e1c2e]',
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
            label: 'Efectivo contado',
            value: formatCOP(visibleTurnos.reduce((acc, t) => acc + (t.efectivo_contado || 0), 0)),
            sub: 'Sumando todos los cierres',
            icon: 'payments',
            tint: 'bg-[#fef9c3] text-[#854d0e]',
            color: 'text-[#006a61]',
          },
          {
            label: 'Diferencia total',
            value: difTotal === 0 ? '$0' : difTotal > 0 ? `+${formatCOP(difTotal)}` : formatCOP(difTotal),
            sub: difTotal === 0 ? 'Todo cuadra' : difTotal > 0 ? 'Sobró plata' : 'Faltó plata',
            icon: difTotal === 0 ? 'check_circle' : difTotal > 0 ? 'arrow_upward' : 'arrow_downward',
            tint: difTotal === 0 ? 'bg-[#dcfce7] text-[#15803d]' : difTotal > 0 ? 'bg-[#fef9c3] text-[#854d0e]' : 'bg-[#ffdad6] text-[#ba1a1a]',
            color: difTotal === 0 ? 'text-[#15803d]' : difTotal > 0 ? 'text-[#854d0e]' : 'text-[#ba1a1a]',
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
              <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#eef0f5]">
                <div className="flex gap-1 p-1 rounded-full bg-[#f5f7fb]">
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
                        filtroPeriodoCajas === f.id ? 'bg-white text-[#006a61] shadow-sm' : 'text-gray-500 hover:text-[#0e1c2e]'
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
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-[#eef0f5] text-gray-400 flex items-center justify-center"
                    >
                      <span className="material-symbols-outlined text-sm">close</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[860px]">
                  <thead>
                    <tr className="bg-[#f9fafe] text-xs font-semibold text-gray-500 whitespace-nowrap">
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
                          <tr key={t.id} className="border-t border-[#eef0f5] hover:bg-[#f9fafe] transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTurnoDetail(t)}
                                  title="Ver el cierre completo"
                                  className="font-semibold text-[#0e1c2e] hover:text-[#006a61] flex items-center gap-1 cursor-pointer group whitespace-nowrap"
                                >
                                  #{t.id}
                                  <span className="material-symbols-outlined text-sm text-gray-400 group-hover:text-[#006a61]">open_in_new</span>
                                </button>
                                {t.estado === 'abierto' ? (
                                  <span className="rounded-full bg-[#dcfce7] text-[#15803d] px-2 py-0.5 text-[11px] font-semibold flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#15803d] animate-pulse" />
                                    Abierta
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-[#f5f7fb] text-gray-500 px-2 py-0.5 text-[11px] font-semibold">Cerrada</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="block font-semibold text-[#0e1c2e]">{formatFechaLegible(t.abierto_en)}</span>
                              <span className="block text-xs text-gray-500 whitespace-nowrap">
                                {formatHoraSolo(t.abierto_en)} → {t.cerrado_en ? formatHoraSolo(t.cerrado_en) : 'ahora'}
                                {' · '}
                                {formatDuracionTurno(t.abierto_en, t.cerrado_en || undefined)}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="w-8 h-8 rounded-full bg-[#86f2e4]/50 text-[#00201d] text-[11px] font-bold flex items-center justify-center shrink-0">
                                  {initialsOf(cajeroNombre)}
                                </span>
                                <span className="font-semibold text-[#0e1c2e]">{cajeroNombre}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right text-gray-600">{formatCOP(t.monto_inicial)}</td>
                            <td className="px-4 py-3 text-right text-gray-600">
                              {t.efectivo_esperado !== undefined ? formatCOP(t.efectivo_esperado) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-[#006a61]">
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
                                    : 'bg-[#ffdad6] text-[#ba1a1a] hover:bg-[#fecaca]'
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/55 backdrop-blur-sm p-4 cursor-pointer"
        >
          <div className="w-full max-w-md bg-white rounded-[28px] neo-shadow-xl p-6 flex flex-col gap-4 cursor-default">
            {cardTitle(
              'person_add',
              'Agregar al equipo',
              'bg-[#fbcfe8]/60 text-[#765469]',
              <button
                type="button"
                onClick={() => setIsEmpModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#f5f7fb] hover:bg-[#ffdad6] text-[#0e1c2e] flex items-center justify-center cursor-pointer"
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
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#f5f7fb]">
                  {([
                    { v: 'cajero', l: 'Cajero' },
                    { v: 'administrador', l: 'Administrador' },
                  ] as { v: Role; l: string }[]).map((r) => (
                    <button
                      key={r.v}
                      type="button"
                      onClick={() => setEmpRol(r.v)}
                      className={`rounded-full py-2 text-sm font-semibold cursor-pointer transition-all ${
                        empRol === r.v ? 'bg-white text-[#006a61] shadow-sm' : 'text-gray-500 hover:text-[#0e1c2e]'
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
                className="mt-1 w-full py-3 rounded-full bg-[#006a61] hover:bg-[#005049] text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/70 backdrop-blur-sm p-4 font-body cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl max-w-lg w-full cursor-default flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Modal Header */}
            <div className="bg-[#0e1c2e] text-white p-4 border-b-[3px] border-[#0e1c2e] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-[#fbcfe8] border-2 border-white text-[#0e1c2e] flex items-center justify-center">
                  <span className="material-symbols-outlined text-xl">speaker_notes</span>
                </div>
                <div>
                  <h3 className="font-display font-black text-sm uppercase">
                    Notas del cierre
                  </h3>
                  <p className="font-mono text-[11px] text-gray-300">
                    Turno #{selectedTurnoObs.id} · {formatFechaLegible(selectedTurnoObs.abierto_en)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTurnoObs(null)}
                className="w-8 h-8 bg-white text-[#0e1c2e] border-2 border-white font-black text-sm hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 flex flex-col gap-4">
              {/* Cajero & Horario Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#f0f3ff] border-2 border-[#0e1c2e]">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 bg-[#86f2e4] border border-[#0e1c2e] rounded-full flex items-center justify-center font-display font-black text-[11px] text-[#0e1c2e]">
                    {(empleados.find((e) => e.id === selectedTurnoObs.empleado_id)?.nombre_completo || 'Cajero')
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .substring(0, 2)
                      .toUpperCase()}
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-500 font-bold block uppercase">Quién cerró</span>
                    <strong className="text-xs text-[#0e1c2e]">
                      {empleados.find((e) => e.id === selectedTurnoObs.empleado_id)?.nombre_completo || 'Cajero'}
                    </strong>
                  </div>
                </div>

                <div className="text-right font-mono text-[11px]">
                  <span className="text-[10px] text-gray-500 font-bold block uppercase">Horario</span>
                  <span className="font-bold text-[#0e1c2e]">
                    {formatHoraSolo(selectedTurnoObs.abierto_en)} → {selectedTurnoObs.cerrado_en ? formatHoraSolo(selectedTurnoObs.cerrado_en) : 'En curso'}
                  </span>
                </div>
              </div>

              {/* Resumen del Cuadre */}
              <div className="grid grid-cols-3 gap-2 font-mono text-center">
                <div className="p-2.5 bg-[#f9f9ff] border-2 border-[#0e1c2e]">
                  <span className="text-[10px] text-gray-500 uppercase font-bold block">Esperado</span>
                  <strong className="text-xs text-[#0e1c2e]">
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
              <div className="bg-[#fffbeb] border-[3px] border-[#0e1c2e] p-3.5 neo-shadow-sm">
                <div className="flex items-center gap-1.5 mb-2 text-[#92400e]">
                  <span className="material-symbols-outlined text-base">chat_bubble</span>
                  <h4 className="font-headline font-black text-xs uppercase tracking-wider">
                    Lo que anotaron al cerrar:
                  </h4>
                </div>

                {selectedTurnoObs.notas_cierre ? (
                  <div className="bg-white p-3 border-2 border-[#0e1c2e] font-body text-xs text-[#0e1c2e] font-medium leading-relaxed">
                    "{selectedTurnoObs.notas_cierre}"
                  </div>
                ) : (
                  <div className="bg-white/80 p-3 border border-[#0e1c2e]/30 text-gray-500 font-mono text-xs italic text-center">
                    No dejaron notas.
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t-2 border-[#0e1c2e]">
                <button
                  type="button"
                  onClick={() => {
                    const t = selectedTurnoObs;
                    setSelectedTurnoObs(null);
                    setSelectedTurnoDetail(t);
                  }}
                  className="px-3.5 py-2 bg-[#86f2e4] hover:bg-[#6be8d8] text-[#00201d] border-2 border-[#0e1c2e] neo-shadow-xs font-headline font-black text-xs uppercase cursor-pointer flex items-center gap-1.5 transition-transform active:translate-x-0.5 active:translate-y-0.5"
                >
                  <span className="material-symbols-outlined text-base">receipt_long</span>
                  <span>Ver el cierre completo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTurnoObs(null)}
                  className="px-4 py-2 bg-[#f0f3ff] hover:bg-gray-200 text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow-xs font-headline font-bold text-xs uppercase cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DETALLE COMPLETO DE ARQUEO Y VENTAS DE TURNO (ADMIN-ONLY MODAL) */}
      {selectedTurnoDetail && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedTurnoDetail(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/75 backdrop-blur-sm p-3 md:p-6 font-body cursor-pointer overflow-y-auto animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-[3px] border-[#0e1c2e] neo-shadow-2xl max-w-5xl xl:max-w-6xl w-full my-auto max-h-[92vh] overflow-y-auto cursor-default flex flex-col"
          >
            {/* Header - Limpio, profesional y sobrio (sin texto robótico) */}
            <div className="bg-[#0e1c2e] text-white px-5 py-4 border-b-[3px] border-[#0e1c2e] flex items-center justify-between gap-3 sticky top-0 z-20">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 bg-[#86f2e4] border-2 border-white text-[#0e1c2e] flex items-center justify-center flex-shrink-0 font-bold">
                  <span className="material-symbols-outlined text-xl">point_of_sale</span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display font-black text-base md:text-lg uppercase tracking-tight truncate">
                      Cierre de caja #{selectedTurnoDetail.id}
                    </h3>
                    <span className={`text-[10px] font-mono font-bold px-2 py-0.5 border ${
                      selectedTurnoDetail.estado === 'abierto'
                        ? 'bg-[#eff6ff] text-[#1e40af] border-[#3b82f6]'
                        : 'bg-[#dcfce7] text-[#14532d] border-[#16a34a]'
                    }`}>
                      {selectedTurnoDetail.estado === 'abierto' ? 'En Curso' : 'Cerrado'}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-gray-300 truncate">
                    {formatDateConHora(selectedTurnoDetail.abierto_en)}
                    {selectedTurnoDetail.cerrado_en && ` — ${formatDateConHora(selectedTurnoDetail.cerrado_en)}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#0e1c2e] hover:bg-gray-100 border-2 border-white font-headline font-bold text-xs uppercase cursor-pointer transition-colors"
                  title="Imprimir comprobante"
                >
                  <span className="material-symbols-outlined text-base">print</span>
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTurnoDetail(null)}
                  className="w-8 h-8 bg-white text-[#0e1c2e] border-2 border-white font-black text-sm hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer transition-colors"
                  title="Cerrar ventana"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 md:p-8 flex flex-col gap-5 text-xs">
              {(() => {
                const shiftSales = ventas.filter((v) => v.turno_id === selectedTurnoDetail.id);
                const completedSales = shiftSales.filter((v) => v.estado === 'completada');
                const totalVentasTurno = completedSales.reduce((sum, v) => sum + v.total, 0);

                // Flatten all individual payments
                const allPagos = completedSales.flatMap((v) =>
                  v.pagos.map((p) => ({
                    ...p,
                    ventaNumero: v.numero,
                    ventaHora: v.fecha_hora,
                    clienteId: v.cliente_id,
                  }))
                );

                const pagosEfectivo = allPagos.filter((p) => p.metodo === 'efectivo');
                const pagosTransferencia = allPagos.filter((p) => p.metodo === 'transferencia' || p.metodo === 'datafono');
                const pagosFiado = allPagos.filter((p) => p.metodo === 'fiado');

                const cobrosEfectivo = pagosEfectivo.reduce((sum, p) => sum + p.monto, 0);
                const cobrosTransferencia = pagosTransferencia.reduce((sum, p) => sum + p.monto, 0);
                const cobrosFiado = pagosFiado.reduce((sum, p) => sum + p.monto, 0);

                const baseInicial = selectedTurnoDetail.monto_inicial;
                const efectivoEsperado = selectedTurnoDetail.efectivo_esperado !== undefined
                  ? selectedTurnoDetail.efectivo_esperado
                  : (baseInicial + cobrosEfectivo);

                const efectivoContado = selectedTurnoDetail.efectivo_contado;
                const diferencia = efectivoContado !== undefined
                  ? (efectivoContado - efectivoEsperado)
                  : (selectedTurnoDetail.diferencia ?? 0);

                const emp = empleados.find((e) => e.id === selectedTurnoDetail.empleado_id);
                const cajeroNombre = emp?.nombre_completo || 'Cajero';
                const totalItemsVendidos = completedSales.reduce((sum, s) => sum + s.items.reduce((acc, i) => acc + i.cantidad, 0), 0);

                return (
                  <>
                    {/* 1. Resumen de Recaudo por Medios de Pago (Las 3 formas de ingreso + Total) */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {/* Efectivo */}
                      <div className="p-3.5 bg-white border-2 border-[#0e1c2e] neo-shadow-xs">
                        <div className="flex items-center justify-between text-gray-500 mb-1">
                          <span className="font-headline font-bold text-[11px] uppercase tracking-wider">En efectivo</span>
                          <span className="material-symbols-outlined text-base text-[#15803d]">payments</span>
                        </div>
                        <div className="font-mono font-black text-lg text-[#0e1c2e]">
                          {formatCOP(cobrosEfectivo)}
                        </div>
                        <span className="text-[10px] text-gray-500 font-mono">
                          {pagosEfectivo.length} {pagosEfectivo.length === 1 ? 'pago en gaveta' : 'pagos en gaveta'}
                        </span>
                      </div>

                      {/* Transferencias */}
                      <div className="p-3.5 bg-white border-2 border-[#0e1c2e] neo-shadow-xs">
                        <div className="flex items-center justify-between text-gray-500 mb-1">
                          <span className="font-headline font-bold text-[11px] uppercase tracking-wider">Transferencias y datáfono</span>
                          <span className="material-symbols-outlined text-base text-[#0284c7]">account_balance</span>
                        </div>
                        <div className="font-mono font-black text-lg text-[#0284c7]">
                          {formatCOP(cobrosTransferencia)}
                        </div>
                        <span className="text-[10px] text-gray-500 font-mono">
                          {pagosTransferencia.length} {pagosTransferencia.length === 1 ? 'pago' : 'pagos'} (bancos, Nequi o datáfono)
                        </span>
                      </div>

                      {/* Fiados */}
                      <div className="p-3.5 bg-white border-2 border-[#0e1c2e] neo-shadow-xs">
                        <div className="flex items-center justify-between text-gray-500 mb-1">
                          <span className="font-headline font-bold text-[11px] uppercase tracking-wider">Fiado</span>
                          <span className="material-symbols-outlined text-base text-[#b45309]">assignment_late</span>
                        </div>
                        <div className="font-mono font-black text-lg text-[#b45309]">
                          {formatCOP(cobrosFiado)}
                        </div>
                        <span className="text-[10px] text-gray-500 font-mono">
                          {pagosFiado.length} {pagosFiado.length === 1 ? 'crédito otorgado' : 'créditos otorgados'}
                        </span>
                      </div>

                      {/* Gran Total */}
                      <div className="p-3.5 bg-[#f0f3ff] border-2 border-[#0e1c2e] neo-shadow-xs">
                        <div className="flex items-center justify-between text-[#006a61] mb-1">
                          <span className="font-headline font-bold text-[11px] uppercase tracking-wider">Total vendido</span>
                          <span className="material-symbols-outlined text-base">receipt_long</span>
                        </div>
                        <div className="font-mono font-black text-lg text-[#006a61]">
                          {formatCOP(totalVentasTurno)}
                        </div>
                        <span className="text-[10px] text-gray-600 font-mono">
                          {completedSales.length} {completedSales.length === 1 ? 'factura completada' : 'facturas completadas'}
                        </span>
                      </div>
                    </div>

                    {/* 2. Cuadre de Gaveta de Efectivo + Datos del Cajero y Observaciones */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      {/* Cuadre de Efectivo Físico (2 columnas) */}
                      <div className="lg:col-span-2 bg-white border-2 border-[#0e1c2e] p-4 neo-shadow-xs">
                        <div className="flex items-center justify-between border-b-2 border-[#0e1c2e] pb-2 mb-3">
                          <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#0e1c2e]">
                            <span className="material-symbols-outlined text-base text-[#006a61]">point_of_sale</span>
                            <span>¿Cuadró el efectivo?</span>
                          </div>
                          <span className="text-[10px] font-mono text-gray-500 font-bold">
                            Lo que debía haber vs lo contado
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                          <div className="p-2.5 bg-[#f9f9ff] border border-[#0e1c2e]">
                            <span className="text-[10px] text-gray-500 uppercase font-bold block">Empezó con</span>
                            <strong className="text-sm text-[#0e1c2e] block mt-0.5">{formatCOP(baseInicial)}</strong>
                          </div>

                          <div className="p-2.5 bg-[#f0fdf4] border border-[#16a34a]">
                            <span className="text-[10px] text-[#166534] uppercase font-bold block">+ Ventas en efectivo</span>
                            <strong className="text-sm text-[#15803d] block mt-0.5">+{formatCOP(cobrosEfectivo)}</strong>
                          </div>

                          <div className="p-2.5 bg-[#eff6ff] border border-[#2563eb]">
                            <span className="text-[10px] text-[#1e40af] uppercase font-bold block">= Debía haber</span>
                            <strong className="text-sm text-[#1d4ed8] block mt-0.5">{formatCOP(efectivoEsperado)}</strong>
                          </div>

                          <div className="p-2.5 bg-[#fefce8] border border-[#ca8a04]">
                            <span className="text-[10px] text-[#854d0e] uppercase font-bold block">Se contó</span>
                            <strong className="text-sm text-[#713f12] block mt-0.5">
                              {efectivoContado !== undefined ? formatCOP(efectivoContado) : 'En curso'}
                            </strong>
                          </div>
                        </div>

                        {/* Resultado del Cuadre */}
                        <div className="mt-3 p-2.5 bg-[#f8fafc] border border-[#0e1c2e] flex items-center justify-between flex-wrap gap-2">
                          <span className="font-headline font-bold text-xs uppercase text-[#0e1c2e]">
                            Resultado:
                          </span>
                          {selectedTurnoDetail.estado === 'abierto' ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#eff6ff] border border-[#3b82f6] text-[#1e40af] font-mono text-xs font-bold">
                              <span className="material-symbols-outlined text-sm animate-spin">sync</span>
                              Caja abierta
                            </span>
                          ) : diferencia === 0 ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#dcfce7] border border-[#16a34a] text-[#14532d] font-mono text-xs font-black">
                              <span className="material-symbols-outlined text-sm font-bold">check_circle</span>
                              ¡Cuadró exacto!
                            </span>
                          ) : diferencia > 0 ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#fef9c3] border border-[#ca8a04] text-[#713f12] font-mono text-xs font-black">
                              <span className="material-symbols-outlined text-sm font-bold">arrow_upward</span>
                              Sobró: +{formatCOP(diferencia)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#fee2e2] border border-[#dc2626] text-[#7f1d1d] font-mono text-xs font-black">
                              <span className="material-symbols-outlined text-sm font-bold">arrow_downward</span>
                              Faltó: {formatCOP(diferencia)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Cajero y Observaciones (1 columna) */}
                      <div className="bg-white border-2 border-[#0e1c2e] p-4 neo-shadow-xs flex flex-col justify-between">
                        <div>
                          <div className="flex items-center gap-2.5 border-b-2 border-[#0e1c2e] pb-2 mb-3">
                            <div className="w-8 h-8 bg-[#86f2e4] border border-[#0e1c2e] rounded-full flex items-center justify-center font-display font-black text-xs text-[#0e1c2e]">
                              {cajeroNombre.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <span className="text-[10px] text-gray-500 font-bold block uppercase leading-none">Quién cerró</span>
                              <strong className="text-xs text-[#0e1c2e]">{cajeroNombre}</strong>
                            </div>
                          </div>

                          <div>
                            <span className="text-[10px] text-gray-500 font-bold uppercase block mb-1">
                              Notas:
                            </span>
                            {selectedTurnoDetail.notas_cierre ? (
                              <p className="bg-[#fffbeb] border border-[#ca8a04] p-2.5 text-xs text-[#713f12] font-body italic leading-relaxed">
                                "{selectedTurnoDetail.notas_cierre}"
                              </p>
                            ) : (
                              <p className="bg-gray-50 border border-gray-300 p-2 text-xs text-gray-500 italic">
                                Sin notas.
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 pt-2 border-t border-gray-200 font-mono text-[11px] text-gray-500 flex justify-between">
                          <span>Estuvo abierta:</span>
                          <strong className="text-[#0e1c2e]">
                            {formatDuracionTurno(selectedTurnoDetail.abierto_en, selectedTurnoDetail.cerrado_en)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* 3. SECCIÓN DEDICADA: Transferencias y Fiados de ese día */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Panel 1: Transferencias Bancarias (Nequi / Daviplata / Bancos) */}
                      <div className="bg-white border-2 border-[#0e1c2e] p-4 neo-shadow-xs">
                        <div className="flex items-center justify-between border-b-2 border-[#0e1c2e] pb-2 mb-3">
                          <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#0284c7]">
                            <span className="material-symbols-outlined text-base">account_balance</span>
                            <span>Transferencias ({pagosTransferencia.length})</span>
                          </div>
                          <span className="font-mono text-xs font-black text-[#0284c7] bg-[#e0f2fe] px-2 py-0.5 border border-[#0284c7]">
                            Total: {formatCOP(cobrosTransferencia)}
                          </span>
                        </div>

                        {pagosTransferencia.length === 0 ? (
                          <div className="p-4 bg-gray-50 border border-dashed border-gray-300 text-center text-gray-500 font-mono text-xs">
                            No se recibieron pagos por transferencia en este turno.
                          </div>
                        ) : (
                          <div className="overflow-x-auto border border-[#0e1c2e]">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-[#f0f3ff] font-headline uppercase text-[10px] border-b border-[#0e1c2e]">
                                  <th className="p-2 border-r border-[#0e1c2e]">Factura</th>
                                  <th className="p-2 border-r border-[#0e1c2e]">Cliente</th>
                                  <th className="p-2 border-r border-[#0e1c2e]">Comprobante / Ref</th>
                                  <th className="p-2 text-right">Monto</th>
                                </tr>
                              </thead>
                              <tbody>
                                {pagosTransferencia.map((p) => {
                                  const cli = clientes.find((c) => c.id === p.clienteId);
                                  return (
                                    <tr key={p.id} className="border-b border-gray-200 hover:bg-gray-50">
                                      <td className="p-2 border-r border-gray-200 font-mono font-bold text-[#0e1c2e]">
                                        {p.ventaNumero}
                                      </td>
                                      <td className="p-2 border-r border-gray-200">
                                        {cli?.nombre_completo || 'Venta Mostrador'}
                                      </td>
                                      <td className="p-2 border-r border-gray-200 font-mono text-[11px] text-gray-600">
                                        {p.referencia || 'Nequi / Bancolombia'}
                                      </td>
                                      <td className="p-2 text-right font-mono font-bold text-[#0284c7]">
                                        {formatCOP(p.monto)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {/* Panel 2: Fiados / Créditos Otorgados en el Turno */}
                      <div className="bg-white border-2 border-[#0e1c2e] p-4 neo-shadow-xs">
                        <div className="flex items-center justify-between border-b-2 border-[#0e1c2e] pb-2 mb-3">
                          <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#b45309]">
                            <span className="material-symbols-outlined text-base">assignment_late</span>
                            <span>Fiados ({pagosFiado.length})</span>
                          </div>
                          <span className="font-mono text-xs font-black text-[#b45309] bg-[#fef3c7] px-2 py-0.5 border border-[#ca8a04]">
                            Total Fiado: {formatCOP(cobrosFiado)}
                          </span>
                        </div>

                        {pagosFiado.length === 0 ? (
                          <div className="p-4 bg-gray-50 border border-dashed border-gray-300 text-center text-gray-500 font-mono text-xs">
                            No se registraron ventas fiadas en este turno.
                          </div>
                        ) : (
                          <div className="overflow-x-auto border border-[#0e1c2e]">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-[#fef9c3] font-headline uppercase text-[10px] border-b border-[#0e1c2e]">
                                  <th className="p-2 border-r border-[#0e1c2e]">Factura</th>
                                  <th className="p-2 border-r border-[#0e1c2e]">Cliente con Deuda</th>
                                  <th className="p-2 border-r border-[#0e1c2e]">Teléfono</th>
                                  <th className="p-2 text-right">Saldo Fiado</th>
                                </tr>
                              </thead>
                              <tbody>
                                {pagosFiado.map((p) => {
                                  const cli = clientes.find((c) => c.id === p.clienteId);
                                  return (
                                    <tr key={p.id} className="border-b border-gray-200 hover:bg-gray-50">
                                      <td className="p-2 border-r border-gray-200 font-mono font-bold text-[#0e1c2e]">
                                        {p.ventaNumero}
                                      </td>
                                      <td className="p-2 border-r border-gray-200 font-semibold text-[#0e1c2e]">
                                        {cli?.nombre_completo || 'Cliente'}
                                      </td>
                                      <td className="p-2 border-r border-gray-200 font-mono text-[11px] text-gray-600">
                                        {cli?.telefono || '—'}
                                      </td>
                                      <td className="p-2 text-right font-mono font-bold text-[#b45309]">
                                        {formatCOP(p.monto)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 4. Tabla Detallada de Facturación del Turno */}
                    <div className="bg-white border-2 border-[#0e1c2e] p-4 neo-shadow-xs flex flex-col gap-2.5">
                      <div className="flex items-center justify-between border-b-2 border-[#0e1c2e] pb-2 flex-wrap gap-2">
                        <div className="flex items-center gap-1.5 font-headline font-black text-xs uppercase text-[#0e1c2e]">
                          <span className="material-symbols-outlined text-base text-[#006a61]">receipt</span>
                          <span>Ventas de esta caja ({completedSales.length})</span>
                        </div>
                        <span className="font-mono text-xs font-bold text-gray-600">
                          Productos vendidos: <strong>{totalItemsVendidos}</strong>
                        </span>
                      </div>

                      {shiftSales.length === 0 ? (
                        <div className="p-6 bg-gray-50 border border-dashed border-gray-300 text-center font-mono text-xs text-gray-500">
                          No se registraron ventas durante este turno.
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-[#0e1c2e]">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#0e1c2e] text-white font-headline uppercase text-[10px] tracking-wider border-b border-[#0e1c2e]">
                                <th className="p-2.5 border-r border-white/20">Factura</th>
                                <th className="p-2.5 border-r border-white/20">Hora</th>
                                <th className="p-2.5 border-r border-white/20">Cliente</th>
                                <th className="p-2.5 border-r border-white/20 text-center">Ítems</th>
                                <th className="p-2.5 border-r border-white/20">Medios de Pago</th>
                                <th className="p-2.5 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {shiftSales.map((s) => {
                                const cli = clientes.find((c) => c.id === s.cliente_id);
                                const d = new Date(s.fecha_hora);
                                let horaDisplay = s.fecha_hora.substring(11, 16);
                                if (!isNaN(d.getTime())) {
                                  let h = d.getHours();
                                  const m = d.getMinutes().toString().padStart(2, '0');
                                  const ampm = h >= 12 ? 'p. m.' : 'a. m.';
                                  h = h % 12 || 12;
                                  horaDisplay = `${h}:${m} ${ampm}`;
                                }
                                const totalItems = s.items.reduce((sum, item) => sum + item.cantidad, 0);

                                return (
                                  <tr key={s.id} className="border-b border-gray-200 hover:bg-[#f0f3ff]/40 transition-colors">
                                    <td className="p-2 border-r border-gray-200 font-mono font-bold">
                                      {s.numero}
                                      {s.estado === 'anulada' && (
                                        <span className="ml-1 text-[9px] bg-red-100 text-red-700 px-1 border border-red-300 font-bold">
                                          ANULADA
                                        </span>
                                      )}
                                    </td>
                                    <td className="p-2 border-r border-gray-200 font-mono whitespace-nowrap text-gray-600">
                                      {horaDisplay}
                                    </td>
                                    <td className="p-2 border-r border-gray-200 font-semibold text-[#0e1c2e]">
                                      {cli ? cli.nombre_completo : 'Venta Mostrador'}
                                    </td>
                                    <td className="p-2 border-r border-gray-200 text-center font-mono">
                                      {totalItems}
                                    </td>
                                    <td className="p-2 border-r border-gray-200 font-mono">
                                      <div className="flex items-center gap-1 flex-wrap">
                                        {s.pagos.map((p) => (
                                          <span
                                            key={p.id}
                                            className={`inline-block px-1.5 py-0.2 text-[10px] font-bold uppercase border ${
                                              p.metodo === 'efectivo'
                                                ? 'bg-[#dcfce7] text-[#14532d] border-[#16a34a]'
                                                : p.metodo === 'transferencia'
                                                ? 'bg-[#e0f2fe] text-[#0369a1] border-[#0284c7]'
                                                : p.metodo === 'datafono'
                                                ? 'bg-[#ede9fe] text-[#5b21b6] border-[#7c3aed]'
                                                : 'bg-[#fef9c3] text-[#713f12] border-[#ca8a04]'
                                            }`}
                                          >
                                            {p.metodo === 'datafono' ? 'datáfono' : p.metodo} ({formatCOP(p.monto)})
                                          </span>
                                        ))}
                                      </div>
                                    </td>
                                    <td className="p-2 text-right font-mono font-bold text-[#006a61]">
                                      {formatCOP(s.total)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr className="bg-[#f0f3ff] font-headline font-bold border-t-2 border-[#0e1c2e]">
                                <td colSpan={3} className="p-2.5 border-r border-[#0e1c2e] uppercase text-[11px]">
                                  Total
                                </td>
                                <td className="p-2.5 border-r border-[#0e1c2e] text-center font-mono font-bold">
                                  {totalItemsVendidos} ítems
                                </td>
                                <td className="p-2.5 border-r border-[#0e1c2e] font-mono text-[11px] text-gray-600">
                                  {completedSales.length} facturas
                                </td>
                                <td className="p-2.5 text-right font-mono font-black text-sm text-[#006a61]">
                                  {formatCOP(totalVentasTurno)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Footer Actions */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t-2 border-[#0e1c2e]">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="px-4 py-2 bg-white hover:bg-gray-100 text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow-xs font-headline font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5"
                      >
                        <span className="material-symbols-outlined text-base">print</span>
                        <span>Imprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTurnoDetail(null)}
                        className="px-5 py-2 bg-[#006a61] hover:bg-[#005049] text-white border-2 border-[#0e1c2e] neo-shadow-xs font-headline font-bold text-xs uppercase cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5"
                      >
                        Cerrar
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {/* Avatar Enlarged & Edit Modal */}
      <AvatarModal
        isOpen={Boolean(selectedAvatarEmp)}
        onClose={() => setSelectedAvatarEmp(null)}
        empleado={selectedAvatarEmp}
      />
    </div>
  );
};
