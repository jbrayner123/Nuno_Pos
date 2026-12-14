import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../../context/AppContext';
import nunoLogo from '../../assets/nuno-logo.png';
import { WindowControls } from '../common/WindowControls';
import { guardarBloqueo, leerBloqueo, quedan, registrarFallo, reiniciarBloqueo, segundosQueFaltan, textoEspera } from '../../utils/bloqueoPin';

export const LoginView: React.FC = () => {
  const { login } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Bloqueo tras 5 intentos equivocados (se cuenta en este computador)
  const [espera, setEspera] = useState(() => segundosQueFaltan(leerBloqueo('login'), Date.now()));
  useEffect(() => {
    if (espera <= 0) return;
    const t = setInterval(() => setEspera(segundosQueFaltan(leerBloqueo('login'), Date.now())), 1000);
    return () => clearInterval(t);
  }, [espera > 0]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (segundosQueFaltan(leerBloqueo('login'), Date.now()) > 0) return;
    setErrorMsg('');
    setIsLoading(true);

    setTimeout(() => {
      const ok = login(username, password);
      setIsLoading(false);
      if (ok) {
        reiniciarBloqueo('login');
        return;
      }
      const estado = registrarFallo(leerBloqueo('login'), Date.now());
      guardarBloqueo('login', estado);
      const seg = segundosQueFaltan(estado, Date.now());
      setPassword('');
      if (seg > 0) {
        setEspera(seg);
        setErrorMsg('Demasiados intentos equivocados. Por seguridad, espera un momento.');
      } else {
        const n = quedan(estado);
        setErrorMsg(`Usuario o PIN incorrectos. ${n === 1 ? 'Te queda 1 intento' : `Te quedan ${n} intentos`} antes de una pausa.`);
      }
    }, 280);
  };

  return (
    <div className="min-h-screen bg-[#fbcfe8] flex items-center justify-center p-4 md:p-8 relative overflow-hidden font-body selection:bg-[#86f2e4] selection:text-[#0e1c2e]">
      {/* Window Controls at top right */}
      <div className="fixed top-3 right-4 z-[60] pointer-events-auto">
        <WindowControls />
      </div>

      {/* Decorative Neobrutalist Background Accents */}
      <div
        className="absolute inset-0 opacity-15 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(#0e1c2e 2px, transparent 2px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Floating Geometric Badges (No emojis, strictly icons) */}
      <motion.div
        initial={{ opacity: 0, scale: 0.8, rotate: -20 }}
        animate={{ opacity: 1, scale: 1, rotate: -12 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.1 }}
        className="hidden lg:block absolute top-12 left-16 z-0"
      >
        <div className="bg-[#f8db42] border-[3px] border-[#0e1c2e] neo-shadow p-4 transform hover:rotate-0 transition-transform">
          <div className="flex items-center gap-2 font-display font-black text-sm uppercase">
            <span className="material-symbols-outlined text-lg">pets</span>
            <span>NUNO Pet Shop</span>
          </div>
          <p className="text-xs font-mono text-[#0e1c2e]/70 mt-1">Todo en un solo lugar</p>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, scale: 0.8, rotate: 20 }}
        animate={{ opacity: 1, scale: 1, rotate: 8 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.2 }}
        className="hidden lg:block absolute bottom-12 right-16 z-0"
      >
        <div className="bg-[#86f2e4] border-[3px] border-[#0e1c2e] neo-shadow p-4 transform hover:rotate-0 transition-transform">
          <div className="flex items-center gap-2 font-display font-black text-sm uppercase">
            <span className="material-symbols-outlined text-lg">point_of_sale</span>
            <span>Caja & Agenda</span>
          </div>
          <p className="text-xs font-mono text-[#0e1c2e]/70 mt-1">Ventas y fiados al día</p>
        </div>
      </motion.div>

      {/* Main Login Card with Spring Motion */}
      <motion.div
        initial={{ opacity: 0, y: 35, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24, mass: 0.8 }}
        className="w-full max-w-md bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-6 sm:p-8 relative z-10"
      >
        {/* Top Brand Header with Official NUNO Logo replacing the rabbit */}
        <div className="flex justify-between items-center mb-6">
          {/* Left: Official NUNO Icon in the pink card */}
          <motion.div
            whileHover={{ scale: 1.1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 350, damping: 15 }}
            className="w-16 h-16 sm:w-20 sm:h-20 bg-[#fbcfe8] border-[3px] border-[#0e1c2e] neo-shadow-sm -rotate-6 overflow-hidden flex items-center justify-center cursor-pointer flex-shrink-0"
            title="NUNO Pet Shop"
          >
            <img
              src={nunoLogo}
              alt="NUNO Pet Shop"
              className="w-full h-full object-cover [image-rendering:pixelated]"
            />
          </motion.div>

          {/* Center: Brand Title */}
          <div className="text-center px-2">
            <div className="inline-flex items-center justify-center gap-2 bg-[#f0f3ff] border-2 border-[#0e1c2e] px-3.5 py-1 neo-shadow-sm mb-1">
              <span className="material-symbols-outlined fill-1 text-[#006a61] text-xl">
                pets
              </span>
              <span className="font-display font-black text-2xl tracking-tighter text-[#0e1c2e]">
                NUNO
              </span>
            </div>
            <p className="font-headline font-extrabold text-[#765469] text-xs uppercase tracking-wider">
              Pet Shop · Gestión
            </p>
          </div>

          {/* Right: Yellow Paw Badge */}
          <motion.div
            whileHover={{ scale: 1.1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 350, damping: 15 }}
            className="w-16 h-16 sm:w-20 sm:h-20 bg-[#f8db42] border-[3px] border-[#0e1c2e] neo-shadow-sm rotate-6 flex items-center justify-center text-[#0e1c2e] cursor-pointer flex-shrink-0"
            title="Huella Pet Shop"
          >
            <span className="material-symbols-outlined text-3xl font-black">
              pets
            </span>
          </motion.div>
        </div>

        {/* Error message banner */}
        <AnimatePresence>
          {(errorMsg || espera > 0) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-4 p-3 bg-[#ffdad6] border-2 border-[#ba1a1a] text-[#ba1a1a] text-xs font-mono font-bold flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-base">error</span>
              <span>
                {errorMsg || 'Hubo muchos intentos equivocados.'}
                {espera > 0 && <> Podrás intentar de nuevo en {textoEspera(espera)}.</>}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Username Input */}
          <div className="flex flex-col gap-1.5">
            <label className="font-mono text-xs uppercase font-bold text-[#0e1c2e]">
              Usuario
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#0e1c2e]/60 text-lg">
                person
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="Tu usuario o correo"
                className="w-full bg-[#f9f9ff] border-[3px] border-[#0e1c2e] p-3 pl-10 text-sm font-semibold focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#006a61] transition-all"
              />
            </div>
          </div>

          {/* Password Input */}
          <div className="flex flex-col gap-1.5">
            <label className="font-mono text-xs uppercase font-bold text-[#0e1c2e]">
              PIN
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#0e1c2e]/60 text-lg">
                lock
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="current-password"
                pattern="[0-9]{4}"
                maxLength={4}
                title="Tu PIN de 4 números"
                value={password}
                onChange={(e) => setPassword(e.target.value.replace(/\D/g, '').slice(0, 4))}
                required
                placeholder="PIN de 4 números"
                className="w-full bg-[#f9f9ff] border-[3px] border-[#0e1c2e] p-3 pl-10 pr-10 text-sm font-semibold focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#006a61] transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#0e1c2e]/60 hover:text-[#0e1c2e] cursor-pointer"
                title={showPassword ? 'Ocultar PIN' : 'Ver PIN'}
              >
                <span className="material-symbols-outlined text-lg">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={isLoading || espera > 0}
            className="disabled:opacity-60 disabled:cursor-not-allowed mt-3 w-full bg-[#006a61] hover:bg-[#005049] text-white border-[3px] border-[#0e1c2e] neo-shadow py-3.5 px-4 font-headline font-black text-sm tracking-wide uppercase flex items-center justify-center gap-2 cursor-pointer transition-all active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            {isLoading ? (
              <span className="material-symbols-outlined animate-spin text-lg">sync</span>
            ) : (
              <>
                <span>Entrar</span>
                <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </>
            )}
          </motion.button>
        </form>
      </motion.div>
    </div>
  );
};
