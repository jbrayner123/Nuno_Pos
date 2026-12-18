// "Ver las teclas en los botones": ayuda para quien está aprendiendo los atajos.
// Se guarda en este computador y se puede prender o apagar cuando se quiera.
import React, { useSyncExternalStore } from 'react';

const CLAVE = 'nuno_ver_atajos';
const EVENTO = 'nuno:ver-atajos';

/** Por defecto está prendido: al inicio nadie se sabe las teclas. */
export const leerVerAtajos = (): boolean => {
  try {
    return localStorage.getItem(CLAVE) !== 'no';
  } catch {
    return true;
  }
};

export const cambiarVerAtajos = (si: boolean) => {
  try {
    localStorage.setItem(CLAVE, si ? 'si' : 'no');
  } catch {
    /* sin almacenamiento: solo dura esta vez */
  }
  window.dispatchEvent(new Event(EVENTO));
};

const suscribir = (aviso: () => void) => {
  window.addEventListener(EVENTO, aviso);
  window.addEventListener('storage', aviso);
  return () => {
    window.removeEventListener(EVENTO, aviso);
    window.removeEventListener('storage', aviso);
  };
};

export const usarVerAtajos = () => useSyncExternalStore(suscribir, leerVerAtajos, () => true);

/** Etiqueta negra con la tecla. Solo se ve si la ayuda está prendida. */
export const Tecla: React.FC<{ k: string; clara?: boolean; className?: string }> = ({ k, clara = false, className = '' }) => {
  const ver = usarVerAtajos();
  if (!ver) return null;
  return (
    <kbd
      aria-hidden
      data-tecla={k}
      className={`inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-md font-mono text-[10px] font-bold leading-none tracking-wide whitespace-nowrap pointer-events-none select-none ${
        clara ? 'bg-white text-[#1c1c1e]' : 'bg-[#1c1c1e] text-white'
      } ${className}`}
    >
      {k}
    </kbd>
  );
};

/** Interruptor para prender o apagar la ayuda. */
export const InterruptorAtajos: React.FC<{ compacto?: boolean }> = ({ compacto = false }) => {
  const ver = usarVerAtajos();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ver}
      onClick={() => cambiarVerAtajos(!ver)}
      title={ver ? 'Ocultar las teclas de los botones' : 'Mostrar las teclas en los botones'}
      className={`flex items-center gap-2.5 cursor-pointer rounded-full transition-colors ${
        compacto ? 'h-11 pl-4 pr-2 bg-white hover:bg-[#ecedf2]' : 'h-12 pl-4 pr-2.5 bg-[#f5f6fa] hover:bg-[#ecedf2] w-full justify-between'
      }`}
    >
      <span className="flex items-center gap-2 text-[15px] font-semibold text-[#1c1c1e] whitespace-nowrap">
        <span className="material-symbols-outlined text-lg">keyboard</span>
        {compacto ? 'Atajos' : 'Mostrar las teclas en los botones'}
      </span>
      <span className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${ver ? 'bg-[#489898]' : 'bg-[#c9cad2]'}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-[left] ${ver ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
};
