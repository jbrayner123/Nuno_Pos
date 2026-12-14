import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { guardarBloqueo, leerBloqueo, quedan, registrarFallo, reiniciarBloqueo, segundosQueFaltan, textoEspera } from '../../utils/bloqueoPin';

export const DEFAULT_PIN_FIADOS = '1234';

interface PinGateProps {
  onUnlock: () => void;
  title?: string;
  compact?: boolean;
}

// Asks a cashier for the Fiados PIN (admins set it in Administración)
export const PinGate: React.FC<PinGateProps> = ({ onUnlock, title = 'Fiados', compact = false }) => {
  const { configuracion } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const expected = configuracion?.pin_fiados || DEFAULT_PIN_FIADOS;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Bloqueo tras 5 PIN equivocados
  const [espera, setEspera] = useState(() => segundosQueFaltan(leerBloqueo('fiados'), Date.now()));
  const [restan, setRestan] = useState(5);
  useEffect(() => {
    if (espera <= 0) return;
    const t = setInterval(() => setEspera(segundosQueFaltan(leerBloqueo('fiados'), Date.now())), 1000);
    return () => clearInterval(t);
  }, [espera > 0]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (segundosQueFaltan(leerBloqueo('fiados'), Date.now()) > 0) return;
    if (pin === expected) {
      reiniciarBloqueo('fiados');
      onUnlock();
    } else {
      const estado = registrarFallo(leerBloqueo('fiados'), Date.now());
      guardarBloqueo('fiados', estado);
      setEspera(segundosQueFaltan(estado, Date.now()));
      setRestan(quedan(estado));
      setError(true);
      setPin('');
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className={`bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_10px_28px_-16px_rgba(14,28,46,0.18)] flex flex-col items-center text-center gap-4 mx-auto ${
        compact ? 'p-5 w-full' : 'p-8 w-full max-w-sm mt-6'
      }`}
    >
      <span className="w-14 h-14 rounded-full bg-[#f8db42]/50 text-[#6b5a00] flex items-center justify-center">
        <span className="material-symbols-outlined text-3xl">lock</span>
      </span>
      <div>
        <h3 className="font-display font-bold text-lg text-[#0e1c2e]">{title}</h3>
        <p className="text-sm text-gray-500 mt-0.5">Escribe el PIN para ver los fiados</p>
      </div>
      <form onSubmit={submit} className="w-full flex flex-col gap-3">
        <input
          ref={inputRef}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, ''));
            setError(false);
          }}
          placeholder="••••"
          className={`w-full h-14 rounded-2xl bg-[#f5f7fb] border text-center font-display font-bold text-2xl tracking-[0.5em] text-[#0e1c2e] focus:outline-none focus:bg-white focus:ring-2 ${
            error ? 'border-[#ffb4ab] focus:ring-[#ffdad6]' : 'border-[#e6e9f0] focus:ring-[#86f2e4]'
          }`}
        />
        {espera > 0 ? (
          <p className="text-xs font-semibold text-[#ba1a1a]">Muchos intentos equivocados. Espera {textoEspera(espera)} para intentar de nuevo.</p>
        ) : (
          error && (
            <p className="text-xs font-semibold text-[#ba1a1a]">
              Ese PIN no es. {restan === 1 ? 'Te queda 1 intento' : `Te quedan ${restan} intentos`} antes de una pausa.
            </p>
          )
        )}
        <button
          type="submit"
          disabled={!pin || espera > 0}
          className="w-full py-3 rounded-full bg-[#006a61] hover:bg-[#005049] disabled:bg-gray-300 text-white font-semibold cursor-pointer transition-colors"
        >
          Entrar
        </button>
      </form>
    </div>
  );
};
