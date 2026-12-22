// El puente con el corazón de NUNO, que está escrito en Rust (rust/nucleo).
// Las pantallas preguntan aquí; las cuentas y las reglas se hacen allá.

interface Proceso {
  env: Record<string, string | undefined>;
  getBuiltinModule?: (m: string) => { spawnSync: (p: string, a: string[], o: object) => { stdout: string; stderr: string; status: number | null; error?: Error } };
}

/** Listas que la pantalla tiene tal como están en Rust: no hace falta mandarlas de vuelta. */
const deLaTienda = new WeakSet<object>();
let revision = 0;
export const sonDeLaTienda = (listas: object[]) => {
  revision++;
  listas.forEach((l) => deLaTienda.add(l));
};
export const esDeLaTienda = (l: unknown) => typeof l === 'object' && l !== null && deLaTienda.has(l);

/** Lo que está vacío se manda como null: así "quitar la foto" llega como quitar. */
export const conVacios = <T extends object>(x: T) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v === undefined ? null : v]));

/** Pregunta y espera la respuesta (menos de un milisegundo: es el mismo programa). */
export const pedirYa = <T>(ruta: string, args: unknown = {}): T => {
  const cuerpo = JSON.stringify(args);
  let texto: string;
  if (typeof XMLHttpRequest === 'undefined') {
    // En las pruebas (Node) se usa el mismo Rust desde la terminal
    const p = (globalThis as unknown as { process: Proceso }).process;
    const r = p.getBuiltinModule!('node:child_process').spawnSync(p.env.NUNO_NUCLEO || 'rust/target/debug/nuno-pruebas', ['pedir', ruta], { input: cuerpo, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.error || r.status !== 0) throw r.error || new Error(r.stderr);
    texto = r.stdout;
  } else {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/${ruta}`, false);
    x.send(cuerpo);
    texto = x.responseText;
  }
  const r = JSON.parse(texto) as { ok: T } | { error: string };
  if ('error' in r) throw new Error(r.error);
  return r.ok;
};

/** Lo mismo, sin congelar la pantalla: para lo que puede tardar. */
export const pedir = async <T>(ruta: string, args: unknown = {}): Promise<T> => {
  const res = await fetch(`/api/${ruta}`, { method: 'POST', body: args instanceof Uint8Array ? (args as Uint8Array<ArrayBuffer>) : JSON.stringify(args) });
  const r = (await res.json()) as { ok: T } | { error: string };
  if ('error' in r) throw new Error(r.error);
  return r.ok;
};

/** Un cálculo. Las listas que Rust ya tiene no se mandan. */
export const calcular = <T>(nombre: string, args: object = {}): T =>
  pedirYa<T>(`calcular/${nombre}`, Object.fromEntries(Object.entries(args).filter(([, v]) => !esDeLaTienda(v))));

const guardados = new Map<string, { revision: number; valor: unknown }>();
/** Un cálculo con los datos de la tienda: no se repite mientras nada cambie. */
export const calcularUnaVez = <T>(nombre: string): T => {
  const ya = guardados.get(nombre);
  if (ya?.revision === revision) return ya.valor as T;
  const valor = calcular<T>(nombre);
  guardados.set(nombre, { revision, valor });
  return valor;
};
