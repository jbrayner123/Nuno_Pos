import React, { useState, useRef, useEffect } from 'react';

interface NeoDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  className?: string;
  minDate?: string;
}

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const DAY_LABELS = ['DO', 'LU', 'MA', 'MI', 'JU', 'VI', 'SA'];

export const NeoDatePicker: React.FC<NeoDatePickerProps> = ({
  value,
  onChange,
  className = '',
  minDate,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Parse current value or fallback to today
  const parseDate = (str: string): Date => {
    if (!str) return new Date();
    const [y, m, d] = str.split('-').map(Number);
    if (!y || !m || !d) return new Date();
    return new Date(y, m - 1, d);
  };

  const selectedDate = parseDate(value);
  const [viewYear, setViewYear] = useState(() => selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => selectedDate.getMonth());

  // Keep view in sync when value changes externally
  useEffect(() => {
    const d = parseDate(value);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }, [value]);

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

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0 is Sunday
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const m = String(viewMonth + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    const dateStr = `${viewYear}-${m}-${d}`;
    onChange(dateStr);
    setIsOpen(false);
  };

  const handleSelectToday = () => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    onChange(`${y}-${m}-${d}`);
    setViewYear(y);
    setViewMonth(today.getMonth());
    setIsOpen(false);
  };

  // Format label for display
  const formatDisplay = (str: string) => {
    if (!str) return 'Seleccionar fecha';
    const [y, m, d] = str.split('-').map(Number);
    if (!y || !m || !d) return str;
    const dateObj = new Date(y, m - 1, d);
    const dayName = dateObj.toLocaleDateString('es-ES', { weekday: 'short' });
    const capitalizedDay = dayName.charAt(0).toUpperCase() + dayName.slice(1);
    return `${capitalizedDay}, ${d} ${MONTH_NAMES[m - 1].slice(0, 3)} ${y}`;
  };

  const todayStr = (() => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  })();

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
            calendar_month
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

      {/* Neobrutalist Popover Calendar */}
      {isOpen && (
        <div className="absolute z-50 top-full left-0 mt-1 w-[280px] bg-white border-[3px] border-[#0e1c2e] neo-shadow-lg p-3 font-mono select-none">
          {/* Header Month / Year & Navigation */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b-2 border-[#0e1c2e]/15">
            <button
              type="button"
              onClick={prevMonth}
              className="w-7 h-7 bg-white hover:bg-[#86f2e4] border-2 border-[#0e1c2e] flex items-center justify-center cursor-pointer font-black transition-colors"
              title="Mes anterior"
            >
              <span className="material-symbols-outlined text-sm">chevron_left</span>
            </button>

            <div className="text-center">
              <span className="font-headline font-black text-xs uppercase text-[#0e1c2e] tracking-tight block">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </span>
            </div>

            <button
              type="button"
              onClick={nextMonth}
              className="w-7 h-7 bg-white hover:bg-[#86f2e4] border-2 border-[#0e1c2e] flex items-center justify-center cursor-pointer font-black transition-colors"
              title="Mes siguiente"
            >
              <span className="material-symbols-outlined text-sm">chevron_right</span>
            </button>
          </div>

          {/* Days of week header */}
          <div className="grid grid-cols-7 gap-1 mb-1 text-center">
            {DAY_LABELS.map((d) => (
              <span
                key={d}
                className="text-[10px] font-bold text-[#0e1c2e]/60 py-0.5"
              >
                {d}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {/* Prev month fill days */}
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => {
              const dayNum = daysInPrevMonth - firstDayOfWeek + idx + 1;
              return (
                <div
                  key={`prev-${idx}`}
                  className="w-8 h-8 flex items-center justify-center text-[11px] text-gray-300 font-medium"
                >
                  {dayNum}
                </div>
              );
            })}

            {/* Current month days */}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const mStr = String(viewMonth + 1).padStart(2, '0');
              const dStr = String(day).padStart(2, '0');
              const cellDateStr = `${viewYear}-${mStr}-${dStr}`;
              const isSelected = cellDateStr === value;
              const isToday = cellDateStr === todayStr;

              return (
                <button
                  key={`day-${day}`}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[#006a61] text-white border-2 border-[#0e1c2e] neo-shadow-xs font-black'
                      : isToday
                      ? 'bg-[#86f2e4] text-[#00201d] border-2 border-[#0e1c2e] font-black'
                      : 'hover:bg-[#f0f3ff] text-[#0e1c2e]'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Bottom Bar: Quick "Hoy" & Close */}
          <div className="mt-3 pt-2 border-t-2 border-[#0e1c2e]/15 flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={handleSelectToday}
              className="text-[#006a61] hover:underline font-bold flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-xs">today</span>
              <span>Ir a Hoy</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-gray-500 hover:text-[#0e1c2e] hover:underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
