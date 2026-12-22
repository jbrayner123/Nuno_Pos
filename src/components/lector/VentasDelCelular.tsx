// Aviso cuando entran ventas que se hicieron en el celular con la caja apagada.
import { useEffect } from 'react';
import { alEvento } from '../../puente';
import { avisar } from '../../utils/dialogos';
import { formatCOP } from '../../utils/formatters';

export const VentasDelCelular = () => {
  useEffect(
    () =>
      alEvento<{ cuantas: number; total: number }>('lector:ventas', ({ cuantas, total }) => {
        void avisar(
          `${cuantas === 1 ? 'Llegó 1 venta' : `Llegaron ${cuantas} ventas`} que se hicieron en el celular con la caja apagada, por ${formatCOP(total)}. Ya están en Ventas y se descontaron las unidades.`,
          { titulo: 'Ventas del celular' }
        );
      }),
    []
  );
  return null;
};
