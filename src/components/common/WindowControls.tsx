import React, { useState, useEffect } from 'react';
import { alEvento, pide } from '../../puente';

export const WindowControls: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [isMax, setIsMax] = useState(false);
  useEffect(() => alEvento<boolean>('ventana:maximizada', setIsMax), []);
  useEffect(() => void pide<{ maximizada?: boolean }>('ventana/estado').then((r) => setIsMax(Boolean(r.maximizada))), []);
  const handleMinimize = () => void pide('ventana/minimizar');
  const handleMaximize = () => void pide('ventana/maximizar');
  const handleClose = () => void pide('ventana/cerrar');

  return (
    <div
      className={`flex items-center gap-1.5 select-none ${className}`}
    >
      {/* Minimizar (-) */}
      <button
        type="button"
        onClick={handleMinimize}
        className="w-7 h-7 rounded-full bg-white hover:bg-[#a6dcd4] text-[#1c1c1e] border border-[#ecedf2] flex items-center justify-center shadow-sm cursor-pointer transition-all"
        title="Minimizar ventana"
      >
        <span className="material-symbols-outlined text-[15px] font-bold">remove</span>
      </button>

      {/* Maximizar / Restaurar (Pantalla completa / encoger) */}
      <button
        type="button"
        onClick={handleMaximize}
        className="w-7 h-7 rounded-full bg-white hover:bg-[#f6d066] text-[#1c1c1e] border border-[#ecedf2] flex items-center justify-center shadow-sm cursor-pointer transition-all"
        title={isMax ? 'Restaurar tamaño (encoger)' : 'Pantalla completa (maximizar)'}
      >
        <span className="material-symbols-outlined text-[15px] font-bold">
          {isMax ? 'filter_none' : 'crop_square'}
        </span>
      </button>

      {/* Cerrar aplicación (X) */}
      <button
        type="button"
        onClick={handleClose}
        className="w-7 h-7 rounded-full bg-white hover:bg-[#d9534f] hover:text-white text-[#d9534f] border border-[#ecedf2] flex items-center justify-center shadow-sm cursor-pointer transition-all"
        title="Cerrar aplicación"
      >
        <span className="material-symbols-outlined text-[15px] font-black">close</span>
      </button>
    </div>
  );
};
