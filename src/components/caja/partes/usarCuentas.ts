// Los tickets abiertos de la Caja (Caja 1, Caja 2…). Se guardan mientras la app
// está abierta y vuelven a Caja 1 cada día.
import { useEffect, useState } from 'react';
import type { Producto } from '../../../types';
import { hoyLocal } from '../../../utils/cuadre';
import { cuentaNueva, esComun, type Cuenta, type LineaTicket } from './tipos';

const K_CUENTAS = 'nuno_pos_cuentas';
const K_ACTIVA = 'nuno_pos_active_cuenta';
const K_FECHA = 'nuno_pos_cuentas_fecha';

const leer = (): { cuentas: Cuenta[]; activa: string } => {
  try {
    if (sessionStorage.getItem(K_FECHA) === hoyLocal()) {
      const c = JSON.parse(sessionStorage.getItem(K_CUENTAS) || '[]');
      if (Array.isArray(c) && c.length > 0) return { cuentas: c, activa: sessionStorage.getItem(K_ACTIVA) || c[0].id };
    }
  } catch {
    // datos dañados: se empieza de cero
  }
  return { cuentas: [cuentaNueva()], activa: 'cta-1' };
};

export const usarCuentas = () => {
  const [{ cuentas, activa }, setTodo] = useState(leer);

  useEffect(() => {
    try {
      sessionStorage.setItem(K_CUENTAS, JSON.stringify(cuentas));
      sessionStorage.setItem(K_ACTIVA, activa);
      sessionStorage.setItem(K_FECHA, hoyLocal());
    } catch {
      // sin espacio: no pasa nada
    }
  }, [cuentas, activa]);

  const cuenta = cuentas.find((c) => c.id === activa) ?? cuentas[0];
  const indice = cuentas.findIndex((c) => c.id === cuenta.id);

  const setCuentas = (fn: (prev: Cuenta[]) => Cuenta[]) => setTodo((t) => ({ ...t, cuentas: fn(t.cuentas) }));
  const setActiva = (id: string) => setTodo((t) => ({ ...t, activa: id }));
  /** Cambia algo del ticket que se está viendo. */
  const cambiar = (fn: (c: Cuenta) => Cuenta) => setCuentas((prev) => prev.map((c) => (c.id === cuenta.id ? fn(c) : c)));
  const cambiarLineas = (fn: (l: LineaTicket[]) => LineaTicket[]) => cambiar((c) => ({ ...c, cart: fn(c.cart) }));

  return {
    cuentas,
    cuenta,
    indice,
    setActiva,
    cambiar,
    anterior: () => indice > 0 && setActiva(cuentas[indice - 1].id),
    siguiente: () => indice < cuentas.length - 1 && setActiva(cuentas[indice + 1].id),

    /** Agrega una unidad (sin pasar de lo que hay). Devuelve false si no se pudo. */
    agregar: (p: Producto, cantidad = 1): boolean => {
      const ya = cuenta.cart.find((l) => l.producto.id === p.id);
      if (!esComun(p) && (ya?.cantidad ?? 0) + cantidad > p.stock_actual) return false;
      cambiarLineas((cart) =>
        ya ? cart.map((l) => (l.producto.id === p.id ? { ...l, producto: p, cantidad: l.cantidad + cantidad } : l)) : [...cart, { producto: p, cantidad }]
      );
      return true;
    },
    sumar: (id: string, delta: number) =>
      cambiarLineas((cart) =>
        cart.flatMap((l) => {
          if (l.producto.id !== id) return [l];
          const n = l.cantidad + delta;
          if (n <= 0) return [];
          if (!esComun(l.producto) && n > l.producto.stock_actual) return [l];
          return [{ ...l, cantidad: n }];
        })
      ),
    quitar: (id: string) => cambiarLineas((cart) => cart.filter((l) => l.producto.id !== id)),
    descuentoEnLinea: (id: string, monto: number) =>
      cambiarLineas((cart) => cart.map((l) => (l.producto.id === id ? { ...l, descuento: Math.max(0, Math.round(monto || 0)) } : l))),
    descuentoAlTicket: (monto: number) => cambiar((c) => ({ ...c, descuentoTotal: Math.max(0, Math.round(monto || 0)) })),
    domicilio: (monto: number) => cambiar((c) => ({ ...c, domicilioFee: Math.max(0, Math.round(monto || 0)) })),
    cliente: (id: string) => cambiar((c) => ({ ...c, selectedClienteId: id })),

    nueva: () => {
      const usados = new Set(cuentas.map((c) => c.numero));
      let n = 1;
      while (usados.has(n)) n++;
      const c = cuentaNueva(n, `cta-${Date.now()}`);
      setTodo((t) => ({ cuentas: [...t.cuentas, c], activa: c.id }));
      return n;
    },
    vaciar: () => cambiar((c) => ({ ...cuentaNueva(c.numero, c.id) })),
    /** Borra todos los tickets y vuelve a Caja 1. */
    reiniciar: () => setTodo({ cuentas: [cuentaNueva()], activa: 'cta-1' }),
    /** Cierra un ticket; si era el único, solo lo vacía. Prefiere pasar a uno en espera. */
    cerrar: (id: string) =>
      setTodo((t) => {
        if (t.cuentas.length <= 1) return { cuentas: [cuentaNueva()], activa: 'cta-1' };
        const quedan = t.cuentas.filter((c) => c.id !== id);
        const activa = t.activa !== id ? t.activa : (quedan.find((c) => c.cart.length > 0) ?? quedan[0]).id;
        return { cuentas: quedan, activa };
      }),
  };
};

export type Cuentas = ReturnType<typeof usarCuentas>;
