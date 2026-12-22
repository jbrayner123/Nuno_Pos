import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../../context/AppContext';
import nunoLogo from '../../assets/nuno-logo.webp';
import { WindowControls } from '../common/WindowControls';
import { guardarBloqueo, leerBloqueo, quedan, registrarFallo, reiniciarBloqueo, segundosQueFaltan, textoEspera } from '../../utils/bloqueoPin';

export const LoginView: React.FC = () => {
  const { login, productos } = useApp();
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

  // Fotos de productos girando alrededor del logo (si el inventario tiene fotos)
  const fotos = productos.filter((p) => p.activo && p.imagen_url).slice(0, 5);
  const ORBITA = [
    { x: -150, y: -110, t: 92 },
    { x: 10, y: -205, t: 64 },
    { x: 170, y: -130, t: 80 },
    { x: -175, y: 130, t: 72 },
    { x: 205, y: 120, t: 86 },
  ];
  const FONDO = ['pets', 'shopping_bag', 'sell', 'receipt_long'];

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] font-body relative selection:bg-[#a6dcd4] selection:text-[#1c1c1e]">
      <div className="fixed top-3 right-4 z-[60] pointer-events-auto">
        <WindowControls />
      </div>

      {/* Lado de la tienda: menta, huellitas y productos */}
      <div className="hidden lg:flex relative overflow-hidden bg-gradient-to-b from-[#b6e2dc] to-[#97d2c9] flex-col items-center justify-center px-10 py-12">
        <div className="absolute inset-0 grid grid-cols-8 auto-rows-[110px] place-items-center pointer-events-none" aria-hidden="true">
          {Array.from({ length: 64 }, (_, i) => (
            <span key={i} className="material-symbols-outlined text-white/45 text-[34px]" style={{ transform: `rotate(${(i * 37) % 40 - 20}deg)` }}>
              {FONDO[(i + Math.floor(i / 8)) % FONDO.length]}
            </span>
          ))}
        </div>

        <div className="relative w-[480px] h-[420px] flex items-center justify-center">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 18 }}
            className="relative z-10 w-64 h-64 rounded-full bg-[#fadadd] overflow-hidden shadow-[0_24px_50px_-18px_rgba(28,28,30,0.45)]"
          >
            <img src={nunoLogo} alt="NUNO Pet Shop" className="w-full h-full object-cover [image-rendering:pixelated]" />
          </motion.div>
          <motion.div className="absolute inset-0" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 90, ease: 'linear' }}>
            {fotos.map((p, i) => (
              <motion.div
                key={p.id}
                className="absolute left-1/2 top-1/2 rounded-full bg-white shadow-lg overflow-hidden flex items-center justify-center p-2"
                style={{ width: ORBITA[i].t, height: ORBITA[i].t, marginLeft: ORBITA[i].x - ORBITA[i].t / 2, marginTop: ORBITA[i].y - ORBITA[i].t / 2 }}
                animate={{ rotate: -360 }}
                transition={{ repeat: Infinity, duration: 90, ease: 'linear' }}
              >
                <img src={p.imagen_url} alt="" className="w-full h-full object-contain" />
              </motion.div>
            ))}
          </motion.div>
          <span className="material-symbols-outlined absolute left-2 top-[46%] text-white text-5xl -rotate-12" aria-hidden="true">pets</span>
          <span className="material-symbols-outlined absolute right-2 top-[40%] text-white text-5xl rotate-12" aria-hidden="true">pets</span>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, rotate: -8 }}
            transition={{ delay: 0.3 }}
            className="absolute -left-10 bottom-6 z-20 bg-[#f6d066] rounded-full pl-4 pr-6 py-2.5 font-display font-bold text-lg text-[#1c1c1e] flex items-center gap-2 shadow-md"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white" />
            $ 8.500
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, rotate: 4 }}
            transition={{ delay: 0.45 }}
            className="absolute -right-12 -bottom-6 z-20 w-56 bg-white rounded-[22px] p-4 shadow-xl text-[#1c1c1e]"
          >
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <span className="material-symbols-outlined text-lg">receipt_long</span>
              Venta 211226-042
            </p>
            <div className="border-t border-dashed border-[#dfe0e8] my-2" />
            <p className="flex justify-between text-xs text-[#6e6e76]"><span>2 × Dog Chow</span><span className="font-semibold text-[#1c1c1e]">$ 64.000</span></p>
            <p className="flex justify-between text-xs text-[#6e6e76]"><span>Galletas</span><span className="font-semibold text-[#1c1c1e]">$ 8.500</span></p>
            <p className="flex justify-between text-base font-bold mt-1.5"><span>Total</span><span>$ 72.500</span></p>
          </motion.div>
        </div>

        <h1 className="relative mt-14 font-display font-bold text-5xl xl:text-6xl text-[#1c1c1e] text-center">Nuno Pet Shop</h1>
        <p className="relative mt-3 text-lg text-[#1c1c1e]/80 text-center max-w-md">La caja de la tienda: ventas, inventario, clientes y fiados en un solo lugar.</p>
      </div>

      {/* Lado del formulario */}
      <div className="min-h-screen bg-[#f5f6fa] flex items-center justify-center p-6 sm:p-12">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 26 }}
          className="w-full max-w-[440px]"
        >
          <div className="lg:hidden w-24 h-24 rounded-full bg-[#fadadd] overflow-hidden mb-6 shadow-md">
            <img src={nunoLogo} alt="NUNO Pet Shop" className="w-full h-full object-cover [image-rendering:pixelated]" />
          </div>
          <h2 className="font-display font-semibold text-[44px] leading-none text-[#1c1c1e]">Hola de nuevo</h2>
          <p className="mt-3 text-[#6e6e76] text-base">Entra con tu usuario y tu PIN.</p>

          <form onSubmit={handleSubmit} className="mt-9 flex flex-col gap-3.5">
            <label className="relative block">
              <span className="sr-only">Usuario</span>
              <span className="material-symbols-outlined absolute left-5 top-1/2 -translate-y-1/2 text-[#1c1c1e]/70 text-[22px]">person</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="Tu usuario o correo"
                className="w-full h-[58px] rounded-full bg-white border-[1.6px] border-transparent pl-14 pr-5 text-base text-[#1c1c1e] placeholder:text-[#a0a0a8] focus:outline-none focus:border-[#489898] focus:bg-[#f7f8fa] transition-colors"
              />
            </label>
            <label className="relative block">
              <span className="sr-only">PIN</span>
              <span className="material-symbols-outlined absolute left-5 top-1/2 -translate-y-1/2 text-[#1c1c1e]/70 text-[22px]">lock</span>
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
                className="w-full h-[58px] rounded-full bg-white border-[1.6px] border-transparent pl-14 pr-14 text-base text-[#1c1c1e] placeholder:text-[#a0a0a8] focus:outline-none focus:border-[#489898] focus:bg-[#f7f8fa] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full text-[#1c1c1e]/70 hover:text-[#1c1c1e] hover:bg-[#f5f6fa] flex items-center justify-center cursor-pointer"
                title={showPassword ? 'Ocultar PIN' : 'Ver PIN'}
              >
                <span className="material-symbols-outlined text-[22px]">{showPassword ? 'visibility_off' : 'visibility'}</span>
              </button>
            </label>

            <AnimatePresence>
              {(errorMsg || espera > 0) && (
                <motion.p
                  role="alert"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="px-5 text-sm font-medium text-[#c0392b] flex items-start gap-2"
                >
                  <span className="material-symbols-outlined text-lg">error</span>
                  <span>
                    {errorMsg || 'Hubo muchos intentos equivocados.'}
                    {espera > 0 && <> Podrás intentar de nuevo en {textoEspera(espera)}.</>}
                  </span>
                </motion.p>
              )}
            </AnimatePresence>

            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={isLoading || espera > 0}
              className="mt-3 w-full h-[60px] rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white font-bold text-lg flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? <span className="material-symbols-outlined animate-spin text-xl">sync</span> : 'Entrar'}
            </motion.button>
          </form>
        </motion.div>
      </div>
    </div>
  );
};
