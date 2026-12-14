import React, { useState, useRef, useEffect } from 'react';

interface NeoTimePickerProps {
  value: string; // HH:mm in 24h format (e.g. "09:00" or "14:30")
  onChange: (timeStr: string) => void;
  className?: string;
}

// Horario de la tienda: de 9 a. m. a 5 p. m. (la última cita empieza a las 4:30)
const SPA_PRESETS = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30',
];

export const NeoTimePicker: React.FC<NeoTimePickerProps> = ({
  value,
  onChange,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Format 24h "HH:mm" to 12h display e.g. "10:00 a. m."
  const formatDisplay = (hhmm: string) => {
    if (!hhmm) return '10:00 a. m.';
    const [hStr, mStr] = hhmm.split(':');
    let h = parseInt(hStr, 10);
    const m = mStr || '00';
    if (isNaN(h)) return hhmm;
    const isPm = h >= 12;
    if (h === 0) h = 12;
    else if (h > 12) h -= 12;
    const hFormatted = String(h).padStart(2, '0');
    return `${hFormatted}:${m} ${isPm ? 'p. m.' : 'a. m.'}`;
  };

  // Click outside to close
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectPreset = (t: string) => {
    onChange(t);
    setIsOpen(false);
  };

  // Parse current 24h into parts for custom adjustment
  const [h24, m24] = (value || '10:00').split(':').map((v) => parseInt(v, 10) || 0);
  const isPm = h24 >= 12;
  const current12h = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24;

  const setManualTime = (new12h: number, newMin: number, newPm: boolean) => {
    let final24 = new12h;
    if (newPm) {
      if (final24 < 12) final24 += 12;
    } else {
      if (final24 === 12) final24 = 0;
    }
    const hStr = String(final24).padStart(2, '0');
    const mStr = String(newMin).padStart(2, '0');
    onChange(`${hStr}:${mStr}`);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full h-11 bg-[#FBFBF9] border-2 border-[#0e1c2e] px-3 font-mono text-xs flex items-center justify-between gap-2 cursor-pointer transition-all box-border ${
          isOpen ? 'ring-2 ring-[#006a61] bg-white' : 'hover:bg-white'
        }`}
      >
        <div className="flex items-center gap-2 truncate">
          <span className="material-symbols-outlined text-base text-[#006a61] shrink-0">
            schedule
          </span>
          <span className="font-bold text-[#0e1c2e] truncate">
            {formatDisplay(value)}
          </span>
        </div>
        <span
          className={`material-symbols-outlined text-base text-gray-500 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        >
          expand_more
        </span>
      </button>

      {/* Neobrutalist Popover Time Selector */}
      {isOpen && (
        <div className="absolute z-50 top-full right-0 mt-1 w-[290px] bg-white border-[3px] border-[#0e1c2e] neo-shadow-lg p-3 font-mono select-none">
          {/* Manual Fine-tune Header */}
          <div className="bg-[#f0f3ff] border-2 border-[#0e1c2e] p-2.5 mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-black">
              {/* Hour selector */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextH = current12h === 1 ? 12 : current12h - 1;
                    setManualTime(nextH, m24, isPm);
                  }}
                  className="w-5 h-5 bg-white border border-[#0e1c2e] flex items-center justify-center hover:bg-[#86f2e4] cursor-pointer"
                >
                  -
                </button>
                <span className="w-6 text-center font-black text-sm">
                  {String(current12h).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextH = current12h === 12 ? 1 : current12h + 1;
                    setManualTime(nextH, m24, isPm);
                  }}
                  className="w-5 h-5 bg-white border border-[#0e1c2e] flex items-center justify-center hover:bg-[#86f2e4] cursor-pointer"
                >
                  +
                </button>
              </div>

              <span>:</span>

              {/* Minute selector */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextM = m24 < 15 ? 45 : m24 - 15;
                    setManualTime(current12h, nextM, isPm);
                  }}
                  className="w-5 h-5 bg-white border border-[#0e1c2e] flex items-center justify-center hover:bg-[#86f2e4] cursor-pointer"
                >
                  -
                </button>
                <span className="w-6 text-center font-black text-sm">
                  {String(m24).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextM = m24 >= 45 ? 0 : m24 + 15;
                    setManualTime(current12h, nextM, isPm);
                  }}
                  className="w-5 h-5 bg-white border border-[#0e1c2e] flex items-center justify-center hover:bg-[#86f2e4] cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* AM / PM toggle */}
            <div className="flex border-2 border-[#0e1c2e] overflow-hidden text-[10px] font-black">
              <button
                type="button"
                onClick={() => setManualTime(current12h, m24, false)}
                className={`px-2 py-1 cursor-pointer transition-colors ${
                  !isPm ? 'bg-[#006a61] text-white' : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                }`}
              >
                AM
              </button>
              <button
                type="button"
                onClick={() => setManualTime(current12h, m24, true)}
                className={`px-2 py-1 cursor-pointer transition-colors border-l border-[#0e1c2e] ${
                  isPm ? 'bg-[#006a61] text-white' : 'bg-white hover:bg-gray-100 text-[#0e1c2e]'
                }`}
              >
                PM
              </button>
            </div>
          </div>

          {/* Quick Pet Spa Presets Grid */}
          <div className="mb-2">
            <span className="text-[10px] font-bold text-gray-500 uppercase block mb-1.5">
              Horarios Comunes de Spa:
            </span>
            <div className="grid grid-cols-3 gap-1 max-h-48 overflow-y-auto pr-0.5">
              {SPA_PRESETS.map((t) => {
                const isSelected = value === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleSelectPreset(t)}
                    className={`py-1.5 px-1 border-2 border-[#0e1c2e] text-[11px] font-bold cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[#006a61] text-white neo-shadow-xs font-black'
                        : 'bg-[#FBFBF9] hover:bg-[#86f2e4] hover:text-[#00201d] text-[#0e1c2e]'
                    }`}
                  >
                    {formatDisplay(t)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="pt-2 border-t-2 border-[#0e1c2e]/15 flex items-center justify-between text-[11px]">
            <span className="text-gray-400 font-bold text-[10px]">
              {formatDisplay(value)}
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-[#006a61] hover:underline font-bold cursor-pointer"
            >
              Listo
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
