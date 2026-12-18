import {
  Empleado,
  Categoria,
  Producto,
  Cliente,
  Mascota,
  Venta,
  TurnoCaja,
  Cita,
  MovimientoFiado,
  AuditoriaLog,
  Configuracion,
} from '../types';

import avatarMilena from '../assets/avatar-milena.png';
import avatarKatherin from '../assets/avatar-katherin.png';

export const INITIAL_EMPLEADOS: Empleado[] = [
  {
    id: 'emp-milena',
    nombre_completo: 'Milena',
    username: 'mileadmin',
    password: '0112',
    email: 'milena@nunopetshop.com',
    rol: 'administrador',
    activo: true,
    creado_en: '2026-01-01T08:00:00Z',
    avatar_url: avatarMilena,
  },
  {
    id: 'emp-katherin',
    nombre_completo: 'Katherin',
    username: 'katheadmin',
    password: '1112',
    email: 'katherin@nunopetshop.com',
    rol: 'administrador',
    activo: true,
    creado_en: '2026-01-01T08:00:00Z',
    avatar_url: avatarKatherin,
  },
];

export const INITIAL_CATEGORIAS: Categoria[] = [
  { id: 'cat-1', nombre: 'Alimento Perros', color_etiqueta: '#fbcfe8', activa: true },
  { id: 'cat-2', nombre: 'Alimento Gatos', color_etiqueta: '#86f2e4', activa: true },
  { id: 'cat-3', nombre: 'Alimento Húmedo / Latas', color_etiqueta: '#cddbf4', activa: true },
  { id: 'cat-4', nombre: 'Alimento Cachorros', color_etiqueta: '#f8db42', activa: true },
  { id: 'cat-5', nombre: 'Snacks y Premios', color_etiqueta: '#ffd8ed', activa: true },
];

export const INITIAL_PRODUCTOS: Producto[] = [];

export const INITIAL_CLIENTES: Cliente[] = [];

export const INITIAL_MASCOTAS: Mascota[] = [];

export const INITIAL_MOVIMIENTOS_FIADO: MovimientoFiado[] = [];

export const INITIAL_TURNO: TurnoCaja | null = null;

export const INITIAL_HISTORIAL_TURNOS: TurnoCaja[] = [];

export const INITIAL_VENTAS: Venta[] = [];

export const INITIAL_CITAS: Cita[] = [];

export const INITIAL_AUDITORIA: AuditoriaLog[] = [];

export const INITIAL_CONFIGURACION: Configuracion = {
  nombre_negocio: 'NUNO Pet Shop',
  stock_minimo_defecto: 5,
  plazo_devolucion_dias: 30,
  telegram_avisos: { stock_bajo: true, agotado: true, cierre: true, clientes_inactivos: true, fiados_sin_pagar: true },
  telefono_contacto: '+57 300 123 4567',
};
