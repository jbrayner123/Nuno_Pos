import { useCallback, useEffect, useState } from 'react';
import { citasBanos, estadoBanos } from '../../services/banos';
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
  const [cargando, setCargando] = useState(true);
  const [configurado, setConfigurado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banos, setBanos] = useState<BanoDelDia[]>([]);
  const [porDia, setPorDia] = useState<Record<string, number> | null>(null);
  const [porDiaSoloBano, setPorDiaSoloBano] = useState<Record<string, number> | null>(null);
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCargando(true);
      setError(null);
      try {
        const est = await estadoBanos();
        if (!vivo) return;
        setConfigurado(est.configurado);
        if (!est.configurado) {
          setBanos([]);
          setPorDia(null);
          setPorDiaSoloBano(null);
          return;
        }
        const res = await citasBanos(rangoDelDia(desde).desde, rangoDelDia(hasta).hasta);
        if (!vivo) return;
        if (!res.ok) {
          setError(res.error || 'No se pudieron traer los baños.');
          setBanos([]);
          setPorDia(null);
          setPorDiaSoloBano(null);
          return;
        }
        const lista = banosTerminados(res.citas || []);
        setBanos(lista);
        // Los adicionales no entran a la cuenta de la tienda: se cuenta solo el precio del baño
        setPorDia(totalesBanosPorDia(lista.map((b) => ({ fechaHora: b.fechaHora || '', total: b.base ?? b.total }))));
        setPorDiaSoloBano(totalesBanosPorDia(lista.map((b) => ({ fechaHora: b.fechaHora || '', total: b.base ?? b.total }))));
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [desde, hasta, vuelta]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  return { cargando, configurado, error, banos, porDia, porDiaSoloBano, recargar };
};
