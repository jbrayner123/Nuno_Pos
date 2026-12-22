// Trae los clientes y mascotas de Nuno-Baños a la POS: al entrar, cada 5 minutos
// y cuando alguien pide "actualizar" (evento nuno:clientes-banos).
import { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { traerClientesBanos } from '../../services/banos';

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
    const reloj = setInterval(traer, CADA_MS);
    window.addEventListener('nuno:clientes-banos', traer);
    return () => {
      clearInterval(reloj);
      window.removeEventListener('nuno:clientes-banos', traer);
    };
  }, [currentUser?.id]);
};
