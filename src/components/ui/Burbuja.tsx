import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { propsBurbuja, type TipoBurbuja } from './burbuja';

type PropsBoton = ComponentPropsWithoutRef<typeof motion.button> & { tipo?: TipoBurbuja };
type PropsDiv = ComponentPropsWithoutRef<typeof motion.div> & { tipo?: TipoBurbuja };

/** Botón con toque burbuja. Nunca envolver un input con esto. */
export const BotonBurbuja = forwardRef<HTMLButtonElement, PropsBoton>(function BotonBurbuja(
  { tipo = 'boton', ...props },
  ref,
) {
  const reducir = useReducedMotion() ?? false;
  return <motion.button ref={ref} {...propsBurbuja(tipo, reducir)} {...props} />;
});

/** Tarjeta o bloque clicable con toque burbuja (escala 0,97 por defecto). */
export const DivBurbuja = forwardRef<HTMLDivElement, PropsDiv>(function DivBurbuja(
  { tipo = 'tarjeta', ...props },
  ref,
) {
  const reducir = useReducedMotion() ?? false;
  return <motion.div ref={ref} {...propsBurbuja(tipo, reducir)} {...props} />;
});
