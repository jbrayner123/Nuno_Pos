// Elegir el cliente del ticket (o a quién se le fía). Busca por nombre, teléfono o mascota.
// Cada cliente sale con la foto de su mascota (o su inicial), sus mascotas y si debe algo.
// Se maneja también con el teclado: ↑ ↓ para moverse, Enter para elegir, Esc para cerrar.
import { Tecla } from './verAtajos';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EVENTO_ELEGIR_CLIENTE } from './atajos';
import type { Cliente, Mascota } from '../../../types';
import { formatCOP, plural } from '../../../utils/formatters';
import { colorDeMascota } from '../../../utils/agendaBanos';

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Pone en negrita la parte del texto que coincide con lo buscado. */
const Resaltar: React.FC<{ texto: string; q: string }> = ({ texto, q }) => {
  if (!q) return <>{texto}</>;
  const i = sinTildes(texto).indexOf(sinTildes(q));
  if (i < 0) return <>{texto}</>;
  return (
    <>
      {texto.slice(0, i)}
      <mark className="bg-[#f8db42]/60 text-inherit rounded-[3px] px-[1px]">{texto.slice(i, i + q.length)}</mark>
      {texto.slice(i + q.length)}
    </>
  );
};

/** La foto de la mascota si tiene (y carga); si no, un ícono suave: huellita si tiene mascota, persona si no. */
const AvatarCliente: React.FC<{ cliente: Cliente; pets: Mascota[]; tam: number }> = ({ cliente, pets, tam }) => {
  const foto = pets.find((m) => m.foto_url)?.foto_url || '';
  const [fallo, setFallo] = useState(false);
  useEffect(() => setFallo(false), [foto]);
  const hayMascota = pets.length > 0;
  return (
    <span
      className="relative shrink-0 rounded-full overflow-hidden flex items-center justify-center"
      style={{ width: tam, height: tam, backgroundColor: hayMascota ? colorDeMascota(cliente.id) : '#dcf3ee' }}
      aria-hidden="true"
    >
      <span
        className={`material-symbols-outlined ${hayMascota ? 'text-[#1c1c1e]/65' : 'text-[#2f7d7d]'}`}
        style={{ fontSize: Math.round(tam * 0.55), fontVariationSettings: "'FILL' 1" }}
      >
        {hayMascota ? 'pets' : 'person'}
      </span>
      {foto && !fallo && <img src={foto} alt="" loading="lazy" draggable={false} onError={() => setFallo(true)} className="absolute inset-0 w-full h-full object-cover" />}
    </span>
  );
};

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
  const [marcado, setMarcado] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // La lista se dibuja encima de todo (fuera de la ventana de Cobrar), así no queda cortada.
  // Se abre hacia abajo si cabe; si no, hacia arriba.
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; alto: number } | null>(null);

  useLayoutEffect(() => {
    if (!abierto) {
      setPos(null);
      return;
    }
    const medir = () => {
      const b = caja.current?.getBoundingClientRect();
      if (!b) return;
      const margen = 12;
      const abajo = window.innerHeight - b.bottom - margen - 8;
      const arriba = b.top - margen - 8;
      const ideal = 416;
      const haciaArriba = abajo < Math.min(ideal, 320) && arriba > abajo;
      const alto = Math.max(200, Math.min(ideal, haciaArriba ? arriba : abajo));
      setPos(
        haciaArriba
          ? { left: b.left, width: b.width, bottom: window.innerHeight - b.top + 8, alto }
          : { left: b.left, width: b.width, top: b.bottom + 8, alto }
      );
    };
    medir();
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => {
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [abierto]);

  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (caja.current?.contains(t) || panel.current?.contains(t)) return;
      setAbierto(false);
    };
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

  const mascotasDe = (id: string) => mascotas.filter((m) => m.cliente_id === id);
  const q = filtro.trim();
  const qn = sinTildes(q);
  const digitos = q.replace(/\D/g, '');
  const lista = clientes
    .filter((c) => c.activo !== false)
    .filter(
      (c) =>
        !qn ||
        sinTildes(c.nombre_completo).includes(qn) ||
        (digitos.length >= 3 && c.telefono.replace(/\D/g, '').includes(digitos)) ||
        mascotasDe(c.id).some((m) => sinTildes(m.nombre).includes(qn))
    )
    .sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo))
    .slice(0, 80);
  const actual = clientes.find((c) => c.id === elegido);
  const conPaso = !obligatorio && !q;
  // Lo que se puede elegir con el teclado: "" = cliente de paso
  const opciones = [...(conPaso ? [''] : []), ...lista.map((c) => c.id)];

  useEffect(() => {
    if (!abierto) return;
    const i = opciones.indexOf(elegido);
    setMarcado(q ? 0 : Math.max(0, i));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, filtro]);

  useEffect(() => {
    listaRef.current?.querySelector(`[data-i="${marcado}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [marcado]);

  const elegir = (id: string) => {
    onElegir(id);
    setAbierto(false);
  };

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMarcado((m) => Math.min(opciones.length - 1, m + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMarcado((m) => Math.max(0, m - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (opciones.length) elegir(opciones[Math.min(marcado, opciones.length - 1)]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setAbierto(false);
    }
  };

  const debeActual = actual ? saldo(actual.id) : 0;
  const petsActual = actual ? mascotasDe(actual.id) : [];

  return (
    <div ref={caja} className="relative flex-1 min-w-0">
      <button
        type="button"
        data-elegir-cliente
        onClick={() => {
          setAbierto(!abierto);
          setFiltro('');
        }}
        className={`w-full ${grande ? 'h-14' : 'h-12'} pl-1.5 pr-3 rounded-full bg-white border text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors text-left ${
          abierto ? 'border-[#2f7d7d] ring-4 ring-[#a6dcd4]/40' : 'border-[#ecedf2] hover:bg-[#fafafb]'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          {actual ? (
            <AvatarCliente cliente={actual} pets={petsActual} tam={grande ? 42 : 36} />
          ) : (
            <span className={`${grande ? 'w-[42px] h-[42px]' : 'w-9 h-9'} shrink-0 rounded-full bg-[#f5f6fa] text-[#8a8f9c] flex items-center justify-center`}>
              <span className="material-symbols-outlined text-[20px]">{obligatorio ? 'person_search' : 'storefront'}</span>
            </span>
          )}
          <span className="min-w-0 flex flex-col leading-tight">
            {actual ? (
              <>
                <span className="truncate font-semibold text-[#1c1c1e]">{actual.nombre_completo}</span>
                <span className="truncate text-xs text-[#6e6e76]">
                  {[verTelefono ? actual.telefono : '', petsActual.map((m) => m.nombre).join(', ')].filter(Boolean).join(' · ') || 'Sin mascota'}
                </span>
              </>
            ) : obligatorio ? (
              <span className="text-[#6e6e76]">Elige a quién…</span>
            ) : (
              <>
                <span className="font-semibold text-[#1c1c1e]">Cliente de paso</span>
                <span className="text-xs text-[#8a8f9c]">Toca para elegir un cliente</span>
              </>
            )}
          </span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {debeActual > 0 && <span className="text-[11px] font-semibold text-[#93000a] bg-[#ffdad6] rounded-full px-2 py-0.5">Debe {formatCOP(debeActual)}</span>}
          {actual && !obligatorio && (
            <span
              role="button"
              title="Volver a cliente de paso"
              onClick={(e) => {
                e.stopPropagation();
                onElegir('');
              }}
              className="material-symbols-outlined w-7 h-7 rounded-full flex items-center justify-center text-[18px] text-gray-400 hover:bg-[#ffdad6] hover:text-[#b42318]"
            >
              close
            </span>
          )}
          {conAtajo && <Tecla k="F2" />}
          <span className={`material-symbols-outlined text-lg text-gray-500 transition-transform ${abierto ? 'rotate-180' : ''}`}>expand_more</span>
        </span>
      </button>

      {abierto && pos && createPortal(
        <div
          ref={panel}
          data-lista-clientes
          style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.alto }}
          className="nuno-flotante anim-subir z-[200] bg-white rounded-[24px] border border-[#ecedf2] shadow-[0_18px_50px_-12px_rgba(28,28,30,.28)] overflow-hidden flex flex-col"
        >
          <div className="p-3 pb-2">
            <label className="h-11 px-3.5 rounded-full bg-[#f5f6fa] flex items-center gap-2 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#a6dcd4] transition-colors">
              <span className="material-symbols-outlined text-[20px] text-[#8a8f9c]">search</span>
              <input
                autoFocus
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                onKeyDown={teclas}
                placeholder="Nombre, teléfono o mascota…"
                aria-label="Buscar cliente"
                data-scanner-ignore="true"
                className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
              />
              {filtro && (
                <button type="button" title="Borrar" onClick={() => setFiltro('')} className="material-symbols-outlined w-7 h-7 rounded-full text-[18px] text-gray-400 hover:bg-[#e8e9ef] cursor-pointer">
                  close
                </button>
              )}
            </label>
            <p className="text-[11px] text-[#8a8f9c] mt-1.5 px-2">
              {q ? (lista.length ? `${plural(lista.length, 'resultado')}` : 'Sin resultados') : 'Todos los clientes, de la A a la Z'}
              <span className="hidden sm:inline"> · ↑ ↓ para moverte, Enter para elegir</span>
            </p>
          </div>
          <div ref={listaRef} className="overflow-y-auto px-2 pb-2 flex flex-col gap-0.5">
            {conPaso && (
              <Opcion
                i={0}
                marcada={marcado === 0}
                activa={!elegido}
                onHover={() => setMarcado(0)}
                avatar={
                  <span className="w-10 h-10 shrink-0 rounded-full bg-[#f5f6fa] text-[#8a8f9c] flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">storefront</span>
                  </span>
                }
                titulo="Cliente de paso"
                detalle={<span>Sin registrar</span>}
                onClick={() => elegir('')}
              />
            )}
            {lista.map((c, k) => {
              const i = k + (conPaso ? 1 : 0);
              const debe = saldo(c.id);
              const pets = mascotasDe(c.id);
              return (
                <Opcion
                  key={c.id}
                  i={i}
                  marcada={marcado === i}
                  activa={c.id === elegido}
                  onHover={() => setMarcado(i)}
                  avatar={<AvatarCliente cliente={c} pets={pets} tam={40} />}
                  titulo={<Resaltar texto={c.nombre_completo} q={q} />}
                  detalle={
                    <>
                      {verTelefono && c.telefono && <span className="font-mono">{c.telefono}</span>}
                      {pets.slice(0, 3).map((m) => (
                        <span key={m.id} className="inline-flex items-center gap-0.5 rounded-full bg-[#f5f6fa] px-1.5 py-px text-[#5b6577]">
                          <span className="material-symbols-outlined text-[12px]">pets</span>
                          <Resaltar texto={m.nombre} q={q} />
                        </span>
                      ))}
                      {pets.length > 3 && <span>+{pets.length - 3}</span>}
                      {!pets.length && !(verTelefono && c.telefono) && <span>Sin mascota</span>}
                    </>
                  }
                  extra={debe > 0 ? <span className="text-[11px] font-semibold text-[#93000a] bg-[#ffdad6] rounded-full px-2 py-0.5 whitespace-nowrap">Debe {formatCOP(debe)}</span> : null}
                  onClick={() => elegir(c.id)}
                />
              );
            })}
            {lista.length === 0 && (
              <div className="py-6 px-4 text-center">
                <span className="material-symbols-outlined text-3xl text-[#c9ccd4]">person_search</span>
                <p className="text-sm text-[#5b6577] mt-1">No hay clientes con "{filtro}"</p>
                <button
                  type="button"
                  onClick={() => {
                    setAbierto(false);
                    onNuevo();
                  }}
                  className="mt-3 h-9 px-4 rounded-full bg-[#1c1c1e] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#3a3a3e]"
                >
                  <span className="material-symbols-outlined text-base">person_add</span>
                  Crear cliente nuevo
                </button>
              </div>
            )}
          </div>
          <div className="px-4 py-2.5 border-t border-[#f0f1f5] bg-[#fafafb] flex items-center justify-between">
            <span className="text-xs text-[#6e6e76]">{plural(clientes.filter((c) => c.activo !== false).length, 'cliente')}</span>
            <button
              type="button"
              onClick={() => {
                setAbierto(false);
                onNuevo();
              }}
              className="h-9 px-4 rounded-full bg-[#a6dcd4] text-[13px] font-semibold text-[#1c1c1e] hover:bg-[#8fcfc6] flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">person_add</span>
              Nuevo cliente
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const Opcion: React.FC<{
  i: number;
  marcada: boolean;
  activa: boolean;
  avatar: React.ReactNode;
  titulo: React.ReactNode;
  detalle: React.ReactNode;
  extra?: React.ReactNode;
  onHover: () => void;
  onClick: () => void;
}> = ({ i, marcada, activa, avatar, titulo, detalle, extra, onHover, onClick }) => (
  <button
    type="button"
    data-i={i}
    onClick={onClick}
    onMouseMove={onHover}
    className={`w-full px-2.5 py-2 rounded-2xl text-left flex items-center gap-3 cursor-pointer transition-colors ${
      activa ? 'bg-[#a6dcd4]/35' : marcada ? 'bg-[#f5f6fa]' : ''
    }`}
  >
    {avatar}
    <span className="flex-1 min-w-0">
      <span className="block text-[14.5px] font-semibold text-[#1c1c1e] truncate">{titulo}</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[#6e6e76] min-w-0 overflow-hidden whitespace-nowrap">{detalle}</span>
    </span>
    {extra}
    {activa && (
      <span className="w-6 h-6 rounded-full bg-[#2f7d7d] text-white flex items-center justify-center shrink-0">
        <span className="material-symbols-outlined text-[16px]">check</span>
      </span>
    )}
  </button>
);
