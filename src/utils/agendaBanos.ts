// Traducción entre las citas de Nuno-Baños y las de la Agenda del POS.
// Nuno-Baños guarda la hora como un instante (scheduled_at, ISO); la Agenda
// trabaja con fecha "YYYY-MM-DD" y hora "HH:mm" de este computador, que está
// en Colombia, igual que la tienda.
import type { Cita, EstadoCita } from '../types';
import type { CitaNunoBanos } from './cuadre.ts';

export type EstadoBanos = 'pending' | 'in_bath' | 'done' | 'cancelled';

export interface CitaBanosCompleta extends CitaNunoBanos {
  observations?: string | null;
  pet_id?: string | null;
  client_id?: string | null;
  client_phone?: string | null;
  duration_min?: number | null;
  cancel_reason?: string | null;
  cancelled_by?: string | null;
  pet_breed?: string | null;
  needs_confirmation?: boolean | null;
  source?: string | null;
  pet_age?: number | null;
  pet_photo_url?: string | null;
  pet_observations?: string | null;
  pet_breed_id?: string | null;
  pet_size?: string | null;
  pet_coat?: string | null;
  web_services?: string[] | string | null;
  voice_note_path?: string | null;
  voice_seconds?: number | null;
  web_request_id?: string | null;
  pet_web_photo_path?: string | null;
  client_provisional?: boolean | null;
}

export interface InfoCitaBanos {
  estado: EstadoBanos;
  mascotaId: string;
  mascota: string;
  raza: string;
  clienteId: string;
  cliente: string;
  telefono: string | null;
  precio: number;
  extras: { nombre: string; valor: number }[];
  total: number;
  motivoCancelacion: string;
  canceladoPor: string;
  porConfirmar: boolean;
  deLaWeb: boolean;
  foto: string;
  edadMeses: number;
  notasMascota: string;
  razaId: string;
  tamano: string;
  pelo: string;
  notaBano: string;
  serviciosWeb: string[];
  audioWeb: string;
  segundosAudio: number;
  solicitudWeb: string;
  fotoWeb: string;
  clienteProvisional: boolean;
}

/** Cita como la dibuja la Agenda: las del POS y las de Nuno-Baños juntas. */
export interface CitaVista extends Cita {
  origen: 'pos' | 'banos';
  remoto?: InfoCitaBanos;
}

export interface MascotaBanos {
  pet_id: string;
  pet_name: string;
  pet_age: number | null;
  client_id: string | null;
  client_name: string | null;
  client_phone: string | null;
  pet_breed: string | null;
  pet_breed_id: string | null;
  pet_size: string | null;
  pet_coat: string | null;
  pet_photo_url?: string | null;
  pet_observations?: string | null;
}

export const ESTADO_DESDE_BANOS: Record<EstadoBanos, EstadoCita> = {
  pending: 'programada',
  in_bath: 'en_curso',
  done: 'completada',
  cancelled: 'cancelada',
};

export const ETIQUETA_ESTADO_BANOS: Record<EstadoBanos, string> = {
  pending: 'Pendiente',
  in_bath: 'En baño',
  done: 'Listo',
  cancelled: 'Cancelada',
};

/**
 * Paleta pastel de la Agenda. Cada mascota tiene siempre el mismo color, así
 * se reconoce de un vistazo; el estado se ve con el ícono.
 */
export const COLORES_PASTEL = [
  { color: '#8fe3d2', nombre: 'Menta' },
  { color: '#a8d1ff', nombre: 'Cielo' },
  { color: '#c8b6ff', nombre: 'Lavanda' },
  { color: '#ffb8d2', nombre: 'Rosa' },
  { color: '#ffc69e', nombre: 'Durazno' },
  { color: '#ffe17d', nombre: 'Limón' },
  { color: '#b9e59c', nombre: 'Manzana' },
  { color: '#ffaaa5', nombre: 'Coral' },
] as const;

export const COLOR_CANCELADA = '#d5d9e2';

/** Color fijo para una mascota (según su id o nombre). */
export const colorDeMascota = (clave: string): string => {
  let h = 0;
  for (const ch of clave) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORES_PASTEL[h % COLORES_PASTEL.length].color;
};

// Colores por estado (botones de "¿Cómo va?")
export const COLOR_ESTADO_BANOS: Record<EstadoBanos, string> = {
  pending: '#86f2e4',
  in_bath: '#f8db42',
  done: '#a7e3b4',
  cancelled: '#d5d9e2',
};

const dos = (n: number) => String(n).padStart(2, '0');

export const estadoValido = (s: unknown): EstadoBanos =>
  s === 'in_bath' || s === 'done' || s === 'cancelled' ? s : 'pending';

/** "YYYY-MM-DD" + "HH:mm" de este computador → instante ISO para Nuno-Baños. */
export const instanteDe = (fecha: string, hora: string): string => {
  const [y, m, d] = fecha.split('-').map(Number);
  const [h, mi] = (hora || '00:00').split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, h || 0, mi || 0, 0, 0).toISOString();
};

/** Instante ISO → { fecha, hora } de este computador. */
export const partesDe = (iso: string): { fecha: string; hora: string } => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { fecha: '', hora: '' };
  return {
    fecha: `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`,
    hora: `${dos(d.getHours())}:${dos(d.getMinutes())}`,
  };
};

/** Suma minutos a una hora "HH:mm" (sin pasar de 23:59). */
export const sumarMinutos = (hora: string, minutos: number): string => {
  const [h, m] = hora.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, Math.max(0, (h || 0) * 60 + (m || 0) + minutos));
  return `${dos(Math.floor(total / 60))}:${dos(total % 60)}`;
};

const numero = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const aCitaVista = (c: CitaBanosCompleta): CitaVista => {
  const estado = estadoValido(c.status);
  const { fecha, hora } = partesDe(c.scheduled_at);
  const extras = (Array.isArray(c.extras) ? c.extras : [])
    .map((x) => ({ nombre: String(x?.name ?? '').trim(), valor: Math.max(0, numero(x?.amount)) }))
    .filter((x) => x.nombre);
  const precio = Math.max(0, numero(c.price));
  const notas = (c.observations ?? '').trim();
  return {
    id: `banos-${c.id}`,
    origen: 'banos',
    cliente_id: c.client_id ?? '',
    mascota_id: c.pet_id ?? '',
    tipo_servicio: 'bano',
    servicio: (c.bath_type ?? '').trim() || 'Baño',
    fecha,
    hora,
    duracion_min: c.duration_min && c.duration_min > 0 ? c.duration_min : 60,
    estado: ESTADO_DESDE_BANOS[estado],
    urgente: false,
    color_etiqueta: estado === 'cancelled' ? COLOR_CANCELADA : colorDeMascota(c.pet_id || c.pet_name || c.id),
    notas: notas || undefined,
    creado_por: 'Nuno-Baños',
    creado_en: c.scheduled_at,
    remoto: {
      estado,
      mascotaId: c.pet_id ?? '',
      mascota: (c.pet_name ?? '').trim() || 'Mascota',
      raza: (c.pet_breed ?? '').trim(),
      clienteId: c.client_id ?? '',
      cliente: (c.client_name ?? '').trim() || 'Cliente',
      telefono: c.client_phone ?? null,
      precio,
      extras,
      total: Math.round(precio + extras.reduce((s, x) => s + x.valor, 0)),
      motivoCancelacion: (c.cancel_reason ?? '').trim(),
      canceladoPor: (c.cancelled_by ?? '').trim(),
      porConfirmar: Boolean(c.needs_confirmation),
      deLaWeb: c.source === 'web',
      foto: (c.pet_photo_url ?? '').trim(),
      edadMeses: Math.max(0, Math.round(numero(c.pet_age))),
      notasMascota: (c.pet_observations ?? '').trim(),
      razaId: c.pet_breed_id ?? '',
      tamano: c.pet_size ?? '',
      pelo: c.pet_coat ?? '',
      notaBano: notas,
      serviciosWeb: (Array.isArray(c.web_services) ? c.web_services : typeof c.web_services === 'string' && c.web_services ? [c.web_services] : [])
        .map((x) => String(x).trim())
        .filter(Boolean),
      audioWeb: (c.voice_note_path ?? '').trim(),
      segundosAudio: Math.max(0, Math.round(numero(c.voice_seconds))),
      solicitudWeb: c.web_request_id ?? '',
      fotoWeb: (c.pet_web_photo_path ?? '').trim(),
      clienteProvisional: Boolean(c.client_provisional),
    },
  };
};

/** Id de Nuno-Baños a partir del id que usa la Agenda ("banos-<id>"). */
export const idBanos = (c: Pick<CitaVista, 'id'>) => c.id.replace(/^banos-/, '');

/** Texto claro para un cruce de horario que avisa Nuno-Baños. */
export const textoCruce = (cruce: { mascota: string; inicio: string; fin: string }) => {
  const a = partesDe(cruce.inicio).hora;
  const b = partesDe(cruce.fin).hora;
  return `Se cruza con el baño de ${cruce.mascota || 'otra mascota'}${a && b ? ` (${a} a ${b})` : ''}.`;
};

/**
 * Horas para varias mascotas: una detrás de la otra, porque en Nuno-Baños
 * se baña una a la vez.
 */
export const horasSeguidas = (hora: string, duraciones: number[]): string[] => {
  let actual = hora;
  return duraciones.map((min) => {
    const esta = actual;
    actual = sumarMinutos(actual, min > 0 ? min : 60);
    return esta;
  });
};

/** Edad en meses (como la guarda Nuno-Baños) a texto. */
export const textoEdad = (meses: number | null | undefined) => {
  if (!meses || meses <= 0) return '';
  if (meses < 12) return meses === 1 ? '1 mes' : `${meses} meses`;
  const anios = Math.floor(meses / 12);
  return anios === 1 ? '1 año' : `${anios} años`;
};
