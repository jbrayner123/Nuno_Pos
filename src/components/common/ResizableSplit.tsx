import React, { useRef, useState } from 'react';

interface ResizableSplitProps {
  left: React.ReactNode;
  right: React.ReactNode;
  /** localStorage key used to remember the width chosen by the user */
  storageKey: string;
  defaultRightWidth?: number;
  minRightWidth?: number;
  minLeftWidth?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Two panes side by side with a draggable divider (like browser side panels).
 * Below the lg breakpoint the panes stack vertically and the divider hides.
 */
export const ResizableSplit: React.FC<ResizableSplitProps> = ({
  left,
  right,
  storageKey,
  defaultRightWidth = 380,
  minRightWidth = 280,
  minLeftWidth = 360,
  className = '',
  style,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [rightWidth, setRightWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved > 0) return saved;
    } catch {
      // ignore
    }
    return defaultRightWidth;
  });

  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightWidth;
    const containerWidth = containerRef.current?.getBoundingClientRect().width ?? 0;
    const maxRight = Math.max(minRightWidth, containerWidth - minLeftWidth);
    let latest = startWidth;
    setIsDragging(true);

    const handleMove = (ev: PointerEvent) => {
      latest = Math.min(Math.max(startWidth - (ev.clientX - startX), minRightWidth), maxRight);
      setRightWidth(latest);
    };
    const handleUp = () => {
      setIsDragging(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      try {
        localStorage.setItem(storageKey, String(Math.round(latest)));
      } catch {
        // ignore
      }
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleReset = () => {
    setRightWidth(defaultRightWidth);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  if (!right) {
    return (
      <div className={className} style={style}>
        {left}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`flex flex-col lg:flex-row gap-5 lg:gap-0 ${isDragging ? 'select-none cursor-col-resize' : ''} ${className}`}
      style={{ ...style, ['--split-right' as string]: `${rightWidth}px` }}
    >
      <div className="flex-1 min-w-0 min-h-0">{left}</div>

      <div
        role="separator"
        aria-orientation="vertical"
        title="Arrastra para cambiar el tamaño (doble clic para volver al tamaño normal)"
        onPointerDown={handlePointerDown}
        onDoubleClick={handleReset}
        className="hidden lg:flex w-5 shrink-0 cursor-col-resize items-center justify-center group touch-none"
      >
        <span
          className={`w-1.5 h-16 rounded-full transition-colors ${
            isDragging ? 'bg-[#1c1c1e]' : 'bg-[#dfe0e8] group-hover:bg-[#a6dcd4]'
          }`}
        />
      </div>

      <div className="min-w-0 min-h-0 lg:w-[var(--split-right)] lg:max-w-[70%] lg:shrink-0">{right}</div>
    </div>
  );
};
