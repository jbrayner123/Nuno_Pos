// Número del ticket: la fecha del día (día-mes-año) y el número de la venta de ese día.
// Ejemplo: 211226-003 = 21 de diciembre de 2026, tercera venta del día.
// Cada mañana vuelve a empezar en 001. Se toma el número más alto que ya exista ese día
// (no se cuentan las ventas), así nunca se repite aunque alguna venta falte o esté anulada.
import { calcular } from '../nucleo.ts';

const dos = (n: number) => String(n).padStart(2, '0');

/** Parte de la fecha del ticket (hora local del computador): "211226". */
export const prefijoDelDia = (fecha: Date) => `${dos(fecha.getDate())}${dos(fecha.getMonth() + 1)}${dos(fecha.getFullYear() % 100)}`;

export const numeroVenta = (fecha: Date, ventas: ReadonlyArray<{ numero: string }>): string => calcular('numeroVenta', { fecha, ventas });
