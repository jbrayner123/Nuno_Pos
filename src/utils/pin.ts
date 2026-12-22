// Inicio de sesión con PIN de 4 dígitos (se guarda en el campo "password" del empleado).
import { calcular } from '../nucleo.ts';

export const esPinValido = (pin: string): boolean => /^\d{4}$/.test(pin);

// Sin PIN guardado (o con una contraseña antigua que no es PIN) no se puede entrar.
export const pinCorrecto = (guardado: string | undefined, escrito: string): boolean => calcular('pinCorrecto', { guardado, escrito });

// Devuelve los empleados a los que hay que ponerles su PIN fijo (una sola vez).
export const pinesFijados = <T extends { id: string; username?: string; password?: string }>(empleados: T[]): T[] => calcular('pinesFijados', { empleados });
