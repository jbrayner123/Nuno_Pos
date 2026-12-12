// Movimiento compartido con Nuno-Baños (lib/widgets/bubble_tap.dart).
// Sin React: así las pruebas corren directo en node.

/** Resorte sub-amortiguado: "rebota" como una burbuja (igual que bubbleSpring). */
export const resorteBurbuja = { type: 'spring', stiffness: 520, damping: 15, mass: 1 } as const;

/** Cuánto se encoge al presionar: botones 0,9; tarjetas grandes 0,97. */
export const escalaPresion = { boton: 0.9, tarjeta: 0.97 } as const;

export type TipoBurbuja = keyof typeof escalaPresion;

/** Props de motion para el toque burbuja. Con "reducir movimiento" no anima. */
export function propsBurbuja(tipo: TipoBurbuja, reducir: boolean) {
  if (reducir) return {};
  return {
    whileTap: { scale: escalaPresion[tipo] },
    // El mismo resorte baja y devuelve (en Nuno-Baños la bajada es una curva de 110 ms).
    transition: resorteBurbuja,
  };
}
