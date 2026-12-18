// Elegir el cliente del ticket (o a quién se le fía). Busca por nombre, teléfono o mascota.
import { Tecla } from './verAtajos';
import React, { useEffect, useRef, useState } from 'react';
import { EVENTO_ELEGIR_CLIENTE } from './atajos';
import type { Cliente, Mascota } from '../../../types';
import { formatCOP, plural } from '../../../utils/formatters';

export const ElegirCliente: React.FC<{
  clientes: Cliente[];
  mascotas: Mascota[];
  elegido: string;
  verTelefono: boolean;
  saldo: (id: string) => number;
  onElegir: (id: string) => void;
  onNuevo: () => void;
  /** Sin "Cliente de paso" (para fiar hace falta alguien). */
  obligatorio?: boolean;
  grande?: boolean;
  /** Se abre con F2 (solo el del ticket). */
  conAtajo?: boolean;
}> = ({ clientes, mascotas, elegido, verTelefono, saldo, onElegir, onNuevo, obligatorio = false, grande = false, conAtajo = false }) => {
  const [abierto, setAbierto] = useState(false);
  const [filtro, setFiltro] = useState('');
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fuera = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  useEffect(() => {
    if (!conAtajo) return;
    const abrir = () => {
      setAbierto(true);
      setFiltro('');
    };
    window.addEventListener(EVENTO_ELEGIR_CLIENTE, abrir);
    return () => window.removeEventListener(EVENTO_ELEGIR_CLIENTE, abrir);
  }, [conAtajo]);

  const mascotasDe = (id: string) => mascotas.filter((m) => m.cliente_id === id).map((m) => m.nombre);
  const q = filtro.trim().toLowerCase();
  const digitos = q.replace(/\D/g, '');
  const lista = clientes
    .filter((c) => c.activo !== false)
    .filter(
      (c) =>
        !q ||
        c.nombre_completo.toLowerCase().includes(q) ||
        (digitos.length >= 3 && c.telefono.replace(/\D/g, '').includes(digitos)) ||
        mascotasDe(c.id).some((n) => n.toLowerCase().includes(q))
    )
    .sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo))
    .slice(0, 80);
  const actual = clientes.find((c) => c.id === elegido);

  return (
    <div ref={caja} className="relative flex-1 min-w-0">
      <button
        type="button"
        onClick={() => {
          setAbierto(!abierto);
          setFiltro('');
        }}
        className={`w-full ${grande ? 'h-12' : 'h-10'} px-3.5 rounded-full bg-white border border-[#ecedf2] text-sm flex items-center justify-between gap-2 cursor-pointer hover:bg-[#f5f6fa] transition-colors text-left ${
          abierto ? 'ring-2 ring-[#a6dcd4]' : ''
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className={`material-symbols-outlined text-lg shrink-0 ${actual ? 'text-[#2f7d7d]' : 'text-gray-400'}`}>{actual ? 'person' : obligatorio ? 'search' : 'storefront'}</span>
          <span className="truncate font-semibold text-[#1c1c1e]">
            {actual ? (
              <>
                {actual.nombre_completo}
                <span className="font-normal text-gray-500">
                  {' · '}
                  {verTelefono && actual.telefono ? actual.telefono : mascotasDe(actual.id).join(', ') || 'sin mascota'}
                </span>
              </>
            ) : obligatorio ? (
              <span className="font-normal text-gray-500">Elige a quién…</span>
            ) : (
              'Cliente de paso'
            )}
          </span>
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {actual && !obligatorio && (
            <span
              role="button"
              title="Volver a cliente de paso"
              onClick={(e) => {
                e.stopPropagation();
                onElegir('');
              }}
              className="material-symbols-outlined text-base text-gray-400 hover:text-[#d9534f] rounded-full p-0.5"
            >
              close
            </span>
          )}
          {conAtajo && <Tecla k="F2" />}
          <span className={`material-symbols-outlined text-lg text-gray-500 transition-transform ${abierto ? 'rotate-180' : ''}`}>expand_more</span>
        </span>
      </button>

      {abierto && (
        <div className="anim-subir absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-3xl border border-[#ecedf2] shadow-xl overflow-hidden flex flex-col max-h-80">
          <div className="p-2 border-b border-[#e8e9ef]">
            <input
              autoFocus
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="Nombre, teléfono o mascota…"
              aria-label="Buscar cliente"
              data-scanner-ignore="true"
              className="w-full h-9 px-3.5 rounded-full bg-[#f5f6fa] text-sm focus:outline-none focus:ring-2 focus:ring-[#a6dcd4]"
            />
          </div>
          <div className="overflow-y-auto p-1.5 flex flex-col">
            {!obligatorio && !q && (
              <Opcion
                activa={!elegido}
                icono="storefront"
                titulo="Cliente de paso"
                detalle="Sin registrar"
                onClick={() => {
                  onElegir('');
                  setAbierto(false);
                }}
              />
            )}
            {lista.map((c) => {
              const debe = saldo(c.id);
              const pets = mascotasDe(c.id).join(', ');
              return (
                <Opcion
                  key={c.id}
                  activa={c.id === elegido}
                  icono={c.banos_id ? 'pets' : 'person'}
                  titulo={c.nombre_completo}
                  detalle={[verTelefono ? c.telefono : '', pets].filter(Boolean).join(' · ') || 'Sin mascota'}
                  extra={debe > 0 ? <span className="text-[11px] font-semibold text-[#93000a] bg-[#ffdad6] rounded-full px-2 py-0.5">Debe {formatCOP(debe)}</span> : null}
                  onClick={() => {
                    onElegir(c.id);
                    setAbierto(false);
                  }}
                />
              );
            })}
            {lista.length === 0 && <p className="p-4 text-center text-sm text-gray-500">No hay clientes con "{filtro}"</p>}
          </div>
          <div className="p-2 border-t border-[#e8e9ef] flex items-center justify-between">
            <span className="text-[11px] text-gray-500 pl-2">{plural(clientes.length, 'cliente')}</span>
            <button
              type="button"
              onClick={() => {
                setAbierto(false);
                onNuevo();
              }}
              className="h-8 px-3 rounded-full text-[13px] font-semibold text-[#2f7d7d] hover:bg-[#a6dcd4]/30 flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">person_add</span>
              Nuevo cliente
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const Opcion: React.FC<{ activa: boolean; icono: string; titulo: string; detalle: string; extra?: React.ReactNode; onClick: () => void }> = ({
  activa,
  icono,
  titulo,
  detalle,
  extra,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full px-3 py-2 rounded-2xl text-left flex items-center gap-2.5 cursor-pointer transition-colors ${activa ? 'bg-[#a6dcd4]/30' : 'hover:bg-[#f5f6fa]'}`}
  >
    <span className="material-symbols-outlined text-lg text-[#765469] shrink-0">{icono}</span>
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-semibold text-[#1c1c1e] truncate">{titulo}</span>
      <span className="block text-[11px] text-gray-500 truncate">{detalle}</span>
    </span>
    {extra}
    {activa && <span className="material-symbols-outlined text-base text-[#2f7d7d]">check</span>}
  </button>
);
