import { useCallback, useEffect, useMemo, useState } from 'react';
import { banosConfigurado, citasBanos, citasYaTraidas, estadoBanos } from '../../services/banos';
import { banosTerminados, rangoDelDia } from '../../utils/cuadre';
import { totalesBanosPorDia } from '../../utils/historial';
import type { BanoDelDia } from '../../types';

export interface EstadoBanos {
  cargando: boolean;
  configurado: boolean;
  error: string | null;
  banos: BanoDelDia[]; // terminados en el rango
  /** Lo que entra a la cuenta por día: solo el precio del baño (los adicionales no entran). null = sin datos en vivo */
  porDia: Record<string, number> | null;
  /** Lo mismo, pero solo el precio del baño, sin adicionales (para el Dashboard). */
  porDiaSoloBano: Record<string, number> | null;
  recargar: () => void;
}

// Baños terminados de Nuno-Baños entre dos días (YYYY-MM-DD, ambos incluidos)
export const usarBanos = (desde: string, hasta: string): EstadoBanos => {
  const [rango, setRango] = useState({ desde: rangoDelDia(desde).desde, hasta: rangoDelDia(hasta).hasta });
  const [configurado, setConfigurado] = useState(() => banosConfigurado() ?? false);
  // Si ya se sabe que no hay cuenta, no hay nada que esperar
  const [cargando, setCargando] = useState(() => banosConfigurado() !== false);
  const [error, setError] = useState<string | null>(null);
  const [citas, setCitas] = useState(() => citasYaTraidas(rango.desde, rango.hasta));
  const [vuelta, setVuelta] = useState(0);

  // Al cambiar de día se muestra de una lo que ya se tenga de ese día
  const nuevo = { desde: rangoDelDia(desde).desde, hasta: rangoDelDia(hasta).hasta };
  if (nuevo.desde !== rango.desde || nuevo.hasta !== rango.hasta) {
    setRango(nuevo);
    setCitas(citasYaTraidas(nuevo.desde, nuevo.hasta));
    if (configurado) setCargando(true);
  }

  useEffect(() => {
    let vivo = true;
    void (async () => {
      setError(null);
      try {
        const est = await estadoBanos();
        if (!vivo) return;
        setConfigurado(est.configurado);
        if (!est.configurado) return setCitas(null);
        setCargando(true);
        const res = await citasBanos(rango.desde, rango.hasta);
        if (!vivo) return;
        if (!res.ok) setError(res.error || 'No se pudieron traer los baños.');
        setCitas(res.ok ? res.citas ?? [] : null);
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [rango, vuelta]);

  const banos = useMemo<BanoDelDia[]>(() => banosTerminados(citas ?? []), [citas]);
  // Los adicionales no entran a la cuenta de la tienda: se cuenta solo el precio del baño
  const porDia = useMemo(() => (citas ? totalesBanosPorDia(banos.map((b) => ({ fechaHora: b.fechaHora || '', total: b.base ?? b.total }))) : null), [citas, banos]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  return { cargando, configurado, error, banos, porDia, porDiaSoloBano: porDia, recargar };
};
