// Copias automáticas en una carpeta de este computador (una USB, por ejemplo) y cuántas guardar.
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { copiaAutomatica, elegirCarpetaCopias } from '../../services/db';
import { formatDateConHora } from '../../utils/formatters';
import { Aviso, botonChico } from '../common/formulario';
import { TituloTarjeta, tarjeta } from './piezas';

export const tamano = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export const CopiasAutomaticas: React.FC = () => {
  const { configuracion: cfg, updateConfiguracion } = useApp();
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'error' | 'info'; texto: string } | null>(null);
  const guardar = cfg.copias_guardar || 5;

  const elegir = async () => {
    const r = await elegirCarpetaCopias();
    if (r.ok && r.ruta) {
      updateConfiguracion({ copias_carpeta: r.ruta, copias_error: '' });
      setEstado({ tipo: 'info', texto: 'Carpeta guardada. Toca "Hacer una copia ya" para probarla.' });
    }
  };

  const ahora = async () => {
    if (!cfg.copias_carpeta) return;
    setEstado({ tipo: 'info', texto: 'Haciendo la copia…' });
    const r = await copiaAutomatica(cfg.copias_carpeta, guardar);
    setEstado(
      r.ok
        ? { tipo: 'ok', texto: `Copia lista (${tamano(r.bytes || 0)}). En la carpeta hay ${r.quedan} de ${guardar}.${r.borradas?.length ? ' Se borró la más vieja.' : ''}` }
        : { tipo: 'error', texto: r.error || 'No se pudo hacer la copia.' }
    );
  };

  return (
    <section className={`${tarjeta} p-5 flex flex-col gap-4`}>
      <TituloTarjeta icono="folder" texto="Copias en una carpeta" tinte="bg-[#bae6fd] text-[#1c1c1e]" />
      <p className="text-sm text-gray-500 leading-relaxed">
        Se hace una cada día y otra al cerrar la caja. Si eliges una USB, tus datos se salvan aunque se dañe el computador; el día que no esté puesta, la copia queda en Documentos. Se guardan las {guardar} más nuevas y la más vieja se borra (también en Google Drive).
      </p>
      <div className="rounded-2xl bg-[#f5f6fa] p-3 flex flex-col gap-1">
        <span className="text-xs font-semibold text-gray-500">Carpeta</span>
        <span className="text-sm font-semibold text-[#1c1c1e] break-all">{cfg.copias_carpeta || (cfg.drive_correo ? 'Sin elegir: las copias van solo a Google Drive' : 'Sin elegir: no se están haciendo copias automáticas')}</span>
        {cfg.copias_ultima && <span className="text-xs text-gray-500">Última copia: {formatDateConHora(cfg.copias_ultima)}</span>}
      </div>
      {cfg.copias_error && !estado && <Aviso tipo="error">La última copia falló: {cfg.copias_error}</Aviso>}
      {estado && <Aviso tipo={estado.tipo}>{estado.texto}</Aviso>}
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" className={botonChico} onClick={() => void elegir()}>
          <span className="material-symbols-outlined text-base">folder_open</span>
          {cfg.copias_carpeta ? 'Cambiar carpeta' : 'Elegir carpeta'}
        </button>
        <button type="button" className={botonChico} disabled={!cfg.copias_carpeta} onClick={() => void ahora()}>
          <span className="material-symbols-outlined text-base">backup</span>
          Hacer una copia ya
        </button>
        <label className="flex items-center gap-1.5 text-xs text-gray-600 ml-auto">
          Guardar
          <select
            value={guardar}
            onChange={(e) => updateConfiguracion({ copias_guardar: Number(e.target.value) })}
            className="h-8 rounded-full bg-[#f5f6fa] border border-[#ecedf2] px-2 text-xs font-semibold cursor-pointer"
          >
            {[3, 5, 7, 10, 15].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          copias
        </label>
      </div>
      {cfg.copias_carpeta && (
        <button type="button" className="self-start text-xs text-gray-500 hover:text-[#d9534f] underline cursor-pointer" onClick={() => updateConfiguracion({ copias_carpeta: '' })}>
          Dejar de hacer copias en esta carpeta
        </button>
      )}
    </section>
  );
};
