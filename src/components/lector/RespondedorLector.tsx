// Contesta las preguntas del celular aunque nadie haya entrado con su PIN:
//   - "¿qué producto es este código?" (nombre y precio)
//   - "¿me das la lista de precios?" (el celular la guarda para usarla con la caja apagada)
//   - "estas son las ventas que hice sin luz" (entran a Ventas y descuentan unidades)
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { apiLector, catalogoParaCelular, productoDelCodigo } from '../../services/lector';
import { avisar } from '../../utils/dialogos';
import { formatCOP } from '../../utils/formatters';

export const RespondedorLector = () => {
  const { productos, registrarVentasCelular } = useApp();
  const ultimos = useRef({ productos, registrarVentasCelular });
  ultimos.current = { productos, registrarVentasCelular };

  useEffect(() => {
    const api = apiLector();
    if (!api) return;
    const quitar = [
      api.onBuscar?.((codigo) => productoDelCodigo(ultimos.current.productos, codigo)),
      api.onCatalogo?.(() => catalogoParaCelular(ultimos.current.productos)),
      api.onVentas?.((lista) => {
        const resultados = ultimos.current.registrarVentasCelular(lista);
        const entraron = lista.filter((v) => resultados.some((r) => r.id === v.id && r.nueva));
        if (entraron.length) {
          const total = entraron.reduce((s, v) => s + v.cantidad * v.precio, 0);
          void avisar(
            `${entraron.length === 1 ? 'Llegó 1 venta' : `Llegaron ${entraron.length} ventas`} que se hicieron en el celular con la caja apagada, por ${formatCOP(total)}. Ya están en Ventas y se descontaron las unidades.`,
            { titulo: 'Ventas del celular' },
          );
        }
        return resultados;
      }),
    ];
    return () => quitar.forEach((q) => q?.());
  }, []);

  return null;
};
