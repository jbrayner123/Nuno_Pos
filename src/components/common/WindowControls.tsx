import React, { useState, useEffect } from 'react';
import { confirmar } from '../../utils/dialogos';

export const WindowControls: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [isMax, setIsMax] = useState(false);
  const isElectron = typeof window !== 'undefined' && Boolean((window as any).electronAPI?.isElectron);

  useEffect(() => {
    if (isElectron && (window as any).electronAPI?.onMaximizeChange) {
      const cleanup = (window as any).electronAPI.onMaximizeChange((maximized: boolean) => {
        setIsMax(maximized);
      });
      return () => {
        if (typeof cleanup === 'function') cleanup();
      };
    } else if (!isElectron) {
      const handleFsChange = () => setIsMax(Boolean(document.fullscreenElement));
      document.addEventListener('fullscreenchange', handleFsChange);
      return () => document.removeEventListener('fullscreenchange', handleFsChange);
    }
  }, [isElectron]);

  const handleMinimize = () => {
    if (isElectron) {
      (window as any).electronAPI.minimize();
    }
  };

  const handleMaximize = () => {
    if (isElectron) {
      (window as any).electronAPI.maximize();
      setIsMax(!isMax);
    } else {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
        setIsMax(true);
      } else {
        document.exitFullscreen().catch(() => {});
        setIsMax(false);
      }
    }
  };

  const handleClose = async () => {
    if (isElectron) {
      (window as any).electronAPI.close();
    } else {
      if (await confirmar('Se cerrará el programa.', { titulo: '¿Cerrar NUNO Pet Shop?', aceptar: 'Cerrar' })) {
        window.close();
      }
    }
  };

  return (
    <div
      className={`flex items-center gap-1.5 select-none ${className}`}
      style={{ WebkitAppRegion: 'no-drag' } as any}
    >
      {/* Minimizar (-) */}
      <button
        type="button"
        onClick={handleMinimize}
        className="w-7 h-7 rounded-full bg-white hover:bg-[#86f2e4] text-[#0e1c2e] border border-[#e6e9f0] flex items-center justify-center shadow-sm cursor-pointer transition-all"
        title="Minimizar ventana"
      >
        <span className="material-symbols-outlined text-[15px] font-bold">remove</span>
      </button>

      {/* Maximizar / Restaurar (Pantalla completa / encoger) */}
      <button
        type="button"
        onClick={handleMaximize}
        className="w-7 h-7 rounded-full bg-white hover:bg-[#f8db42] text-[#0e1c2e] border border-[#e6e9f0] flex items-center justify-center shadow-sm cursor-pointer transition-all"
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
        className="w-7 h-7 rounded-full bg-white hover:bg-[#ba1a1a] hover:text-white text-[#ba1a1a] border border-[#e6e9f0] flex items-center justify-center shadow-sm cursor-pointer transition-all"
        title="Cerrar aplicación"
      >
        <span className="material-symbols-outlined text-[15px] font-black">close</span>
      </button>
    </div>
  );
};
