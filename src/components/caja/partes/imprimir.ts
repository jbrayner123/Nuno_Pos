// Arma el recibo con los datos del negocio y lo manda a la impresora elegida en Administración.
import type { Cliente, Configuracion, Empleado, Venta } from '../../../types';
import { htmlRecibo } from '../../../utils/recibo';
import { imprimirHtml } from '../../../services/impresora';

export const datosRecibo = (cfg: Configuracion, v: Venta, empleados: Empleado[], clientes: Cliente[], recibido?: number) => ({
  negocio: cfg.nombre_negocio || 'NUNO Pet Shop',
  nit: cfg.nit,
  direccion: cfg.direccion,
  telefono: cfg.telefono_contacto,
  mensaje: cfg.mensaje_recibo,
  cajero: empleados.find((e) => e.id === v.empleado_id)?.nombre_completo,
  cliente: clientes.find((c) => c.id === v.cliente_id)?.nombre_completo,
  recibido,
  anchoMm: cfg.papel_mm === 58 ? (58 as const) : (80 as const),
});

export const imprimirRecibo = (cfg: Configuracion, v: Venta, empleados: Empleado[], clientes: Cliente[], recibido?: number) =>
  imprimirHtml(htmlRecibo(v, datosRecibo(cfg, v, empleados, clientes, recibido)), { impresora: cfg.impresora || '', anchoMm: cfg.papel_mm === 58 ? 58 : 80 });
