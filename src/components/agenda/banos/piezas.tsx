// Piezas que comparten el formulario de cita y la ficha de la cita.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatCOP } from '../../../utils/formatters';
import type { RazaBanos } from '../../../services/banos';
import {
  CIERRA,
  HORARIO_TEXTO,
  HORAS_DEL_DIA,
  PELOS,
  TAMANOS,
  cruceCon,
  minutosOtraRaza,
  minutosSugeridos,
  textoDuracion,
  textoHora,
  type EleccionRaza,
  type Pelo,
  type Tamano,
  type TramoOcupado,
} from './reglas';

export {
  etiqueta,
  campo,
  botonPrincipal,
  botonSuave,
  botonChico,
  soloDigitos,
  conPuntos,
  Ventana,
  Aviso,
  Titulo,
  Segmentos,
  CampoPrecio,
} from '../../common/formulario';
import { campo, botonChico, botonPrincipal, botonSuave, etiqueta, soloDigitos, conPuntos, Segmentos } from '../../common/formulario';

// ---------------------------------------------------------------------------
// Servicios
// ---------------------------------------------------------------------------

export const servicioTexto = (lista: string[]) => lista.join(' + ');
export const servicioLista = (texto: string) =>
  texto
    .split('+')
    .map((s) => s.trim())
    .filter(Boolean);

/** Uno o varios servicios ("Baño + Corte"). También se puede escribir otro. */
export const Servicios: React.FC<{ opciones: string[]; elegidos: string[]; onCambiar: (s: string[]) => void }> = ({ opciones, elegidos, onCambiar }) => {
  const [escribiendo, setEscribiendo] = useState(false);
  const [nuevo, setNuevo] = useState('');
  const todas = [...opciones, ...elegidos.filter((e) => !opciones.includes(e))];
  const agregar = () => {
    const n = nuevo.trim();
    if (n && !elegidos.includes(n)) onCambiar([...elegidos, n]);
    setNuevo('');
    setEscribiendo(false);
  };
  return (
    <div className="flex flex-wrap gap-2">
      {todas.map((s) => {
        const si = elegidos.includes(s);
        return (
          <button
            key={s}
            type="button"
            aria-pressed={si}
            onClick={() => onCambiar(si ? elegidos.filter((x) => x !== s) : [...elegidos, s])}
            className={`h-9 px-3.5 rounded-full text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-all duration-200 active:scale-95 ${
              si ? 'bg-[#0e1c2e] text-white' : 'bg-[#f5f7fb] border border-[#e6e9f0] text-[#0e1c2e] hover:bg-[#eef1f7]'
            }`}
          >
            {si && <span className="material-symbols-outlined text-base anim-pop">check</span>}
            {s}
          </button>
        );
      })}
      {escribiendo ? (
        <span className="flex items-center gap-1 anim-subir">
          <input
            autoFocus
            value={nuevo}
            onChange={(e) => setNuevo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                agregar();
              }
              if (e.key === 'Escape') {
                e.stopPropagation();
                setEscribiendo(false);
              }
            }}
            onBlur={agregar}
            placeholder="Otro servicio"
            aria-label="Otro servicio"
            className="h-9 w-40 px-3 rounded-full bg-white border border-[#0e1c2e] text-[13px] focus:outline-none"
          />
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setEscribiendo(true)}
          className="h-9 px-3.5 rounded-full border border-dashed border-[#9aa3b5] text-[13px] font-medium text-[#5b6577] hover:bg-[#f5f7fb] cursor-pointer flex items-center gap-1"
        >
          <span className="material-symbols-outlined text-base">add</span>
          Agregar
        </button>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Adicionales (uñas, corte, deslanado…)
// ---------------------------------------------------------------------------

export interface Adicional {
  nombre: string;
  valor: number;
}

export const CATEGORIAS_ADICIONAL = ['Uñas', 'Corte', 'Deslanado', 'Limpieza de oídos', 'Hidratación'];

export const totalAdicionales = (l: Adicional[]) => l.reduce((s, x) => s + (x.valor > 0 ? x.valor : 0), 0);

/** Lista editable de adicionales de una mascota. */
export const EditorAdicionales: React.FC<{
  titulo?: string;
  lista: Adicional[];
  onCambiar: (l: Adicional[]) => void;
}> = ({ titulo = 'Adicionales', lista, onCambiar }) => {
  const total = totalAdicionales(lista);
  const cambiar = (i: number, cambio: Partial<Adicional>) => onCambiar(lista.map((x, k) => (k === i ? { ...x, ...cambio } : x)));
  return (
    <div className="rounded-2xl border border-[#eef0f5] bg-white p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-[#0e1c2e]">{titulo}</span>
        {total > 0 && <span className="text-sm font-bold font-mono text-[#006a61] anim-pop">+ {formatCOP(total)}</span>}
      </div>
      {lista.map((x, i) => (
        <div key={i} className="anim-subir flex flex-col gap-2 rounded-xl bg-[#f8f9fc] p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-gray-500">Adicional {i + 1}</span>
            <button
              type="button"
              title="Quitar adicional"
              onClick={() => onCambiar(lista.filter((_, k) => k !== i))}
              className="w-7 h-7 rounded-full hover:bg-white text-gray-400 hover:text-[#ba1a1a] flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIAS_ADICIONAL.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={x.nombre === c}
                onClick={() => cambiar(i, { nombre: c })}
                className={`h-7 px-2.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                  x.nombre === c ? 'bg-[#0e1c2e] text-white' : 'bg-white border border-[#e6e9f0] text-[#0e1c2e] hover:bg-[#eef1f7]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_140px] gap-2">
            <input
              value={x.nombre}
              onChange={(e) => cambiar(i, { nombre: e.target.value })}
              placeholder="Categoría (ej: Uñas)"
              aria-label={`Categoría del adicional ${i + 1}`}
              className={`${campo} h-10 bg-white`}
            />
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">$</span>
              <input
                inputMode="numeric"
                value={x.valor ? conPuntos(String(x.valor)) : ''}
                onChange={(e) => cambiar(i, { valor: Number(soloDigitos(e.target.value, 8)) || 0 })}
                placeholder="Valor (ej: 8.000)"
                aria-label={`Valor del adicional ${i + 1}`}
                className={`${campo} h-10 bg-white pl-7 font-mono`}
              />
            </div>
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onCambiar([...lista, { nombre: '', valor: 0 }])}
        className="h-9 self-start px-3.5 rounded-full border border-dashed border-[#9aa3b5] text-[13px] font-semibold text-[#0e1c2e] hover:bg-[#f5f7fb] cursor-pointer flex items-center gap-1"
      >
        <span className="material-symbols-outlined text-base">add</span>
        {lista.length === 0 ? 'Agregar adicional' : 'Otro adicional'}
      </button>
    </div>
  );
};

/** Adicionales listos para guardar (sin filas vacías). */
export const adicionalesLimpios = (l: Adicional[]) =>
  l.map((x) => ({ name: x.nombre.trim(), amount: Math.max(0, Math.round(x.valor)) })).filter((x) => x.name && x.amount > 0);

// ---------------------------------------------------------------------------
// Duración
// ---------------------------------------------------------------------------

export const ChipDuracion: React.FC<{ minutos: number; onCambiar: (m: number) => void }> = ({ minutos, onCambiar }) => {
  const paso = (icono: string, texto: string, a: number) => (
    <button
      type="button"
      title={texto}
      aria-label={texto}
      disabled={a < 30 || a > 240}
      onClick={() => onCambiar(a)}
      className="w-9 h-9 rounded-full bg-white hover:bg-[#eef1f7] flex items-center justify-center cursor-pointer disabled:opacity-30 active:scale-90 transition-transform"
    >
      <span className="material-symbols-outlined text-lg">{icono}</span>
    </button>
  );
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-[#f0f2f7] p-1">
      {paso('remove', 'Menos tiempo', minutos - 15)}
      <span className="px-2 text-sm font-bold text-[#0e1c2e] min-w-[96px] text-center" aria-live="polite">
        Dura {textoDuracion(minutos)}
      </span>
      {paso('add', 'Más tiempo', minutos + 15)}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Días y horas
// ---------------------------------------------------------------------------

const LETRAS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const dos = (n: number) => String(n).padStart(2, '0');
export const fechaTexto = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const fechaDe = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
export const sumarDias = (s: string, n: number) => {
  const d = fechaDe(s);
  d.setDate(d.getDate() + n);
  return fechaTexto(d);
};

/** Tira de días: 14 hacia atrás y 45 hacia adelante, con un punto de carga. */
export const TiraDias: React.FC<{
  hoy: string;
  elegido: string;
  carga: (fecha: string) => number;
  cerrado: (fecha: string) => string | null;
  onElegir: (fecha: string) => void;
}> = ({ hoy, elegido, carga, cerrado, onElegir }) => {
  const caja = useRef<HTMLDivElement>(null);
  const dias = useMemo(() => {
    const desde = -14;
    const diff = Math.round((fechaDe(elegido).getTime() - fechaDe(hoy).getTime()) / 86400000);
    const hasta = Math.max(45, diff + 8);
    const l: string[] = [];
    for (let i = Math.min(desde, diff - 2); i <= hasta; i++) l.push(sumarDias(hoy, i));
    return l;
  }, [hoy, elegido]);

  useEffect(() => {
    const el = caja.current?.querySelector<HTMLElement>(`[data-dia="${elegido}"]`);
    if (el && caja.current) {
      const destino = el.offsetLeft - caja.current.clientWidth / 2 + el.clientWidth / 2;
      caja.current.scrollTo({ left: destino, behavior: 'smooth' });
    }
  }, [elegido]);

  return (
    <div className="relative">
      <div ref={caja} className="flex gap-2 overflow-x-auto pb-2 scroll-smooth [scrollbar-width:thin]">
        {dias.map((f) => {
          const d = fechaDe(f);
          const si = f === elegido;
          const pasado = f < hoy;
          const n = carga(f);
          const cerro = cerrado(f);
          const punto = n === 0 ? (si ? '#8a94a6' : '#dde1ea') : n <= 2 ? '#2ec4b6' : n === 3 ? '#b8a4ff' : si ? '#ffffff' : '#0e1c2e';
          return (
            <button
              key={f}
              type="button"
              data-dia={f}
              onClick={() => onElegir(f)}
              title={cerro ?? `${n} baño${n === 1 ? '' : 's'}`}
              aria-pressed={si}
              className={`shrink-0 w-[54px] h-[78px] rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all duration-300 active:scale-90 ${
                si ? 'bg-[#0e1c2e] text-white shadow-lg' : pasado ? 'bg-[#eef0f5] text-[#5b6577]' : 'bg-white border border-[#e6e9f0] text-[#0e1c2e] hover:bg-[#f5f7fb]'
              } ${cerro && !si ? 'opacity-50' : ''}`}
            >
              <span className="text-[11px] font-semibold">{f === hoy ? 'Hoy' : LETRAS[d.getDay()]}</span>
              <span className="font-display font-bold text-lg leading-none">{d.getDate()}</span>
              <span className="w-2 h-2 rounded-full mt-1" style={{ backgroundColor: cerro ? '#ffb4ab' : punto }} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

/** Horas en burbujas de 15 minutos (mañana y tarde). Las ocupadas, tachadas. */
export const GrillaHoras: React.FC<{
  elegida: number | null;
  minutos: number;
  ocupados: TramoOcupado[];
  ignorar?: string;
  desde?: number | null; // primera hora a mostrar (hoy: la hora actual)
  ahora?: number | null; // minuto actual redondeado (solo hoy)
  onElegir: (m: number) => void;
  onVerAnteriores: () => void;
}> = ({ elegida, minutos, ocupados, ignorar, desde, ahora, onElegir, onVerAnteriores }) => {
  const caben = HORAS_DEL_DIA.filter((m) => m + minutos <= CIERRA);
  const visibles = caben.filter((m) => m >= (desde ?? 0));
  const ocultas = caben.length - visibles.length;
  const ahoraSirve = ahora != null && ahora >= HORAS_DEL_DIA[0] && ahora <= HORAS_DEL_DIA[HORAS_DEL_DIA.length - 1];
  const grupos: [string, number[]][] = [
    ['Mañana', visibles.filter((m) => m < 12 * 60)],
    ['Tarde', visibles.filter((m) => m >= 12 * 60)],
  ];
  return (
    <div className="flex flex-col gap-2.5">
      {(ocultas > 0 || ahoraSirve) && (
        <div className="flex flex-wrap items-center gap-2">
          {ahoraSirve && (
            <button type="button" onClick={() => onElegir(ahora!)} className="h-9 px-3.5 rounded-full border-[1.5px] border-[#0e1c2e] bg-white text-[13px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#f5f7fb] active:scale-95 transition-transform">
              <span className="material-symbols-outlined text-base">bolt</span>
              Ahora ({textoHora(ahora!)})
            </button>
          )}
          {ocultas > 0 && (
            <button type="button" onClick={onVerAnteriores} className="h-9 px-1.5 text-[13px] font-bold text-[#5b6577] underline cursor-pointer">
              Ver horas anteriores
            </button>
          )}
        </div>
      )}
      {visibles.length === 0 && caben.length === 0 && (
        <p className="text-xs text-gray-500">Este baño dura más de lo que queda del horario ({HORARIO_TEXTO}).</p>
      )}
      {grupos.map(([nombre, horas]) =>
        horas.length === 0 ? null : (
          <div key={nombre}>
            <p className="text-xs font-bold text-gray-500 mb-1.5 ml-1">{nombre}</p>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
              {horas.map((m, i) => {
                const si = m === elegida;
                const ocupada = cruceCon(m, minutos, ocupados, ignorar) != null;
                const paso = ahora != null && m < ahora;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onElegir(m)}
                    aria-pressed={si}
                    aria-label={`${textoHora(m)}${ocupada ? ', ocupada' : ''}${si ? ', elegida' : ''}`}
                    style={{ ['--i' as string]: Math.min(i, 12) }}
                    className={`anim-subir h-10 rounded-full text-[13.5px] cursor-pointer transition-all duration-200 active:scale-90 ${
                      si
                        ? ocupada
                          ? 'bg-[#ffd9e0] border-[1.5px] border-[#0e1c2e] font-bold text-[#5b6577] line-through'
                          : 'bg-[#0e1c2e] text-white font-bold shadow-md'
                        : ocupada
                          ? 'bg-[#eef0f5] text-[#8a94a6] line-through font-medium'
                          : `bg-white border border-[#e6e9f0] hover:border-[#0e1c2e] font-semibold ${paso ? 'text-[#8a94a6]' : 'text-[#0e1c2e]'}`
                    }`}
                  >
                    {textoHora(m, false)}
                  </button>
                );
              })}
            </div>
          </div>
        )
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Raza
// ---------------------------------------------------------------------------

/** Ventana para elegir la raza: las de la lista o "Otra raza" (tamaño y pelo). */
export const ElegirRaza: React.FC<{
  razas: RazaBanos[];
  inicial?: EleccionRaza | null;
  onListo: (r: EleccionRaza) => void;
  onCerrar: () => void;
}> = ({ razas, inicial, onListo, onCerrar }) => {
  const [otra, setOtra] = useState(Boolean(inicial && !inicial.razaId && inicial.raza));
  const [elegida, setElegida] = useState<string | null>(inicial?.razaId ?? null);
  const [nombre, setNombre] = useState(otra ? inicial?.raza ?? '' : '');
  const [tamano, setTamano] = useState<Tamano>(inicial?.tamano ?? 'medium');
  const [pelo, setPelo] = useState<Pelo>(inicial?.pelo ?? 'short');
  const [filtro, setFiltro] = useState('');

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCerrar();
      }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [onCerrar]);

  const lista = razas.filter((r) => r.nombre.toLowerCase().includes(filtro.trim().toLowerCase()));
  const listo = otra ? nombre.trim().length > 0 : Boolean(elegida);
  const minutos = otra ? minutosOtraRaza(tamano, pelo) : razas.find((r) => r.id === elegida)?.minutos;

  const chip = (texto: string, si: boolean, onClick: () => void, key?: string) => (
    <button
      key={key ?? texto}
      type="button"
      aria-pressed={si}
      onClick={onClick}
      className={`h-9 px-3.5 rounded-full text-[13px] font-semibold cursor-pointer transition-all active:scale-95 ${
        si ? 'bg-[#0e1c2e] text-white' : 'bg-[#f5f7fb] border border-[#e6e9f0] text-[#0e1c2e] hover:bg-[#eef1f7]'
      }`}
    >
      {texto}
    </button>
  );

  return createPortal(
    <div className="nuno-dialogo anim-fondo fixed inset-0 z-[1100] bg-[#0e1c2e]/60 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="dialog" aria-modal="true" aria-label="Raza" className="anim-ventana w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-xl">Raza</h3>
          <button type="button" title="Cerrar" onClick={onCerrar} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        {razas.length > 8 && !otra && (
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar raza" aria-label="Buscar raza" className={campo} autoFocus />
        )}
        <div className="flex flex-wrap gap-2">
          {!otra &&
            lista.map((r) =>
              chip(
                r.nombre,
                elegida === r.id,
                () => {
                  setElegida(r.id);
                  setOtra(false);
                },
                r.id
              )
            )}
          {chip('Otra raza', otra, () => setOtra(!otra))}
        </div>
        {otra && (
          <div className="anim-subir flex flex-col gap-3">
            <input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="¿Cuál raza?" aria-label="¿Cuál raza?" className={campo} />
            <div>
              <span className={etiqueta}>Tamaño</span>
              <Segmentos opciones={TAMANOS.map((t) => t.nombre)} elegida={TAMANOS.findIndex((t) => t.id === tamano)} onCambiar={(i) => setTamano(TAMANOS[i].id)} />
            </div>
            <div>
              <span className={etiqueta}>Pelo</span>
              <Segmentos opciones={PELOS.map((t) => t.nombre)} elegida={PELOS.findIndex((t) => t.id === pelo)} onCambiar={(i) => setPelo(PELOS[i].id)} />
            </div>
          </div>
        )}
        {minutos != null && listo && <p className="text-xs text-gray-500">Su baño dura más o menos {textoDuracion(minutos)}.</p>}
        <button
          type="button"
          disabled={!listo}
          className={botonPrincipal}
          onClick={() => {
            if (otra) onListo({ raza: nombre.trim(), razaId: null, tamano, pelo });
            else {
              const r = razas.find((x) => x.id === elegida);
              if (r) onListo({ raza: r.nombre, razaId: r.id, tamano: null, pelo: null });
            }
          }}
        >
          Listo
        </button>
      </div>
    </div>,
    document.body
  );
};

/** Campo "Raza" que abre la ventana de razas. */
export const CampoRaza: React.FC<{ razas: RazaBanos[]; valor: EleccionRaza | null; onCambiar: (r: EleccionRaza) => void }> = ({ razas, valor, onCambiar }) => {
  const [abierta, setAbierta] = useState(false);
  const tiene = Boolean(valor && valor.raza.trim());
  return (
    <>
      <button type="button" onClick={() => setAbierta(true)} className={`${campo} flex items-center gap-2 text-left cursor-pointer bg-white`}>
        <span className="material-symbols-outlined text-lg text-gray-400">category</span>
        <span className={`flex-1 truncate ${tiene ? 'text-[#0e1c2e]' : 'text-gray-400'}`}>{tiene ? valor!.raza : 'Raza'}</span>
        {tiene && <span className="text-xs text-gray-500">{textoDuracion(minutosSugeridos(valor, razas))}</span>}
        <span className="material-symbols-outlined text-lg">expand_more</span>
      </button>
      {abierta && (
        <ElegirRaza
          razas={razas}
          inicial={valor}
          onCerrar={() => setAbierta(false)}
          onListo={(r) => {
            setAbierta(false);
            onCambiar(r);
          }}
        />
      )}
    </>
  );
};
