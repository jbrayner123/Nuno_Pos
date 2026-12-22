// Contesta las preguntas del celular aunque nadie haya entrado con su PIN:
//   - "¿qué producto es este código?" (nombre y precio)
//   - "¿me das la lista de precios?" (el celular la guarda para usarla con la caja apagada)
//   - "estas son las ventas que hice sin luz" (entran a Ventas y descuentan unidades)
//   - "creé este producto nuevo" (entra al inventario marcado "Del celular · por revisar")
//   - "llegó esta mercancía" (apartado Rellenar inventario: suma unidades; nunca dos veces el mismo pedido)
//   - "soy fulana y este es mi PIN" (la app entra así una vez; la página web, cada vez que se conecta)
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  apiLector,
  catalogoParaCelular,
  mismoNombre,
  productoConCodigo,
  productoDelCodigo,
  type ProductoDelCelular,
  type ResultadoProductoCelular,
} from '../../services/lector';
import { avisar } from '../../utils/dialogos';
import { formatCOP } from '../../utils/formatters';
import { EVENTO_ENTRADA_CELULAR } from './EntradaCelular';
import { empleadoQueEntra } from '../../utils/pin';

/** Aviso en la caja cuando llega un producto del celular (lo pinta AvisoProductoCelular). */
export const EVENTO_PRODUCTO_CELULAR = 'nuno:producto-celular';

export const RespondedorLector = () => {
  const app = useApp();
  const ultimos = useRef(app);
  ultimos.current = app;
  // Códigos que ya se crearon en esta sesión (por si el celular manda dos veces antes de ver la lista nueva)
  const creados = useRef(new Map<string, string>());

  useEffect(() => {
    const api = apiLector();
    if (!api) return;

    const registrarProductos = (lista: ProductoDelCelular[]): ResultadoProductoCelular[] => {
      const a = ultimos.current;
      const categorias = [...a.categorias];
      const out: ResultadoProductoCelular[] = [];
      for (const p of lista) {
        const ya = productoConCodigo(a.productos, p.code);
        const nombreYa = ya?.nombre ?? creados.current.get(p.code.toLowerCase());
        if (nombreYa) {
          out.push({ id: p.id, estado: 'existe', nombre: nombreYa, motivo: ya && !ya.activo ? 'Ese código es de un producto desactivado' : undefined });
          continue;
        }
        try {
          let cat = categorias.find((c) => mismoNombre(c.nombre, p.categoria));
          if (!cat) {
            cat = a.addCategoria(p.categoria);
            categorias.push(cat);
          }
          const unidad = p.unidad || 'unidad';
          if (!a.unidadesMedida.includes(unidad)) a.addUnidadMedida(unidad);
          const nuevo = a.addProducto({
            nombre: p.nombre,
            categoria_id: cat.id,
            unidad_medida: unidad,
            precio_venta: p.precio,
            precio_compra: p.costo || undefined,
            costo: p.costo || undefined,
            stock_actual: p.unidades,
            stock_minimo: p.minimo,
            proveedor: p.proveedor || undefined,
            descripcion: p.notas || undefined,
            codigo_barras: p.code,
            imagen_url: p.foto,
            por_revisar: 'celular',
          });
          creados.current.set(p.code.toLowerCase(), nuevo.nombre);
          out.push({ id: p.id, estado: 'creado', nombre: nuevo.nombre });
          window.dispatchEvent(new CustomEvent(EVENTO_PRODUCTO_CELULAR, { detail: { id: nuevo.id, nombre: nuevo.nombre, unidades: p.unidades, precio: p.precio } }));
        } catch (e) {
          out.push({ id: p.id, estado: 'error', motivo: e instanceof Error ? e.message.slice(0, 100) : 'No se pudo guardar' });
        }
      }
      return out;
    };

    const quitar = [
      api.onBuscar?.((codigo) => productoDelCodigo(ultimos.current.productos, codigo)),
      api.onCatalogo?.(() => catalogoParaCelular(ultimos.current.productos)),
      api.onFormulario?.(() => ({
        categorias: ultimos.current.categorias.filter((c) => c.activa).map((c) => c.nombre),
        unidades: ultimos.current.unidadesMedida,
      })),
      api.onProductos?.(registrarProductos),
      api.onLogin?.(({ usuario, pin }) => {
        const quien = empleadoQueEntra(ultimos.current.empleados, usuario, pin);
        return quien ? { ok: true, nombre: quien.nombre_completo, admin: quien.rol === 'administrador' } : { ok: false };
      }),
      api.onEntrada?.((entrada) => {
        const r = ultimos.current.registrarEntradaCelular(entrada);
        // La ventana se abre cuando React ya pintó la entrada guardada
        if (r.nueva) setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_ENTRADA_CELULAR, { detail: entrada.id })), 0);
        return r;
      }),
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
