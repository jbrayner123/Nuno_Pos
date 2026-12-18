// Ventana para agregar o sacar unidades de un producto, con atajos de teclado.
//   + / ↑ / Ctrl +  una más       − / ↓ / Ctrl −  una menos
//   ← Agregar   → Sacar          F1 F2 F3  el motivo
//   Enter  guardar               Esc  cerrar
import React, { useEffect, useRef } from 'react';
import type { Producto, TipoMovimientoStock } from '../../types';
import { formatCOP } from '../../utils/formatters';
import { Tecla } from '../caja/partes/verAtajos';

type Motivo = { id: TipoMovimientoStock; label: string; hint: string; icon: string };

const MOTIVOS_AGREGAR: Motivo[] = [
  { id: 'compra', label: 'Llegó mercancía', hint: 'Compra al proveedor', icon: 'local_shipping' },
  { id: 'conteo', label: 'Conté y había más', hint: 'Sobraban unidades', icon: 'fact_check' },
  { id: 'ajuste', label: 'Corrección', hint: 'Arreglar un error', icon: 'tune' },
];
const MOTIVOS_SACAR: Motivo[] = [
  { id: 'merma', label: 'Se dañó o venció', hint: 'Ya no se puede vender', icon: 'heart_broken' },
  { id: 'conteo', label: 'Conté y había menos', hint: 'Faltaban unidades', icon: 'fact_check' },
  { id: 'ajuste', label: 'Corrección', hint: 'Arreglar un error', icon: 'tune' },
];

export const AjustarStock: React.FC<{
  producto: Producto;
  categoria: { nombre: string; color_etiqueta: string };
  puedeSacar: boolean;
  tipo: '+' | '-';
  onTipo: (t: '+' | '-') => void;
  cantidad: string;
  onCantidad: (c: string) => void;
  motivo: TipoMovimientoStock;
  onMotivo: (m: TipoMovimientoStock) => void;
  nota: string;
  onNota: (n: string) => void;
  porCodigo?: string;
  onCerrar: () => void;
  onGuardar: (e: React.FormEvent) => void;
}> = ({ producto, categoria, puedeSacar, tipo, onTipo, cantidad, onCantidad, motivo, onMotivo, nota, onNota, porCodigo, onCerrar, onGuardar }) => {
  const agregar = tipo === '+';
  const ahora = producto.stock_actual;
  const num = Math.max(0, parseInt(cantidad, 10) || 0);
  const tope = agregar ? 9999 : ahora;
  const despues = agregar ? ahora + num : Math.max(0, ahora - num);
  const motivos = agregar ? MOTIVOS_AGREGAR : MOTIVOS_SACAR;
  const formRef = useRef<HTMLFormElement>(null);
  const codigo = producto.codigo_barras || producto.sku;

  const poner = (n: number) => onCantidad(String(Math.min(tope, Math.max(1, n))));
  const cambiarTipo = (t: '+' | '-') => {
    if (t === '-' && (!puedeSacar || ahora <= 0)) return;
    onTipo(t);
    onMotivo(t === '+' ? 'compra' : 'merma');
    if (t === '-' && num > ahora) onCantidad(String(Math.max(1, ahora)));
    setTimeout(() => document.getElementById('ajuste-cantidad')?.focus(), 0);
  };

  // Lo último que se ve en pantalla, para que el atajo siempre use los valores de ahora
  const vivo = useRef({ num, poner, cambiarTipo, motivos, onMotivo, onCerrar });
  vivo.current = { num, poner, cambiarTipo, motivos, onMotivo, onCerrar };

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const v = vivo.current;
      const enNota = (document.activeElement as HTMLElement | null)?.id === 'ajuste-nota';
      const ctrl = e.ctrlKey || e.metaKey;
      let hecho = true;
      if (e.key === 'Escape') v.onCerrar();
      else if (/^F[1-3]$/.test(e.key)) v.onMotivo(v.motivos[Number(e.key[1]) - 1].id);
      else if (ctrl && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) v.poner(v.num + 1);
      else if (ctrl && (e.key === '-' || e.code === 'NumpadSubtract')) v.poner(v.num - 1);
      else if (enNota || ctrl || e.altKey) hecho = false;
      else if (e.key === '+' || e.key === 'ArrowUp') v.poner(v.num + (e.shiftKey ? 10 : 1));
      else if (e.key === '-' || e.key === 'ArrowDown') v.poner(v.num - (e.shiftKey ? 10 : 1));
      else if (e.key === 'ArrowLeft') v.cambiarTipo('+');
      else if (e.key === 'ArrowRight') v.cambiarTipo('-');
      else hecho = false;
      if (hecho) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, []);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
      className="anim-fondo fixed inset-0 z-50 flex items-start justify-center bg-[#1c1c1e]/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div data-ventana-nuno="" role="dialog" aria-modal="true" aria-label={agregar ? 'Agregar unidades' : 'Sacar unidades'} className="anim-ventana w-full max-w-[520px] my-auto bg-white rounded-[36px] p-3 flex flex-col">
        {/* El producto, bien visible para no equivocarse */}
        <div className={`rounded-[28px] p-4 flex items-center gap-4 ${agregar ? 'bg-[#a6dcd4]' : 'bg-[#fadadd]'}`}>
          <div className="w-[72px] h-[72px] rounded-[22px] bg-white overflow-hidden shrink-0 flex items-center justify-center">
            {producto.imagen_url ? (
              <img src={producto.imagen_url} alt="" className="w-full h-full object-contain" />
            ) : (
              <span className="material-symbols-outlined text-[#1c1c1e]/40 text-4xl">pets</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#1c1c1e]/70">{agregar ? 'Agregar unidades' : 'Sacar unidades'}</p>
            <h3 className="font-display font-bold text-xl leading-tight text-[#1c1c1e] line-clamp-2" title={producto.nombre}>
              {producto.nombre}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="h-6 px-2.5 rounded-full bg-white/80 font-semibold text-[#1c1c1e] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: categoria.color_etiqueta }} />
                {categoria.nombre}
              </span>
              <span className="h-6 px-2.5 rounded-full bg-white/80 font-mono font-semibold text-[#1c1c1e] flex items-center">{formatCOP(producto.precio_venta)}</span>
              {codigo && <span className="font-mono text-[#1c1c1e]/60">{codigo}</span>}
            </div>
          </div>
          <button type="button" onClick={onCerrar} title="Cerrar (Esc)" aria-label="Cerrar" className="self-start w-10 h-10 rounded-full bg-white hover:bg-[#f5f6fa] text-[#1c1c1e] flex items-center justify-center cursor-pointer shrink-0">
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>
        {porCodigo && (
          <p className="mx-3 mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2f7d7d]">
            <span className="material-symbols-outlined text-sm">barcode_reader</span>
            Encontrado por el código <span className="font-mono">{porCodigo}</span>
          </p>
        )}

        <form ref={formRef} onSubmit={onGuardar} className="px-3 pt-4 pb-2 flex flex-col gap-5">
          {puedeSacar && (
            <div role="radiogroup" aria-label="Agregar o sacar" className="grid grid-cols-2 gap-1 p-1 bg-[#f5f6fa] rounded-full">
              {(['+', '-'] as const).map((t) => {
                const sel = tipo === t;
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    onClick={() => cambiarTipo(t)}
                    disabled={t === '-' && ahora <= 0}
                    className={`h-11 rounded-full font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      sel ? 'bg-[#1c1c1e] text-white' : 'text-[#4a4a52] hover:text-[#1c1c1e]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-lg">{t === '+' ? 'add' : 'remove'}</span>
                    {t === '+' ? 'Agregar' : 'Sacar'}
                    <Tecla k={t === '+' ? '←' : '→'} clara={sel} />
                  </button>
                );
              })}
            </div>
          )}

          {/* Cantidad */}
          <div className="flex flex-col items-center gap-3">
            <span className="text-sm font-semibold text-[#6e6e76]">¿Cuántas unidades?</span>
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => poner(num - 1)} title="Una menos (− o ↓)" aria-label="Una menos" className="relative w-14 h-14 rounded-full bg-[#f5f6fa] hover:bg-[#ecedf2] text-[#1c1c1e] flex items-center justify-center cursor-pointer">
                <span className="material-symbols-outlined text-2xl">remove</span>
                <Tecla k="−" className="absolute -bottom-1 -right-1" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                required
                value={cantidad}
                onChange={(e) => onCantidad(e.target.value.replace(/\D/g, '').slice(0, 4))}
                id="ajuste-cantidad"
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Cuántas unidades"
                className="w-32 h-20 rounded-[26px] bg-[#f5f6fa] border-[1.6px] border-transparent text-center font-display font-bold text-5xl text-[#1c1c1e] focus:outline-none focus:border-[#489898]"
              />
              <button type="button" onClick={() => poner(num + 1)} disabled={!agregar && num >= ahora} title="Una más (+ o ↑)" aria-label="Una más" className="relative w-14 h-14 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white flex items-center justify-center cursor-pointer disabled:opacity-40">
                <span className="material-symbols-outlined text-2xl">add</span>
                <Tecla k="+" clara className="absolute -bottom-1 -right-1 ring-1 ring-[#1c1c1e]/10" />
              </button>
            </div>
            {agregar && (
              <div className="flex gap-1.5">
                {[5, 10, 20, 50].map((n) => (
                  <button key={n} type="button" onClick={() => poner(n)} className={`h-8 px-3.5 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${num === n ? 'bg-[#a6dcd4] text-[#1c1c1e]' : 'bg-[#f5f6fa] hover:bg-[#ecedf2] text-[#1c1c1e]'}`}>
                    {n}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Antes y después */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="rounded-[22px] bg-[#f5f6fa] px-4 py-2.5 text-center">
              <span className="block text-xs text-[#6e6e76]">Ahora tienes</span>
              <strong className="font-display text-2xl text-[#1c1c1e]">{ahora}</strong>
            </div>
            <span className="w-9 h-9 rounded-full bg-[#f5f6fa] flex items-center justify-center">
              <span className="material-symbols-outlined text-lg text-[#6e6e76]">arrow_forward</span>
            </span>
            <div className={`rounded-[22px] px-4 py-2.5 text-center ${agregar ? 'bg-[#a6dcd4]/60' : 'bg-[#fadadd]'}`}>
              <span className="block text-xs text-[#1c1c1e]/70">Te quedarán</span>
              <strong className="font-display text-2xl text-[#1c1c1e]">{despues}</strong>
            </div>
          </div>

          {/* Motivo */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-[#6e6e76]">¿Por qué?</span>
            <div className="grid grid-cols-3 gap-2">
              {motivos.map((m, i) => {
                const sel = motivo === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onMotivo(m.id)}
                    aria-pressed={sel}
                    className={`relative rounded-[22px] p-3 text-left flex flex-col gap-2 cursor-pointer transition-colors ${sel ? 'bg-[#1c1c1e] text-white' : 'bg-[#f5f6fa] hover:bg-[#ecedf2] text-[#1c1c1e]'}`}
                  >
                    <span className="flex items-center justify-between">
                      <span className={`w-9 h-9 rounded-full flex items-center justify-center ${sel ? 'bg-white/15' : 'bg-white'}`}>
                        <span className="material-symbols-outlined text-lg">{m.icon}</span>
                      </span>
                      <Tecla k={`F${i + 1}`} clara={sel} />
                    </span>
                    <span>
                      <span className="block text-[13px] font-semibold leading-tight">{m.label}</span>
                      <span className={`block text-[11px] leading-tight mt-0.5 ${sel ? 'text-white/70' : 'text-[#6e6e76]'}`}>{m.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <input
            id="ajuste-nota"
            value={nota}
            onChange={(e) => onNota(e.target.value)}
            placeholder="Nota (opcional): factura 123, lote vencido…"
            className="h-12 px-5 rounded-full bg-[#f5f6fa] border-[1.6px] border-transparent text-sm text-[#1c1c1e] placeholder:text-[#a0a0a8] focus:outline-none focus:border-[#489898]"
          />

          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} className="h-14 px-6 rounded-full bg-[#f5f6fa] hover:bg-[#ecedf2] text-[15px] font-semibold text-[#1c1c1e] flex items-center gap-2 cursor-pointer">
              Cancelar
              <Tecla k="Esc" />
            </button>
            <button
              type="submit"
              disabled={num <= 0}
              className={`flex-1 h-14 rounded-full text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-40 ${
                agregar ? 'bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white' : 'bg-[#d9534f] hover:bg-[#c2403c] text-white'
              }`}
            >
              <span className="material-symbols-outlined text-xl">{agregar ? 'add' : 'remove'}</span>
              {agregar ? `Agregar ${num || ''} al stock` : `Sacar ${num || ''} del stock`}
              <Tecla k="Enter" clara />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
