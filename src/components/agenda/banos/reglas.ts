// Reglas de Nuno-Baños, copiadas tal cual para que el POS agende igual que
// la app: horario, duración según la raza, cruces y clientes repetidos.
import type { RazaBanos } from '../../../services/banos';

export const ABRE = 9 * 60; // 9:00 a. m.
export const CIERRA = 16 * 60 + 30; // 4:30 p. m.: el baño debe terminar a esta hora
export const PASO = 15;
export const MINUTOS_SIN_RAZA = 60;
export const HORARIO_TEXTO = '9:00 a. m. a 4:30 p. m.';

/** Horas de llegada posibles: de 9:00 a 4:30, cada 15 minutos. */
export const HORAS_DEL_DIA: number[] = (() => {
  const l: number[] = [];
  for (let m = ABRE; m <= CIERRA; m += PASO) l.push(m);
  return l;
})();

export type Tamano = 'small' | 'medium' | 'large';
export type Pelo = 'short' | 'long';

export const TAMANOS: { id: Tamano; nombre: string }[] = [
  { id: 'small', nombre: 'Pequeño' },
  { id: 'medium', nombre: 'Mediano' },
  { id: 'large', nombre: 'Grande' },
];
export const PELOS: { id: Pelo; nombre: string }[] = [
  { id: 'short', nombre: 'Poco pelo' },
  { id: 'long', nombre: 'Mucho pelo' },
];

/** "Otra raza": tamaño × pelo. */
export const minutosOtraRaza = (tamano: Tamano, pelo: Pelo): number =>
  ({ small: { short: 60, long: 90 }, medium: { short: 90, long: 120 }, large: { short: 120, long: 150 } })[tamano][pelo];

export interface EleccionRaza {
  raza: string;
  razaId: string | null;
  tamano: Tamano | null;
  pelo: Pelo | null;
}

const esTamano = (v: unknown): v is Tamano => v === 'small' || v === 'medium' || v === 'large';
const esPelo = (v: unknown): v is Pelo => v === 'short' || v === 'long';

export const eleccionDe = (m: {
  pet_breed?: string | null;
  pet_breed_id?: string | null;
  pet_size?: string | null;
  pet_coat?: string | null;
}): EleccionRaza | null => {
  const raza = (m.pet_breed ?? '').trim();
  if (!raza && !m.pet_breed_id && !(esTamano(m.pet_size) && esPelo(m.pet_coat))) return null;
  return {
    raza,
    razaId: m.pet_breed_id || null,
    tamano: esTamano(m.pet_size) ? m.pet_size : null,
    pelo: esPelo(m.pet_coat) ? m.pet_coat : null,
  };
};

/** Le falta la raza (no se sabe cuánto dura su baño). */
export const faltaRaza = (e: EleccionRaza | null) => !e || (!e.raza && !e.razaId && !(e.tamano && e.pelo));

/** Minutos que suele durar el baño según la raza (igual que Nuno-Baños). */
export const minutosSugeridos = (e: EleccionRaza | null, razas: RazaBanos[]): number => {
  if (!e) return MINUTOS_SIN_RAZA;
  const porId = e.razaId ? razas.find((r) => r.id === e.razaId) : undefined;
  if (porId) return porId.minutos;
  const nombre = e.raza.trim().toLowerCase();
  const porNombre = nombre ? razas.find((r) => r.nombre.toLowerCase() === nombre) : undefined;
  if (porNombre) return porNombre.minutos;
  if (e.tamano && e.pelo) return minutosOtraRaza(e.tamano, e.pelo);
  return MINUTOS_SIN_RAZA;
};

/** "1 h 30", "45 min", "2 h". */
export const textoDuracion = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
};

/** Minuto del día → "9:15 a. m." */
export const textoHora = (min: number, conAmPm = true) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const base = `${h12}:${String(m).padStart(2, '0')}`;
  return conAmPm ? `${base} ${h < 12 ? 'a. m.' : 'p. m.'}` : base;
};

/** Minuto del día → "HH:mm". */
export const horaDe = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** "HH:mm" → minuto del día. */
export const minutoDe = (hora: string) => {
  const [h, m] = hora.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export interface TramoOcupado {
  inicio: number;
  fin: number;
  mascota: string;
  citaId: string;
}

export const seCruzan = (a1: number, b1: number, a2: number, b2: number) => a1 < b2 && a2 < b1;

/** El baño que se cruza con [inicio, inicio + minutos), o null si está libre. */
export const cruceCon = (inicio: number, minutos: number, ocupados: TramoOcupado[], ignorar?: string): TramoOcupado | null =>
  ocupados.find((o) => o.citaId !== ignorar && seCruzan(inicio, inicio + minutos, o.inicio, o.fin)) ?? null;

export const textoCruceTramo = (o: TramoOcupado) =>
  `Se cruza con ${o.mascota || 'otra mascota'} (${textoHora(o.inicio, false)}–${textoHora(o.fin, false)}).`;

// ---------------------------------------------------------------------------
// Nombres y clientes repetidos
// ---------------------------------------------------------------------------

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);

const palabra = (w: string) => {
  if (!w) return w;
  const resto = w.slice(1);
  const plano = w === w.toLowerCase() || w === w.toUpperCase();
  return w.charAt(0).toUpperCase() + (plano ? resto.toLowerCase() : resto);
};

/** "jose brayner" → "Jose Brayner"; "maría DE los ángeles" → "María de los Ángeles". */
export const nombreBonito = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (i > 0 && MINUSCULAS.has(w.toLowerCase()) ? w.toLowerCase() : w.split('-').map(palabra).join('-')))
    .join(' ');

/** "  Benjí  " → "benji" */
export const nombreSuelto = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');

/** Últimos 10 dígitos del teléfono ("" si es muy corto para comparar). */
export const llaveTelefono = (t: string) => {
  const d = t.replace(/\D/g, '');
  const k = d.length > 10 ? d.slice(-10) : d;
  return k.length >= 7 ? k : '';
};

/** "Liliana" y "Liliana Pérez" cuentan como la misma persona. */
export const mismaPersona = (a: string, b: string) => {
  const x = nombreSuelto(a);
  const y = nombreSuelto(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const xs = x.split(' ');
  const ys = y.split(' ');
  if (xs[0] !== ys[0]) return false;
  return xs.length === 1 || ys.length === 1;
};

export const mismaMascota = (a: string, b: string) => {
  const x = nombreSuelto(a);
  return x !== '' && x === nombreSuelto(b);
};

// ---------------------------------------------------------------------------
// WhatsApp
// ---------------------------------------------------------------------------

/** Número para wa.me: 10 dígitos que empiezan por 3 → con 57 adelante. */
export const numeroWhatsApp = (t: string | null | undefined) => {
  const d = (t ?? '').replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('3')) return `57${d}`;
  return d.length >= 7 ? d : '';
};

export const enlaceWhatsApp = (telefono: string | null | undefined, texto = '') => {
  const n = numeroWhatsApp(telefono);
  if (!n) return '';
  return `https://wa.me/${n}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
};

export const mensajeListo = (cliente: string, mascota: string) => {
  const primer = cliente.trim().split(/\s+/)[0] || '';
  return `Hola${primer ? ` ${primer}` : ''}, el baño de ${mascota} ya terminó. ¡Puedes venir por tu bebé! Nuno Pet Shop`;
};

// ---------------------------------------------------------------------------
// Edad
// ---------------------------------------------------------------------------

/** Edad escrita ("2" + años) → meses, o 0. */
export const mesesDe = (n: string, unidad: 'meses' | 'años') => {
  const v = Number(n.replace(',', '.'));
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.max(1, Math.round(unidad === 'años' ? v * 12 : v));
};
