import { useCallback, useEffect, useRef, useState } from 'react';
import { banosConfigurado, citasBanos, citasYaTraidas, estadoBanos, serviciosBanos } from '../../services/banos';
import { aCitaVista, instanteDe, type CitaBanosCompleta, type CitaVista } from '../../utils/agendaBanos';

const CADA_MS = 30_000;
const SERVICIOS_BASE = ['Baño'];

export interface AgendaBanos {
  /** null mientras se averigua si hay cuenta de Nuno-Baños. */
  conectada: boolean | null;
  cargando: boolean;
  error: string | null;
  citas: CitaVista[];
  servicios: string[];
  actualizadoEn: Date | null;
  recargar: () => void;
}

/** Desde el primer día a las 00:00 hasta el final del último (el día siguiente a las 00:00) */
const instantes = (desde: string, hasta: string): [string, string] => {
  const [y, m, d] = hasta.split('-').map(Number);
  const fin = new Date(y, m - 1, d + 1);
  const finTexto = `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, '0')}-${String(fin.getDate()).padStart(2, '0')}`;
  return [instanteDe(desde, '00:00'), instanteDe(finTexto, '00:00')];
};
const yaTraidas = (desde: string, hasta: string) => (citasYaTraidas(...instantes(desde, hasta)) as CitaBanosCompleta[] | null)?.map(aCitaVista);
/** Adelanta las citas de esos días, para que las pantallas abran con todo puesto. */
export const adelantarCitas = async (desde: string, hasta: string) => {
  if ((await estadoBanos()).configurado) await citasBanos(...instantes(desde, hasta));
};

/**
 * Citas de Nuno-Baños entre dos días (YYYY-MM-DD, ambos incluidos). Se vuelven
 * a pedir cada 30 segundos y al volver a la ventana, para ver lo que se agenda
 * desde el celular. Si falla el internet se queda con lo último que trajo.
 */
export const usarAgendaBanos = (desde: string, hasta: string): AgendaBanos => {
  const [conectada, setConectada] = useState<boolean | null>(banosConfigurado);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [citas, setCitas] = useState<CitaVista[]>(() => yaTraidas(desde, hasta) ?? []);
  const [servicios, setServicios] = useState<string[]>(SERVICIOS_BASE);
  const [actualizadoEn, setActualizadoEn] = useState<Date | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const pedido = useRef(0);

  useEffect(() => {
    let vivo = true;
    estadoBanos().then(async (e) => {
      if (!vivo) return;
      setConectada(e.configurado);
      if (!e.configurado) return;
      const s = await serviciosBanos();
      if (vivo && s.ok && s.servicios && s.servicios.length) {
        const base = s.servicios.filter((x) => x.trim().toLowerCase() === 'baño');
        setServicios([...(base.length ? base.slice(0, 1) : SERVICIOS_BASE), ...s.servicios.filter((x) => !base.includes(x))]);
      }
    });
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (!conectada) return;
    const n = ++pedido.current;
    setCargando(true);
    const ya = yaTraidas(desde, hasta);
    if (ya) setCitas(ya);
    citasBanos(...instantes(desde, hasta))
      .then((r) => {
        if (n !== pedido.current) return; // llegó una respuesta vieja
        if (!r.ok) {
          setError(r.error || 'No se pudieron traer las citas de Nuno-Baños.');
          return;
        }
        setError(null);
        setCitas((r.citas as CitaBanosCompleta[] | undefined ?? []).map(aCitaVista));
        setActualizadoEn(new Date());
      })
      .finally(() => {
        if (n === pedido.current) setCargando(false);
      });
  }, [conectada, desde, hasta, vuelta]);

  // Refresco automático
  useEffect(() => {
    if (!conectada) return;
    const tic = window.setInterval(() => {
      if (document.visibilityState === 'visible') setVuelta((v) => v + 1);
    }, CADA_MS);
    const alVolver = () => setVuelta((v) => v + 1);
    window.addEventListener('focus', alVolver);
    return () => {
      window.clearInterval(tic);
      window.removeEventListener('focus', alVolver);
    };
  }, [conectada]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  return { conectada, cargando, error, citas, servicios, actualizadoEn, recargar };
};
