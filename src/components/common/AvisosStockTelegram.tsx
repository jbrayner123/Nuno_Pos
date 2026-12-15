// Mira el stock y, cuando un producto baja de su mínimo o se agota, avisa por Telegram.
// No pinta nada. Funciona con cualquier forma de bajar el stock: caja, celular,
// ajustes de inventario. Junta los cambios de unos segundos en un solo mensaje.
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { avisosPrendidos, cambiosDeStock, fotoDeStock, textoStock, type ProductoAviso, type ProductoStock } from '../../utils/avisosTelegram';
import { enviarTelegram } from '../../services/telegram';

const ESPERA_MS = 4000;
// Si de un golpe cambian muchísimos (por ejemplo al cargar una copia de seguridad), no es una venta: no se avisa
const MAX_DE_UN_GOLPE = 10;

export const AvisosStockTelegram = () => {
  const { productos, estadoDatos, configuracion, categorias } = useApp();
  const vivos = useRef({ productos, categorias });
  vivos.current = { productos, categorias };
  const foto = useRef<Map<string, number> | null>(null);
  const cola = useRef<{ pocos: Map<string, ProductoStock>; agotados: Map<string, ProductoStock> }>({
    pocos: new Map(),
    agotados: new Map(),
  });
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prendidos = useRef(avisosPrendidos(configuracion.telegram_avisos));
  prendidos.current = avisosPrendidos(configuracion.telegram_avisos);

  useEffect(() => {
    if (estadoDatos !== 'listo') {
      foto.current = null;
      return;
    }
    if (!foto.current) {
      foto.current = fotoDeStock(productos); // punto de partida: lo que ya estaba bajo no avisa
      return;
    }
    const c = cambiosDeStock(foto.current, productos);
    foto.current = fotoDeStock(productos);
    if (!c.pocos.length && !c.agotados.length) return;
    if (c.pocos.length + c.agotados.length > MAX_DE_UN_GOLPE) return;
    for (const p of c.agotados) {
      cola.current.pocos.delete(p.id);
      cola.current.agotados.set(p.id, p);
    }
    for (const p of c.pocos) if (!cola.current.agotados.has(p.id)) cola.current.pocos.set(p.id, p);
    if (reloj.current) return;
    reloj.current = setTimeout(() => {
      reloj.current = null;
      const pendiente = { pocos: [...cola.current.pocos.values()], agotados: [...cola.current.agotados.values()] };
      cola.current = { pocos: new Map(), agotados: new Map() };
      // El aviso dice también categoría, precio y proveedor
      const completar = (x: ProductoStock): ProductoAviso => {
        const p = vivos.current.productos.find((q) => q.id === x.id);
        const cat = p ? vivos.current.categorias.find((c) => c.id === p.categoria_id) : undefined;
        return { ...x, categoria: cat?.nombre, precio: p?.precio_venta, proveedor: p?.proveedor || undefined };
      };
      const texto = textoStock(
        { agotados: pendiente.agotados.map(completar), pocos: pendiente.pocos.map(completar) },
        prendidos.current,
        new Date().toISOString()
      );
      if (texto) void enviarTelegram(texto);
    }, ESPERA_MS);
  }, [productos, estadoDatos]);

  useEffect(
    () => () => {
      if (reloj.current) clearTimeout(reloj.current);
    },
    []
  );

  return null;
};
