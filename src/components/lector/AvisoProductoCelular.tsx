// Tarjeta abajo a la derecha cuando alguien agrega un producto desde el celular.
import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCOP } from '../../utils/formatters';
import { EVENTO_PRODUCTO_CELULAR } from './RespondedorLector';

interface Llegada {
  id: string;
  nombre: string;
  unidades: number;
  precio: number;
}

export const AvisoProductoCelular = () => {
  const { currentUser, setActiveTab } = useApp();
  const [lista, setLista] = useState<Llegada[]>([]);

  useEffect(() => {
    const alLlegar = (e: Event) => {
      const d = (e as CustomEvent<Llegada>).detail;
      if (d) setLista((l) => [...l.filter((x) => x.id !== d.id), d].slice(-5));
    };
    window.addEventListener(EVENTO_PRODUCTO_CELULAR, alLlegar);
    return () => window.removeEventListener(EVENTO_PRODUCTO_CELULAR, alLlegar);
  }, []);

  if (!currentUser || !lista.length) return null;
  const ultimo = lista[lista.length - 1];
  const varios = lista.length > 1;

  return (
    <div
      role="status"
      data-aviso-celular
      className="fixed right-6 bottom-6 z-[70] w-[400px] max-w-[calc(100vw-48px)] bg-[#1c1c1e] text-white rounded-[24px] p-[18px] grid grid-cols-[48px_1fr] gap-x-3.5 gap-y-1 shadow-[0_20px_40px_-12px_rgba(0,0,0,.45)] anim-subir"
    >
      <span className="row-span-3 w-12 h-12 rounded-full bg-[#b8b5e1] text-[#1c1c1e] flex items-center justify-center">
        <span className="material-symbols-outlined">smartphone</span>
      </span>
      <b className="font-display text-base">{varios ? `Llegaron ${lista.length} productos del celular` : 'Llegó un producto del celular'}</b>
      <span className="text-[13.5px] text-white/75">
        {varios ? `El último: "${ultimo.nombre}"` : `"${ultimo.nombre}" · ${ultimo.unidades} und. · ${formatCOP(ultimo.precio)}`}. Ya está en el inventario.
      </span>
      <div className="flex gap-2 mt-2.5">
        <button
          type="button"
          onClick={() => {
            try {
              sessionStorage.setItem('nuno_inventario_filtro', 'celular');
            } catch {
              /* nada */
            }
            setLista([]);
            setActiveTab('inventario');
            window.dispatchEvent(new CustomEvent('nuno:inventario-filtro', { detail: 'celular' }));
          }}
          className="h-[38px] px-4 rounded-full bg-[#a6dcd4] text-[#1c1c1e] text-[13.5px] font-bold cursor-pointer hover:brightness-105"
        >
          Revisar
        </button>
        <button type="button" onClick={() => setLista([])} className="h-[38px] px-4 rounded-full bg-white/10 text-[13.5px] font-bold cursor-pointer hover:bg-white/20">
          Después
        </button>
      </div>
    </div>
  );
};
