// Ficha de un producto (se abre al tocarlo en Inventario): precio, unidades,
// datos y, solo para la administradora, cuánto se gana.
import React, { useState } from 'react';
import { CambioPrecio, Producto } from '../../types';
import { formatCOP } from '../../utils/formatters';
import { useApp } from '../../context/AppContext';
import { haceCuanto, historialDe, ultimosCambios } from '../../utils/precios';
import { Ventana, botonPrincipal, botonSuave, botonChico } from '../common/formulario';

const enPlural = (n: number, palabra: string) => {
  const p = (palabra || 'unidad').toLowerCase();
  if (n === 1) return p;
  return /[aeiou]$/.test(p) ? `${p}s` : `${p}es`;
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
};
const fechaHora = (iso: string) =>
  `${fechaCorta(iso)} · ${new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}`;
const ORIGEN: Record<CambioPrecio['origen'], { txt: string; icono: string }> = {
  nuevo: { txt: 'Producto creado', icono: 'add_box' },
  editar: { txt: 'Editado en Inventario', icono: 'edit' },
  celular: { txt: 'Desde el celular', icono: 'smartphone' },
};

/** "Cambió hace 3 días (18 dic 2026)" o, si nunca se ha guardado, null. */
const UltimaVez: React.FC<{ cambio?: CambioPrecio; claro?: boolean }> = ({ cambio, claro }) =>
  cambio ? (
    <span className={`text-xs mt-1 flex items-center gap-1 ${claro ? 'text-[#6b6f7b]' : 'text-[#5b6577]'}`} data-ultima-vez>
      <span className="material-symbols-outlined text-[14px]">history</span>
      {cambio.origen === 'nuevo' ? 'Desde' : 'Cambió'} {haceCuanto(cambio.fecha)} ({fechaCorta(cambio.fecha)})
    </span>
  ) : null;

/** Una línea "antes → ahora" de un precio dentro del historial. */
const Paso: React.FC<{ etiqueta: string; antes?: number; ahora?: number; subirEsBueno?: boolean }> = ({ etiqueta, antes, ahora, subirEsBueno }) => {
  if (ahora === undefined) return null;
  const sube = antes !== undefined && ahora > antes;
  const baja = antes !== undefined && ahora < antes;
  const bueno = subirEsBueno ? sube : baja; // subir la venta es bueno; subir el costo, no
  return (
    <span className="flex items-center gap-1.5 text-[13.5px] flex-wrap">
      <span className="text-[#8a8f9c] w-[52px] shrink-0">{etiqueta}</span>
      {antes !== undefined && (
        <>
          <span className="text-[#8a8f9c] line-through">{formatCOP(antes)}</span>
          <span className="material-symbols-outlined text-[15px] text-[#8a8f9c]">arrow_forward</span>
        </>
      )}
      <span className="font-semibold text-[#1c1c1e]">{formatCOP(ahora)}</span>
      {(sube || baja) && (
        <span className={`px-1.5 rounded-full text-[11.5px] font-semibold ${bueno ? 'bg-[#dcf3ee] text-[#1f6b63]' : 'bg-[#fde2e1] text-[#b42318]'}`}>
          {sube ? '+' : '−'}
          {formatCOP(Math.abs(ahora - (antes ?? 0)))}
        </span>
      )}
    </span>
  );
};

const porciento = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })}%`;

export const FichaProducto: React.FC<{
  producto: Producto;
  categoria: { nombre: string; color_etiqueta: string };
  isAdmin: boolean;
  onCerrar: () => void;
  onEditar?: () => void;
  onAjustar: (tipo: '+' | '-') => void;
  onRevisado: () => void;
}> = ({ producto: p, categoria, isAdmin, onCerrar, onEditar, onAjustar, onRevisado }) => {
  const { cambiosPrecio } = useApp();
  const [verTodo, setVerTodo] = useState(false);
  // La empleada solo ve los cambios del precio de venta; el costo es de la administradora
  const historial = historialDe(cambiosPrecio, p.id)
    .map((c) => (isAdmin ? c : { ...c, compra: undefined, compra_antes: undefined }))
    .filter((c) => c.venta !== undefined || c.compra !== undefined);
  const ultimo = ultimosCambios(historial);
  const visibles = verTodo ? historial : historial.slice(0, 4);
  const agotado = p.stock_actual <= 0;
  const pocas = !agotado && p.stock_actual <= p.stock_minimo;
  const estado = agotado
    ? { txt: 'Agotado', fondo: 'bg-[#fde2e1]', letra: 'text-[#b42318]', barra: '#e5484d' }
    : pocas
      ? { txt: 'Quedan pocas', fondo: 'bg-[#fff1c2]', letra: 'text-[#8a5a00]', barra: '#f0b429' }
      : { txt: 'Hay suficientes', fondo: 'bg-[#dcf3ee]', letra: 'text-[#1f6b63]', barra: '#2f7d7d' };
  const tope = Math.max(p.stock_minimo * 2, p.stock_actual, 1);
  const llenado = Math.max(agotado ? 0 : 4, Math.min(100, (p.stock_actual / tope) * 100));

  const costo = p.precio_compra ?? p.costo ?? 0;
  const gana = p.precio_venta - costo;
  const pierde = gana < 0;
  const parteCosto = p.precio_venta > 0 ? Math.min(100, (costo / p.precio_venta) * 100) : 100;

  return (
    <Ventana
      titulo={p.nombre}
      onCerrar={onCerrar}
      ancho="max-w-2xl"
      cabecera={
        <span className="w-16 h-16 shrink-0 rounded-2xl bg-[#f5f6fa] overflow-hidden flex items-center justify-center">
          {p.imagen_url ? (
            <img src={p.imagen_url} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="material-symbols-outlined text-3xl text-[#2f7d7d]">pets</span>
          )}
        </span>
      }
      subtitulo={
        <span className="flex items-center gap-1.5 flex-wrap mt-1">
          <span style={{ backgroundColor: p.color_etiqueta || categoria.color_etiqueta }} className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold text-[#1c1c1e]">
            {categoria.nombre}
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[#f5f6fa] text-[#5b6577] capitalize">{p.unidad_medida}</span>
          {!p.activo && <span className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[#fde2e1] text-[#b42318]">Inactivo</span>}
        </span>
      }
    >
      <div data-ficha-producto className="flex flex-col gap-4">
        {p.por_revisar && (
          <div className="rounded-[20px] bg-[#e9e8f7] text-[#1c1c1e] px-4 py-3 flex gap-3 items-center" data-revisar-celular>
            <span className="w-10 h-10 rounded-full bg-[#b8b5e1] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined">smartphone</span>
            </span>
            <div className="text-sm flex-1 min-w-0">
              <p className="font-semibold">Lo agregaron desde el celular</p>
              <p className="text-xs text-[#4b4790] mt-0.5">
                {isAdmin ? 'Mira que el nombre, el precio y las unidades estén bien. Si algo falla, edítalo.' : 'Falta que una administradora lo revise.'}
              </p>
            </div>
            {isAdmin && (
              <div className="flex gap-2 shrink-0">
                {onEditar && (
                  <button type="button" onClick={onEditar} className="h-10 px-4 rounded-full bg-white text-sm font-semibold cursor-pointer hover:bg-[#f5f6fa]">
                    Editar
                  </button>
                )}
                <button type="button" onClick={onRevisado} className="h-10 px-4 rounded-full bg-[#1c1c1e] text-white text-sm font-semibold cursor-pointer hover:bg-black flex items-center gap-1">
                  <span className="material-symbols-outlined text-base">check</span>
                  Está bien
                </button>
              </div>
            )}
          </div>
        )}

        {/* Precio y unidades */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-[20px] bg-[#f5f6fa] p-5 flex flex-col">
            <span className="text-[13px] font-semibold text-[#5b6577]">Precio</span>
            <span className="font-display font-bold text-[34px] leading-none text-[#1c1c1e] mt-2">{formatCOP(p.precio_venta)}</span>
            <span className="text-xs text-[#8a8f9c] mt-2">Lo que paga el cliente</span>
            <UltimaVez cambio={ultimo.venta} />
          </div>
          <div className="rounded-[20px] border border-[#ecedf2] p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#5b6577]">En la tienda</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${estado.fondo} ${estado.letra}`}>{estado.txt}</span>
            </div>
            <span className="mt-2 flex items-baseline gap-2">
              <span className="font-display font-bold text-[34px] leading-none text-[#1c1c1e]">{p.stock_actual}</span>
              <span className="text-sm text-[#5b6577]">{enPlural(p.stock_actual, p.unidad_medida)}</span>
            </span>
            <span className="mt-3 h-2 rounded-full bg-[#f0f1f5] overflow-hidden" aria-hidden="true">
              <span className="block h-full rounded-full" style={{ width: `${llenado}%`, background: estado.barra }} />
            </span>
            <span className="text-xs text-[#8a8f9c] mt-1.5">Avisa cuando queden {p.stock_minimo} o menos</span>
            <div className="flex gap-2 mt-3">
              <button type="button" onClick={() => onAjustar('+')} className="h-9 flex-1 rounded-full bg-[#1c1c1e] text-white text-[13px] font-semibold hover:bg-[#3a3a3e] cursor-pointer flex items-center justify-center gap-1.5">
                <span className="material-symbols-outlined text-[18px]">add</span> Agregar
              </button>
              <button type="button" onClick={() => onAjustar('-')} className={`${botonChico} flex-1 justify-center`} disabled={agotado}>
                <span className="material-symbols-outlined text-[18px]">remove</span> Sacar
              </button>
            </div>
          </div>
        </div>

        {/* Datos */}
        <div className="rounded-[20px] border border-[#ecedf2] grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-[#f0f1f5]">
          {[
            { icono: 'barcode', etiqueta: 'Código de barras', valor: p.codigo_barras || 'Sin código', mono: !!p.codigo_barras },
            { icono: 'local_shipping', etiqueta: 'Proveedor', valor: p.proveedor || 'Sin proveedor', mono: false },
            ...(p.descripcion ? [{ icono: 'notes', etiqueta: 'Notas', valor: p.descripcion, mono: false }] : []),
          ].map((d) => (
            <div key={d.etiqueta} className={`flex items-start gap-3 px-4 py-3 ${d.icono === 'notes' ? 'sm:col-span-2 sm:border-t border-[#f0f1f5]' : ''}`}>
              <span className="material-symbols-outlined w-9 h-9 shrink-0 rounded-xl bg-[#f5f6fa] text-[#5b6577] flex items-center justify-center text-[20px]">{d.icono}</span>
              <div className="min-w-0 flex-1">
                <span className="block text-xs text-[#8a8f9c]">{d.etiqueta}</span>
                <span className={`block text-[14.5px] font-semibold text-[#1c1c1e] break-words ${d.mono ? 'font-mono' : ''}`}>{d.valor}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Ganancia: solo la administradora */}
        {isAdmin &&
          (costo <= 0 ? (
            <div className="rounded-[20px] bg-[#fff4cc] text-[#5c4300] px-4 py-3 flex gap-2.5 items-start">
              <span className="material-symbols-outlined text-lg">help</span>
              <div className="text-sm">
                <p className="font-semibold">Falta el costo</p>
                <p className="text-xs mt-0.5">Para saber cuánto ganas con este producto, edítalo y escribe cuánto te costó cada unidad.</p>
              </div>
            </div>
          ) : (
            <div data-ganancia className="rounded-[20px] bg-[#fffaeb] p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined w-9 h-9 rounded-xl bg-[#f8db42] text-[#1c1c1e] flex items-center justify-center text-[20px]">trending_up</span>
                <span className="font-display font-bold text-[17px] text-[#1c1c1e]">¿Cuánto ganas por cada una?</span>
              </div>
              <div>
                <div className="h-3.5 rounded-full overflow-hidden flex gap-[2px] bg-[#fffaeb]" aria-hidden="true">
                  <span className="h-full rounded-full bg-[#c9ccd4]" style={{ width: `${pierde ? 100 : parteCosto}%` }} />
                  {!pierde && gana > 0 && <span className="h-full rounded-full bg-[#2f7d7d]" style={{ width: `${100 - parteCosto}%` }} />}
                </div>
                <div className="flex justify-between gap-3 mt-2.5">
                  <div>
                    <span className="block text-xs text-[#6b6f7b]">Te costó</span>
                    <span className="block font-display font-bold text-lg text-[#1c1c1e]">{formatCOP(costo)}</span>
                    <UltimaVez cambio={ultimo.compra} claro />
                  </div>
                  <div className="text-right">
                    <span className={`block text-xs ${pierde ? 'text-[#b42318]' : 'text-[#1f6b63]'}`}>{pierde ? 'Pierdes' : 'Ganas'}</span>
                    <span className={`block font-display font-bold text-2xl ${pierde ? 'text-[#b42318]' : 'text-[#1f6b63]'}`}>
                      {pierde ? `−${formatCOP(-gana)}` : `+${formatCOP(gana)}`}
                    </span>
                    <span className="block text-xs text-[#6b6f7b]">
                      {porciento(p.precio_venta > 0 ? (gana / p.precio_venta) * 100 : 0)} del precio · {gana >= 0 ? '+' : ''}
                      {porciento((gana / costo) * 100)} sobre lo que pagaste
                    </span>
                  </div>
                </div>
              </div>
              {p.stock_actual > 0 && (
                <div className="rounded-2xl bg-white px-4 py-3">
                  <span className="block text-[13px] font-semibold text-[#5b6577] mb-2.5">
                    Si vendes {p.stock_actual === 1 ? 'la única que queda' : `las ${p.stock_actual} que quedan`}
                  </span>
                  <div className="grid grid-cols-3 gap-3 items-end">
                    <div>
                      <span className="block text-xs text-[#8a8f9c]">Te entraría</span>
                      <span className="block font-semibold text-[15px] text-[#1c1c1e]">{formatCOP(p.precio_venta * p.stock_actual)}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-[#8a8f9c]">Pagaste</span>
                      <span className="block font-semibold text-[15px] text-[#1c1c1e]">{formatCOP(costo * p.stock_actual)}</span>
                    </div>
                    <div className="text-right">
                      <span className="block text-xs text-[#8a8f9c]">{pierde ? 'Perderías' : 'Ganarías'}</span>
                      <span className={`block font-display font-bold text-xl ${pierde ? 'text-[#b42318]' : 'text-[#15803d]'}`}>{formatCOP(Math.abs(gana) * p.stock_actual)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}

        {/* Historial de precios */}
        <div className="rounded-[20px] border border-[#ecedf2] p-4" data-historial-precios>
          <div className="flex items-center gap-2.5 mb-1">
            <span className="material-symbols-outlined w-9 h-9 rounded-xl bg-[#e9e8f7] text-[#4b4790] flex items-center justify-center text-[20px]">history</span>
            <div className="flex-1 min-w-0">
              <span className="block font-display font-bold text-[17px] text-[#1c1c1e]">Historial de precios</span>
              <span className="block text-xs text-[#8a8f9c]">
                {isAdmin ? 'Los 2 últimos cambios de lo que te cuesta o lo que paga el cliente' : 'Los 2 últimos cambios de lo que paga el cliente'}
              </span>
            </div>
          </div>
          {historial.length === 0 ? (
            <p className="text-[13px] text-[#5b6577] bg-[#f5f6fa] rounded-2xl px-4 py-3 mt-2">
              Todavía no hay cambios guardados. Desde ahora, cuando cambie el precio queda anotado aquí con la fecha (se guardan los 2 últimos cambios).
            </p>
          ) : (
            <ol className="mt-2 flex flex-col">
              {visibles.map((c, i) => (
                <li key={c.id} className="flex gap-3" data-fila-precio>
                  <span className="flex flex-col items-center shrink-0">
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center ${i === 0 ? 'bg-[#a6dcd4] text-[#1c1c1e]' : 'bg-[#f5f6fa] text-[#5b6577]'}`}>
                      <span className="material-symbols-outlined text-[17px]">{ORIGEN[c.origen].icono}</span>
                    </span>
                    {i < visibles.length - 1 && <span className="w-[2px] flex-1 bg-[#ecedf2] my-1" />}
                  </span>
                  <div className="flex-1 min-w-0 pb-3">
                    <span className="flex items-baseline justify-between gap-2 flex-wrap">
                      <span className="text-[13.5px] font-semibold text-[#1c1c1e]">{fechaHora(c.fecha)}</span>
                      <span className="text-xs text-[#8a8f9c]">{haceCuanto(c.fecha)}</span>
                    </span>
                    <span className="block text-xs text-[#5b6577] mb-1">
                      {ORIGEN[c.origen].txt}
                      {c.origen !== 'celular' ? ` · ${c.empleado_nombre}` : ''}
                      {c.nota ? ` · ${c.nota}` : ''}
                    </span>
                    <Paso etiqueta="Venta" antes={c.venta_antes} ahora={c.venta} subirEsBueno />
                    <Paso etiqueta="Costo" antes={c.compra_antes} ahora={c.compra} />
                  </div>
                </li>
              ))}
            </ol>
          )}
          {historial.length > 4 && (
            <button type="button" onClick={() => setVerTodo((v) => !v)} className="text-[13px] font-semibold text-[#2f7d7d] hover:underline cursor-pointer">
              {verTodo ? 'Ver menos' : `Ver todos (${historial.length})`}
            </button>
          )}
        </div>

        <div className="flex gap-2.5 pt-1">
          {isAdmin && onEditar && (
            <button type="button" onClick={onEditar} className={`${botonSuave} flex-1`}>
              <span className="material-symbols-outlined text-[18px]">edit</span> Editar producto
            </button>
          )}
          <button type="button" onClick={onCerrar} className={`${botonPrincipal} flex-1`}>
            Cerrar
          </button>
        </div>
      </div>
    </Ventana>
  );
};
