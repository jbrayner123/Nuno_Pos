// Ventana con los atajos de teclado (F1 en la Caja).
import React from 'react';
import { Ventana } from '../../common/formulario';
import { InterruptorAtajos } from './verAtajos';
import { ATAJOS_COBRAR, ATAJOS_TICKETS, ATAJOS_VENDER, type Atajo } from './atajos';

const Grupo: React.FC<{ titulo: string; lista: Atajo[] }> = ({ titulo, lista }) => (
  <div className="flex flex-col gap-1.5">
    <h4 className="text-xs font-bold uppercase tracking-wide text-gray-500 px-1">{titulo}</h4>
    <ul className="rounded-2xl bg-[#f5f6fa] divide-y divide-[#ecedf2]">
      {lista.map((a) => (
        <li key={a.teclas + a.que} className="flex items-center gap-3 px-3 py-2">
          <kbd className="min-w-[64px] text-center font-mono text-xs font-bold text-[#1c1c1e] bg-white border border-[#d8dde8] border-b-2 rounded-lg px-2 py-1">{a.teclas}</kbd>
          <span className="text-sm text-[#1c1c1e]">{a.que}</span>
        </li>
      ))}
    </ul>
  </div>
);

export const ListaAtajos: React.FC<{ onCerrar: () => void }> = ({ onCerrar }) => (
  <Ventana titulo="Atajos de teclado" subtitulo="Para vender y cobrar sin tocar el ratón" icono="keyboard" onCerrar={onCerrar} ancho="max-w-3xl">
    <div className="mb-5 flex flex-col gap-1.5">
      <InterruptorAtajos />
      <p className="text-xs text-[#6e6e76] px-1">Pone una etiqueta negra con la tecla en cada botón. Apágala cuando ya te sepas las teclas.</p>
    </div>
    <div className="grid gap-5 md:grid-cols-2">
      <div className="flex flex-col gap-5">
        <Grupo titulo="Vender" lista={ATAJOS_VENDER} />
      </div>
      <div className="flex flex-col gap-5">
        <Grupo titulo="Tickets y pantallas" lista={ATAJOS_TICKETS} />
        <Grupo titulo="Dentro de Cobrar" lista={ATAJOS_COBRAR} />
      </div>
    </div>
  </Ventana>
);
