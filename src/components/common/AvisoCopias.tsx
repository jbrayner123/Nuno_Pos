// Avisa a las administradoras si no se están haciendo copias de seguridad automáticas.
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { problemaDeCopias } from '../../utils/copias';
import { Aviso, botonChico } from './formulario';

export const AvisoCopias: React.FC = () => {
  const { currentUser, configuracion, setActiveTab, activeTab } = useApp();
  const [oculto, setOculto] = useState(false);
  const problema = problemaDeCopias(configuracion, new Date());
  if (oculto || !problema || currentUser?.rol !== 'administrador' || activeTab === 'administracion') return null;
  return (
    <div className="mb-5" data-aviso-copias>
      <Aviso tipo="cruce" icono="backup">
        <span className="flex flex-wrap items-center gap-2">
          <span className="flex-1 min-w-[220px]">{problema}</span>
          <button type="button" className={botonChico} onClick={() => setActiveTab('administracion')}>
            Arreglarlo
          </button>
          <button type="button" className="text-xs underline cursor-pointer" onClick={() => setOculto(true)}>
            Ahora no
          </button>
        </span>
      </Aviso>
    </div>
  );
};
