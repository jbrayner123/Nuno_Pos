import { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { listaTransferencias, resumenTransferencias } from '../utils/transferencias';

/** Todas las transferencias que se revisan (ventas y pagos de deudas), con su estado. */
export const usarTransferencias = () => {
  const { ventas, movimientosFiado, revisionesTransferencia, configuracion } = useApp();
  const lista = useMemo(
    () => listaTransferencias({ ventas, movimientosFiado, revisiones: revisionesTransferencia, desde: configuracion.transferencias_desde }),
    [ventas, movimientosFiado, revisionesTransferencia, configuracion.transferencias_desde]
  );
  const resumen = useMemo(() => resumenTransferencias(lista), [lista]);
  return { lista, resumen };
};
