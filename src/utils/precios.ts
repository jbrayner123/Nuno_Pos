// Historial de precios: cada vez que cambia lo que cuesta un producto (compra)
// o lo que paga el cliente (venta) se guarda una fila con la fecha y quién fue.
import type { CambioPrecio, Producto } from '../types';

const costoDe = (p: Partial<Producto>) => p.precio_compra ?? p.costo;

/**
 * Compara el producto antes y después y devuelve la fila del historial,
 * o null si ni el costo ni el precio de venta cambiaron.
 * Al crear un producto (antes = null) se guardan los dos precios iniciales.
 */
export const cambioDePrecio = (
  antes: Producto | null,
  despues: Producto,
  datos: Pick<CambioPrecio, 'id' | 'fecha' | 'origen' | 'empleado_id' | 'empleado_nombre'> & { nota?: string }
): CambioPrecio | null => {
  const compra = costoDe(despues);
  const fila: CambioPrecio = { ...datos, producto_id: despues.id };
  if (!fila.nota) delete fila.nota;
  if (!antes) {
    if (!(despues.precio_venta > 0) && !(compra && compra > 0)) return null;
    if (compra && compra > 0) fila.compra = compra;
    if (despues.precio_venta > 0) fila.venta = despues.precio_venta;
    return fila;
  }
  const compraAntes = costoDe(antes);
  const cambioCompra = compra !== undefined && compra !== compraAntes && !(compra === 0 && !compraAntes);
  const cambioVenta = despues.precio_venta !== antes.precio_venta;
  if (!cambioCompra && !cambioVenta) return null;
  if (cambioCompra) {
    fila.compra = compra;
    if (compraAntes !== undefined) fila.compra_antes = compraAntes;
  }
  if (cambioVenta) {
    fila.venta = despues.precio_venta;
    fila.venta_antes = antes.precio_venta;
  }
  return fila;
};

/** Cambios de un producto, del más nuevo al más viejo. */
export const historialDe = (lista: CambioPrecio[], productoId: string) =>
  lista.filter((c) => c.producto_id === productoId).sort((a, b) => b.fecha.localeCompare(a.fecha));

/** Se guardan solo los últimos cambios de cada producto (para que no crezca). */
export const CAMBIOS_POR_PRODUCTO = 2;

/** Ids que sobran de un producto: todo lo que quede después de los últimos N cambios. */
export const sobrantesDe = (lista: CambioPrecio[], productoId: string, guardar = CAMBIOS_POR_PRODUCTO) =>
  historialDe(lista, productoId)
    .slice(guardar)
    .map((c) => c.id);

/** La última vez que cambió el costo y la última vez que cambió el precio de venta. */
export const ultimosCambios = (historial: CambioPrecio[]) => ({
  compra: historial.find((c) => c.compra !== undefined),
  venta: historial.find((c) => c.venta !== undefined),
});

/** "hoy", "ayer", "hace 5 días", "hace 3 meses"… */
export const haceCuanto = (fecha: string, ahora = new Date()) => {
  const d = new Date(fecha);
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(ahora) - dia(d)) / 864e5);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 31) return `hace ${dias} días`;
  const meses = Math.floor(dias / 30.4);
  if (meses < 12) return meses <= 1 ? 'hace 1 mes' : `hace ${meses} meses`;
  const anios = Math.floor(dias / 365);
  return anios === 1 ? 'hace 1 año' : `hace ${anios} años`;
};
