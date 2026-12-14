// Acciones de la Agenda sobre Nuno-Baños. Usan las mismas funciones que la app
// de Nuno-Baños, así lo que se hace aquí se ve allá (y al revés).
import { citasBanos, rpcBanos, type RespuestaRpc } from '../../services/banos';
import { instanteDe, type CitaBanosCompleta, type EstadoBanos, type MascotaBanos } from '../../utils/agendaBanos';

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
  notas?: string;
}): Promise<RespuestaRpc<MascotaBanos>> => {
  const r = await rpcBanos<{ client_id: string; pet_id: string }[]>('create_client_with_pet', {
    p_client_name: datos.cliente.trim(),
    p_phone: datos.telefono.trim(),
    p_pet_name: datos.mascota.trim(),
    p_age: datos.edadMeses && datos.edadMeses > 0 ? datos.edadMeses : null,
    p_observations: (datos.notas ?? '').trim(),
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
  edadMeses: number,
  notas = ''
): Promise<RespuestaRpc<MascotaBanos>> => {
  const r = await rpcBanos<string>('add_pet_to_client', {
    p_client_id: dueno.client_id,
    p_pet_name: nombre.trim(),
    p_age: edadMeses,
    p_observations: notas.trim(),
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

/** Citas de Nuno-Baños entre dos días (YYYY-MM-DD, ambos incluidos). */
export const citasEntre = async (desde: string, hasta: string) => {
  const [y, m, d] = hasta.split('-').map(Number);
  const fin = new Date(y, m - 1, d + 1);
  const finTexto = `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, '0')}-${String(fin.getDate()).padStart(2, '0')}`;
  const r = await citasBanos(instanteDe(desde, '00:00'), instanteDe(finTexto, '00:00'));
  return { ok: r.ok, error: r.error, citas: (r.ok ? (r.citas as CitaBanosCompleta[] | undefined) ?? [] : []) as CitaBanosCompleta[] };
};

export const ponerRaza = (
  petId: string,
  r: { raza: string; razaId: string | null; tamano: string | null; pelo: string | null }
) =>
  rpcBanos<null>('set_pet_breed', {
    p_pet_id: petId,
    p_breed: r.raza.trim(),
    p_breed_id: r.razaId,
    p_size: r.tamano,
    p_coat: r.pelo,
  });

export const ponerAdicionales = (citaId: string, extras: { name: string; amount: number }[]) =>
  rpcBanos<null>('set_appointment_extras', { p_id: citaId, p_extras: extras });

export const ponerNotaBano = (citaId: string, nota: string) => rpcBanos<null>('set_bath_note', { p_id: citaId, p_note: nota.trim() });

export interface RegistroBano {
  id: string;
  pet_id: string;
  scheduled_at: string;
  status: string;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  observations: string | null;
}

export const historialBanos = async () => {
  const r = await rpcBanos<RegistroBano[]>('bath_log', {});
  return { ...r, datos: Array.isArray(r.datos) ? r.datos : [] };
};

export interface MascotaEquipo {
  pet_id: string;
  client_id: string;
  pet_name: string;
  pet_age: number | null;
  pet_photo_url: string | null;
  pet_observations: string | null;
  client_name: string | null;
  client_phone: string | null;
  archived: boolean;
  pet_breed?: string | null;
  pet_breed_id?: string | null;
  pet_size?: string | null;
  pet_coat?: string | null;
}

export const mascotasDelEquipo = async () => {
  const r = await rpcBanos<MascotaEquipo[]>('team_pets', {});
  return { ...r, datos: Array.isArray(r.datos) ? r.datos.filter((m) => !m.archived) : [] };
};

export const buscarPorTelefono = async (telefono: string) => {
  const r = await rpcBanos<{ client_id: string; client_name: string; pet_id: string; pet_name: string }[]>('find_client_by_phone', {
    p_phone: telefono,
  });
  return Array.isArray(r.datos) ? r.datos : [];
};

/** Confirma una cita pedida por la web (con el precio que se cobra). */
export const confirmarCitaWeb = async (
  solicitudId: string,
  precio: number | null,
  minutosPorCita: Record<string, number> = {}
): Promise<{ ok: boolean; error?: string }> => {
  const r = await rpcBanos<{ ok?: boolean; error?: string; by?: string }>('confirm_web_request', {
    p_request_id: solicitudId,
    p_price: precio == null ? null : Math.max(0, Math.round(precio)),
    p_duration_by_appt: minutosPorCita,
    p_merge_into_client_id: null,
    p_force: false,
  });
  if (!r.ok) return { ok: false, error: r.cruce ? `Se cruza con el baño de ${r.cruce.mascota}.` : r.error || 'No se pudo confirmar.' };
  const d = r.datos;
  if (d && d.ok === false) {
    const motivo =
      d.error === 'already'
        ? `Ya la confirmó ${d.by || 'otra persona'}.`
        : d.error === 'cancelled'
          ? 'El cliente la canceló desde la web.'
          : 'Esa cita de la web ya no existe.';
    return { ok: false, error: motivo };
  }
  return { ok: true };
};
