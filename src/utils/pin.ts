// Inicio de sesión con PIN de 4 dígitos (se guarda en el campo "password" del empleado).

export const esPinValido = (pin: string): boolean => /^\d{4}$/.test(pin);

// Sin PIN guardado (o con una contraseña antigua que no es PIN) no se puede entrar.
export const pinCorrecto = (guardado: string | undefined, escrito: string): boolean =>
  !!guardado && esPinValido(guardado) && guardado === escrito;

// PIN fijo de las administradoras: Milena 0112, Katherin 1112.
const PINES_FIJOS: Record<string, { username: string; pin: string }> = {
  'emp-milena': { username: 'mileadmin', pin: '0112' },
  'emp-katherin': { username: 'katheadmin', pin: '1112' },
};

// Devuelve los empleados a los que hay que ponerles su PIN fijo (una sola vez).
export const pinesFijados = <T extends { id: string; username?: string; password?: string }>(empleados: T[]): T[] => {
  const cambios: T[] = [];
  for (const e of empleados) {
    const fijo =
      PINES_FIJOS[e.id] || Object.values(PINES_FIJOS).find((f) => e.username?.toLowerCase() === f.username);
    if (fijo && e.password !== fijo.pin) cambios.push({ ...e, password: fijo.pin });
  }
  return cambios;
};
