// Arma el recibo con los datos del negocio y lo manda a la impresora elegida en Administración.
import type { Cliente, Configuracion, Empleado, Mascota, Venta } from '../../../types';
import { htmlRecibo } from '../../../utils/recibo';
import { imprimirHtmlRecibo } from '../../../services/impresora';

/** Con dos mascotas o más no se sabe para cuál es. */
const unaSola = (m: Mascota[]) => (m.length === 1 ? m[0].nombre : undefined);

export const datosRecibo = (cfg: Configuracion, v: Venta, empleados: Empleado[], clientes: Cliente[], mascotas: Mascota[], recibido?: number) => ({
  negocio: cfg.nombre_negocio || 'NUNO Pet Shop',
  nit: cfg.nit,
  direccion: cfg.direccion,
  telefono: cfg.telefono_contacto,
  instagram: cfg.instagram,
  mensaje: cfg.mensaje_recibo,
  cajero: empleados.find((e) => e.id === v.empleado_id)?.nombre_completo,
  cliente: clientes.find((c) => c.id === v.cliente_id)?.nombre_completo,
  mascota: unaSola(v.cliente_id ? mascotas.filter((m) => m.cliente_id === v.cliente_id) : []),
  recibido,
  anchoMm: cfg.papel_mm === 58 ? (58 as const) : (80 as const),
});

export const imprimirRecibo = (cfg: Configuracion, v: Venta, empleados: Empleado[], clientes: Cliente[], mascotas: Mascota[], recibido?: number) =>
  imprimirHtmlRecibo(htmlRecibo(v, datosRecibo(cfg, v, empleados, clientes, mascotas, recibido)), cfg);
