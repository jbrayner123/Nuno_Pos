// Piezas visuales que comparten el Cuadre del día y el Dashboard.
// Capas: fondo gris → tarjeta blanca con sombra → panel hundido → filas como fichas.
import React from 'react';

export const sombra = 'shadow-[0_1px_2px_rgba(28,28,30,0.04),0_14px_34px_-18px_rgba(28,28,30,0.22)]';
export const tarjeta = `bg-white rounded-[32px] border border-[#ecedf2] ${sombra}`;

/** Icono en un círculo de color. */
export const Chip: React.FC<{ icono: string; color: string; tam?: 'sm' | 'md' }> = ({ icono, color, tam = 'sm' }) => (
  <span className={`shrink-0 rounded-full flex items-center justify-center text-[#1c1c1e] ${tam === 'md' ? 'w-10 h-10' : 'w-8 h-8'}`} style={{ backgroundColor: color }}>
    <span className={`material-symbols-outlined leading-none ${tam === 'md' ? 'text-[21px]' : 'text-[17px]'}`}>{icono}</span>
  </span>
);

/** Cuadro grande de arriba. */
export const Destacado: React.FC<{ titulo: string; valor: string; nota: string; icono: string; fondo: string; tinta?: string; chip: string }> = ({
  titulo,
  valor,
  nota,
  icono,
  fondo,
  tinta = '#1c1c1e',
  chip,
}) => (
  <div
    className="relative overflow-hidden rounded-[30px] px-5 py-5 shadow-[0_18px_36px_-20px_rgba(28,28,30,0.45)]"
    style={{ backgroundColor: fondo, color: tinta }}
  >
    <span aria-hidden className="absolute -right-10 -bottom-16 w-44 h-44 rounded-full opacity-[0.07]" style={{ backgroundColor: tinta }} />
    <div className="relative flex items-start justify-between gap-3">
      <p className="text-[13px] font-semibold opacity-80">{titulo}</p>
      <span className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-[#1c1c1e]" style={{ backgroundColor: chip }}>
        <span className="material-symbols-outlined leading-none text-[20px]">{icono}</span>
      </span>
    </div>
    <p className="relative font-display font-bold text-[clamp(24px,2.3vw,32px)] leading-none mt-1 whitespace-nowrap">{valor}</p>
    <p className="relative text-[11.5px] opacity-75 mt-2">{nota}</p>
  </div>
);

