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

export const estadoBanos = () => pide<EstadoConexionBanos>('banos/estado');
export const guardarCuentaBanos = (usuario: string, password: string, cual: CuentaBanos | 'auto' = 'auto') =>
  pideSeguro<Respuesta<{ cual: CuentaBanos }>>('banos/guardarCuenta', usuario, password, cual);
export const olvidarCuentaBanos = (cual: CuentaBanos = 'caja') => pideSeguro<Respuesta>('banos/olvidarCuenta', cual);
export const citasBanos = (desde: string, hasta: string) => pideSeguro<Respuesta<{ citas: CitaNunoBanos[] }>>('banos/citas', desde, hasta);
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
