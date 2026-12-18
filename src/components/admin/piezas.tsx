// Piezas comunes de las tarjetas de Administración.
import React from 'react';

export { tarjeta } from '../cuadre/piezasVisuales';

export const TituloTarjeta: React.FC<{ icono: string; texto: string; tinte: string; extra?: React.ReactNode }> = ({ icono, texto, tinte, extra }) => (
  <div className="flex items-center justify-between gap-3">
    <div className="flex items-center gap-3 min-w-0">
      <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tinte}`}>
        <span className="material-symbols-outlined text-xl">{icono}</span>
      </span>
      <h3 className="font-display font-bold text-[17px] text-[#1c1c1e] truncate">{texto}</h3>
    </div>
    {extra}
  </div>
);
