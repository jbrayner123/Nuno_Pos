// Contesta las preguntas del celular aunque nadie haya entrado con su PIN:
//   - "¿qué producto es este código?" (nombre y precio)
//   - "¿me das la lista de precios?" (el celular la guarda para usarla con la caja apagada)
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { apiLector, catalogoParaCelular, productoDelCodigo } from '../../services/lector';

export const RespondedorLector = () => {
  const { productos } = useApp();
  const ultimos = useRef(productos);
  ultimos.current = productos;

  useEffect(() => {
    const api = apiLector();
    if (!api) return;
    const quitar = [
      api.onBuscar?.((codigo) => productoDelCodigo(ultimos.current, codigo)),
      api.onCatalogo?.(() => catalogoParaCelular(ultimos.current)),
    ];
    return () => quitar.forEach((q) => q?.());
  }, []);

  return null;
};
