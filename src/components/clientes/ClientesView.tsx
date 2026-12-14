import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { usarBuscadorListo } from '../../hooks/usarBuscadorListo';
import { Cliente, Mascota } from '../../types';
import { formatCOP, formatTelefono, formatDateConHora } from '../../utils/formatters';
import { DogIcon, CatIcon, PetSpeciesIcon } from '../common/PetIcons';
import { ResizableSplit } from '../common/ResizableSplit';
import { JuntoALaFila } from '../common/JuntoALaFila';
import { PinGate } from '../common/PinGate';
import { NeoDatePicker } from '../common/NeoDatePicker';
import { hoyLocal as hoyTexto } from '../../utils/cuadre';
import { avisar, confirmar } from '../../utils/dialogos';
import { NuevoCliente } from './NuevoCliente';
import { actualizarClientesBanos } from './usarClientesBanos';

export const ClientesView: React.FC = () => {
  const {
    clientes,
    mascotas,
    ventas,
    citas,
    getClienteSaldoFiado,
    addCliente,
    updateCliente,
    addMascota,
    updateMascota,
    deleteMascota,
    currentUser,
    setActiveTab,
    movimientosFiado,
  } = useApp();

  const isAdmin = currentUser?.rol === 'administrador';
  // Cashiers type the Fiados PIN before seeing a client's debts history
  const [fichaPinOk, setFichaPinOk] = useState(false);
  const verFiados = isAdmin || fichaPinOk;

  const [searchQuery, setSearchQuery] = useState('');
  // El cursor queda en el buscador: se escribe sin hacer clic
  const buscarRef = useRef<HTMLInputElement>(null);
  usarBuscadorListo(buscarRef);
  const [soloConDeuda, setSoloConDeuda] = useState(false);

  // Detail Drawer / Panel
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  const listaRef = useRef<HTMLElement>(null);
  useEffect(() => {
    try {
      const id = sessionStorage.getItem('nuno_open_cliente_id');
      if (!id) return;
      sessionStorage.removeItem('nuno_open_cliente_id');
      const c = clientes.find((x) => x.id === id);
      if (c) setSelectedCliente(c);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [activeDossierTab, setActiveDossierTab] = useState<
    'resumen' | 'mascotas' | 'citas' | 'compras' | 'fiados'
  >('resumen');

  // Interface for pets in client form
  interface FormMascota {
    id?: string;
    tempId: string;
    nombre: string;
    especie: 'perro' | 'gato';
    raza: string;
    notas?: string;
    fecha_nacimiento?: string;
    isNew?: boolean;
  }

  // Create / Edit Client Modal State
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingCliente, setEditingCliente] = useState<Cliente | null>(null);
  const [formNombre, setFormNombre] = useState('');
  const [formTelefono, setFormTelefono] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formNotas, setFormNotas] = useState('');
  const [clientPets, setClientPets] = useState<FormMascota[]>([]);
  const [deletedPetIds, setDeletedPetIds] = useState<string[]>([]);

  // Add / Edit Single Pet Modal (from dossier)
  const [isPetModalOpen, setIsPetModalOpen] = useState(false);
  const [editingPet, setEditingPet] = useState<Mascota | null>(null);
  const [petNombre, setPetNombre] = useState('');
  const [petEspecie, setPetEspecie] = useState<'perro' | 'gato'>('perro');
  const [petRaza, setPetRaza] = useState('');
  const [petNacimiento, setPetNacimiento] = useState('');
  const [petNotas, setPetNotas] = useState('');

  // Filtered clients list
  const filteredClientes = clientes.filter((c) => {
    const cliMascotas = mascotas.filter((m) => m.cliente_id === c.id);
    const petMatch = cliMascotas.some((m) =>
      m.nombre.toLowerCase().includes(searchQuery.toLowerCase())
    );
    const nameOrTelMatch =
      c.nombre_completo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.telefono.includes(searchQuery);

    const saldo = getClienteSaldoFiado(c.id);
    const debtMatch = !soloConDeuda || saldo > 0;

    return (nameOrTelMatch || petMatch) && debtMatch;
  });

  // Clientes nuevos: el mismo formulario de la Caja (y se crean también en Nuno-Baños)
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const handleOpenCreateClient = () => setNuevoAbierto(true);

  const handleOpenEditClient = (c: Cliente) => {
    setEditingCliente(c);
    setFormNombre(c.nombre_completo);
    setFormTelefono(c.telefono.replace('+57 ', ''));
    setFormEmail(c.email || '');
    setFormNotas(c.notas || '');
    setDeletedPetIds([]);

    const existing = mascotas.filter((m) => m.cliente_id === c.id);
    if (existing.length > 0) {
      setClientPets(
        existing.map((m) => ({
          id: m.id,
          tempId: m.id,
          nombre: m.nombre,
          especie: m.especie,
          raza: m.raza || '',
          notas: m.notas || '',
          fecha_nacimiento: m.fecha_nacimiento || '',
          isNew: false,
        }))
      );
    } else {
      setClientPets([
        {
          tempId: `pet-${Date.now()}-1`,
          nombre: '',
          especie: 'perro',
          raza: '',
          notas: '',
          isNew: true,
        },
      ]);
    }
    setIsClientModalOpen(true);
  };

  // Sidebar "Nuevo cliente" button
  useEffect(() => {
    const onQuick = (e: Event) => {
      if ((e as CustomEvent).detail === 'clientes') handleOpenCreateClient();
    };
    window.addEventListener('nuno:quick-action', onQuick);
    return () => window.removeEventListener('nuno:quick-action', onQuick);
  });

  const handleAddPetToClientForm = () => {
    setClientPets((prev) => [
      ...prev,
      {
        tempId: `pet-${Date.now()}-${prev.length + 1}`,
        nombre: '',
        especie: 'perro',
        raza: '',
        notas: '',
        isNew: true,
      },
    ]);
  };

  const handleRemovePetFromClientForm = (tempId: string) => {
    const petToRemove = clientPets.find((p) => p.tempId === tempId);
    if (petToRemove?.id) {
      setDeletedPetIds((prev) => [...prev, petToRemove.id!]);
    }
    setClientPets((prev) => prev.filter((p) => p.tempId !== tempId));
  };

  const handleUpdatePetField = <K extends keyof FormMascota>(
    tempId: string,
    field: K,
    value: FormMascota[K]
  ) => {
    setClientPets((prev) =>
      prev.map((p) => (p.tempId === tempId ? { ...p, [field]: value } : p))
    );
  };

  const handleSaveClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNombre.trim() || !formTelefono.trim()) return;

    if (editingCliente) {
      // 1. Update client personal info
      updateCliente(editingCliente.id, {
        nombre_completo: formNombre.trim(),
        telefono: formatTelefono(formTelefono.trim()),
        email: formEmail.trim() || undefined,
        notas: formNotas.trim() || undefined,
      });

      // 2. Delete removed pets
      deletedPetIds.forEach((pid) => deleteMascota(pid));

      // 3. Update existing pets or add new pets
      clientPets.forEach((p) => {
        if (!p.nombre.trim()) return;
        if (p.id && !p.isNew) {
          updateMascota(p.id, {
            nombre: p.nombre.trim(),
            especie: p.especie,
            raza: p.raza.trim() || 'Criollo',
            notas: p.notas?.trim() || undefined,
          });
        } else {
          addMascota({
            cliente_id: editingCliente.id,
            nombre: p.nombre.trim(),
            especie: p.especie,
            raza: p.raza.trim() || 'Criollo',
            notas: p.notas?.trim() || undefined,
          });
        }
      });

      if (selectedCliente && selectedCliente.id === editingCliente.id) {
        setSelectedCliente({
          ...selectedCliente,
          nombre_completo: formNombre.trim(),
          telefono: formatTelefono(formTelefono.trim()),
          email: formEmail.trim() || undefined,
          notas: formNotas.trim() || undefined,
        });
      }
    } else {
      // Create new client
      const validPets = clientPets.filter((p) => p.nombre.trim().length > 0);
      if (validPets.length === 0) {
        void avisar('Por favor ingresa al menos el nombre de una mascota para registrar al cliente.', { titulo: 'Falta un dato' });
        return;
      }

      const nuevo = addCliente({
        nombre_completo: formNombre.trim(),
        telefono: formatTelefono(formTelefono.trim()),
        email: formEmail.trim() || undefined,
        notas: formNotas.trim() || undefined,
      });

      validPets.forEach((p) => {
        addMascota({
          cliente_id: nuevo.id,
          nombre: p.nombre.trim(),
          especie: p.especie,
          raza: p.raza.trim() || 'Criollo',
          notas: p.notas?.trim() || undefined,
        });
      });

      setSelectedCliente(nuevo);
      setActiveDossierTab('mascotas');
    }
    setIsClientModalOpen(false);
  };

  const handleOpenAddPet = () => {
    setEditingPet(null);
    setPetNombre('');
    setPetEspecie('perro');
    setPetRaza('');
    setPetNacimiento('');
    setPetNotas('');
    setIsPetModalOpen(true);
  };

  const handleOpenEditPet = (m: Mascota) => {
    setEditingPet(m);
    setPetNombre(m.nombre);
    setPetEspecie(m.especie);
    setPetRaza(m.raza || '');
    setPetNacimiento(m.fecha_nacimiento || '');
    setPetNotas(m.notas || '');
    setIsPetModalOpen(true);
  };

  const handleDeletePet = async (petId: string, petNombre: string) => {
    if (
      await confirmar(`Se quitará "${petNombre}" de este cliente.`, {
        titulo: '¿Eliminar la mascota?',
        aceptar: 'Eliminar',
        peligro: true,
      })
    ) {
      deleteMascota(petId);
    }
  };

  const handleSavePet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!petNombre.trim()) return;

    if (editingPet) {
      updateMascota(editingPet.id, {
        nombre: petNombre.trim(),
        especie: petEspecie,
        raza: petRaza.trim() || 'Criollo',
        fecha_nacimiento: petNacimiento || undefined,
        notas: petNotas.trim() || undefined,
      });
    } else if (selectedCliente) {
      addMascota({
        cliente_id: selectedCliente.id,
        nombre: petNombre.trim(),
        especie: petEspecie,
        raza: petRaza.trim() || 'Criollo',
        fecha_nacimiento: petNacimiento || undefined,
        notas: petNotas.trim() || undefined,
      });
    }

    setIsPetModalOpen(false);
    setEditingPet(null);
    setPetNombre('');
    setPetRaza('');
    setPetNacimiento('');
    setPetNotas('');
  };

  const card =
    'bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_1px_2px_rgba(14,28,46,0.04),0_10px_28px_-16px_rgba(14,28,46,0.18)]';
  const initialsOf = (name: string) =>
    name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  const ESTADO_CITA: Record<string, { label: string; cls: string }> = {
    programada: { label: 'Programada', cls: 'bg-[#cddbf4]/70 text-[#0e1c2e]' },
    en_curso: { label: 'En curso', cls: 'bg-[#86f2e4]/40 text-[#00201d]' },
    completada: { label: 'Hecha', cls: 'bg-[#dcfce7] text-[#166534]' },
    cancelada: { label: 'Cancelada', cls: 'bg-[#ffdad6] text-[#ba1a1a]' },
    no_asistio: { label: 'No vino', cls: 'bg-[#fef9c3] text-[#854d0e]' },
  };
  const citaBadge = (estado: string) => {
    const e = ESTADO_CITA[estado] || { label: estado, cls: 'bg-[#f5f7fb] text-gray-600' };
    return <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${e.cls}`}>{e.label}</span>;
  };
  const sectionHead = (title: string, action?: React.ReactNode) => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-gray-500">{title}</span>
      {action}
    </div>
  );
  const linkBtn = 'rounded-full px-2.5 py-1 text-xs font-semibold text-[#006a61] hover:bg-[#86f2e4]/30 flex items-center gap-1 cursor-pointer';
  const emptyBox = (text: string) => (
    <div className="rounded-2xl bg-[#f5f7fb] px-4 py-5 text-center text-sm text-gray-500">{text}</div>
  );

  return (
    <div className="flex flex-col gap-6 font-body">
      {/* Toolbar */}
      <div className={`${card} p-3 flex flex-wrap items-center gap-2`}>
        <div className="relative flex-1 min-w-[240px]">
          <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-xl pointer-events-none">
            search
          </span>
          <input
                  ref={buscarRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Busca por nombre, teléfono o mascota..."
            className="w-full h-11 rounded-full bg-[#f5f7fb] border border-[#e6e9f0] pl-12 pr-4 text-sm text-[#0e1c2e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#86f2e4]"
          />
        </div>
        <button
          onClick={() => setSoloConDeuda(!soloConDeuda)}
          className={`h-11 px-4 rounded-full text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            soloConDeuda ? 'bg-[#f8db42] text-[#0e1c2e]' : 'bg-[#f5f7fb] text-gray-600 hover:bg-[#eef0f5]'
          }`}
        >
          <span className="material-symbols-outlined text-lg">attach_money</span>
          Solo los que deben
        </button>
      </div>

      <ResizableSplit
        storageKey="nuno_clientes_ficha_width"
        defaultRightWidth={460}
        minRightWidth={360}
        minLeftWidth={380}
        className="lg:items-start"
        left={
          <section ref={listaRef} className={`${card} overflow-hidden`}>
            <div className="px-5 py-4 flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#0e1c2e]">Tus clientes</h3>
              <span className="rounded-full bg-[#f5f7fb] px-3 py-1 text-xs font-semibold text-gray-600">
                {filteredClientes.length}
              </span>
              <button
                type="button"
                onClick={actualizarClientesBanos}
                title="Traer ahora los clientes de Nuno-Baños (se actualiza solo cada 5 minutos)"
                className="ml-auto w-8 h-8 rounded-full hover:bg-[#f5f7fb] text-gray-500 hover:text-[#006a61] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">sync</span>
              </button>
            </div>

            {filteredClientes.length === 0 ? (
              <div className="px-5 pb-12 pt-4 flex flex-col items-center gap-3 text-center">
                <span className="w-14 h-14 rounded-full bg-[#86f2e4]/30 text-[#006a61] flex items-center justify-center">
                  <span className="material-symbols-outlined text-3xl">group</span>
                </span>
                <p className="font-semibold text-[#0e1c2e]">
                  {clientes.length === 0 ? 'Todavía no hay clientes' : 'Nadie coincide con esa búsqueda'}
                </p>
                <p className="text-xs text-gray-500 max-w-xs">
                  {clientes.length === 0
                    ? 'Si la caja está conectada a Nuno-Baños, sus clientes aparecen aquí solos. También puedes agregarlos tú.'
                    : 'Busca por nombre, celular o el nombre de la mascota.'}
                </p>
                {clientes.length === 0 && (
                  <button
                    type="button"
                    onClick={() => handleOpenCreateClient()}
                    className="px-4 py-2 rounded-full bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg">person_add</span>
                    Agregar el primero
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col">
                {filteredClientes.map((c) => {
                  const cliMascotas = mascotas.filter((m) => m.cliente_id === c.id);
                  const deuda = getClienteSaldoFiado(c.id);
                  const isSelected = selectedCliente?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      data-fila={c.id}
                      onClick={() => setSelectedCliente(c)}
                      className={`relative px-5 py-4 border-t border-[#eef0f5] flex items-center gap-4 cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#86f2e4]/15' : 'hover:bg-[#f9fafe]'
                      }`}
                    >
                      {isSelected && <span className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-[#006a61]" />}
                      <span className="w-11 h-11 rounded-full bg-[#fbcfe8] text-[#765469] text-sm font-bold flex items-center justify-center shrink-0">
                        {initialsOf(c.nombre_completo)}
                      </span>

                      <div className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-sm text-[#0e1c2e] truncate">{c.nombre_completo}</span>
                          {c.banos_id && (
                            <span title="También está en Nuno-Baños" className="shrink-0 rounded-full bg-[#dbeafe] text-[#1e40af] px-1.5 py-0.5 text-[10px] font-semibold flex items-center gap-0.5">
                              <span className="material-symbols-outlined text-[12px]">shower</span>
                              Baños
                            </span>
                          )}
                        </span>
                        {isAdmin ? (
                          <span className="block text-xs text-gray-500 truncate">{c.telefono}</span>
                        ) : (
                          <span className="text-xs text-gray-400 flex items-center gap-1 select-none" title="Teléfono protegido">
                            <span className="material-symbols-outlined text-xs">lock</span>
                            ••••••••••
                          </span>
                        )}
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {cliMascotas.length > 0 ? (
                            cliMascotas.map((m) => {
                              const isPerro = m.especie === 'perro';
                              return (
                                <span
                                  key={m.id}
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold flex items-center gap-1 ${
                                    isPerro ? 'bg-[#86f2e4]/40 text-[#003833]' : 'bg-[#fbcfe8]/70 text-[#3d112b]'
                                  }`}
                                  title={`${m.nombre} (${isPerro ? 'Perro' : 'Gato'}${m.raza ? ` - ${m.raza}` : ''})`}
                                >
                                  {isPerro ? <DogIcon className="w-3.5 h-3.5 shrink-0" /> : <CatIcon className="w-3.5 h-3.5 shrink-0" />}
                                  {m.nombre}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-[11px] text-gray-400">Sin mascotas</span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                          deuda > 0 ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-[#dcfce7] text-[#166534]'
                        }`}
                      >
                        {deuda > 0 ? (verFiados ? formatCOP(deuda) : 'Debe') : 'Al día'}
                      </span>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEditClient(c);
                        }}
                        title="Editar datos"
                        className="w-9 h-9 rounded-full text-gray-400 hover:bg-[#f8db42]/50 hover:text-[#0e1c2e] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      >
                        <span className="material-symbols-outlined text-lg">edit</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        }
        right={
          selectedCliente && (
          <JuntoALaFila lista={listaRef} fila={selectedCliente.id}>
          {(() => {
            const cliMascotas = mascotas.filter((m) => m.cliente_id === selectedCliente.id);
            const cliCitas = citas.filter((c) => c.cliente_id === selectedCliente.id);
            const cliVentasAll = ventas.filter((v) => v.cliente_id === selectedCliente.id);
            const cliVentas = cliVentasAll.filter((v) => v.estado === 'completada');
            const totalComprado = cliVentas.reduce((acc, v) => acc + v.total, 0);
            const proxCita = cliCitas.find((c) => c.estado === 'programada');
            const deuda = getClienteSaldoFiado(selectedCliente.id);
            const clientMovs = (movimientosFiado || [])
              .filter((m) => m.cliente_id === selectedCliente.id)
              .sort((a, b) => new Date(b.creado_en || 0).getTime() - new Date(a.creado_en || 0).getTime());
            const ultimasCompras = [...cliVentasAll]
              .sort((a, b) => new Date(b.fecha_hora).getTime() - new Date(a.fecha_hora).getTime())
              .slice(0, 3);
            const ultimaVisita = ultimasCompras[0]?.fecha_hora;

            const tabs: { id: typeof activeDossierTab; label: string; count?: number }[] = [
              { id: 'resumen', label: 'Resumen' },
              { id: 'mascotas', label: 'Mascotas', count: cliMascotas.length },
              { id: 'citas', label: 'Citas', count: cliCitas.length },
              { id: 'compras', label: 'Compras', count: cliVentasAll.length },
              { id: 'fiados', label: 'Fiados', count: clientMovs.length },
            ];

            const petCard = (m: Mascota, withActions: boolean) => (
              <div key={m.id} className="rounded-2xl bg-white border border-[#e6e9f0] p-3 flex items-start gap-3">
                <span
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    m.especie === 'perro' ? 'bg-[#86f2e4]/50 text-[#00201d]' : 'bg-[#fbcfe8] text-[#2c1325]'
                  }`}
                >
                  <PetSpeciesIcon especie={m.especie} className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <strong className="block font-semibold text-sm text-[#0e1c2e] truncate">{m.nombre}</strong>
                  <span className="block text-xs text-gray-500 truncate">
                    {m.especie === 'perro' ? 'Perro' : 'Gato'} · {m.raza || 'Criollo'}
                    {m.fecha_nacimiento && ` · Nació ${m.fecha_nacimiento}`}
                  </span>
                  {m.notas && <p className="text-xs text-gray-500 italic mt-1">"{m.notas}"</p>}
                </div>
                {withActions && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEditPet(m)}
                      className="w-8 h-8 rounded-full text-gray-400 hover:bg-[#f8db42]/50 hover:text-[#0e1c2e] flex items-center justify-center cursor-pointer"
                      title="Editar mascota"
                    >
                      <span className="material-symbols-outlined text-base">edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePet(m.id, m.nombre)}
                      className="w-8 h-8 rounded-full text-gray-400 hover:bg-[#ffdad6] hover:text-[#ba1a1a] flex items-center justify-center cursor-pointer"
                      title="Eliminar mascota"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </div>
                )}
              </div>
            );

            const ventaRow = (v: (typeof ventas)[number]) => (
              <div key={v.id} className="rounded-2xl bg-white border border-[#e6e9f0] px-3 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <strong className="block text-sm text-[#0e1c2e]">{v.numero}</strong>
                  <span className="block text-xs text-gray-500">{formatDateConHora(v.fecha_hora)}</span>
                </div>
                <div className="text-right shrink-0">
                  <span className="block font-display font-bold text-[#006a61]">{formatCOP(v.total)}</span>
                  {v.estado !== 'completada' && <span className="text-[11px] text-[#ba1a1a] capitalize">{v.estado}</span>}
                </div>
              </div>
            );

            return (
              <div className={`${card} flex flex-col overflow-hidden`}>
                {/* Header */}
                <div data-ficha-cabeza className="p-5 bg-[#fbcfe8]/35 flex items-start gap-4">
                  <span className="w-14 h-14 rounded-full bg-[#fbcfe8] text-[#765469] text-lg font-bold flex items-center justify-center shrink-0">
                    {initialsOf(selectedCliente.nombre_completo)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display font-bold text-lg text-[#0e1c2e] leading-tight">{selectedCliente.nombre_completo}</h3>
                    {isAdmin ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs text-[#765469]">
                        <span className="flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm">call</span>
                          {selectedCliente.telefono}
                        </span>
                        <span className="flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm">mail</span>
                          {selectedCliente.email || 'Sin correo'}
                        </span>
                      </div>
                    ) : (
                      <span className="flex items-center gap-1 mt-1 text-xs text-gray-500">
                        <span className="material-symbols-outlined text-sm">lock</span>
                        Teléfono oculto
                      </span>
                    )}
                    {isAdmin && selectedCliente.notas && (
                      <p className="text-xs text-[#0e1c2e]/70 mt-1.5 italic">"{selectedCliente.notas}"</p>
                    )}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      onClick={() => handleOpenEditClient(selectedCliente)}
                      title="Editar datos"
                      className="w-9 h-9 rounded-full bg-white hover:bg-[#f8db42]/60 text-[#0e1c2e] flex items-center justify-center shadow-sm cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">edit</span>
                    </button>
                    <button
                      onClick={() => setSelectedCliente(null)}
                      title="Cerrar"
                      className="w-9 h-9 rounded-full bg-white hover:bg-[#ffdad6] text-[#0e1c2e] flex items-center justify-center shadow-sm cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  </div>
                </div>

                {/* KPIs */}
                <div className="grid grid-cols-2 gap-2 p-4">
                  {verFiados ? (
                    <div className={`rounded-2xl px-3 py-2.5 ${deuda > 0 ? 'bg-[#ffdad6]/60' : 'bg-[#dcfce7]/70'}`}>
                      <span className="block text-[11px] text-gray-500">Debe</span>
                      <strong className={`block font-display text-base ${deuda > 0 ? 'text-[#ba1a1a]' : 'text-[#166534]'}`}>
                        {deuda > 0 ? formatCOP(deuda) : 'Nada'}
                      </strong>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveDossierTab('fiados')}
                      className="rounded-2xl px-3 py-2.5 bg-[#f8db42]/25 hover:bg-[#f8db42]/40 text-left cursor-pointer transition-colors"
                    >
                      <span className="block text-[11px] text-gray-500">Debe</span>
                      <strong className="flex items-center gap-1 text-sm text-[#6b5a00]">
                        <span className="material-symbols-outlined text-base">lock</span>
                        Ver con PIN
                      </strong>
                    </button>
                  )}
                  <div className="rounded-2xl px-3 py-2.5 bg-[#86f2e4]/20">
                    <span className="block text-[11px] text-gray-500">Ha comprado</span>
                    <strong className="block font-display text-base text-[#006a61]">{formatCOP(totalComprado)}</strong>
                    <span className="block text-[11px] text-gray-500">{cliVentas.length} compras</span>
                  </div>
                  {isAdmin ? (
                    <div className="rounded-2xl px-3 py-2.5 bg-[#f5f7fb]">
                      <span className="block text-[11px] text-gray-500">Última compra</span>
                      <strong className="block text-sm text-[#0e1c2e]">
                        {ultimaVisita ? new Date(ultimaVisita).toLocaleDateString('es-CO') : 'Aún no'}
                      </strong>
                    </div>
                  ) : (
                    <div className="rounded-2xl px-3 py-2.5 bg-[#f5f7fb]">
                      <span className="block text-[11px] text-gray-500">Mascotas</span>
                      <strong className="block text-sm text-[#0e1c2e]">{cliMascotas.length}</strong>
                    </div>
                  )}
                  <div className="rounded-2xl px-3 py-2.5 bg-[#cddbf4]/40">
                    <span className="block text-[11px] text-gray-500">Próxima cita</span>
                    <strong className="block text-sm text-[#0e1c2e] truncate">
                      {proxCita ? `${proxCita.fecha} · ${proxCita.hora}` : 'Ninguna'}
                    </strong>
                  </div>
                </div>

                {/* Tabs */}
                <div className="px-4">
                  <div className="flex gap-1 p-1 rounded-full bg-[#f5f7fb] overflow-x-auto [scrollbar-width:none]">
                    {tabs.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setActiveDossierTab(t.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap flex items-center gap-1 cursor-pointer transition-all ${
                          activeDossierTab === t.id ? 'bg-white text-[#006a61] shadow-sm' : 'text-gray-500 hover:text-[#0e1c2e]'
                        }`}
                      >
                        {t.label}
                        {t.count !== undefined && t.count > 0 && <span className="text-[10px] opacity-60">{t.count}</span>}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 flex flex-col gap-4 text-sm">
                  {/* RESUMEN */}
                  {activeDossierTab === 'resumen' && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setActiveTab('caja')}
                          className="py-2.5 rounded-full bg-[#86f2e4] hover:bg-[#6bd8cb] text-[#00201d] text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-lg">point_of_sale</span>
                          Nueva venta
                        </button>
                        <button
                          onClick={() => setActiveTab('agenda')}
                          className="py-2.5 rounded-full bg-[#f8db42] hover:bg-[#e9cd37] text-[#0e1c2e] text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-lg">event</span>
                          Agendar cita
                        </button>
                      </div>

                      <div className="flex flex-col gap-2">
                        {sectionHead(
                          `Mascotas (${cliMascotas.length})`,
                          <button onClick={handleOpenAddPet} className={linkBtn}>
                            <span className="material-symbols-outlined text-sm">add</span>
                            Agregar
                          </button>
                        )}
                        {cliMascotas.length > 0 ? cliMascotas.map((m) => petCard(m, false)) : emptyBox('Sin mascotas')}
                      </div>

                      <div className="flex flex-col gap-2">
                        {sectionHead('Próxima cita')}
                        {proxCita ? (
                          <div className="rounded-2xl bg-[#cddbf4]/35 px-3 py-2.5 flex items-center gap-3">
                            <span className="w-10 h-10 rounded-full bg-white text-[#0e1c2e] flex items-center justify-center shrink-0">
                              <span className="material-symbols-outlined text-xl">event</span>
                            </span>
                            <div className="min-w-0">
                              <strong className="block text-sm text-[#0e1c2e] truncate">{proxCita.servicio}</strong>
                              <span className="block text-xs text-gray-500">
                                {proxCita.fecha} a las {proxCita.hora}
                              </span>
                            </div>
                          </div>
                        ) : (
                          emptyBox('No tiene citas pendientes')
                        )}
                      </div>

                      {isAdmin && (
                      <div className="flex flex-col gap-2">
                        {sectionHead(
                          'Últimas compras',
                          cliVentasAll.length > 3 && (
                            <button onClick={() => setActiveDossierTab('compras')} className={linkBtn}>
                              Ver todas
                              <span className="material-symbols-outlined text-sm">arrow_forward</span>
                            </button>
                          )
                        )}
                        {ultimasCompras.length > 0 ? ultimasCompras.map(ventaRow) : emptyBox('Aún no ha comprado')}
                      </div>
                      )}

                      <div className="flex flex-col gap-2">
                        {sectionHead(
                          'Fiado',
                          clientMovs.length > 0 && (
                            <button onClick={() => setActiveDossierTab('fiados')} className={linkBtn}>
                              Ver movimientos
                              <span className="material-symbols-outlined text-sm">arrow_forward</span>
                            </button>
                          )
                        )}
                        <div
                          className={`rounded-2xl px-3 py-2.5 flex items-center justify-between gap-3 ${
                            deuda > 0 ? 'bg-[#ffdad6]/60 text-[#ba1a1a]' : 'bg-[#dcfce7]/70 text-[#166534]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 text-sm font-semibold">
                            <span className="material-symbols-outlined text-lg">{deuda > 0 ? 'warning' : 'check_circle'}</span>
                            {deuda > 0 ? 'Tiene una deuda' : 'No debe nada'}
                          </span>
                          {deuda > 0 &&
                            (verFiados ? (
                              <strong className="font-display">{formatCOP(deuda)}</strong>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setActiveDossierTab('fiados')}
                                className="text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-sm">lock</span>
                                Ver con PIN
                              </button>
                            ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* MASCOTAS */}
                  {activeDossierTab === 'mascotas' && (
                    <div className="flex flex-col gap-2">
                      {sectionHead(
                        'Mascotas del cliente',
                        <button onClick={handleOpenAddPet} className={linkBtn}>
                          <span className="material-symbols-outlined text-sm">add</span>
                          Agregar mascota
                        </button>
                      )}
                      {cliMascotas.length > 0 ? cliMascotas.map((m) => petCard(m, true)) : emptyBox('Sin mascotas')}
                    </div>
                  )}

                  {/* CITAS */}
                  {activeDossierTab === 'citas' && (
                    <div className="flex flex-col gap-2">
                      {cliCitas.length === 0
                        ? emptyBox('No tiene citas')
                        : cliCitas.map((c) => (
                            <div key={c.id} className="rounded-2xl bg-white border border-[#e6e9f0] px-3 py-2.5 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <strong className="block text-sm text-[#0e1c2e] truncate">{c.servicio}</strong>
                                <span className="block text-xs text-gray-500">
                                  {c.fecha} · {c.hora}
                                </span>
                              </div>
                              {citaBadge(c.estado)}
                            </div>
                          ))}
                    </div>
                  )}

                  {/* COMPRAS */}
                  {activeDossierTab === 'compras' && (
                    <div className="flex flex-col gap-2">
                      {cliVentasAll.length === 0 ? emptyBox('Aún no ha comprado') : cliVentasAll.map(ventaRow)}
                    </div>
                  )}

                  {/* FIADOS */}
                  {activeDossierTab === 'fiados' && !isAdmin && !fichaPinOk && (
                    <PinGate compact onUnlock={() => setFichaPinOk(true)} />
                  )}
                  {activeDossierTab === 'fiados' && (isAdmin || fichaPinOk) && (
                    <div className="flex flex-col gap-2">
                      <div
                        className={`rounded-2xl px-3 py-2.5 flex items-center justify-between gap-3 ${
                          deuda > 0 ? 'bg-[#ffdad6]/60 text-[#ba1a1a]' : 'bg-[#dcfce7]/70 text-[#166534]'
                        }`}
                      >
                        <span className="text-sm font-semibold">{deuda > 0 ? 'Debe' : 'No debe nada'}</span>
                        {deuda > 0 && <strong className="font-display text-base">{formatCOP(deuda)}</strong>}
                      </div>
                      {sectionHead(
                        `Movimientos (${clientMovs.length})`,
                        <button type="button" onClick={() => setActiveTab('fiados')} className={linkBtn}>
                          Ir a Fiados
                          <span className="material-symbols-outlined text-sm">arrow_forward</span>
                        </button>
                      )}
                      {clientMovs.length === 0
                        ? emptyBox('No tiene fiados ni pagos')
                        : clientMovs.map((m) => {
                            const isAbono = m.tipo === 'abono';
                            const isDevolucion = m.tipo === 'devolucion';
                            return (
                              <div key={m.id} className="rounded-2xl bg-white border border-[#e6e9f0] px-3 py-2.5 flex items-center gap-3">
                                <span
                                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                    isAbono
                                      ? 'bg-[#dcfce7] text-[#15803d]'
                                      : isDevolucion
                                      ? 'bg-[#cddbf4]/60 text-[#0e1c2e]'
                                      : 'bg-[#ffdad6] text-[#ba1a1a]'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-lg">
                                    {isAbono ? 'south_west' : isDevolucion ? 'undo' : 'north_east'}
                                  </span>
                                </span>
                                <div className="min-w-0 flex-1">
                                  <strong className="block text-sm text-[#0e1c2e] truncate">
                                    {m.nota || (isAbono ? 'Pago a la deuda' : 'Venta fiada')}
                                  </strong>
                                  <span className="block text-xs text-gray-500">{formatDateConHora(m.creado_en)}</span>
                                </div>
                                <span
                                  className={`font-display font-bold shrink-0 ${
                                    isAbono ? 'text-[#15803d]' : isDevolucion ? 'text-[#005049]' : 'text-[#ba1a1a]'
                                  }`}
                                >
                                  {isAbono ? '-' : '+'}
                                  {formatCOP(m.monto)}
                                </span>
                              </div>
                            );
                          })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
          </JuntoALaFila>
          )
        }
      />

      {/* CREATE / EDIT CLIENT MODAL (CLI-02) */}
      {isClientModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsClientModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto cursor-pointer"
        >
          <div className="w-full max-w-2xl bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl overflow-hidden flex flex-col my-auto max-h-[92vh] cursor-default">
            {/* Modal Header */}
            <div
              className={`border-b-[3px] border-[#0e1c2e] p-4 flex justify-between items-center ${
                editingCliente ? 'bg-[#cddbf4]' : 'bg-[#86f2e4]'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center text-[#0e1c2e] shrink-0">
                  <span className="material-symbols-outlined text-2xl">
                    {editingCliente ? 'manage_accounts' : 'person_add'}
                  </span>
                </div>
                <div>
                  <h3 className="font-display font-black text-base uppercase text-[#0e1c2e] tracking-tight">
                    {editingCliente
                      ? `Editar Perfil: ${editingCliente.nombre_completo}`
                      : 'Nuevo cliente'}
                  </h3>
                  <p className="font-mono text-[11px] text-[#0e1c2e]/80">
                    {editingCliente
                      ? 'Cambia sus datos y sus mascotas'
                      : 'Sus datos y sus mascotas, todo de una vez'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsClientModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center bg-white hover:bg-[#ffdad6] text-[#ba1a1a] border-2 border-[#0e1c2e] neo-shadow-sm font-bold cursor-pointer transition-colors shrink-0"
                title="Cerrar ventana"
              >
                ✕
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSaveClient} className="p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto">
              {/* SECTION 1: DATOS PERSONALES */}
              <div className="p-4 bg-white border-2 border-[#0e1c2e] shadow-[2px_2px_0px_#0e1c2e] flex flex-col gap-3.5">
                <div className="flex items-center justify-between pb-2 border-b border-[#0e1c2e]/20 text-[#0e1c2e]">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 bg-[#006a61] text-white flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-sm">person</span>
                    </div>
                    <span className="font-headline font-black text-xs uppercase tracking-wide">
                      1. Datos del dueño
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-gray-500 bg-[#f0f3ff] px-2 py-0.5 border border-[#0e1c2e]/30">
                    Básico
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-mono font-black text-[11px] text-[#0e1c2e] uppercase flex items-center gap-1">
                        <span>Nombre Completo</span>
                        <span className="text-[#ba1a1a]">*</span>
                      </label>
                      <span className="text-[9px] font-mono text-[#ba1a1a] font-bold uppercase">Requerido</span>
                    </div>
                    <div className="flex h-11">
                      <span className="bg-[#f0f3ff] border-2 border-r-0 border-[#0e1c2e] px-3 flex items-center justify-center text-[#0e1c2e] shrink-0" title="Nombre del Dueño">
                        <span className="material-symbols-outlined text-base text-[#006a61]">badge</span>
                      </span>
                      <input
                        type="text"
                        required
                        placeholder="Ej. Carolina Gómez"
                        value={formNombre}
                        onChange={(e) => setFormNombre(e.target.value)}
                        className="h-11 w-full px-3 bg-white border-2 border-[#0e1c2e] text-xs font-semibold text-[#0e1c2e] placeholder:text-gray-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#006a61] transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-mono font-black text-[11px] text-[#0e1c2e] uppercase flex items-center gap-1">
                        <span>Celular</span>
                        <span className="text-[#ba1a1a]">*</span>
                      </label>
                      <span className="text-[9px] font-mono text-[#ba1a1a] font-bold uppercase">Requerido</span>
                    </div>
                    <div className="flex h-11">
                      <span className="bg-[#e7eeff] border-2 border-r-0 border-[#0e1c2e] px-3 font-mono font-bold text-xs flex items-center gap-1.5 text-[#0e1c2e] shrink-0" title="Prefijo Colombia (+57)">
                        <span className="material-symbols-outlined text-base text-[#006a61]">call</span>
                        <span>+57</span>
                      </span>
                      <input
                        type="tel"
                        required
                        placeholder="300 123 4567"
                        value={formTelefono}
                        onChange={(e) => setFormTelefono(e.target.value)}
                        className="h-11 w-full px-3 bg-white border-2 border-[#0e1c2e] font-mono text-xs font-bold text-[#0e1c2e] placeholder:text-gray-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#006a61] transition-all"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-mono font-bold text-[11px] text-[#0e1c2e] uppercase">
                        Correo Electrónico
                      </label>
                      <span className="text-[9px] font-mono text-gray-500 uppercase">Opcional</span>
                    </div>
                    <div className="flex h-11">
                      <span className="bg-[#f0f3ff] border-2 border-r-0 border-[#0e1c2e] px-3 flex items-center justify-center text-[#0e1c2e] shrink-0" title="Correo Electrónico">
                        <span className="material-symbols-outlined text-base text-[#006a61]">mail</span>
                      </span>
                      <input
                        type="email"
                        placeholder="cliente@ejemplo.com"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        className="h-11 w-full px-3 bg-white border-2 border-[#0e1c2e] text-xs font-mono text-[#0e1c2e] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#006a61] transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-mono font-bold text-[11px] text-[#0e1c2e] uppercase">
                        Notas / Dirección
                      </label>
                      <span className="text-[9px] font-mono text-gray-500 uppercase">Opcional</span>
                    </div>
                    <div className="flex h-11">
                      <span className="bg-[#f0f3ff] border-2 border-r-0 border-[#0e1c2e] px-3 flex items-center justify-center text-[#0e1c2e] shrink-0" title="Dirección o Notas">
                        <span className="material-symbols-outlined text-base text-[#006a61]">location_on</span>
                      </span>
                      <input
                        type="text"
                        placeholder="Dirección, referencias, preferencias..."
                        value={formNotas}
                        onChange={(e) => setFormNotas(e.target.value)}
                        className="h-11 w-full px-3 bg-white border-2 border-[#0e1c2e] text-xs text-[#0e1c2e] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#006a61] transition-all"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: MASCOTAS DEL CLIENTE */}
              <div className="p-3.5 bg-[#86f2e4]/15 border-2 border-[#0e1c2e] flex flex-col gap-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#0e1c2e]/20">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded bg-[#006a61] text-white flex items-center justify-center font-bold text-xs shrink-0">
                      <span className="material-symbols-outlined text-base">pets</span>
                    </div>
                    <div>
                      <span className="font-headline font-black text-xs uppercase text-[#0e1c2e] block tracking-wide">
                        2. Sus mascotas
                      </span>
                      <span className="font-mono text-[10px] text-gray-600">
                        {clientPets.length} {clientPets.length === 1 ? 'mascota registrada' : 'mascotas registradas'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddPetToClientForm}
                    className="bg-[#f8db42] hover:bg-[#e9cd37] text-[#0e1c2e] border-2 border-[#0e1c2e] neo-shadow-sm px-3 py-1.5 font-headline font-black text-xs uppercase flex items-center gap-1 cursor-pointer active:translate-x-0.5 active:translate-y-0.5 transition-all"
                  >
                    <span className="material-symbols-outlined text-sm font-bold">add</span>
                    <span>+ Otra mascota</span>
                  </button>
                </div>

                <div className="flex flex-col gap-3 max-h-64 overflow-y-auto pr-1">
                  {clientPets.map((p, idx) => (
                    <div
                      key={p.tempId}
                      className="p-3 bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex flex-col gap-2.5 transition-all"
                    >
                      {/* Top Card Bar */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-6 h-6 rounded border border-[#0e1c2e] flex items-center justify-center shrink-0 ${
                              p.especie === 'perro' ? 'bg-[#86f2e4] text-[#00201d]' : 'bg-[#fbcfe8] text-[#2c1325]'
                            }`}
                          >
                            <PetSpeciesIcon especie={p.especie} className="w-3.5 h-3.5" />
                          </div>
                          <span className="font-headline font-black text-xs text-[#0e1c2e] uppercase">
                            {p.nombre.trim() || `Mascota ${idx + 1}`}
                          </span>
                          {p.id && !p.isNew ? (
                            <span className="font-mono text-[9px] font-bold px-2 py-0.5 bg-gray-100 border border-gray-400 text-gray-700 rounded-sm">
                              Registrada
                            </span>
                          ) : (
                            <span className="font-mono text-[9px] font-bold px-2 py-0.5 bg-[#86f2e4] border border-[#006a61] text-[#004d40] rounded-sm">
                              NUEVA
                            </span>
                          )}
                        </div>

                        {clientPets.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemovePetFromClientForm(p.tempId)}
                            className="h-6 px-2 flex items-center gap-1 text-gray-500 hover:text-red-700 bg-gray-100 hover:bg-[#ffdad6] border border-[#0e1c2e] rounded text-[10px] font-mono font-bold transition-colors cursor-pointer"
                            title="Eliminar esta mascota"
                          >
                            <span className="material-symbols-outlined text-xs">delete</span>
                            <span>Quitar</span>
                          </button>
                        )}
                      </div>

                      {/* Fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        {/* Especie Pill Selector: 4 cols */}
                        <div className="sm:col-span-4">
                          <label className="font-mono font-bold text-[10px] text-gray-700 block mb-1 uppercase">
                            Especie *
                          </label>
                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#FBFBF9] border-2 border-[#0e1c2e]">
                            <button
                              type="button"
                              onClick={() => handleUpdatePetField(p.tempId, 'especie', 'perro')}
                              className={`py-1.5 px-2 flex items-center justify-center gap-1.5 font-headline font-bold text-xs uppercase cursor-pointer transition-all ${
                                p.especie === 'perro'
                                  ? 'bg-[#86f2e4] text-[#00201d] font-black border border-[#0e1c2e] neo-shadow-sm'
                                  : 'bg-white hover:bg-gray-100 text-gray-600'
                              }`}
                            >
                              <DogIcon className="w-3.5 h-3.5" />
                              <span>Perro</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdatePetField(p.tempId, 'especie', 'gato')}
                              className={`py-1.5 px-2 flex items-center justify-center gap-1.5 font-headline font-bold text-xs uppercase cursor-pointer transition-all ${
                                p.especie === 'gato'
                                  ? 'bg-[#fbcfe8] text-[#2c1325] font-black border border-[#0e1c2e] neo-shadow-sm'
                                  : 'bg-white hover:bg-gray-100 text-gray-600'
                              }`}
                            >
                              <CatIcon className="w-3.5 h-3.5" />
                              <span>Gato</span>
                            </button>
                          </div>
                        </div>

                        {/* Nombre: 4 cols */}
                        <div className="sm:col-span-4">
                          <label className="font-mono font-bold text-[10px] text-gray-700 block mb-1 uppercase">
                            Nombre Mascota *
                          </label>
                          <input
                            type="text"
                            required={idx === 0 && !editingCliente}
                            placeholder="Ej. Toby, Luna, Firulais..."
                            value={p.nombre}
                            onChange={(e) => handleUpdatePetField(p.tempId, 'nombre', e.target.value)}
                            className="w-full p-2 bg-[#FBFBF9] border-2 border-[#0e1c2e] text-xs font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                          />
                        </div>

                        {/* Raza: 4 cols */}
                        <div className="sm:col-span-4">
                          <label className="font-mono font-bold text-[10px] text-gray-700 block mb-1 uppercase">
                            Raza (Opcional)
                          </label>
                          <input
                            type="text"
                            placeholder="Ej. Poodle, Criollo..."
                            value={p.raza}
                            onChange={(e) => handleUpdatePetField(p.tempId, 'raza', e.target.value)}
                            className="w-full p-2 bg-[#FBFBF9] border-2 border-[#0e1c2e] text-xs font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                          />
                        </div>
                      </div>

                      {/* Observaciones */}
                      <div>
                        <input
                          type="text"
                          placeholder="Notas de cuidado o spa (ej. alérgico al pollo, sensible en las patitas, tímido...)"
                          value={p.notas || ''}
                          onChange={(e) => handleUpdatePetField(p.tempId, 'notas', e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-[#FBFBF9] border border-[#0e1c2e] text-[11px] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions Footer */}
              <div className="pt-2 border-t-2 border-[#0e1c2e] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsClientModalOpen(false)}
                  className="px-4 py-2.5 border-2 border-[#0e1c2e] bg-white hover:bg-gray-100 font-headline font-bold uppercase text-xs cursor-pointer active:translate-x-0.5 active:translate-y-0.5 transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-[#006a61] hover:bg-[#005049] text-white border-2 border-[#0e1c2e] neo-shadow font-headline font-black uppercase text-xs flex items-center gap-2 cursor-pointer active:translate-x-0.5 active:translate-y-0.5 transition-all"
                >
                  <span className="material-symbols-outlined text-base">check_circle</span>
                  <span>{editingCliente ? 'Guardar cambios' : 'Guardar cliente'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT PET MODAL (CLI-04) */}
      {isPetModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsPetModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto cursor-pointer"
        >
          <div className="w-full max-w-md bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl overflow-hidden flex flex-col my-auto cursor-default">
            {/* Header */}
            <div className="bg-[#fbcfe8] border-b-[3px] border-[#0e1c2e] p-4 flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white border-2 border-[#0e1c2e] neo-shadow-sm flex items-center justify-center text-[#765469]">
                  <span className="material-symbols-outlined text-xl">pets</span>
                </div>
                <div>
                  <h4 className="font-display font-black text-sm uppercase text-[#2c1325]">
                    {editingPet
                      ? `Editar Mascota: ${editingPet.nombre}`
                      : `Nueva Mascota para ${selectedCliente?.nombre_completo}`}
                  </h4>
                  <p className="font-mono text-[10px] text-[#2c1325]/75">
                    Datos y cuidados de la mascota
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsPetModalOpen(false)}
                className="w-7 h-7 border-2 border-[#0e1c2e] bg-white flex items-center justify-center font-bold hover:bg-[#ffdad6] text-xs cursor-pointer transition-colors"
                title="Cerrar"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePet} className="p-4 sm:p-5 flex flex-col gap-3.5 text-xs">
              {/* Especie Pill Selector */}
              <div>
                <label className="font-mono font-bold block mb-1 text-[11px] uppercase text-[#0e1c2e]">
                  Especie *
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-[#FBFBF9] border-2 border-[#0e1c2e]">
                  <button
                    type="button"
                    onClick={() => setPetEspecie('perro')}
                    className={`py-2 px-3 flex items-center justify-center gap-2 font-headline font-bold text-xs uppercase cursor-pointer transition-all ${
                      petEspecie === 'perro'
                        ? 'bg-[#86f2e4] text-[#00201d] font-black border-2 border-[#0e1c2e] neo-shadow-sm'
                        : 'bg-white hover:bg-gray-100 text-gray-600'
                    }`}
                  >
                    <DogIcon className="w-4 h-4" />
                    <span>Perro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPetEspecie('gato')}
                    className={`py-2 px-3 flex items-center justify-center gap-2 font-headline font-bold text-xs uppercase cursor-pointer transition-all ${
                      petEspecie === 'gato'
                        ? 'bg-[#fbcfe8] text-[#2c1325] font-black border-2 border-[#0e1c2e] neo-shadow-sm'
                        : 'bg-white hover:bg-gray-100 text-gray-600'
                    }`}
                  >
                    <CatIcon className="w-4 h-4" />
                    <span>Gato</span>
                  </button>
                </div>
              </div>

              {/* Nombre & Raza */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-mono font-bold block mb-1 text-[11px] uppercase text-[#0e1c2e]">
                    Nombre de la Mascota *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Toby, Michi, Luna..."
                    value={petNombre}
                    onChange={(e) => setPetNombre(e.target.value)}
                    className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                  />
                </div>

                <div>
                  <label className="font-mono font-bold block mb-1 text-[11px] uppercase text-[#0e1c2e]">
                    Raza
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Criollo, Poodle, Siames..."
                    value={petRaza}
                    onChange={(e) => setPetRaza(e.target.value)}
                    className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                  />
                </div>
              </div>

              {/* Fecha de Nacimiento */}
              <div>
                <label className="font-mono font-bold block mb-1 text-[11px] uppercase text-[#0e1c2e]">
                  Fecha de Nacimiento (Opcional)
                </label>
                <NeoDatePicker
                  value={petNacimiento}
                  onChange={setPetNacimiento}
                  maxDate={hoyTexto()}
                  permitirVacio
                  placeholder="Sin fecha"
                  ariaLabel="Fecha de nacimiento"
                />
              </div>

              {/* Notas o Alergias */}
              <div>
                <label className="font-mono font-bold block mb-1 text-[11px] uppercase text-[#0e1c2e]">
                  Notas de Cuidado, Alergias o Comportamiento
                </label>
                <textarea
                  rows={2}
                  placeholder="Detalles sobre baños anteriores, sensibilidad en la piel, secado..."
                  value={petNotas}
                  onChange={(e) => setPetNotas(e.target.value)}
                  className="w-full bg-[#FBFBF9] border-2 border-[#0e1c2e] p-2 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006a61]"
                />
              </div>

              {/* Actions Footer */}
              <div className="flex gap-2 pt-2 border-t-2 border-[#0e1c2e]">
                <button
                  type="button"
                  onClick={() => setIsPetModalOpen(false)}
                  className="px-4 py-2 border-2 border-[#0e1c2e] bg-white hover:bg-gray-100 font-headline font-bold uppercase cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#006a61] hover:bg-[#005049] text-white border-2 border-[#0e1c2e] neo-shadow font-headline font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer active:translate-x-0.5 active:translate-y-0.5 transition-all"
                >
                  <span className="material-symbols-outlined text-base">check_circle</span>
                  <span>{editingPet ? 'Guardar cambios' : 'Guardar mascota'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {nuevoAbierto && (
        <NuevoCliente
          inicial={searchQuery}
          onCerrar={() => setNuevoAbierto(false)}
          onCreado={(c) => {
            setNuevoAbierto(false);
            setSelectedCliente(c);
          }}
        />
      )}
    </div>
  );
};
