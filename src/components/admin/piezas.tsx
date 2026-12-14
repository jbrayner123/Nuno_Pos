// Piezas comunes de las tarjetas de Administración.
import React from 'react';

export const tarjeta =
  'bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_1px_2px_rgba(14,28,46,0.04),0_10px_28px_-16px_rgba(14,28,46,0.18)]';

export const TituloTarjeta: React.FC<{ icono: string; texto: string; tinte: string; extra?: React.ReactNode }> = ({ icono, texto, tinte, extra }) => (
  <div className="flex items-center justify-between gap-3">
    <div className="flex items-center gap-3 min-w-0">
      <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tinte}`}>
        <span className="material-symbols-outlined text-xl">{icono}</span>
      </span>
      <h3 className="font-display font-bold text-base text-[#0e1c2e] truncate">{texto}</h3>
    </div>
    {extra}
  </div>
);
