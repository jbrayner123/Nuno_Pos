import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Cita, TipoServicio, EstadoCita } from '../../types';
import { MascotBadge } from '../common/MascotBadge';
import { DogIcon, CatIcon, PetSpeciesIcon } from '../common/PetIcons';
import { NeoDatePicker } from '../common/NeoDatePicker';
import { NeoTimePicker } from '../common/NeoTimePicker';
import { NeoSelect } from '../common/NeoSelect';
import { ResizableSplit } from '../common/ResizableSplit';
import { avisar } from '../../utils/dialogos';
import { usarAgendaBanos } from './usarAgendaBanos';
import { NuevaCitaBanos, GestionCitaBanos } from './CitasBanosModales';
import { AvatarMascota } from './banos/FotoMascota';
import { ETIQUETA_ESTADO_BANOS, COLORES_PASTEL, sumarMinutos, type CitaVista } from '../../utils/agendaBanos';
import { diaCerrado, festivo, motivoCerrado } from '../../utils/festivos';

const formatLocalDate = (d: Date = new Date()): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const AgendaView: React.FC = () => {
  const { citas, clientes, mascotas, addCita, updateCita, addCliente, addMascota, currentUser } = useApp();
  const isAdmin = currentUser?.rol === 'administrador';

  const todayStr = formatLocalDate(new Date());

  // Cashiers only see a client's phone when that client has an appointment today
  const telVisible = (clienteId: string) =>
    isAdmin || citas.some((c) => c.cliente_id === clienteId && c.fecha === todayStr && c.estado !== 'cancelada');

  const [currentYear, setCurrentYear] = useState(() => new Date().getFullYear());
  const [currentMonth, setCurrentMonth] = useState(() => new Date().getMonth()); // 0-indexed: 9 = October
  const [selectedDate, setSelectedDate] = useState(() => formatLocalDate(new Date()));
  const [viewMode, setViewMode] = useState<'mes' | 'semana' | 'dia'>('semana');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [serviciosSeleccionados, setServiciosSeleccionados] = useState<string[]>(['Baño Completo']);
  const [citaHora, setCitaHora] = useState('09:00');
  const [citaFecha, setCitaFecha] = useState(() => formatLocalDate(new Date()));
  const [selectedClienteId, setSelectedClienteId] = useState('');
  const [selectedPetIds, setSelectedPetIds] = useState<string[]>([]);
  const [colorEtiqueta, setColorEtiqueta] = useState<string>(COLORES_PASTEL[0].color);
  const [notas, setNotas] = useState('');

  // Different time per pet when booking several pets at once (default: one hour apart)
  const [horaPorMascota, setHoraPorMascota] = useState(false);
  const [petHoras, setPetHoras] = useState<Record<string, string>>({});
  const horaParaMascota = (idx: number) => {
    const [h, m] = citaHora.split(':').map(Number);
    const total = Math.min(23 * 60 + 59, (h || 0) * 60 + (m || 0) + idx * 60);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };

  // Inline Pet creation for selected owner
  const [isAddingPetInline, setIsAddingPetInline] = useState(false);
  const [inlinePetNombre, setInlinePetNombre] = useState('');
  const [inlinePetEspecie, setInlinePetEspecie] = useState<'perro' | 'gato'>('perro');
  const [inlinePetRaza, setInlinePetRaza] = useState('');

  // Quick client modal with multiple pets
  const [nuevoClienteModal, setNuevoClienteModal] = useState(false);
  const [nuevoCliNombre, setNuevoCliNombre] = useState('');
  const [nuevoCliTel, setNuevoCliTel] = useState('');
  const [nuevoCliPets, setNuevoCliPets] = useState<{ nombre: string; especie: 'perro' | 'gato'; raza: string }[]>([
    { nombre: '', especie: 'perro', raza: '' },
  ]);

  // Custom client dropdown in modal
  const [isCliDropdownOpen, setIsCliDropdownOpen] = useState(false);
  const cliDropdownRef = useRef<HTMLDivElement>(null);

  // Manage existing appointment modal
  const [manageCita, setManageCita] = useState<Cita | null>(null);

  // Month data
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(currentYear, currentMonth, 1).getDay(); // 0 is Sunday
  // Convert to Monday = 0
  const startOffset = (firstDayOfWeek + 6) % 7;

  const monthNames = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];

  // Week calculation
  const getWeekDays = (dateStr: string) => {
    const parts = dateStr.split('-').map(Number);
    const curr = new Date(parts[0], parts[1] - 1, parts[2]);
    const day = curr.getDay(); // 0 is Sunday, 1 is Monday...
    const diffToMonday = day === 0 ? -6 : 1 - day;

    const monday = new Date(curr);
    monday.setDate(curr.getDate() + diffToMonday);

    const days: { dateStr: string; dayNum: number; dayName: string; isToday: boolean; isSelected: boolean }[] = [];
    const dayNames = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const y = d.getFullYear();
      const m = (d.getMonth() + 1).toString().padStart(2, '0');
      const dayN = d.getDate().toString().padStart(2, '0');
      const dStr = `${y}-${m}-${dayN}`;
      days.push({
        dateStr: dStr,
        dayNum: d.getDate(),
        dayName: dayNames[i],
        isToday: dStr === todayStr,
        isSelected: dStr === selectedDate,
      });
    }
    return days;
  };

  const formatSelectedDateHeader = (dateStr: string) => {
    try {
      const parts = dateStr.split('-').map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      const dayNamesFull = [
        'Domingo',
        'Lunes',
        'Martes',
        'Miércoles',
        'Jueves',
        'Viernes',
        'Sábado',
      ];
      const dayName = dayNamesFull[d.getDay()];
      const monthName = monthNames[d.getMonth()];
      const isToday = dateStr === todayStr;
      return `${dayName}, ${d.getDate()} de ${monthName}${isToday ? ' (Hoy)' : ''}`;
    } catch {
      return dateStr;
    }
  };

  const currentWeekDays = getWeekDays(selectedDate);

  // Citas de Nuno-Baños del mes visible (con una semana de margen) y de la semana elegida
  const rangoDesde = (() => {
    const d = formatLocalDate(new Date(currentYear, currentMonth, -6));
    return currentWeekDays[0].dateStr < d ? currentWeekDays[0].dateStr : d;
  })();
  const rangoHasta = (() => {
    const d = formatLocalDate(new Date(currentYear, currentMonth + 1, 7));
    return currentWeekDays[6].dateStr > d ? currentWeekDays[6].dateStr : d;
  })();
  const banos = usarAgendaBanos(rangoDesde, rangoHasta);
  const [nuevaBanos, setNuevaBanos] = useState<{ fecha: string; hora: string } | null>(null);
  const [paraBanos, setParaBanos] = useState<{ petId: string | null; texto: string } | null>(null);
  const [gestionBanos, setGestionBanos] = useState<CitaVista | null>(null);
  // Panel de la derecha (mini calendario y lista del día): se puede esconder para ver la semana más grande
  const [panelVisible, setPanelVisible] = useState(() => {
    try {
      return localStorage.getItem('nuno_agenda_panel') !== 'oculto';
    } catch {
      return true;
    }
  });
  const cambiarPanel = () =>
    setPanelVisible((v) => {
      try {
        localStorage.setItem('nuno_agenda_panel', v ? 'oculto' : 'visible');
      } catch {
        // sin almacenamiento: solo dura esta sesión
      }
      return !v;
    });

  // Ver o esconder las citas canceladas (escondidas cansan menos la vista)
  const [verCanceladas, setVerCanceladas] = useState(() => {
    try {
      return localStorage.getItem('nuno_agenda_canceladas') === 'ver';
    } catch {
      return false;
    }
  });
  const cambiarCanceladas = () =>
    setVerCanceladas((v) => {
      try {
        localStorage.setItem('nuno_agenda_canceladas', v ? 'ocultar' : 'ver');
      } catch {
        // sin almacenamiento: solo dura esta sesión
      }
      return !v;
    });

  // Una sola agenda: las citas de Nuno-Baños y las que quedaron guardadas solo en el POS
  const todasConCanceladas: CitaVista[] = [
    ...citas.map((c) => ({ ...c, origen: 'pos' as const })),
    ...(banos.conectada ? banos.citas : []),
  ];
  const todas = verCanceladas ? todasConCanceladas : todasConCanceladas.filter((c) => c.estado !== 'cancelada');
  // Domingos y festivos no se muestran, salvo que tengan alguna cita
  const tieneCitas = (fecha: string) => todas.some((c) => c.fecha === fecha && c.estado !== 'cancelada');
  const diasSemana = currentWeekDays.filter((d) => !diaCerrado(d.dateStr) || tieneCitas(d.dateStr));

  const abrirCita = (c: CitaVista) => {
    if (c.origen === 'banos') setGestionBanos(c);
    else setManageCita(c);
  };

  // Hourly slots for Day View (08:00 - 18:00)
  const HOURS_OF_DAY = [
    '08:00',
    '09:00',
    '10:00',
    '11:00',
    '12:00',
    '13:00',
    '14:00',
    '15:00',
    '16:00',
    '17:00',
    '18:00',
  ];

  // Appointments on selected date sorted by hour
  const citasDelDia = todas
    .filter((c) => c.fecha === selectedDate)
    .sort((a, b) => a.hora.localeCompare(b.hora));

  // Morning vs afternoon separator check (12:00)
  const citasManana = citasDelDia.filter((c) => c.hora < '12:00');
  const citasTarde = citasDelDia.filter((c) => c.hora >= '12:00');

  // Collision check for scheduling (AGE-04)
  const hasCollision = citas.some((c) => c.fecha === citaFecha && c.hora === citaHora);

  // Close modals on Escape key
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCliDropdownOpen) {
          setIsCliDropdownOpen(false);
          return;
        }
        if (nuevoClienteModal) {
          setNuevoClienteModal(false);
          return;
        }
        if (manageCita) {
          setManageCita(null);
          return;
        }
        if (isModalOpen) {
          setIsModalOpen(false);
          return;
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [nuevoClienteModal, manageCita, isModalOpen, isCliDropdownOpen]);

  // Click outside client dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (cliDropdownRef.current && !cliDropdownRef.current.contains(e.target as Node)) {
        setIsCliDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Navigation Handlers
  const handlePrev = () => {
    if (viewMode === 'mes') {
      if (currentMonth === 0) {
        setCurrentMonth(11);
        setCurrentYear((y) => y - 1);
      } else {
        setCurrentMonth((m) => m - 1);
      }
    } else if (viewMode === 'semana') {
      const parts = selectedDate.split('-').map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2] - 7);
      const y = d.getFullYear();
      const m = (d.getMonth() + 1).toString().padStart(2, '0');
      const dayN = d.getDate().toString().padStart(2, '0');
      setSelectedDate(`${y}-${m}-${dayN}`);
      setCurrentMonth(d.getMonth());
      setCurrentYear(y);
    } else if (viewMode === 'dia') {
      const parts = selectedDate.split('-').map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2] - 1);
      // Saltar domingos y festivos
      for (let i = 0; i < 7 && diaCerrado(formatLocalDate(d)); i++) d.setDate(d.getDate() - 1);
      const y = d.getFullYear();
      const m = (d.getMonth() + 1).toString().padStart(2, '0');
      const dayN = d.getDate().toString().padStart(2, '0');
      setSelectedDate(`${y}-${m}-${dayN}`);
      setCurrentMonth(d.getMonth());
      setCurrentYear(y);
    }
  };

  const handleNext = () => {
    if (viewMode === 'mes') {
      if (currentMonth === 11) {
        setCurrentMonth(0);
        setCurrentYear((y) => y + 1);
      } else {
        setCurrentMonth((m) => m + 1);
      }
    } else if (viewMode === 'semana') {
      const parts = selectedDate.split('-').map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2] + 7);
      const y = d.getFullYear();
      const m = (d.getMonth() + 1).toString().padStart(2, '0');
      const dayN = d.getDate().toString().padStart(2, '0');
      setSelectedDate(`${y}-${m}-${dayN}`);
      setCurrentMonth(d.getMonth());
      setCurrentYear(y);
    } else if (viewMode === 'dia') {
      const parts = selectedDate.split('-').map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2] + 1);
      // Saltar domingos y festivos
      for (let i = 0; i < 7 && diaCerrado(formatLocalDate(d)); i++) d.setDate(d.getDate() + 1);
      const y = d.getFullYear();
      const m = (d.getMonth() + 1).toString().padStart(2, '0');
      const dayN = d.getDate().toString().padStart(2, '0');
      setSelectedDate(`${y}-${m}-${dayN}`);
      setCurrentMonth(d.getMonth());
      setCurrentYear(y);
    }
  };

  const getCalendarTitle = () => {
    if (viewMode === 'mes') {
      return `${monthNames[currentMonth]} ${currentYear}`;
    }
    if (viewMode === 'semana') {
      const first = currentWeekDays[0];
      const last = currentWeekDays[6];
      return `${first.dayNum} – ${last.dayNum} ${monthNames[currentMonth]} ${currentYear}`;
    }
    if (viewMode === 'dia') {
      const parts = selectedDate.split('-').map(Number);
      return `${parts[2]} de ${monthNames[parts[1] - 1]} ${parts[0]}`;
    }
    return '';
  };

  const handleOpenAdd = (date?: string, hora?: string) => {
    // Si el día elegido es domingo o festivo, se propone el siguiente día que se atiende
    const d0 = (date || selectedDate).split('-').map(Number);
    const dia = new Date(d0[0], d0[1] - 1, d0[2]);
    for (let i = 0; i < 7 && diaCerrado(formatLocalDate(dia)); i++) dia.setDate(dia.getDate() + 1);
    const fechaAbierta = formatLocalDate(dia);
    // Fuera del horario (9 a. m. a 5 p. m.) se propone la hora más cercana
    const h = Number((hora || '10:00').slice(0, 2));
    const horaAbierta = h < 9 ? '09:00' : h > 16 ? '16:00' : hora || '10:00';
    if (banos.conectada) {
      setNuevaBanos({ fecha: fechaAbierta, hora: hora ? horaAbierta : '' }); // sin hora: se sugiere la próxima libre
      return;
    }
    setCitaFecha(fechaAbierta);
    setCitaHora(horaAbierta);
    setServiciosSeleccionados(['Baño Completo']);
    setColorEtiqueta(COLORES_PASTEL[0].color);
    setNotas('');
    setIsAddingPetInline(false);
    setHoraPorMascota(false);
    setPetHoras({});
    if (selectedClienteId) {
      const clientPets = mascotas.filter((m) => m.cliente_id === selectedClienteId);
      if (clientPets.length > 0) {
        setSelectedPetIds([clientPets[0].id]);
      } else {
        setSelectedPetIds([]);
      }
    } else {
      setSelectedPetIds([]);
    }
    setIsModalOpen(true);
  };

  // "Agendar cita" desde la ficha del cliente: se abre el formulario con él ya elegido
  useEffect(() => {
    const crudo = sessionStorage.getItem('nuno_agendar_para');
    if (!crudo) return;
    if (banos.conectada === null) return; // se espera a saber si hay Nuno-Baños
    sessionStorage.removeItem('nuno_agendar_para');
    let para: { clienteId?: string; petBanosId?: string | null; telefono?: string; nombre?: string } = {};
    try {
      para = JSON.parse(crudo);
    } catch {
      return;
    }
    if (banos.conectada) {
      setParaBanos({ petId: para.petBanosId ?? null, texto: (para.telefono || '').replace(/^\+?57/, '') || para.nombre || '' });
      handleOpenAdd(selectedDate);
      return;
    }
    handleOpenAdd(selectedDate);
    if (para.clienteId) {
      setSelectedClienteId(para.clienteId);
      const suyas = mascotas.filter((m) => m.cliente_id === para.clienteId);
      setSelectedPetIds(suyas.length ? [suyas[0].id] : []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banos.conectada]);

  // Sidebar "Agendar cita" button
  useEffect(() => {
    const onQuick = (e: Event) => {
      if ((e as CustomEvent).detail === 'agenda') handleOpenAdd(selectedDate);
    };
    window.addEventListener('nuno:quick-action', onQuick);
    return () => window.removeEventListener('nuno:quick-action', onQuick);
  });

  const handleSelectCliente = (cliId: string) => {
    setSelectedClienteId(cliId);
    setIsCliDropdownOpen(false);
    setIsAddingPetInline(false);
    const clientPets = mascotas.filter((m) => m.cliente_id === cliId);
    if (clientPets.length > 0) {
      setSelectedPetIds([clientPets[0].id]);
    } else {
      setSelectedPetIds([]);
    }
  };

  const togglePetSelection = (petId: string) => {
    setSelectedPetIds((prev) =>
      prev.includes(petId) ? prev.filter((id) => id !== petId) : [...prev, petId]
    );
  };

  const selectAllPets = () => {
    const clientPets = mascotas.filter((m) => m.cliente_id === selectedClienteId);
    setSelectedPetIds(clientPets.map((p) => p.id));
  };

  const deselectAllPets = () => {
    setSelectedPetIds([]);
  };

  const handleSaveInlinePet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClienteId || !inlinePetNombre.trim()) return;
    const nueva = addMascota({
      cliente_id: selectedClienteId,
      nombre: inlinePetNombre.trim(),
      especie: inlinePetEspecie,
      raza: inlinePetRaza.trim() || 'Criollo',
    });
    setSelectedPetIds((prev) => [...prev, nueva.id]);
    setInlinePetNombre('');
    setInlinePetRaza('');
    setIsAddingPetInline(false);
  };

  const handleSaveCita = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClienteId) {
      void avisar('Por favor selecciona el dueño/cliente.', { titulo: 'Falta un dato' });
      return;
    }
    if (selectedPetIds.length === 0) {
      void avisar('Por favor selecciona al menos una mascota para agendar el servicio.', { titulo: 'Falta un dato' });
      return;
    }
    if (serviciosSeleccionados.length === 0) {
      void avisar('Por favor selecciona al menos un servicio de spa.', { titulo: 'Falta un dato' });
      return;
    }

    const servicioFinal = serviciosSeleccionados.join(' + ');

    selectedPetIds.forEach((petId, idx) => {
      addCita({
        cliente_id: selectedClienteId,
        mascota_id: petId,
        tipo_servicio: 'bano',
        servicio: servicioFinal,
        fecha: citaFecha,
        hora: horaPorMascota && selectedPetIds.length > 1 ? petHoras[petId] || horaParaMascota(idx) : citaHora,
        duracion_min: 60,
        estado: 'programada',
        urgente: false,
        color_etiqueta: colorEtiqueta,
        notas: notas.trim() || undefined,
      });
    });

    setIsModalOpen(false);
  };

  const handleQuickAddClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoCliNombre.trim() || !nuevoCliTel.trim()) return;
    const cli = addCliente({
      nombre_completo: nuevoCliNombre.trim(),
      telefono: nuevoCliTel.trim(),
    });

    const newPetIds: string[] = [];
    nuevoCliPets.forEach((p) => {
      if (p.nombre.trim()) {
        const m = addMascota({
          cliente_id: cli.id,
          nombre: p.nombre.trim(),
          especie: p.especie,
          raza: p.raza.trim() || 'Criollo',
        });
        newPetIds.push(m.id);
      }
    });

    setSelectedClienteId(cli.id);
    setSelectedPetIds(newPetIds);
    setNuevoClienteModal(false);
    setNuevoCliNombre('');
    setNuevoCliTel('');
    setNuevoCliPets([{ nombre: '', especie: 'perro', raza: '' }]);
  };

  const getClientName = (cliId: string, c?: CitaVista) => {
    if (c?.remoto) return c.remoto.cliente;
    return clientes.find((x) => x.id === cliId)?.nombre_completo || 'Cliente';
  };

  /** Solo el nombre de la mascota (para los cuadritos del calendario). */
  const nombreMascota = (c: CitaVista | Cita) => {
    if ('remoto' in c && c.remoto) return c.remoto.mascota;
    return mascotas.find((m) => m.id === c.mascota_id)?.nombre || 'Mascota';
  };

  const getPetName = (c: CitaVista | Cita) => {
    if ('remoto' in c && c.remoto) return c.remoto.raza ? `${c.remoto.mascota} (${c.remoto.raza})` : c.remoto.mascota;
    const masc = mascotas.find((m) => m.id === c.mascota_id);
    if (masc) return `${masc.nombre} (${masc.raza})`;
    return 'Mascota';
  };

  // Specific spa/grooming service options
  const spaServices = [
    'Baño Completo',
    'Baño y corte',
    'Corte de uñas',
    'Corte Higiénico',
    'Deslanado',
    'Limpieza de oídos',
  ];

  // ---------- Visual helpers for the redesigned calendar ----------
  const HOUR_ROW = 76; // px per hour in the week/day time grid
  const toMinutes = (hhmm: string) => {
    const [h, m] = (hhmm || '0:0').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const ESTADO_LABEL: Record<string, string> = {
    programada: 'Pendiente',
    en_curso: 'En curso',
    completada: 'Lista',
    cancelada: 'Cancelada',
    no_asistio: 'No vino',
  };
  const shiftMonth = (delta: number) => {
    const d = new Date(currentYear, currentMonth + delta, 1);
    setCurrentYear(d.getFullYear());
    setCurrentMonth(d.getMonth());
  };
  const goToday = () => {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDate(todayStr);
  };

  const renderTimeGrid = (days: typeof currentWeekDays) => {
    const dayCitasMap = days.map((d) =>
      todas.filter((c) => c.fecha === d.dateStr).sort((a, b) => a.hora.localeCompare(b.hora))
    );
    const allCitas = dayCitasMap.flat();
    // Horario de la tienda: 9 a. m. a 5 p. m. (se estira solo si hay una cita por fuera)
    const startHour = Math.min(9, ...allCitas.map((c) => Math.floor(toMinutes(c.hora) / 60)));
    const endHour = Math.max(
      17,
      ...allCitas.map((c) => Math.ceil((toMinutes(c.hora) + (c.duracion_min || 60)) / 60))
    );
    const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
    const gridHeight = hours.length * HOUR_ROW;
    const minCol = days.length > 1 ? 118 : 240;
    const cols = `48px repeat(${days.length}, minmax(${minCol}px, 1fr))`;
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const showNow =
      days.some((d) => d.isToday) && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;
    const nowTop = ((nowMinutes - startHour * 60) / 60) * HOUR_ROW;

    return (
      <div
        className="flex-1 overflow-auto px-3 sm:px-5 pb-5"
        style={{ maxHeight: 'max(480px, calc(100vh - 290px))' }}
      >
        <div style={{ minWidth: 48 + days.length * (minCol + 6) }}>
          {/* Day headers */}
          <div
            className="grid gap-1.5 sticky top-0 z-30 bg-white pb-3"
            style={{ gridTemplateColumns: cols }}
          >
            <div />
            {days.map((d) => (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => setSelectedDate(d.dateStr)}
                className={`rounded-2xl py-2 flex flex-col items-center cursor-pointer transition-all ${
                  d.isSelected
                    ? 'bg-[#1c1c1e] text-white shadow-md'
                    : d.isToday
                    ? 'bg-[#a6dcd4]/40 text-[#1c1c1e]'
                    : 'bg-[#f5f6fa] text-[#1c1c1e] hover:bg-[#e8e9ef]'
                }`}
              >
                <span className={`text-[11px] font-medium ${d.isSelected ? 'text-white/80' : 'text-gray-500'}`}>
                  {d.dayName.charAt(0) + d.dayName.slice(1).toLowerCase()}
                </span>
                <span className="font-display font-bold text-lg leading-tight">{d.dayNum}</span>
                {festivo(d.dateStr) && (
                  <span className={`text-[9px] font-semibold truncate max-w-full px-1 ${d.isSelected ? 'text-white/80' : 'text-[#d9534f]'}`}>
                    Festivo
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Hours + day columns */}
          <div className="grid gap-1.5 relative" style={{ gridTemplateColumns: cols }}>
            <div className="relative" style={{ height: gridHeight }}>
              {hours.map((h, i) => (
                <span
                  key={h}
                  className="absolute right-2 text-[11px] text-gray-400 font-medium"
                  style={{ top: Math.max(0, i * HOUR_ROW - 7) }}
                >
                  {String(h).padStart(2, '0')}:00
                </span>
              ))}
            </div>

            {days.map((d, di) => {
              const laneEnds: number[] = [];
              const placed = dayCitasMap[di].map((c) => {
                const start = toMinutes(c.hora);
                const end = start + (c.duracion_min || 60);
                let lane = laneEnds.findIndex((e) => e <= start);
                if (lane === -1) {
                  lane = laneEnds.length;
                  laneEnds.push(end);
                } else {
                  laneEnds[lane] = end;
                }
                return { c, start, end, lane };
              });

              return (
                <div
                  key={d.dateStr}
                  title="Toca un espacio libre para agendar"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const hour = startHour + Math.floor((e.clientY - rect.top) / HOUR_ROW);
                    setSelectedDate(d.dateStr);
                    handleOpenAdd(d.dateStr, `${String(Math.min(23, Math.max(0, hour))).padStart(2, '0')}:00`);
                  }}
                  className={`relative rounded-2xl cursor-pointer ${d.isSelected ? 'bg-[#a6dcd4]/10' : ''}`}
                  style={{
                    height: gridHeight,
                    backgroundImage: `repeating-linear-gradient(to bottom, #e8e9ef 0, #e8e9ef 1px, transparent 1px, transparent ${HOUR_ROW}px)`,
                  }}
                >
                  {placed.map(({ c, start, end, lane }) => {
                    const top = ((start - startHour * 60) / 60) * HOUR_ROW;
                    const height = Math.max(((end - start) / 60) * HOUR_ROW - 3, 34);
                    // Citas que se cruzan: la siguiente se corre un poco a la derecha
                    // (en vez de partir la columna en tiras angostas)
                    const sangria = lane * 28; // % del ancho de la columna
                    const corta = height < 46;
                    const apagada = c.estado === 'cancelada' || c.estado === 'no_asistio';
                    const horario = `${c.hora} – ${sumarMinutos(c.hora, c.duracion_min || 60)}`;
                    const icono =
                      c.remoto?.estado === 'in_bath' ? 'shower' : c.estado === 'completada' ? 'check_circle' : apagada ? 'block' : '';
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={`${nombreMascota(c)} · ${horario}\n${c.servicio}\n${getClientName(c.cliente_id, c)}${
                          c.remoto ? ` · ${ETIQUETA_ESTADO_BANOS[c.remoto.estado]}` : ''
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          abrirCita(c);
                        }}
                        className={`@container absolute flex flex-col justify-start rounded-xl text-left overflow-hidden cursor-pointer transition-[box-shadow,transform] hover:-translate-y-px hover:shadow-[0_6px_16px_-6px_rgba(14,28,46,0.35)] ${
                          apagada ? 'opacity-55' : ''
                        }`}
                        style={{
                          top: top + 1,
                          height,
                          left: `calc(${sangria}% + 2px)`,
                          width: `calc(${100 - sangria}% - 4px)`,
                          zIndex: 1 + lane,
                          backgroundColor: `color-mix(in srgb, ${c.color_etiqueta} 55%, white)`,
                          boxShadow: lane > 0 ? '0 0 0 2px #fff, -6px 4px 12px -6px rgba(14,28,46,0.3)' : undefined,
                        }}
                      >
                        <span
                          className="absolute left-0 top-0 bottom-0 w-1"
                          style={{ backgroundColor: `color-mix(in srgb, ${c.color_etiqueta} 62%, #1c1c1e)` }}
                        />
                        <span className={`flex flex-col gap-0.5 pl-2.5 pr-1.5 min-w-0 ${corta ? 'py-1' : 'py-1.5'}`}>
                          <span className="flex items-center gap-1 min-w-0">
                            {c.remoto?.foto && !corta && (
                              <img
                                src={c.remoto.foto}
                                alt=""
                                loading="lazy"
                                className="hidden @min-[84px]:block w-5 h-5 rounded-full object-cover shrink-0 ring-2 ring-white foto-suave"
                                onError={(e) => (e.currentTarget.style.display = 'none')}
                              />
                            )}
                            <span
                              className={`font-semibold text-[#1c1c1e] text-[11px] @min-[96px]:text-[12.5px] leading-tight truncate ${
                                apagada ? 'line-through' : ''
                              }`}
                            >
                              {nombreMascota(c)}
                            </span>
                            {corta && <span className="text-[10.5px] text-[#3d4a5c] tabular-nums shrink-0">{c.hora}</span>}
                            {icono && (
                              <span className="material-symbols-outlined hidden @min-[84px]:inline text-[15px] text-[#2f7d7d] ml-auto shrink-0">
                                {icono}
                              </span>
                            )}
                          </span>
                          {!corta && (
                            <span className="text-[10.5px] @min-[96px]:text-[11px] text-[#3d4a5c] leading-tight truncate tabular-nums">
                              <span className="@min-[120px]:hidden">{c.hora}</span>
                              <span className="hidden @min-[120px]:inline">{horario}</span>
                            </span>
                          )}
                          {height >= 58 && (
                            <span className="text-[10.5px] @min-[96px]:text-[11px] text-[#2f7d7d] font-medium leading-tight truncate">
                              {c.servicio}
                            </span>
                          )}
                          {height >= 84 && (
                            <span className="text-[10.5px] text-gray-500 leading-tight truncate">{getClientName(c.cliente_id, c)}</span>
                          )}
                        </span>
                        {c.urgente && <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#EF4444]" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}

            {showNow && (
              <div
                className="absolute left-[54px] right-0 pointer-events-none z-10 flex items-center"
                style={{ top: nowTop }}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444] -ml-1" />
                <span className="flex-1 h-0.5 bg-[#EF4444]" />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderMonthView = () => (
    <div className="flex-1 flex flex-col px-3 sm:px-5 pb-5">
      <div className="grid grid-cols-6 text-center text-[11px] font-medium text-gray-400 pb-2">
        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1.5 flex-1 auto-rows-fr">
        {Array.from({ length: startOffset === 6 ? 0 : startOffset }).map((_, idx) => (
          <div key={`empty-${idx}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, idx) => {
          const dayNum = idx + 1;
          const dateStr = `${currentYear}-${(currentMonth + 1).toString().padStart(2, '0')}-${dayNum
            .toString()
            .padStart(2, '0')}`;
          // Sin domingos (la tienda no abre)
          if ((startOffset + idx) % 7 === 6) return null;
          const nombreFestivo = festivo(dateStr);
          const isSelected = selectedDate === dateStr;
          const isToday = dateStr === todayStr;
          const dayCitas = todas
            .filter((c) => c.fecha === dateStr)
            .sort((a, b) => a.hora.localeCompare(b.hora));

          return (
            <div
              key={dateStr}
              onClick={() => setSelectedDate(dateStr)}
              title={nombreFestivo ? `Festivo: ${nombreFestivo}` : undefined}
              className={`rounded-2xl p-2 min-h-[88px] cursor-pointer flex flex-col gap-1 transition-colors ${
                isSelected
                  ? 'bg-[#a6dcd4]/25 ring-1 ring-[#a6dcd4]'
                  : nombreFestivo
                    ? 'bg-[#f5f6fa] hover:bg-[#e8e9ef]'
                    : 'hover:bg-[#f5f6fa]'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold ${
                    isToday
                      ? 'bg-[#1c1c1e] text-white'
                      : nombreFestivo
                        ? 'text-gray-400'
                        : isSelected
                          ? 'text-[#2f7d7d]'
                          : 'text-[#1c1c1e]'
                  }`}
                >
                  {dayNum}
                </span>
                {nombreFestivo && <span className="text-[10px] font-semibold text-[#d9534f]/70 truncate">{nombreFestivo}</span>}
              </span>
              <div className="flex flex-col gap-1 overflow-hidden">
                {dayCitas.slice(0, 2).map((c) => (
                  <span
                    key={c.id}
                    className="rounded-full px-2 py-0.5 text-[10px] font-medium text-[#1c1c1e] truncate"
                    style={{ backgroundColor: `color-mix(in srgb, ${c.color_etiqueta} 60%, white)` }}
                  >
                    <span className="tabular-nums">{c.hora}</span> {nombreMascota(c)}
                  </span>
                ))}
                {dayCitas.length > 2 && (
                  <span className="text-[10px] text-gray-500 px-1">+{dayCitas.length - 2} más</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const panelIzquierdo = (
          <section className="h-full flex flex-col bg-white rounded-[26px] neo-shadow overflow-hidden">
            {/* Toolbar */}
            <header className="flex flex-wrap justify-between items-center gap-3 px-5 sm:px-6 pt-5 pb-4">
              <div className="flex items-center gap-1">
                <h3 className="font-display font-bold text-lg sm:text-xl text-[#1c1c1e] tracking-tight mr-2">
                  {getCalendarTitle()}
                </h3>
                <button
                  type="button"
                  onClick={handlePrev}
                  title="Anterior"
                  className="w-9 h-9 rounded-full hover:bg-[#f5f6fa] flex items-center justify-center text-[#1c1c1e] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xl">chevron_left</span>
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  title="Siguiente"
                  className="w-9 h-9 rounded-full hover:bg-[#f5f6fa] flex items-center justify-center text-[#1c1c1e] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xl">chevron_right</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {banos.conectada !== null && (
                  <button
                    type="button"
                    onClick={banos.recargar}
                    title={
                      !banos.conectada
                        ? 'La Agenda está guardando solo en este computador. Conecta Nuno-Baños en Administración.'
                        : banos.error
                          ? `${banos.error} Toca para intentar de nuevo.`
                          : `Conectada con Nuno-Baños${
                              banos.actualizadoEn
                                ? ` · actualizada a las ${banos.actualizadoEn.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`
                                : ''
                            }. Toca para actualizar.`
                    }
                    className={`h-8 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      !banos.conectada
                        ? 'bg-[#f5f6fa] text-gray-500 hover:bg-[#e8e9ef]'
                        : banos.error
                          ? 'bg-[#ffdad6] text-[#93000a] hover:bg-[#ffc9c3]'
                          : 'bg-[#a6dcd4]/30 text-[#2f7d7d] hover:bg-[#a6dcd4]/50'
                    }`}
                  >
                    <span className={`material-symbols-outlined text-base ${banos.cargando ? 'animate-spin' : ''}`}>
                      {!banos.conectada ? 'cloud_off' : banos.error ? 'sync_problem' : banos.cargando ? 'progress_activity' : 'cloud_done'}
                    </span>
                    {!banos.conectada ? 'Solo este equipo' : banos.error ? 'Sin conexión' : 'Nuno-Baños'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={goToday}
                  className="px-4 py-2 rounded-full bg-[#a6dcd4]/40 hover:bg-[#a6dcd4] text-[#1c1c1e] text-xs font-semibold cursor-pointer"
                >
                  Hoy
                </button>
                <div className="flex p-1 rounded-full bg-[#f5f6fa]">
                  {(['dia', 'semana', 'mes'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setViewMode(m)}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                        viewMode === m
                          ? 'bg-[#1c1c1e] text-white shadow-sm'
                          : 'text-gray-500 hover:text-[#1c1c1e]'
                      }`}
                    >
                      {m === 'mes' ? 'Mes' : m === 'semana' ? 'Semana' : 'Día'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={cambiarCanceladas}
                  aria-pressed={verCanceladas}
                  title={verCanceladas ? 'Esconder las citas canceladas' : 'Mostrar también las citas canceladas'}
                  className={`h-9 px-3 rounded-full text-xs font-headline font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    verCanceladas ? 'bg-[#e2e6ee] text-[#1c1c1e]' : 'bg-[#f5f6fa] text-[#5b6577] hover:bg-[#e8e9ef]'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">{verCanceladas ? 'visibility' : 'visibility_off'}</span>
                  <span className="hidden xl:inline">Canceladas</span>
                </button>
                <button
                  type="button"
                  onClick={cambiarPanel}
                  title={panelVisible ? 'Esconder el panel de la derecha (ver el calendario más grande)' : 'Mostrar el panel de la derecha'}
                  aria-pressed={!panelVisible}
                  className="w-9 h-9 rounded-full hover:bg-[#f5f6fa] flex items-center justify-center text-[#1c1c1e] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xl">{panelVisible ? 'right_panel_close' : 'right_panel_open'}</span>
                </button>
              </div>
            </header>

            {viewMode === 'mes' && renderMonthView()}
            {viewMode === 'semana' && renderTimeGrid(diasSemana)}
            {viewMode === 'dia' && renderTimeGrid(currentWeekDays.filter((d) => d.dateStr === selectedDate))}
          </section>
  );

  const panelDerecho = (
          <section className="flex flex-col gap-5">
            {/* Mini calendar */}
            <div className="bg-white rounded-[26px] neo-shadow p-5">
              <div className="flex items-center justify-between mb-4">
                <h4 className="font-display font-bold text-lg text-[#1c1c1e]">
                  {monthNames[currentMonth]} {currentYear}
                </h4>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    title="Mes anterior"
                    className="w-8 h-8 rounded-full hover:bg-[#f5f6fa] flex items-center justify-center cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg">chevron_left</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    title="Mes siguiente"
                    className="w-8 h-8 rounded-full hover:bg-[#f5f6fa] flex items-center justify-center cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg">chevron_right</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-6 text-center text-[11px] text-gray-400 font-medium mb-2">
                {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-6 gap-y-1.5 text-center">
                {Array.from({ length: startOffset === 6 ? 0 : startOffset }).map((_, idx) => (
                  <div key={`mini-empty-${idx}`} />
                ))}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const dayNum = idx + 1;
                  const dateStr = `${currentYear}-${(currentMonth + 1).toString().padStart(2, '0')}-${dayNum
                    .toString()
                    .padStart(2, '0')}`;
                  const weekday = (startOffset + idx) % 7;
                  if (weekday === 6) return null; // sin domingos
                  const nombreFestivo = festivo(dateStr);
                  const isSelected = selectedDate === dateStr;
                  const isToday = dateStr === todayStr;
                  const inWeek = viewMode === 'semana' && currentWeekDays.some((w) => w.dateStr === dateStr);
                  const hasCitas = todas.some((c) => c.fecha === dateStr && c.estado !== 'cancelada');

                  return (
                    <div
                      key={dateStr}
                      className={`flex justify-center ${inWeek ? 'bg-[#a6dcd4]/25' : ''} ${
                        inWeek && weekday === 0 ? 'rounded-l-full' : ''
                      } ${inWeek && weekday === 5 ? 'rounded-r-full' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDate(dateStr)}
                        title={nombreFestivo ? `Festivo: ${nombreFestivo}` : undefined}
                        className={`relative w-9 h-9 rounded-full text-xs font-semibold flex items-center justify-center cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#1c1c1e] text-white shadow-md'
                            : isToday
                            ? 'ring-2 ring-[#a6dcd4] text-[#2f7d7d]'
                            : nombreFestivo
                            ? 'text-gray-300 line-through hover:bg-[#f5f6fa]'
                            : 'text-[#1c1c1e] hover:bg-[#f5f6fa]'
                        }`}
                      >
                        {dayNum}
                        {hasCitas && !isSelected && (
                          <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#e8749d]" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Appointments of the selected day */}
            <div className="bg-white rounded-[26px] neo-shadow p-5 flex flex-col gap-4">
              <div>
                <h4 className="font-display font-bold text-lg text-[#1c1c1e] leading-tight">
                  {formatSelectedDateHeader(selectedDate)}
                </h4>
                <p className="text-xs text-gray-500 mt-0.5">
                  {citasDelDia.length === 0
                    ? 'Sin citas'
                    : citasDelDia.length === 1
                    ? '1 cita'
                    : `${citasDelDia.length} citas`}
                </p>
              </div>

              <div className="flex flex-col gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                {citasDelDia.length === 0 ? (
                  <div className="py-10 text-center text-gray-400 text-xs flex flex-col items-center gap-2">
                    <span className="material-symbols-outlined text-4xl">event_available</span>
                    <p>Día libre</p>
                  </div>
                ) : (
                  <>
                    {citasManana.map((c, i) => renderCitaCard(c, i))}

                    {/* Midday separator (AGE-02) */}
                    {citasManana.length > 0 && citasTarde.length > 0 && (
                      <div className="flex items-center gap-2 py-1">
                        <div className="h-px bg-[#ecedf2] flex-1" />
                        <span className="text-[10px] font-medium text-gray-400">Mediodía · 12:00</span>
                        <div className="h-px bg-[#ecedf2] flex-1" />
                      </div>
                    )}

                    {citasTarde.map((c, i) => renderCitaCard(c, i))}
                  </>
                )}
              </div>
            </div>
          </section>
  );

  return (
    <div className="flex flex-col gap-5 font-body">
{panelVisible ? (
      <ResizableSplit
        storageKey="nuno_agenda_side_width"
        defaultRightWidth={360}
        minRightWidth={300}
        minLeftWidth={420}
        left={panelIzquierdo}
        right={panelDerecho}
      />
      ) : (
        panelIzquierdo
      )}

      {/* SCHEDULE APPOINTMENT MODAL (SPA & ESTÉTICA) */}
      {isModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/60 backdrop-blur-sm p-4 overflow-y-auto cursor-pointer"
        >
          <div className="relative w-full max-w-xl bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl p-6 sm:p-7 flex flex-col gap-4 my-auto cursor-default">
            {/* Title & Close */}
            <div className="flex justify-between items-center border-b-2 border-[#1c1c1e] pb-3">
              <h3 className="font-display font-black text-lg text-[#1c1c1e] uppercase flex items-center gap-2">
                <MascotBadge type="dog" size="sm" className="-rotate-6" />
                <span>Nueva cita</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center bg-white hover:bg-[#ffdad6] text-[#d9534f] border-2 border-[#1c1c1e] neo-shadow-sm font-bold cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            {/* Collision Alert */}
            {hasCollision && (
              <div className="bg-[#ffdad6] border-2 border-[#d9534f] p-2 text-[#d9534f] font-mono text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-sm">warning</span>
                <span>
                  Ojo: ya hay una cita a las {citaHora} ese día. Se verán una al lado de la otra.
                </span>
              </div>
            )}

            <form onSubmit={handleSaveCita} className="flex flex-col gap-3.5 text-xs">
              {/* 1. Servicio(s) de Spa o Peluquería (Multi-selección) */}
              <div>
                <div className="flex items-center justify-between mb-1.5 h-6">
                  <label className="font-mono uppercase font-bold text-[#1c1c1e] text-xs flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[#2f7d7d]">content_cut</span>
                    <span>¿Qué le vamos a hacer? *</span>
                  </label>
                  {serviciosSeleccionados.length > 1 && (
                    <span className="font-mono text-[10px] font-bold text-[#2f7d7d] bg-[#a6dcd4]/30 border border-[#489898] px-1.5 py-0.2">
                      {serviciosSeleccionados.length} seleccionados
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {spaServices.map((s) => {
                    const isSelected = serviciosSeleccionados.includes(s);
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setServiciosSeleccionados((prev) => {
                            if (prev.includes(s)) {
                              if (prev.length === 1) return prev; // Mantener al menos 1
                              return prev.filter((item) => item !== s);
                            } else {
                              return [...prev, s];
                            }
                          });
                        }}
                        className={`p-2.5 border-2 border-[#1c1c1e] font-mono text-xs text-left cursor-pointer transition-all flex items-center justify-between gap-1.5 ${
                          isSelected
                            ? 'bg-[#1c1c1e] text-white neo-shadow-sm font-black'
                            : 'bg-[#f5f6fa] hover:bg-white text-[#1c1c1e]'
                        }`}
                      >
                        <span className="truncate">{s}</span>
                        <span
                          className={`w-4 h-4 border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-white bg-[#a6dcd4] text-[#1c1c1e]'
                              : 'border-[#1c1c1e] bg-white'
                          }`}
                        >
                          {isSelected && (
                            <span className="material-symbols-outlined text-xs font-black">check</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Owner / Client Selector (Moved to top so pets can be displayed!) */}
              <div ref={cliDropdownRef} className="relative">
                <div className="flex justify-between items-center mb-1">
                  <label className="font-mono font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[#2f7d7d]">person</span>
                    <span>Dueño *</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setNuevoCliPets([{ nombre: '', especie: 'perro', raza: '' }]);
                      setNuevoClienteModal(true);
                    }}
                    className="text-[#2f7d7d] hover:underline font-mono text-[11px] font-bold cursor-pointer"
                  >
                    + Cliente nuevo
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsCliDropdownOpen(!isCliDropdownOpen)}
                  className={`w-full bg-[#f5f6fa] border-2 border-[#1c1c1e] p-2 font-mono text-xs flex items-center justify-between cursor-pointer transition-all ${
                    isCliDropdownOpen ? 'ring-2 ring-[#489898] bg-white' : 'hover:bg-white'
                  }`}
                >
                  <span className={selectedClienteId ? 'font-bold text-[#1c1c1e]' : 'text-gray-400 italic'}>
                    {selectedClienteId
                      ? telVisible(selectedClienteId)
                        ? `${getClientName(selectedClienteId)} (${clientes.find((c) => c.id === selectedClienteId)?.telefono || ''})`
                        : getClientName(selectedClienteId)
                      : '¿De quién es la mascota?'}
                  </span>
                  <span
                    className={`material-symbols-outlined text-base transition-transform ${
                      isCliDropdownOpen ? 'rotate-180' : ''
                    }`}
                  >
                    expand_more
                  </span>
                </button>

                {isCliDropdownOpen && (
                  <div className="absolute z-30 top-full left-0 right-0 mt-1 bg-white border-2 border-[#1c1c1e] neo-shadow-md max-h-48 overflow-y-auto font-mono text-xs">
                    {clientes.map((cli) => {
                      const countMascotas = mascotas.filter((m) => m.cliente_id === cli.id).length;
                      return (
                        <div
                          key={cli.id}
                          onClick={() => handleSelectCliente(cli.id)}
                          className={`p-2.5 flex items-center justify-between cursor-pointer border-b border-[#1c1c1e]/10 transition-colors ${
                            selectedClienteId === cli.id
                              ? 'bg-[#a6dcd4]/30 font-bold'
                              : 'hover:bg-[#f2f3f8]'
                          }`}
                        >
                          <div>
                            <strong className="block text-[#1c1c1e]">{cli.nombre_completo}</strong>
                            <span className="text-[10px] text-gray-500">
                              {telVisible(cli.id) ? cli.telefono : '•••• •••'} {countMascotas > 0 && `• ${countMascotas} mascota(s)`}
                            </span>
                          </div>
                          {selectedClienteId === cli.id && (
                            <span className="material-symbols-outlined text-xs text-[#2f7d7d]">
                              check
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Mascota(s) asociadas al cliente (Multi-selección) */}
              <div className="bg-[#f0fdf4] border-2 border-[#16a34a] p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="font-mono font-bold text-xs text-[#166534] flex items-center gap-1.5 uppercase">
                    <span className="material-symbols-outlined text-base text-[#16a34a]">pets</span>
                    <span>¿Qué mascota viene? *</span>
                  </label>

                  {selectedClienteId && (
                    <div className="flex items-center gap-2 text-[10px] font-mono">
                      {mascotas.filter((m) => m.cliente_id === selectedClienteId).length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={selectAllPets}
                            className="text-[#15803d] font-bold underline hover:text-[#14532d] cursor-pointer flex items-center gap-1"
                          >
                            <span className="material-symbols-outlined text-xs">done_all</span>
                            <span>Todas ({mascotas.filter((m) => m.cliente_id === selectedClienteId).length})</span>
                          </button>
                          <span className="text-gray-300">|</span>
                          <button
                            type="button"
                            onClick={deselectAllPets}
                            className="text-gray-500 hover:text-red-600 cursor-pointer"
                          >
                            Limpiar
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {!selectedClienteId ? (
                  <p className="font-mono text-[11px] text-gray-500 italic py-1">
                    Primero elige al dueño para ver sus mascotas.
                  </p>
                ) : (() => {
                  const clientPets = mascotas.filter((m) => m.cliente_id === selectedClienteId);

                  if (clientPets.length === 0 && !isAddingPetInline) {
                    return (
                      <div className="py-2 flex items-center justify-between text-[11px] font-mono">
                        <span className="text-gray-600">Este cliente todavía no tiene mascotas.</span>
                        <button
                          type="button"
                          onClick={() => setIsAddingPetInline(true)}
                          className="px-2 py-1 bg-white border border-[#16a34a] text-[#166534] font-bold hover:bg-[#16a34a] hover:text-white transition-colors cursor-pointer"
                        >
                          + Registrar Mascota
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div className="flex flex-col gap-2">
                      {/* Grid de mascotas del cliente */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {clientPets.map((p) => {
                          const isSelected = selectedPetIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => togglePetSelection(p.id)}
                              className={`p-2 border-2 border-[#1c1c1e] flex items-center justify-between gap-2 text-left cursor-pointer transition-all ${
                                isSelected
                                  ? 'bg-[#a6dcd4] text-[#1c1c1e] neo-shadow-xs font-bold ring-2 ring-[#489898]'
                                  : 'bg-white hover:bg-[#f5f6fa] text-gray-700'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PetSpeciesIcon especie={p.especie} className="w-4 h-4 text-[#2f7d7d] shrink-0" />
                                <div className="truncate">
                                  <strong className="block text-xs text-[#1c1c1e] leading-tight truncate">
                                    {p.nombre}
                                  </strong>
                                  <span className="text-[10px] text-gray-500 capitalize block truncate">
                                    {p.especie} {p.raza ? `· ${p.raza}` : ''}
                                  </span>
                                </div>
                              </div>

                              <div
                                className={`w-5 h-5 rounded-xs border-2 border-[#1c1c1e] flex items-center justify-center shrink-0 ${
                                  isSelected ? 'bg-[#1c1c1e] text-white' : 'bg-white'
                                }`}
                              >
                                {isSelected && (
                                  <span className="material-symbols-outlined text-sm font-black">check</span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Botón para agregar otra mascota al dueño actual */}
                      {!isAddingPetInline ? (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setIsAddingPetInline(true)}
                            className="font-mono text-[10px] font-bold text-[#166534] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-xs">add</span>
                            Registrar otra mascota para {getClientName(selectedClienteId)}
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2 p-2.5 bg-white border border-[#16a34a] flex flex-col gap-2">
                          <span className="font-mono font-bold text-[10px] text-[#166534] uppercase">
                            Nueva mascota para {getClientName(selectedClienteId)}:
                          </span>
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="text"
                              placeholder="Nombre mascota *"
                              value={inlinePetNombre}
                              onChange={(e) => setInlinePetNombre(e.target.value)}
                              className="bg-[#f5f6fa] border border-[#1c1c1e] p-1.5 text-xs font-mono"
                            />
                            <NeoSelect
                              size="sm"
                              value={inlinePetEspecie}
                              onChange={(v) => setInlinePetEspecie(v as 'perro' | 'gato')}
                              options={[
                                { value: 'perro', label: 'Perro' },
                                { value: 'gato', label: 'Gato' },
                              ]}
                            />
                            <input
                              type="text"
                              placeholder="Raza (ej. Shih Tzu)"
                              value={inlinePetRaza}
                              onChange={(e) => setInlinePetRaza(e.target.value)}
                              className="bg-[#f5f6fa] border border-[#1c1c1e] p-1.5 text-xs font-mono"
                            />
                          </div>
                          <div className="flex gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setIsAddingPetInline(false)}
                              className="px-2 py-1 text-[10px] border border-gray-400 font-mono cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveInlinePet}
                              disabled={!inlinePetNombre.trim()}
                              className="px-3 py-1 bg-[#16a34a] hover:bg-[#15803d] text-white text-[10px] font-mono font-bold border border-[#1c1c1e] disabled:opacity-50 cursor-pointer"
                            >
                              Guardar Mascota
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* 4. Date & Time con Selectores Neobrutalistas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-mono uppercase font-bold text-[#1c1c1e] text-xs block mb-1.5">
                    Día *
                  </label>
                  <NeoDatePicker
                    value={citaFecha}
                    onChange={(d) => d && setCitaFecha(d)}
                    diaBloqueado={motivoCerrado}
                  />
                </div>
                <div>
                  <label className="font-mono uppercase font-bold text-[#1c1c1e] text-xs block mb-1.5">
                    Hora *
                  </label>
                  <NeoTimePicker
                    value={citaHora}
                    onChange={(t) => setCitaHora(t)}
                  />
                </div>
              </div>

              {/* Several pets: each one can come at a different time */}
              {selectedPetIds.length > 1 && (
                <div className="rounded-2xl bg-[#f5f6fa] p-3 flex flex-col gap-2.5">
                  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                    <span className="text-xs font-semibold text-[#1c1c1e] flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-base text-[#2f7d7d]">schedule</span>
                      Cada mascota a una hora distinta
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={horaPorMascota}
                      onClick={() => setHoraPorMascota((v) => !v)}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                        horaPorMascota ? 'bg-[#1c1c1e]' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          horaPorMascota ? 'translate-x-5' : ''
                        }`}
                      />
                    </button>
                  </label>
                  {horaPorMascota && (
                    <div className="flex flex-col gap-2">
                      {selectedPetIds.map((petId, idx) => {
                        const pet = mascotas.find((m) => m.id === petId);
                        return (
                          <div key={petId} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-2">
                            <span className="flex items-center gap-2 min-w-0 text-sm font-semibold text-[#1c1c1e]">
                              {pet && <PetSpeciesIcon especie={pet.especie} className="w-4 h-4 text-[#2f7d7d] shrink-0" />}
                              <span className="truncate">{pet?.nombre || 'Mascota'}</span>
                            </span>
                            <NeoTimePicker
                              value={petHoras[petId] || horaParaMascota(idx)}
                              onChange={(t) => setPetHoras((prev) => ({ ...prev, [petId]: t }))}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 5. Color Tag Selector */}
              <div>
                <label className="font-mono uppercase font-bold text-[#1c1c1e] text-xs block mb-1.5">
                  Color
                </label>
                <div className="flex gap-2.5">
                  {COLORES_PASTEL.map(({ color, nombre }) => ({ color, label: nombre })).map((c) => {
                    const isSelected = colorEtiqueta === c.color;
                    return (
                      <button
                        key={c.color}
                        type="button"
                        onClick={() => setColorEtiqueta(c.color)}
                        style={{ backgroundColor: c.color }}
                        className={`w-9 h-9 border-2 border-[#1c1c1e] cursor-pointer flex items-center justify-center transition-transform ${
                          isSelected ? 'scale-110 neo-shadow-sm ring-2 ring-[#1c1c1e]' : 'hover:scale-105'
                        }`}
                        title={c.label}
                      >
                        {isSelected && (
                          <span className="material-symbols-outlined text-sm font-black text-[#1c1c1e]">
                            check
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6. Notes */}
              <div>
                <label className="font-mono uppercase font-bold text-[#1c1c1e] text-xs block mb-1.5">
                  Notas
                </label>
                <textarea
                  rows={2}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Instrucciones sobre baño, corte, alergias, secado..."
                  className="w-full bg-[#f5f6fa] border-2 border-[#1c1c1e] p-2.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#489898]"
                />
              </div>

              {/* Action buttons */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 bg-white border-2 border-[#1c1c1e] font-headline font-bold uppercase text-xs cursor-pointer hover:bg-[#f2f3f8] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!selectedClienteId || selectedPetIds.length === 0 || serviciosSeleccionados.length === 0}
                  className="flex-1 py-2.5 bg-[#1c1c1e] hover:bg-[#3a3a3e] disabled:bg-gray-300 disabled:text-gray-500 text-white border-2 border-[#1c1c1e] neo-shadow font-headline font-black uppercase text-xs cursor-pointer disabled:cursor-not-allowed transition-all"
                >
                  Agendar {selectedPetIds.length > 1 ? `(${selectedPetIds.length} mascotas)` : ''}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK CLIENT MODAL WITH MULTIPLE PETS */}
      {nuevoClienteModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setNuevoClienteModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/60 backdrop-blur-sm p-4 overflow-y-auto cursor-pointer"
        >
          <div className="w-full max-w-md bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl p-5 flex flex-col gap-3 text-xs my-auto cursor-default">
            <div className="flex justify-between items-center border-b-2 border-[#1c1c1e] pb-2">
              <h4 className="font-display font-black text-sm uppercase flex items-center gap-1.5 text-[#1c1c1e]">
                <span className="material-symbols-outlined text-[#2f7d7d] text-base">person_add</span>
                Nuevo cliente
              </h4>
              <button
                type="button"
                onClick={() => setNuevoClienteModal(false)}
                className="w-6 h-6 border-2 border-[#1c1c1e] flex items-center justify-center font-bold hover:bg-[#ffdad6]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleQuickAddClient} className="flex flex-col gap-3">
              <div>
                <label className="font-mono font-bold block mb-0.5">Nombre Completo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Sofía Restrepo"
                  value={nuevoCliNombre}
                  onChange={(e) => setNuevoCliNombre(e.target.value)}
                  className="w-full bg-[#f5f6fa] border-2 border-[#1c1c1e] p-2"
                />
              </div>

              <div>
                <label className="font-mono font-bold block mb-0.5">Teléfono (+57) *</label>
                <input
                  type="tel"
                  required
                  value={nuevoCliTel}
                  onChange={(e) => setNuevoCliTel(e.target.value)}
                  placeholder="+57 300 123 4567"
                  className="w-full bg-[#f5f6fa] border-2 border-[#1c1c1e] p-2 font-mono"
                />
              </div>

              {/* Multiple Pets section */}
              <div className="bg-[#f0fdf4] border-2 border-[#16a34a] p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-headline font-bold text-xs uppercase text-[#166534] flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">pets</span>
                    Mascota(s) del Cliente ({nuevoCliPets.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setNuevoCliPets((prev) => [...prev, { nombre: '', especie: 'perro', raza: '' }])
                    }
                    className="text-[10px] font-mono font-bold text-[#166534] hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    + Agregar otra mascota
                  </button>
                </div>

                <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
                  {nuevoCliPets.map((p, idx) => (
                    <div key={idx} className="p-2 bg-white border border-[#16a34a] flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono font-bold text-gray-500 uppercase">
                          Mascota #{idx + 1}
                        </span>
                        {nuevoCliPets.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setNuevoCliPets((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-gray-400 hover:text-red-600 text-xs font-bold"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-12 gap-1.5 items-center">
                        <div className="col-span-4 flex p-0.5 bg-[#f5f6fa] border border-[#1c1c1e]">
                          <button
                            type="button"
                            onClick={() => {
                              setNuevoCliPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, especie: 'perro' } : item))
                              );
                            }}
                            className={`flex-1 py-1 text-[11px] font-headline font-bold flex items-center justify-center gap-1 cursor-pointer ${
                              p.especie === 'perro'
                                ? 'bg-[#a6dcd4] text-[#1c1c1e] font-black'
                                : 'bg-transparent text-gray-500 hover:text-[#1c1c1e]'
                            }`}
                          >
                            <DogIcon className="w-3.5 h-3.5" />
                            <span>Perro</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNuevoCliPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, especie: 'gato' } : item))
                              );
                            }}
                            className={`flex-1 py-1 text-[11px] font-headline font-bold flex items-center justify-center gap-1 cursor-pointer ${
                              p.especie === 'gato'
                                ? 'bg-[#fadadd] text-[#2c1325] font-black'
                                : 'bg-transparent text-gray-500 hover:text-[#1c1c1e]'
                            }`}
                          >
                            <CatIcon className="w-3.5 h-3.5" />
                            <span>Gato</span>
                          </button>
                        </div>
                        <div className="col-span-4">
                          <input
                            type="text"
                            required
                            placeholder="Nombre *"
                            value={p.nombre}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNuevoCliPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, nombre: val } : item))
                              );
                            }}
                            className="w-full bg-[#f5f6fa] border border-[#1c1c1e] p-1.5 text-xs font-mono font-bold focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div className="col-span-4">
                          <input
                            type="text"
                            placeholder="Raza"
                            value={p.raza}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNuevoCliPets((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, raza: val } : item))
                              );
                            }}
                            className="w-full bg-[#f5f6fa] border border-[#1c1c1e] p-1.5 text-xs font-mono focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-[#1c1c1e]">
                <button
                  type="button"
                  onClick={() => setNuevoClienteModal(false)}
                  className="px-3 py-2 border-2 border-[#1c1c1e] font-mono cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#1c1c1e] text-white border-2 border-[#1c1c1e] neo-shadow-xs font-headline font-bold uppercase cursor-pointer"
                >
                  Guardar cliente
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANAGE CITA STATUS MODAL (AGE-05) */}
      {manageCita && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setManageCita(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/60 backdrop-blur-sm p-4 cursor-pointer"
        >
          <div className="w-full max-w-sm bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl p-5 flex flex-col gap-3 text-xs font-mono cursor-default">
            <div className="flex justify-between items-start border-b border-[#1c1c1e] pb-2">
              <div>
                <h4 className="font-display font-black text-sm uppercase">{manageCita.servicio}</h4>
                <p className="text-gray-500">
                  {manageCita.fecha} a las {manageCita.hora}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageCita(null)}
                className="w-6 h-6 border border-[#1c1c1e] font-bold flex items-center justify-center cursor-pointer hover:bg-[#ffdad6]"
              >
                <span className="material-symbols-outlined text-xs">close</span>
              </button>
            </div>

            {/* Custom Neobrutalist Status Buttons (No native select) */}
            <div>
              <label className="font-bold block mb-1.5">¿Cómo va la cita?</label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'programada', label: 'Pendiente', bg: '#a6dcd4' },
                  { id: 'en_curso', label: 'En curso', bg: '#fef08a' },
                  { id: 'completada', label: 'Lista', bg: '#bbf7d0' },
                  { id: 'cancelada', label: 'Cancelada', bg: '#fca5a5' },
                  { id: 'no_asistio', label: 'No vino', bg: '#fed7aa' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      updateCita(manageCita.id, { estado: st.id as EstadoCita });
                      setManageCita({ ...manageCita, estado: st.id as EstadoCita });
                    }}
                    style={{ backgroundColor: manageCita.estado === st.id ? st.bg : '#f5f6fa' }}
                    className={`py-1.5 px-2 border-2 border-[#1c1c1e] text-xs font-mono font-bold cursor-pointer transition-all ${
                      manageCita.estado === st.id ? 'neo-shadow-sm font-black ring-1 ring-[#1c1c1e]' : 'hover:bg-white opacity-80'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-2 bg-[#f2f3f8] border border-[#1c1c1e] text-[11px]">
              <span className="block font-bold">Dueño: {getClientName(manageCita.cliente_id)}</span>
              <span className="block">Mascota: {getPetName(manageCita)}</span>
              {manageCita.notas && <span className="block mt-1 italic">"{manageCita.notas}"</span>}
            </div>

            <button
              type="button"
              onClick={() => setManageCita(null)}
              className="py-2 bg-[#1c1c1e] text-white border-2 border-[#1c1c1e] font-headline font-bold uppercase text-xs mt-2 cursor-pointer"
            >
              Listo
            </button>
          </div>
        </div>
      )}

      {nuevaBanos && (
        <NuevaCitaBanos
          fecha={nuevaBanos.fecha}
          hora={nuevaBanos.hora}
          servicios={banos.servicios}
          esAdmin={isAdmin}
          para={paraBanos}
          onCerrar={() => {
            setNuevaBanos(null);
            setParaBanos(null);
          }}
          onGuardada={(dia) => {
            setSelectedDate(dia);
            setNuevaBanos(null);
            setParaBanos(null);
            banos.recargar();
          }}
        />
      )}
      {gestionBanos && (
        <GestionCitaBanos
          cita={gestionBanos}
          servicios={banos.servicios}
          onCerrar={() => setGestionBanos(null)}
          onCambio={banos.recargar}
        />
      )}
    </div>
  );

  function renderCitaCard(c: CitaVista, i = 0) {
    return (
      <article
        key={c.id}
        onClick={() => abrirCita(c)}
        title="Toca para ver o cambiar la cita"
        style={{ ['--i' as string]: Math.min(i, 8) } as React.CSSProperties}
        className={`anim-subir levantar flex items-center gap-3 p-3 rounded-2xl bg-[#f5f6fa] hover:bg-white hover:shadow-md transition-all cursor-pointer ${
          c.remoto?.estado === 'cancelled' ? 'opacity-60' : ''
        }`}
      >
        {c.remoto ? (
          <AvatarMascota nombre={c.remoto.mascota} foto={c.remoto.foto} color={c.color_etiqueta} tam={44} className="shrink-0" />
        ) : (
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-[#1c1c1e]"
            style={{ backgroundColor: c.color_etiqueta }}
          >
            <span className="material-symbols-outlined text-xl">schedule</span>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-sm text-[#1c1c1e] truncate">{c.servicio}</p>
            {c.urgente && (
              <span className="shrink-0 rounded-full bg-[#EF4444] text-white text-[9px] font-bold px-1.5 py-0.5">
                Urgente
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 truncate">
            {c.hora} · {getPetName(c)}
          </p>
          <p className="text-[11px] text-gray-400 truncate">
            {getClientName(c.cliente_id, c)}
            {c.remoto
              ? c.remoto.telefono && <span className="text-[#2f7d7d]"> · {c.remoto.telefono}</span>
              : c.fecha === todayStr &&
                telVisible(c.cliente_id) && (
                  <span className="text-[#2f7d7d]"> · {clientes.find((x) => x.id === c.cliente_id)?.telefono}</span>
                )}
          </p>
        </div>
        <span className="shrink-0 flex flex-col items-end gap-1">
          <span className="rounded-full bg-white text-[10px] font-semibold px-2.5 py-1 text-[#2f7d7d] shadow-sm">
            {c.remoto ? ETIQUETA_ESTADO_BANOS[c.remoto.estado] : ESTADO_LABEL[c.estado] || c.estado}
          </span>
          {banos.conectada && c.origen === 'pos' && (
            <span className="text-[9px] font-semibold text-gray-400" title="Cita vieja guardada solo en este computador">
              Solo POS
            </span>
          )}
          {c.remoto?.porConfirmar && <span className="text-[9px] font-semibold text-[#8a6a00]">Por confirmar</span>}
        </span>
      </article>
    );
  }
};
