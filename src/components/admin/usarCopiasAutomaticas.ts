// Copias de seguridad automáticas: una al día (al abrir la app o cada hora si no se ha hecho)
// y otra cada vez que se cierra la caja. En la carpeta quedan solo las más nuevas.
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { copiaAutomatica } from '../../services/db';
import { hoyLocal } from '../../utils/cuadre';

const fechaDe = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const hacerCopiaAhora = async (carpeta: string, guardar: number, guardarConfig: (c: { copias_ultima?: string; copias_error?: string }) => void) => {
  const r = await copiaAutomatica(carpeta, guardar);
  if (r.ok) guardarConfig({ copias_ultima: new Date().toISOString(), copias_error: '' });
  else guardarConfig({ copias_error: r.error || 'No se pudo hacer la copia.' });
  return r;
};

export const usarCopiasAutomaticas = () => {
  const { configuracion, updateConfiguracion, turnoActual, currentUser } = useApp();
  const haciendo = useRef(false);
  const ultimo = useRef(configuracion);
  ultimo.current = configuracion;

  const copiar = async () => {
    const cfg = ultimo.current;
    if (haciendo.current || !cfg.copias_carpeta) return;
    haciendo.current = true;
    try {
      await hacerCopiaAhora(cfg.copias_carpeta, cfg.copias_guardar || 5, updateConfiguracion);
    } finally {
      haciendo.current = false;
    }
  };

  // Una al día
  useEffect(() => {
    if (!currentUser) return;
    const revisar = () => {
      const cfg = ultimo.current;
      if (cfg.copias_carpeta && fechaDe(cfg.copias_ultima) !== hoyLocal()) void copiar();
    };
    const t0 = setTimeout(revisar, 20_000); // deja arrancar la app primero
    const t = setInterval(revisar, 60 * 60_000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [currentUser?.id, configuracion.copias_carpeta]);

  // Y otra al cerrar la caja
  const estadoAntes = useRef(turnoActual?.estado);
  useEffect(() => {
    const antes = estadoAntes.current;
    estadoAntes.current = turnoActual?.estado;
    if (antes === 'abierto' && turnoActual?.estado !== 'abierto') void copiar();
  }, [turnoActual?.estado, turnoActual?.id]);
};
