// Recibe los códigos del celular y los lleva a donde van:
//   1. Caja abierta → al ticket (la Caja lo toma con usarLector).
//   2. Otra pantalla con el cursor en una casilla → se escribe ahí, como un lector de pistola.
//   3. Si no → un aviso con el botón "Venderlo en la Caja".
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { apiLector, escribirEnCampo, productoDelCodigo, repartirCodigo, type Lectura } from '../../services/lector';

export const RepartidorLector: React.FC = () => {
  const { setActiveTab, productos } = useApp();
  const [suelto, setSuelto] = useState<Lectura | null>(null);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  // El celular pregunta "¿qué es este código?" para mostrar nombre y precio
  const ultimosProductos = useRef(productos);
  ultimosProductos.current = productos;
  useEffect(() => {
    const api = apiLector();
    if (!api?.onBuscar) return;
    return api.onBuscar((codigo) => productoDelCodigo(ultimosProductos.current, codigo));
  }, []);

  useEffect(() => {
    const api = apiLector();
    if (!api) return;
    return api.onCodigo((l) => {
      if (repartirCodigo(l)) return;
      if (escribirEnCampo(l.codigo)) return;
      setSuelto(l);
    });
  }, []);

  useEffect(() => {
    if (!suelto) return;
    const t = setTimeout(() => setSuelto(null), 8000);
    return () => clearTimeout(t);
  }, [suelto]);

  useEffect(() => () => {
    if (reloj.current) clearTimeout(reloj.current);
  }, []);

  // Ir a la Caja y, apenas esté lista, entregarle el código
  const venderEnCaja = () => {
    const l = suelto;
    setSuelto(null);
    if (!l) return;
    setActiveTab('caja');
    const inicio = Date.now();
    const probar = () => {
      if (repartirCodigo(l)) return;
      if (Date.now() - inicio < 3000) reloj.current = setTimeout(probar, 120);
    };
    reloj.current = setTimeout(probar, 120);
  };

  return (
    <AnimatePresence>
      {suelto && (
        <motion.div
          key={`${suelto.codigo}-${suelto.hora ?? ''}`}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          role="status"
          className="fixed bottom-24 md:bottom-6 right-4 md:right-8 z-[70] bg-[#0e1c2e] text-white rounded-3xl shadow-2xl pl-4 pr-2 py-2 flex items-center gap-3 max-w-[calc(100vw-2rem)] font-body"
        >
          <span className="material-symbols-outlined text-[#86f2e4]">barcode_reader</span>
          <div className="min-w-0">
            <p className="text-xs text-white/70">Llegó un código del celular</p>
            <p className="font-mono text-sm font-semibold truncate">{suelto.codigo}</p>
          </div>
          <button
            type="button"
            onClick={venderEnCaja}
            className="h-9 px-4 rounded-full bg-[#86f2e4] text-[#00201d] text-[13px] font-semibold hover:bg-[#a0f5ea] cursor-pointer whitespace-nowrap"
          >
            Venderlo en la Caja
          </button>
          <button
            type="button"
            onClick={() => setSuelto(null)}
            aria-label="Cerrar aviso"
            className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
