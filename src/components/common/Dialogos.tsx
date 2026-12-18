import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { escucharDialogos, type Dialogo } from '../../utils/dialogos';

/** Muestra, uno a la vez, los avisos y preguntas pedidos con avisar() / confirmar(). */
export const Dialogos: React.FC = () => {
  const [cola, setCola] = useState<Dialogo[]>([]);
  useEffect(() => escucharDialogos(setCola), []);
  const actual = cola[0];
  if (!actual) return null;
  return createPortal(<Ventana key={actual.id} dialogo={actual} />, document.body);
};

const Ventana: React.FC<{ dialogo: Dialogo }> = ({ dialogo }) => {
  const principal = useRef<HTMLButtonElement>(null);
  const previo = useRef<Element | null>(null);
  const esPregunta = dialogo.tipo === 'confirmar';
  const peligro = !!dialogo.peligro;

  useEffect(() => {
    previo.current = document.activeElement;
    principal.current?.focus();
    return () => {
      if (previo.current instanceof HTMLElement) previo.current.focus();
    };
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        dialogo.responder(false);
      }
    };
    // En fase de captura, para que Escape no cierre también la ventana de atrás
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [dialogo]);

  const icono = esPregunta ? (peligro ? 'delete' : 'help') : peligro ? 'error' : 'info';
  const colorIcono = peligro ? 'bg-[#ffdad6] text-[#d9534f]' : 'bg-[#a6dcd4]/45 text-[#2f7d7d]';
  const titulo = dialogo.titulo ?? (esPregunta ? '¿Seguro?' : 'Aviso');

  return (
    <div
      className="nuno-dialogo-fondo fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-[#1c1c1e]/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && esPregunta) dialogo.responder(false);
      }}
    >
      <div
        role={esPregunta ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={`dlg-t-${dialogo.id}`}
        aria-describedby={`dlg-m-${dialogo.id}`}
        className="nuno-dialogo w-full max-w-[400px] bg-white rounded-3xl p-6 flex flex-col items-center text-center gap-3"
        style={{ boxShadow: '0 24px 60px -16px rgba(14, 28, 46, 0.4)' }}
        onKeyDown={(e) => {
          // Mantener el foco dentro del aviso
          if (e.key !== 'Tab') return;
          const botones = Array.from(e.currentTarget.querySelectorAll('button'));
          const i = botones.indexOf(document.activeElement as HTMLButtonElement);
          e.preventDefault();
          const n = (i + (e.shiftKey ? -1 : 1) + botones.length) % botones.length;
          botones[n]?.focus();
        }}
      >
        <span className={`material-symbols-outlined w-12 h-12 rounded-full flex items-center justify-center text-2xl ${colorIcono}`}>
          {icono}
        </span>
        <h2 id={`dlg-t-${dialogo.id}`} className="text-lg font-semibold text-[#1c1c1e]">
          {titulo}
        </h2>
        <p id={`dlg-m-${dialogo.id}`} className="text-sm text-[#5b6577] whitespace-pre-line leading-relaxed">
          {dialogo.mensaje}
        </p>
        <div className={`w-full mt-2 grid gap-2 ${esPregunta ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {esPregunta && (
            <button
              type="button"
              onClick={() => dialogo.responder(false)}
              className="h-11 rounded-full bg-[#f5f6fa] border border-[#ecedf2] text-sm font-semibold text-[#1c1c1e] hover:bg-[#e8e9ef] cursor-pointer transition-colors"
            >
              {dialogo.cancelar ?? 'Cancelar'}
            </button>
          )}
          <button
            ref={principal}
            type="button"
            onClick={() => dialogo.responder(true)}
            className={`h-11 rounded-full text-sm font-semibold cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 ${
              peligro
                ? 'bg-[#d9534f] text-white hover:bg-[#93000a] focus-visible:ring-[#ffdad6]'
                : 'bg-[#1c1c1e] text-white hover:bg-[#3a3a3e] focus-visible:ring-[#a6dcd4]'
            }`}
          >
            {dialogo.aceptar ?? (esPregunta ? 'Sí, continuar' : 'Entendido')}
          </button>
        </div>
      </div>
    </div>
  );
};
