// Ventana "Llegó mercancía desde el celular": lo que se sumó con el apartado
// "Rellenar inventario" del lector. Las unidades ya están sumadas; aquí se ven
// y se pueden deshacer si se escaneó algo mal.
import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Ventana } from '../common/formulario';
import { confirmar } from '../../utils/dialogos';
import { formatCOP } from '../../utils/formatters';

export const EVENTO_ENTRADA_CELULAR = 'nuno:entrada-celular';

export const EntradaCelular = () => {
  const { currentUser, configuracion, productos, deshacerEntradaCelular } = useApp();
  const [porVer, setPorVer] = useState<string[]>([]);

  useEffect(() => {
    const alLlegar = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id) setPorVer((l) => [...l.filter((x) => x !== id), id]);
    };
    window.addEventListener(EVENTO_ENTRADA_CELULAR, alLlegar);
    return () => window.removeEventListener(EVENTO_ENTRADA_CELULAR, alLlegar);
  }, []);

  const entrada = (configuracion.lector_entradas ?? []).find((x) => x.id === porVer[0]);
  if (!currentUser || !entrada) return null;

  const cerrar = () => setPorVer((l) => l.slice(1));
  const sumadas = entrada.filas.filter((f) => !f.error);
  const faltan = entrada.filas.filter((f) => f.error);
  const unidades = sumadas.reduce((s, f) => s + f.llegaron, 0);
  const hora = new Date(entrada.ts).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });

  return (
    <Ventana
      titulo="Llegó mercancía desde el celular"
      subtitulo={[entrada.proveedor, `hoy ${hora}`].filter(Boolean).join(' · ')}
      onCerrar={cerrar}
      ancho="max-w-3xl"
      cabecera={
        <span className="material-symbols-outlined w-12 h-12 shrink-0 rounded-2xl bg-[#f8db42] text-[#1c1c1e] flex items-center justify-center text-[26px]">
          inventory_2
        </span>
      }
    >
      <div data-entrada-celular className="rounded-[20px] border border-[#ecedf2] overflow-hidden">
        <div className="grid grid-cols-[44px_minmax(0,1fr)_64px_88px_64px_120px] gap-3 px-4 py-2.5 bg-[#fafafb] text-[11.5px] font-semibold uppercase tracking-wider text-[#6e6e76]">
          <span />
          <span>Producto</span>
          <span>Había</span>
          <span>Llegaron</span>
          <span>Ahora</span>
          <span>Costo</span>
        </div>
        {sumadas.map((f) => {
          const p = productos.find((x) => x.id === f.producto_id);
          const foto = p?.imagen_url || '';
          return (
            <div key={f.code} className="grid grid-cols-[44px_minmax(0,1fr)_64px_88px_64px_120px] gap-3 items-center px-4 py-3 border-t border-[#f0f1f5] text-[14.5px]">
              <span className="w-10 h-10 rounded-xl bg-[#f5f6fa] overflow-hidden flex items-center justify-center">
                {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <span className="material-symbols-outlined text-[#a1a1aa]">inventory_2</span>}
              </span>
              <b className="truncate" title={f.nombre}>{f.nombre}</b>
              <span>{entrada.deshecha ? f.ahora : f.antes}</span>
              <span className={`font-bold ${entrada.deshecha ? 'line-through text-[#a1a1aa]' : 'text-[#0b7a5e]'}`}>+{f.llegaron}</span>
              <b>{entrada.deshecha ? f.antes : f.ahora}</b>
              <span>
                {f.costo ? formatCOP(f.costo) : f.costo_antes ? formatCOP(f.costo_antes) : '—'}
                {f.costo && f.costo_antes !== undefined && f.costo !== f.costo_antes && (
                  <small className="block text-[11.5px] font-semibold text-[#b45309]">antes {formatCOP(f.costo_antes)}</small>
                )}
              </span>
            </div>
          );
        })}
        {faltan.map((f) => (
          <div key={f.code} className="grid grid-cols-[44px_minmax(0,1fr)_auto] gap-3 items-center px-4 py-3 border-t border-[#f0f1f5] bg-[#fdecea] text-[14px]">
            <span className="material-symbols-outlined w-10 h-10 rounded-xl bg-[#f3c4c0] text-[#9b1c1c] flex items-center justify-center">search_off</span>
            <span className="font-mono">{f.code}</span>
            <span className="text-[#9b1c1c] font-semibold">{f.error} · no se sumó</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 min-w-[260px] rounded-2xl bg-[#fffbe6] px-4 py-3 text-sm">
          {entrada.deshecha ? (
            <>Se deshizo: las unidades volvieron a como estaban.</>
          ) : (
            <>
              Ya se sumaron <b className="text-base">{unidades} unidades</b> a {sumadas.length} producto{sumadas.length === 1 ? '' : 's'}. Queda en el historial de cada uno como{' '}
              <b>"Entrada desde el celular"</b>.
            </>
          )}
        </p>
        {!entrada.deshecha && (
          <button
            type="button"
            onClick={async () => {
              if (await confirmar(`¿Quitar las ${unidades} unidades que se sumaron? Úsalo si se escaneó algo mal.`, { titulo: 'Deshacer la entrada', peligro: true })) {
                deshacerEntradaCelular(entrada.id);
              }
            }}
            className="h-11 px-5 rounded-full bg-[#fde2e1] text-[#9b1c1c] font-bold text-sm cursor-pointer hover:brightness-95"
          >
            Deshacer
          </button>
        )}
        <button type="button" onClick={cerrar} className="h-11 px-6 rounded-full bg-[#1c1c1e] text-white font-bold text-sm cursor-pointer hover:bg-black">
          Listo
        </button>
      </div>
    </Ventana>
  );
};
