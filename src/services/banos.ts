// Puente con la conexión a Nuno-Baños (rust/nucleo/src/banos.rs).
import { pide, pideSeguro } from '../puente';
import { pedir } from '../nucleo';
import type { CitaNunoBanos } from '../utils/cuadre';

/** 'caja': la que usan los cajeros (cuenta normal). 'admin': la de las administradoras (opcional). */
export type CuentaBanos = 'caja' | 'admin';

export interface EstadoConexionBanos {
  configurado: boolean; // hay cuenta para quien usa el POS ahora
  usuario: string | null; // la cuenta que se está usando
  caja?: string | null;
  admin?: string | null;
}

export interface RazaBanos {
  id: string;
  nombre: string;
  minutos: number;
}

export interface CruceBanos {
  mascota: string;
  inicio: string;
  fin: string;
}

export interface RespuestaRpc<T = unknown> {
  ok: boolean;
  datos?: T;
  error?: string;
  cruce?: CruceBanos | null;
  sinRed?: boolean;
}

type Respuesta<T = object> = { ok: boolean; error?: string } & Partial<T>;

// Lo último que se trajo se recuerda mientras la persona siga adentro: las pantallas lo muestran
// de una y se ponen al día por detrás.
let configurado: boolean | null = null;
let turno = 0;
const traidas: { desde: string; hasta: string; citas: CitaNunoBanos[] }[] = [];
/** ¿Hay cuenta de Nuno-Baños? null = todavía no se sabe. */
export const banosConfigurado = () => configurado;
/** Al cambiar de persona o de cuenta: cada una ve lo suyo. */
export const olvidarBanos = () => {
  configurado = null;
  turno++;
  traidas.length = 0;
};
/** Las citas de esos días que ya se habían traído (o null). */
export const citasYaTraidas = (desde: string, hasta: string): CitaNunoBanos[] | null => {
  const [a, b] = [Date.parse(desde), Date.parse(hasta)];
  // Nuno-Baños manda máximo 1000: si llegaron todas esas, puede faltar alguna
  const t = traidas.find((x) => (x.desde === desde && x.hasta === hasta) || (x.citas.length < 1000 && Date.parse(x.desde) <= a && Date.parse(x.hasta) >= b));
  return t ? t.citas.filter((c) => { const i = Date.parse(c.scheduled_at); return i >= a && i < b; }) : null;
};

export const estadoBanos = async () => {
  const t = turno;
  const e = await pide<EstadoConexionBanos>('banos/estado');
  if (t === turno) configurado = e.configurado;
  return e;
};
export const guardarCuentaBanos = (usuario: string, password: string, cual: CuentaBanos | 'auto' = 'auto') => {
  olvidarBanos();
  return pideSeguro<Respuesta<{ cual: CuentaBanos }>>('banos/guardarCuenta', usuario, password, cual).finally(olvidarBanos);
};
export const olvidarCuentaBanos = (cual: CuentaBanos = 'caja') => {
  olvidarBanos();
  return pideSeguro<Respuesta>('banos/olvidarCuenta', cual).finally(olvidarBanos);
};
export const citasBanos = async (desde: string, hasta: string) => {
  const t = turno;
  const r = await pideSeguro<Respuesta<{ citas: CitaNunoBanos[] }>>('banos/citas', desde, hasta);
  if (r.ok && t === turno) {
    const i = traidas.findIndex((x) => x.desde === desde && x.hasta === hasta);
    if (i >= 0) traidas.splice(i, 1);
    traidas.unshift({ desde, hasta, citas: r.citas ?? [] });
    traidas.length = Math.min(traidas.length, 8);
  }
  return r;
};
export const rpcBanos = <T = unknown>(nombre: string, params: Record<string, unknown> = {}) => pideSeguro<RespuestaRpc<T>>('banos/rpc', nombre, params);
export const serviciosBanos = () => pideSeguro<Respuesta<{ servicios: string[] }>>('banos/servicios');
export const razasBanos = () => pideSeguro<Respuesta<{ razas: RazaBanos[] }>>('banos/razas');
/** Trae los clientes y mascotas de Nuno-Baños y los junta con los de la caja. */
export const traerClientesBanos = () => pideSeguro<Respuesta>('banos/traerClientes');

/** Sube la foto (JPEG) de una mascota y la deja guardada en su ficha. */
export const subirFotoMascotaBanos = async (petId: string, bytes: Uint8Array): Promise<Respuesta<{ url: string }>> => {
  try {
    return await pedir(`banos/subirFoto/${encodeURIComponent(petId)}`, bytes);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};
/** Enlace temporal para ver la foto o el audio que mandaron por la web. */
export const enlaceWebBanos = (ruta: string) => pideSeguro<Respuesta<{ url: string }>>('banos/enlaceWeb', ruta);

export const exportarExcelCuadres = (libro: unknown) => pideSeguro<Respuesta<{ cancelado: boolean; ruta: string }>>('excel/exportarCuadres', libro);
