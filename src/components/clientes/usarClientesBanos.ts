// Trae los clientes y mascotas de Nuno-Baños a la POS: al entrar, cada 5 minutos
// y cuando alguien pide "actualizar" (evento nuno:clientes-banos).
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { estadoBanos, rpcBanos } from '../../services/banos';
import { fusionarConBanos, type MascotaDeBanos } from '../../utils/clientesBanos';
import { nuevoId } from '../../utils/ids';

const CADA_MS = 5 * 60_000;

/** Pide a la POS que vuelva a traer los clientes de Nuno-Baños ahora mismo. */
export const actualizarClientesBanos = () => window.dispatchEvent(new Event('nuno:clientes-banos'));

export const usarClientesBanos = () => {
  const { currentUser, clientes, mascotas, fusionarClientes } = useApp();
  // Siempre con la lista más nueva, sin volver a programar el reloj
  const datos = useRef({ clientes, mascotas, fusionarClientes });
  datos.current = { clientes, mascotas, fusionarClientes };
  const ocupado = useRef(false);

  useEffect(() => {
    if (!currentUser) return;
    let vivo = true;
    const traer = async () => {
      if (ocupado.current) return;
      ocupado.current = true;
      try {
        const e = await estadoBanos();
        if (!vivo || !e.configurado) return;
        const r = await rpcBanos<MascotaDeBanos[]>('team_pets', {});
        if (!vivo || !r.ok || !Array.isArray(r.datos)) return;
        const d = datos.current;
        d.fusionarClientes(fusionarConBanos(d.clientes, d.mascotas, r.datos, nuevoId, new Date().toISOString()));
      } finally {
        ocupado.current = false;
      }
    };
    void traer();
    const reloj = setInterval(traer, CADA_MS);
    window.addEventListener('nuno:clientes-banos', traer);
    return () => {
      vivo = false;
      clearInterval(reloj);
      window.removeEventListener('nuno:clientes-banos', traer);
    };
  }, [currentUser?.id]);
};
