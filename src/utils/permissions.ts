import { Empleado } from '../types';

// Owner accounts keep full access. Any other administrator created later is a
// limited administrator (only sees their own cash closing of the same day).
// Based on the id so it survives the cloud sync, which does not store extra fields.
export const OWNER_IDS = ['emp-milena', 'emp-katherin'];

export const esAdmin = (e?: Empleado | null) => e?.rol === 'administrador';

export const tieneAccesoTotal = (e?: Empleado | null) =>
  !!e && e.rol === 'administrador' && OWNER_IDS.includes(e.id);
