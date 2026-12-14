// Acciones de la Agenda sobre Nuno-Baños. Usan las mismas funciones que la app
// de Nuno-Baños, así lo que se hace aquí se ve allá (y al revés).
import { rpcBanos, type RespuestaRpc } from '../../services/banos';
import { instanteDe, type EstadoBanos, type MascotaBanos } from '../../utils/agendaBanos';

export const buscarMascotas = async (texto: string) => {
  const r = await rpcBanos<MascotaBanos[]>('search_pets', { p_query: texto.trim() });
  return { ...r, datos: Array.isArray(r.datos) ? r.datos : [] };
};

export const mascotasDelCliente = async (clienteId: string) => {
  const r = await rpcBanos<MascotaBanos[]>('client_pets', { p_client_id: clienteId });
  return { ...r, datos: Array.isArray(r.datos) ? r.datos : [] };
};

/** Minutos que suele tardar la mascota según su raza (o 60). */
export const minutosDe = async (m: MascotaBanos): Promise<number> => {
  const r = await rpcBanos<number>('breed_minutes', {
    p_breed_id: m.pet_breed_id || null,
    p_breed: m.pet_breed || '',
    p_size: m.pet_size || null,
    p_coat: m.pet_coat || null,
  });
  const n = Number(r.datos);
  return r.ok && n >= 15 && n <= 480 ? n : 60;
};

export const crearClienteConMascota = async (datos: {
  cliente: string;
  telefono: string;
  mascota: string;
  edadMeses: number | null;
}): Promise<RespuestaRpc<MascotaBanos>> => {
  const r = await rpcBanos<{ client_id: string; pet_id: string }[]>('create_client_with_pet', {
    p_client_name: datos.cliente.trim(),
    p_phone: datos.telefono.trim(),
    p_pet_name: datos.mascota.trim(),
    p_age: datos.edadMeses && datos.edadMeses > 0 ? datos.edadMeses : null,
    p_observations: '',
  });
  const fila = Array.isArray(r.datos) ? r.datos[0] : undefined;
  if (!r.ok || !fila) return { ok: false, error: r.error || 'Nuno-Baños no devolvió el cliente nuevo.' };
  return {
    ok: true,
    datos: {
      pet_id: fila.pet_id,
      pet_name: datos.mascota.trim(),
      pet_age: datos.edadMeses,
      client_id: fila.client_id,
      client_name: datos.cliente.trim(),
      client_phone: datos.telefono.trim(),
      pet_breed: '',
      pet_breed_id: null,
      pet_size: null,
      pet_coat: null,
    },
  };
};

export const agregarMascota = async (
  dueno: { client_id: string; client_name: string | null; client_phone: string | null },
  nombre: string,
  edadMeses: number
): Promise<RespuestaRpc<MascotaBanos>> => {
  const r = await rpcBanos<string>('add_pet_to_client', {
    p_client_id: dueno.client_id,
    p_pet_name: nombre.trim(),
    p_age: edadMeses,
    p_observations: '',
  });
  if (!r.ok || !r.datos) return { ok: false, error: r.error || 'No se pudo agregar la mascota.' };
  return {
    ok: true,
    datos: {
      pet_id: String(r.datos),
      pet_name: nombre.trim(),
      pet_age: edadMeses,
      client_id: dueno.client_id,
      client_name: dueno.client_name,
      client_phone: dueno.client_phone,
      pet_breed: '',
      pet_breed_id: null,
      pet_size: null,
      pet_coat: null,
    },
  };
};

export const crearCita = (c: {
  mascotaId: string;
  fecha: string;
  hora: string;
  servicio: string;
  precio: number;
  notas: string;
  minutos: number;
  forzar: boolean;
}) =>
  rpcBanos<string>('create_appointment', {
    p_pet_id: c.mascotaId,
    p_scheduled_at: instanteDe(c.fecha, c.hora),
    p_bath_type: c.servicio.trim(),
    p_price: Math.max(0, Math.round(c.precio)),
    p_observations: c.notas.trim(),
    p_duration_min: c.minutos,
    p_force: c.forzar,
  });

export const moverCita = (c: {
  id: string;
  fecha: string;
  hora: string;
  servicio: string;
  precio: number;
  minutos: number;
  forzar: boolean;
}) =>
  rpcBanos<null>('update_appointment', {
    p_id: c.id,
    p_scheduled_at: instanteDe(c.fecha, c.hora),
    p_bath_type: c.servicio.trim(),
    p_price: Math.max(0, Math.round(c.precio)),
    p_duration_min: c.minutos,
    p_force: c.forzar,
  });

export const cambiarEstado = (id: string, estado: EstadoBanos, motivo = '') =>
  rpcBanos<null>('set_appointment_status', { p_id: id, p_status: estado, p_reason: motivo.trim() });
