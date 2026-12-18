import React, { useCallback, useRef, useState } from 'react';
import { Flotante } from './Flotante';

export interface NeoSelectOption {
  value: string;
  label: string;
}

interface NeoSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: NeoSelectOption[];
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  icon?: string;
  id?: string;
}

/**
 * Styled replacement for the native <select>, so dropdowns match the app
 * instead of showing the operating system's look.
 */
export const NeoSelect: React.FC<NeoSelectProps> = ({
  value,
  onChange,
  options,
  className = '',
  size = 'md',
  icon,
  id,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [ancho, setAncho] = useState(180);
  const botonRef = useRef<HTMLButtonElement>(null);
  const cerrar = useCallback(() => setIsOpen(false), []);
  const abrirOCerrar = () => {
    if (!isOpen && botonRef.current) setAncho(Math.max(180, botonRef.current.offsetWidth));
    setIsOpen(!isOpen);
  };

  const selected = options.find((o) => o.value === value);
  const heightClass = size === 'sm' ? 'h-9 text-xs px-3 bg-[#f5f6fa]' : size === 'lg' ? 'h-14 text-[15px] px-5 bg-white border-transparent' : 'h-11 text-sm px-4 bg-[#f5f6fa]';

  return (
    <div className={`relative ${className}`}>
      <button
        ref={botonRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={abrirOCerrar}
        className={`w-full ${heightClass} rounded-full border border-[#ecedf2] font-medium text-[#1c1c1e] flex items-center justify-between gap-2 cursor-pointer transition-all hover:bg-white ${
          isOpen ? 'bg-white ring-2 ring-[#a6dcd4]' : ''
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          {icon && <span className="material-symbols-outlined text-xl text-[#1c1c1e] shrink-0">{icon}</span>}
          <span className="truncate">{selected?.label ?? ''}</span>
        </span>
        <span
          className={`material-symbols-outlined text-base text-gray-500 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        >
          expand_more
        </span>
      </button>

      {/* El menú se dibuja encima de todo, así ninguna barra ni tarjeta lo tapa */}
      <Flotante ancla={botonRef} abierto={isOpen} onCerrar={cerrar} ancho={ancho} relleno="p-1.5" rol="listbox">
        <div className="max-h-64 overflow-y-auto">
          {options.map((o) => {
            const isSelected = o.value === value;
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  onChange(o.value);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#a6dcd4]/35 text-[#1c1c1e] font-semibold'
                    : 'text-[#1c1c1e] hover:bg-[#f2f3f8]'
                }`}
              >
                <span>{o.label}</span>
                {isSelected && (
                  <span className="material-symbols-outlined text-base text-[#2f7d7d]">check</span>
                )}
              </button>
            );
          })}
        </div>
      </Flotante>
    </div>
  );
};
