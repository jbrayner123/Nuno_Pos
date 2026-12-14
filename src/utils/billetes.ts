// Billetes y monedas de Colombia para contar la base de la caja.
export const DENOMINACIONES = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50] as const;

export const BASE_CAJA_POR_DEFECTO = 160000;

export type Conteo = Record<string, number>;

const cantidad = (v: unknown): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// Total en pesos de un conteo { "50000": 2, "1000": 5 } => 105.000
export const totalConteo = (conteo: Conteo | undefined | null): number =>
  DENOMINACIONES.reduce((acc, d) => acc + d * cantidad(conteo?.[String(d)]), 0);

// Deja solo denominaciones válidas con cantidad mayor a 0
export const limpiarConteo = (conteo: Conteo): Conteo => {
  const limpio: Conteo = {};
  for (const d of DENOMINACIONES) {
    const c = cantidad(conteo[String(d)]);
    if (c > 0) limpio[String(d)] = c;
  }
  return limpio;
};

export const esMoneda = (d: number) => d < 2000;
