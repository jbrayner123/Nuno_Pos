// Trae los clientes y mascotas de Nuno-Baños a la POS: al entrar, cada 5 minutos
// y cuando alguien pide "actualizar" (evento nuno:clientes-banos).
import { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { olvidarBanos, traerClientesBanos } from '../../services/banos';
import { adelantarCitas } from '../agenda/usarAgendaBanos';

/** Los días de citas que usa la ficha del cliente: 3 meses atrás y 4 adelante. */
export const rangoCitas = () => {
  const d = (dias: number) => {
    const f = new Date();
    f.setDate(f.getDate() + dias);
    return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
  };
  return { desde: d(-90), hasta: d(120) };
};

const CADA_MS = 5 * 60_000;

/** Pide a la POS que vuelva a traer los clientes de Nuno-Baños ahora mismo. */
export const actualizarClientesBanos = () => window.dispatchEvent(new Event('nuno:clientes-banos'));

export const usarClientesBanos = () => {
  const { currentUser } = useApp();
  useEffect(() => {
    if (!currentUser) return;
    let ocupado = false;
    const traer = async () => {
      if (ocupado) return;
      ocupado = true;
      await traerClientesBanos();
      ocupado = false;
    };
    void traer();
    // Las citas también: así Agenda, Cuadre, Dashboard y Clientes abren con todo puesto
    const r = rangoCitas();
    adelantarCitas(r.desde, r.hasta).catch(() => {});
    const reloj = setInterval(traer, CADA_MS);
    window.addEventListener('nuno:clientes-banos', traer);
    return () => {
      olvidarBanos();
      clearInterval(reloj);
      window.removeEventListener('nuno:clientes-banos', traer);
    };
  }, [currentUser?.id]);
};
