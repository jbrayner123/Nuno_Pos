/**
 * Formats a number as Colombian Pesos (COP).
 * Format: $45.000 or -$120.000 (no decimals).
 */
export function formatCOP(amount: number): string {
  const rounded = Math.round(amount);
  const isNegative = rounded < 0;
  const absVal = Math.abs(rounded);
  // Colombian thousand separator is dot '.'
  const formatted = absVal.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return isNegative ? `-$${formatted}` : `$${formatted}`;
}

/**
 * Formats date in short Colombian format: DD/MM/YYYY (e.g. 24/10/2026)
 */
export function formatDateCorto(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return '';
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Formats date with time in Colombian format: DD/MM/YYYY h:mm a (e.g. 24/10/2026 2:30 p. m.)
 */
export function formatDateConHora(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return '';
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  
  let hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'p. m.' : 'a. m.';
  hours = hours % 12;
  hours = hours ? hours : 12; // 0 hour is 12
  
  return `${day}/${month}/${year} ${hours}:${minutes} ${ampm}`;
}

/**
 * Formats long current date for Caja: "Martes, 13 de octubre de 2026"
 */
export function formatFechaLargaCaja(dateInput: string | Date = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const meses = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];
  const diaSemana = dias[date.getDay()];
  const diaMes = date.getDate();
  const mes = meses[date.getMonth()];
  const anio = date.getFullYear();
  return `${diaSemana}, ${diaMes} de ${mes} de ${anio}`;
}

/**
 * Formats phone number into standard +57 3XX XXX XXXX format
 */
export function formatTelefono(phone: string): string {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('57') && cleaned.length === 12) {
    const num = cleaned.slice(2);
    return `+57 ${num.slice(0, 3)} ${num.slice(3, 6)} ${num.slice(6)}`;
  }
  if (cleaned.length === 10) {
    return `+57 ${cleaned.slice(0, 3)} ${cleaned.slice(3, 6)} ${cleaned.slice(6)}`;
  }
  return phone.startsWith('+57') ? phone : `+57 ${phone}`;
}

/**
 * Formats time only in Colombian format: h:mm a (e.g. 8:30 a. m.)
 */
export function formatHoraSolo(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return '';
  let hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'p. m.' : 'a. m.';
  hours = hours % 12;
  hours = hours ? hours : 12;
  return `${hours}:${minutes} ${ampm}`;
}

/**
 * Formats readable date: "14 Oct, 2026", "Hoy, 14 Oct", "Ayer, 13 Oct"
 */
export function formatFechaLegible(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return '';
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = date.toDateString() === yesterday.toDateString();

  const mesesCortos = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const day = date.getDate().toString().padStart(2, '0');
  const month = mesesCortos[date.getMonth()];
  const year = date.getFullYear();

  if (isToday) return `Hoy, ${day} ${month}`;
  if (isYesterday) return `Ayer, ${day} ${month}`;
  return `${day} ${month}, ${year}`;
}

/**
 * Formats duration between two dates: e.g. "8h 15m" or "40m"
 */
export function formatDuracionTurno(startInput: string | Date, endInput?: string | Date): string {
  const start = typeof startInput === 'string' ? new Date(startInput) : startInput;
  if (isNaN(start.getTime())) return '';
  const end = endInput ? (typeof endInput === 'string' ? new Date(endInput) : endInput) : new Date();
  if (isNaN(end.getTime())) return '';

  const diffMs = Math.max(0, end.getTime() - start.getTime());
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;

  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins > 0 ? `${mins}m` : ''}`.trim();
}


/** "1 venta" / "3 ventas". El plural por defecto agrega "s". */
export function plural(n: number, uno: string, varios = `${uno}s`): string {
  return `${n} ${n === 1 ? uno : varios}`;
}
