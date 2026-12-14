// Después de 5 PIN equivocados seguidos se bloquea un rato: 1 minuto, y si siguen
// fallando, el doble cada vez (2, 4, 8… hasta 15 minutos). Un PIN correcto lo reinicia.
export interface EstadoBloqueo {
  fallos: number; // equivocados seguidos desde el último bloqueo
  bloqueos: number; // cuántas veces se ha bloqueado sin un PIN correcto en medio
  hasta: number; // hora (ms) hasta la que está bloqueado; 0 = libre
}

export const INTENTOS = 5;
const MAX_MIN = 15;
const libre = (): EstadoBloqueo => ({ fallos: 0, bloqueos: 0, hasta: 0 });

export const minutosDeBloqueo = (bloqueos: number) => Math.min(MAX_MIN, 2 ** Math.max(0, bloqueos - 1));

export const registrarFallo = (e: EstadoBloqueo, ahora: number): EstadoBloqueo => {
  const fallos = e.fallos + 1;
  if (fallos < INTENTOS) return { ...e, fallos };
  const bloqueos = e.bloqueos + 1;
  return { fallos: 0, bloqueos, hasta: ahora + minutosDeBloqueo(bloqueos) * 60_000 };
};

export const segundosQueFaltan = (e: EstadoBloqueo, ahora: number) => Math.max(0, Math.ceil((e.hasta - ahora) / 1000));

export const quedan = (e: EstadoBloqueo) => INTENTOS - e.fallos;

export const textoEspera = (seg: number) => (seg >= 60 ? `${Math.ceil(seg / 60)} min` : `${seg} s`);

// Se guarda en el equipo para que cerrar y abrir la app no lo salte
const llave = (cual: string) => `nuno_bloqueo_${cual}`;
export const leerBloqueo = (cual: string): EstadoBloqueo => {
  try {
    const x = JSON.parse(localStorage.getItem(llave(cual)) || 'null');
    return x && typeof x.fallos === 'number' ? x : libre();
  } catch {
    return libre();
  }
};
export const guardarBloqueo = (cual: string, e: EstadoBloqueo) => {
  try {
    localStorage.setItem(llave(cual), JSON.stringify(e));
  } catch {
    // sin espacio: el bloqueo dura mientras la app esté abierta
  }
};
export const reiniciarBloqueo = (cual: string) => guardarBloqueo(cual, libre());
