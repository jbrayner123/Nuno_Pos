// Una sola lista de clientes: los clientes y mascotas de Nuno-Baños se copian a la
// POS (para fiados, ventas y para trabajar sin internet). Cada cliente de la POS
// guarda el id que tiene en Nuno-Baños (banos_id).
import type { Cliente, Mascota } from '../types';
import { calcular } from '../nucleo.ts';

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
export const fusionarConBanos = (clientes: Cliente[], mascotas: Mascota[], lista: MascotaDeBanos[], ahora: string): Fusion =>
  calcular('fusionar', { clientes, mascotas, lista, ahora, contar: true });
