// Piezas de formulario que usan todas las ventanas de la POS (mismo estilo en todas).
import React, { useEffect, useRef } from 'react';

export const etiqueta = 'block text-xs font-semibold text-[#5b6577] mb-1.5';
export const campo =
  'w-full h-11 px-3.5 rounded-xl bg-[#f5f6fa] border border-[#ecedf2] text-sm text-[#1c1c1e] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#a6dcd4] transition-colors';
export const botonPrincipal =
  'h-11 px-5 rounded-full bg-[#1c1c1e] text-white text-sm font-semibold hover:bg-[#3a3a3e] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-default flex items-center justify-center gap-2';
export const botonSuave =
  'h-11 px-5 rounded-full bg-[#f5f6fa] border border-[#ecedf2] text-sm font-semibold text-[#1c1c1e] hover:bg-[#e8e9ef] cursor-pointer transition-colors flex items-center justify-center gap-2 disabled:opacity-50';
export const botonChico =
  'h-9 px-3.5 rounded-full bg-white border border-[#ecedf2] text-[13px] font-semibold text-[#1c1c1e] hover:bg-[#e8e9ef] cursor-pointer transition-colors flex items-center gap-1.5 disabled:opacity-50';

export const soloDigitos = (t: string, max = 9) => t.replace(/\D/g, '').slice(0, max);
export const conPuntos = (d: string) => (d ? Number(d).toLocaleString('es-CO') : '');

/** Ventana con fondo oscuro, que aparece suave. */
export const Ventana: React.FC<{
  titulo: string;
  subtitulo?: React.ReactNode;
  icono?: string;
  cabecera?: React.ReactNode;
  onCerrar: () => void;
  ancho?: string;
  children: React.ReactNode;
}> = ({ titulo, subtitulo, icono, cabecera, onCerrar, ancho = 'max-w-xl', children }) => {
  const yo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.nuno-flotante, .nuno-dialogo')) return;
      // Con varias ventanas abiertas, Escape cierra solo la de encima (la última en la página)
      const todas = document.querySelectorAll('[data-ventana-nuno]');
      if (todas[todas.length - 1] !== yo.current) return;
      e.stopPropagation();
      e.stopImmediatePropagation();
      onCerrar();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [onCerrar]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
      className="anim-fondo fixed inset-0 z-50 flex items-start justify-center bg-[#1c1c1e]/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div
        ref={yo}
        data-ventana-nuno=""
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`anim-ventana relative w-full ${ancho} bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl p-6 sm:p-7 flex flex-col gap-5 my-auto`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {cabecera ??
              (icono && (
                <span className="material-symbols-outlined w-11 h-11 shrink-0 rounded-2xl bg-[#a6dcd4]/45 text-[#2f7d7d] flex items-center justify-center text-2xl">
                  {icono}
                </span>
              ))}
            <div className="min-w-0">
              <h3 className="font-display font-bold text-xl text-[#1c1c1e] leading-tight truncate">{titulo}</h3>
              {subtitulo && <div className="text-xs text-gray-500 mt-0.5">{subtitulo}</div>}
            </div>
          </div>
          <button type="button" title="Cerrar" onClick={onCerrar} className="w-9 h-9 shrink-0 rounded-full hover:bg-[#f5f6fa] flex items-center justify-center cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Aviso: React.FC<{ tipo: 'error' | 'cruce' | 'ok' | 'info'; icono?: string; children: React.ReactNode }> = ({ tipo, icono, children }) => {
  const estilo = {
    error: 'bg-[#ffdad6] text-[#93000a]',
    cruce: 'bg-[#fff4cc] text-[#5c4300]',
    ok: 'bg-[#a6dcd4]/35 text-[#00433d]',
    info: 'bg-[#f2f3f8] text-[#2b3a55]',
  }[tipo];
  const ic = icono ?? { error: 'error', cruce: 'schedule', ok: 'check_circle', info: 'info' }[tipo];
  return (
    <div role={tipo === 'error' ? 'alert' : 'status'} className={`anim-subir rounded-2xl px-4 py-3 text-sm flex gap-2.5 items-start ${estilo}`}>
      <span className="material-symbols-outlined text-lg shrink-0">{ic}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
};

/** Título de cada parte del formulario, con un texto pequeño al lado. */
export const Titulo: React.FC<{ texto: string; detalle?: React.ReactNode; children?: React.ReactNode }> = ({ texto, detalle, children }) => (
  <div className="flex items-end justify-between gap-3 mb-2">
    <div>
      <p className="text-sm font-bold text-[#1c1c1e]">{texto}</p>
      {detalle && <p className="text-xs text-gray-500">{detalle}</p>}
    </div>
    {children}
  </div>
);

/** Botones juntos para elegir una opción ("Cliente guardado" / "Cliente nuevo"). */
export const Segmentos: React.FC<{ opciones: string[]; elegida: number; onCambiar: (i: number) => void; etiquetaAria?: string; teclas?: React.ReactNode[] }> = ({
  opciones,
  teclas,
  elegida,
  onCambiar,
  etiquetaAria,
}) => (
  <div role="radiogroup" aria-label={etiquetaAria} className="relative grid rounded-full bg-[#f0f2f7] p-1" style={{ gridTemplateColumns: `repeat(${opciones.length}, 1fr)` }}>
    <span
      aria-hidden
      className="absolute top-1 bottom-1 rounded-full bg-[#1c1c1e] transition-[left] duration-300 ease-out"
      style={{ width: `calc((100% - 8px) / ${opciones.length})`, left: `calc(4px + ${elegida} * (100% - 8px) / ${opciones.length})` }}
    />
    {opciones.map((o, i) => (
      <button
        key={o}
        type="button"
        role="radio"
        aria-checked={i === elegida}
        onClick={() => onCambiar(i)}
        className={`relative h-9 rounded-full text-[13px] font-semibold cursor-pointer transition-colors flex items-center justify-center gap-1.5 ${
          i === elegida ? 'text-white' : 'text-[#5b6577] hover:text-[#1c1c1e]'
        }`}
      >
        {o}
        {teclas?.[i]}
      </button>
    ))}
  </div>
);

export const CampoPrecio: React.FC<{ id: string; valor: string; onCambiar: (d: string) => void; placeholder?: string; grande?: boolean }> = ({
  id,
  valor,
  onCambiar,
  placeholder = '0',
  grande = false,
}) => (
  <div className="relative">
    <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${grande ? 'text-lg font-bold text-[#1c1c1e]' : 'text-sm text-gray-400'}`}>$</span>
    <input
      id={id}
      inputMode="numeric"
      value={conPuntos(valor)}
      onChange={(e) => onCambiar(soloDigitos(e.target.value))}
      placeholder={placeholder}
      className={`${campo} pl-8 font-mono ${grande ? 'h-14 text-xl font-bold' : ''}`}
    />
  </div>
);

