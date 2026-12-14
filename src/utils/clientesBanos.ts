// Una sola lista de clientes: los clientes y mascotas de Nuno-Baños se copian a la
// POS (para fiados, ventas y para trabajar sin internet). Cada cliente de la POS
// guarda el id que tiene en Nuno-Baños (banos_id).
import type { Cliente, Mascota } from '../types';

/** Lo que manda Nuno-Baños por cada mascota (team_pets). */
export interface MascotaDeBanos {
  pet_id: string;
  client_id: string;
  pet_name: string;
  pet_photo_url?: string | null;
  pet_observations?: string | null;
  client_name: string | null;
  client_phone: string | null;
  pet_breed?: string | null;
  archived?: boolean;
}

/** Últimos 10 dígitos: así "+57 300 123 4567" y "3001234567" son el mismo número. */
export const llaveTel = (t: string | null | undefined) => (t || '').replace(/\D/g, '').slice(-10);

const nombreLimpio = (n: string | null | undefined) => (n || '').trim().replace(/\s+/g, ' ');

export interface Fusion {
  clientes: Cliente[]; // nuevos o cambiados
  mascotas: Mascota[]; // nuevas o cambiadas
}

/**
 * Calcula qué clientes y mascotas de la POS hay que crear o actualizar para que
 * queden iguales a Nuno-Baños. No borra nada de la POS (los fiados siguen ahí).
 * - Un cliente que ya tiene banos_id se actualiza.
 * - Un cliente viejo de la POS con el mismo teléfono se enlaza (no se duplica).
 * - Si Nuno-Baños no muestra el teléfono (cajeros), se deja el que ya había.
 */
export const fusionarConBanos = (
  locales: Cliente[],
  mascotasLocales: Mascota[],
  deBanos: MascotaDeBanos[],
  nuevoId: (prefijo: string) => string,
  ahora: string
): Fusion => {
  const porBanos = new Map(locales.filter((c) => c.banos_id).map((c) => [c.banos_id!, c]));
  const porTel = new Map(
    locales.filter((c) => !c.banos_id && llaveTel(c.telefono).length === 10).map((c) => [llaveTel(c.telefono), c])
  );
  const mascotaPorBanos = new Map(mascotasLocales.filter((m) => m.banos_id).map((m) => [m.banos_id!, m]));

  const clientes = new Map<string, Cliente>(); // por banos_id
  const mascotas: Mascota[] = [];

  for (const m of deBanos) {
    if (m.archived || !m.client_id || !m.pet_id) continue;

    // 1) El cliente
    let cliente = clientes.get(m.client_id) ?? porBanos.get(m.client_id);
    if (!cliente) {
      const tel = llaveTel(m.client_phone);
      const viejo = tel.length === 10 ? porTel.get(tel) : undefined;
      if (viejo) porTel.delete(tel);
      cliente = viejo ?? {
        id: nuevoId('cli'),
        nombre_completo: nombreLimpio(m.client_name) || 'Cliente de Nuno-Baños',
        telefono: m.client_phone?.trim() || '',
        activo: true,
        creado_en: ahora,
      };
    }
    const nombre = nombreLimpio(m.client_name) || cliente.nombre_completo;
    const telefono = m.client_phone?.trim() || cliente.telefono;
    const actualizado: Cliente = { ...cliente, nombre_completo: nombre, telefono, banos_id: m.client_id, activo: true };
    const antes = porBanos.get(m.client_id) ?? locales.find((c) => c.id === cliente!.id);
    if (
      !antes ||
      antes.nombre_completo !== actualizado.nombre_completo ||
      antes.telefono !== actualizado.telefono ||
      antes.banos_id !== actualizado.banos_id ||
      !antes.activo
    ) {
      clientes.set(m.client_id, actualizado);
    } else if (!clientes.has(m.client_id)) {
      porBanos.set(m.client_id, actualizado);
    }
    const clienteId = actualizado.id;

    // 2) La mascota (se enlaza por id de Nuno-Baños, o por nombre dentro del mismo cliente)
    const nombreM = nombreLimpio(m.pet_name);
    const previa =
      mascotaPorBanos.get(m.pet_id) ??
      mascotasLocales.find(
        (x) => !x.banos_id && x.cliente_id === clienteId && x.nombre.trim().toLowerCase() === nombreM.toLowerCase()
      );
    const mascota: Mascota = {
      ...(previa ?? { id: nuevoId('mas'), especie: 'perro' as const }),
      cliente_id: clienteId,
      nombre: nombreM || previa?.nombre || 'Mascota',
      raza: (m.pet_breed || '').trim() || previa?.raza || '',
      banos_id: m.pet_id,
      foto_url: m.pet_photo_url || undefined,
      notas: previa?.notas || m.pet_observations || undefined,
    } as Mascota;
    if (
      !previa ||
      previa.cliente_id !== mascota.cliente_id ||
      previa.nombre !== mascota.nombre ||
      previa.raza !== mascota.raza ||
      previa.banos_id !== mascota.banos_id ||
      (previa.foto_url || undefined) !== mascota.foto_url
    ) {
      mascotas.push(mascota);
    }
  }
  return { clientes: [...clientes.values()], mascotas };
};
