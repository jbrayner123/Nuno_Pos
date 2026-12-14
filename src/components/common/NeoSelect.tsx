import React, { useEffect, useRef, useState } from 'react';

export interface NeoSelectOption {
  value: string;
  label: string;
}

interface NeoSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: NeoSelectOption[];
  className?: string;
  size?: 'sm' | 'md';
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
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Close only the dropdown, not the window that contains it
        e.stopPropagation();
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  const selected = options.find((o) => o.value === value);
  const heightClass = size === 'sm' ? 'h-9 text-xs px-3' : 'h-11 text-sm px-4';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full ${heightClass} rounded-xl bg-[#f5f7fb] border border-[#e6e9f0] font-medium text-[#0e1c2e] flex items-center justify-between gap-2 cursor-pointer transition-all hover:bg-white ${
          isOpen ? 'bg-white ring-2 ring-[#86f2e4]' : ''
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          {icon && <span className="material-symbols-outlined text-base text-[#006a61] shrink-0">{icon}</span>}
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

      {isOpen && (
        <div className="absolute z-[80] left-0 right-0 top-full mt-2 min-w-[180px] bg-white rounded-2xl border border-[#eef0f5] shadow-[0_18px_40px_-12px_rgba(14,28,46,0.25)] p-1.5 max-h-64 overflow-y-auto">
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
                    ? 'bg-[#86f2e4]/35 text-[#00201d] font-semibold'
                    : 'text-[#0e1c2e] hover:bg-[#f0f3ff]'
                }`}
              >
                <span>{o.label}</span>
                {isSelected && (
                  <span className="material-symbols-outlined text-base text-[#006a61]">check</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
