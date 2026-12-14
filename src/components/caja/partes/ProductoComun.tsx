// "Producto común": vender algo que no está en el inventario (no descuenta unidades).
import React, { useEffect, useState } from 'react';
import type { Producto } from '../../../types';
import { formatCOP } from '../../../utils/formatters';
import { Aviso, CampoPrecio, Titulo, Ventana, botonPrincipal, botonSuave, campo, etiqueta, soloDigitos } from '../../common/formulario';

interface Usado {
  id: string;
  nombre: string;
  precio: number;
  usado_count: number;
  fecha: string;
}

const LLAVE = 'nuno_comun_historial';
const leer = (): Usado[] => {
  try {
    const x = JSON.parse(localStorage.getItem(LLAVE) || '[]');
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
};

export const ProductoComun: React.FC<{ onCerrar: () => void; onAgregar: (p: Producto, cantidad: number) => void }> = ({ onCerrar, onAgregar }) => {
  const [usados, setUsados] = useState<Usado[]>(leer);
  const [nombre, setNombre] = useState('');
  const [precio, setPrecio] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(LLAVE, JSON.stringify(usados));
    } catch {
      // sin espacio
    }
  }, [usados]);

  const valor = Number(precio || '0');
  const cant = Math.max(1, Number(cantidad || '1'));

  const agregar = (e: React.FormEvent) => {
    e.preventDefault();
    const n = nombre.trim();
    if (!n) return setError('Escribe qué vas a vender.');
    if (valor <= 0) return setError('Escribe el precio.');
    const ahora = new Date().toISOString();
    setUsados((prev) => {
      const ya = prev.find((u) => u.nombre.toLowerCase() === n.toLowerCase());
      const nuevo: Usado = ya ? { ...ya, nombre: n, precio: valor, usado_count: ya.usado_count + 1, fecha: ahora } : { id: `comun-h-${Date.now()}`, nombre: n, precio: valor, usado_count: 1, fecha: ahora };
      return [nuevo, ...prev.filter((u) => u !== ya)].slice(0, 15);
    });
    onAgregar(
      {
        id: `comun-${Date.now()}`,
        nombre: n,
        categoria_id: 'comun',
        unidad_medida: 'unidad',
        precio_venta: valor,
        stock_actual: 9999,
        stock_minimo: 0,
        activo: true,
        sku: 'COMUN',
        creado_en: ahora,
      },
      cant
    );
  };

  return (
    <Ventana titulo="Producto común" subtitulo="Algo que no está en el inventario" icono="post_add" onCerrar={onCerrar} ancho="max-w-md">
      <form onSubmit={agregar} className="flex flex-col gap-5" noValidate>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {usados.length > 0 && (
          <div>
            <Titulo texto="Usados antes" detalle="Toca uno para llenarlo" />
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {usados.map((u) => {
                const elegido = nombre.trim().toLowerCase() === u.nombre.toLowerCase();
                return (
                  <span key={u.id} className={`group inline-flex items-center rounded-full text-xs font-semibold transition-colors ${elegido ? 'bg-[#0e1c2e] text-white' : 'bg-[#f5f7fb] text-[#0e1c2e] hover:bg-[#eef1f7]'}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setNombre(u.nombre);
                        setPrecio(String(u.precio));
                        setError('');
                      }}
                      className="pl-3 pr-1 py-1.5 cursor-pointer"
                    >
                      {u.nombre} · <span className="font-mono">{formatCOP(u.precio)}</span>
                    </button>
                    <button type="button" title="Quitar de la lista" onClick={() => setUsados(usados.filter((x) => x.id !== u.id))} className="w-6 h-6 mr-1 rounded-full opacity-50 hover:opacity-100 hover:bg-[#ffdad6] hover:text-[#ba1a1a] flex items-center justify-center cursor-pointer">
                      <span className="material-symbols-outlined text-sm">close</span>
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        )}
        <div>
          <label htmlFor="comun-nombre" className={etiqueta}>
            ¿Qué vas a vender?
          </label>
          <input id="comun-nombre" autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: Hueso artesanal, snack a granel…" className={campo} data-scanner-ignore="true" />
        </div>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <div>
            <label htmlFor="comun-precio" className={etiqueta}>
              Precio de cada uno
            </label>
            <CampoPrecio id="comun-precio" valor={precio} onCambiar={setPrecio} />
          </div>
          <div>
            <label htmlFor="comun-cantidad" className={etiqueta}>
              Cantidad
            </label>
            <input id="comun-cantidad" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(soloDigitos(e.target.value, 3))} className={`${campo} text-center font-mono`} data-scanner-ignore="true" />
          </div>
        </div>
        <div className="rounded-2xl bg-[#f0f3ff] px-4 py-3 flex justify-between items-center">
          <span className="text-sm text-gray-600">Subtotal</span>
          <span className="font-mono font-bold text-lg text-[#006a61]">{formatCOP(valor * cant)}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" className={botonSuave} onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className={`${botonPrincipal} flex-1`}>
            <span className="material-symbols-outlined text-lg">add_shopping_cart</span>
            Agregar al ticket
          </button>
        </div>
      </form>
    </Ventana>
  );
};
