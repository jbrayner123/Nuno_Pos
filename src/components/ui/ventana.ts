// Entrada y salida de ventanas (modales) y menús: fundido + escala 0,96 → 1.
export const animVentana = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
  transition: { duration: 0.18, ease: [0.215, 0.61, 0.355, 1] },
} as const;

/** El oscurecido detrás de la ventana: solo fundido. */
export const animFondo = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.18 },
} as const;
