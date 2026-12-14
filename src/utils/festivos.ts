// Festivos de Colombia (para esconderlos en la Agenda, como los domingos).
// Incluye los que se corren al lunes por la Ley Emiliani y los que dependen
// de la Semana Santa. Se calculan, así sirven para cualquier año.

const dos = (n: number) => String(n).padStart(2, '0');
const texto = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

/** Domingo de Pascua (algoritmo de Butcher/Meeus, calendario gregoriano). */
export const domingoDePascua = (anio: number): Date => {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(anio, mes - 1, dia);
};

const masDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Ley Emiliani: si no cae lunes, pasa al lunes siguiente. */
const alLunes = (d: Date) => masDias(d, (8 - d.getDay()) % 7);

const cache = new Map<number, Map<string, string>>();

/** Festivos de un año: fecha "YYYY-MM-DD" → nombre. */
export const festivosDelAnio = (anio: number): Map<string, string> => {
  const guardado = cache.get(anio);
  if (guardado) return guardado;
  const f = (mes: number, dia: number) => new Date(anio, mes - 1, dia);
  const pascua = domingoDePascua(anio);
  const lista: [Date, string][] = [
    [f(1, 1), 'Año Nuevo'],
    [alLunes(f(1, 6)), 'Reyes Magos'],
    [alLunes(f(3, 19)), 'San José'],
    [masDias(pascua, -3), 'Jueves Santo'],
    [masDias(pascua, -2), 'Viernes Santo'],
    [f(5, 1), 'Día del Trabajo'],
    [masDias(pascua, 43), 'Ascensión del Señor'],
    [masDias(pascua, 64), 'Corpus Christi'],
    [masDias(pascua, 71), 'Sagrado Corazón'],
    [alLunes(f(6, 29)), 'San Pedro y San Pablo'],
    [f(7, 20), 'Independencia'],
    [f(8, 7), 'Batalla de Boyacá'],
    [alLunes(f(8, 15)), 'Asunción de la Virgen'],
    [alLunes(f(10, 12)), 'Día de la Raza'],
    [alLunes(f(11, 1)), 'Todos los Santos'],
    [alLunes(f(11, 11)), 'Independencia de Cartagena'],
    [f(12, 8), 'Inmaculada Concepción'],
    [f(12, 25), 'Navidad'],
  ];
  const mapa = new Map<string, string>();
  for (const [d, nombre] of lista) mapa.set(texto(d), nombre);
  cache.set(anio, mapa);
  return mapa;
};

/** Nombre del festivo de esa fecha ("YYYY-MM-DD"), o null. */
export const festivo = (fecha: string): string | null => {
  const anio = Number(fecha.slice(0, 4));
  if (!anio) return null;
  return festivosDelAnio(anio).get(fecha) ?? null;
};

export const esDomingo = (fecha: string) => {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 0;
};

/** Días en que la tienda no atiende: domingos y festivos. */
export const diaCerrado = (fecha: string) => esDomingo(fecha) || festivo(fecha) !== null;

/** Motivo para no agendar ese día (para el calendario de citas), o null. */
export const motivoCerrado = (fecha: string): string | null => {
  const f = festivo(fecha);
  if (f) return `Festivo: ${f}`;
  return esDomingo(fecha) ? 'Domingo: la tienda no atiende' : null;
};
