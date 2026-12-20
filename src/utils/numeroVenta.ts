// Número del ticket: la fecha del día (día-mes-año) y el número de la venta de ese día.
// Ejemplo: 211226-003 = 21 de diciembre de 2026, tercera venta del día.
// Cada mañana vuelve a empezar en 001. Se toma el número más alto que ya exista ese día
// (no se cuentan las ventas), así nunca se repite aunque alguna venta falte o esté anulada.

const dos = (n: number) => String(n).padStart(2, '0');

/** Parte de la fecha del ticket (hora local del computador): "211226". */
export const prefijoDelDia = (fecha: Date) => `${dos(fecha.getDate())}${dos(fecha.getMonth() + 1)}${dos(fecha.getFullYear() % 100)}`;

export const numeroVenta = (fecha: Date, ventas: ReadonlyArray<{ numero: string }>): string => {
  const prefijo = prefijoDelDia(fecha);
  const patron = new RegExp(`^${prefijo}-(\\d+)$`);
  let mayor = 0;
  for (const v of ventas) {
    const m = patron.exec(v.numero || '');
    if (m) mayor = Math.max(mayor, parseInt(m[1], 10));
  }
  return `${prefijo}-${String(mayor + 1).padStart(3, '0')}`;
};
