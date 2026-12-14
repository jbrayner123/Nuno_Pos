import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flotante } from './Flotante';

interface NeoDatePickerProps {
  value: string; // YYYY-MM-DD, o '' si no hay fecha
  onChange: (dateStr: string) => void;
  className?: string;
  minDate?: string;
  maxDate?: string;
  id?: string;
  /** Muestra el botón "Borrar" para dejar la fecha vacía. */
  permitirVacio?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  /** Días que no se pueden elegir (domingos, festivos…): devuelve el motivo o null. */
  diaBloqueado?: (fecha: string) => string | null;
}

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const DIAS = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
const DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const dos = (n: number) => String(n).padStart(2, '0');
const aTexto = (y: number, m: number, d: number) => `${y}-${dos(m + 1)}-${dos(d)}`;
const hoyTexto = () => {
  const t = new Date();
  return aTexto(t.getFullYear(), t.getMonth(), t.getDate());
};
const leer = (str: string) => {
  const [y, m, d] = (str || '').split('-').map(Number);
  return y && m && d ? { y, m: m - 1, d } : null;
};

/** Texto del botón: "Dom, 13 dic 2026". */
export const textoFecha = (str: string) => {
  const f = leer(str);
  if (!f) return '';
  const dia = DIAS_LARGOS[new Date(f.y, f.m, f.d).getDay()].slice(0, 3);
  return `${dia}, ${f.d} ${MESES[f.m].slice(0, 3).toLowerCase()} ${f.y}`;
};

type Vista = 'dias' | 'meses' | 'anios';

/**
 * Calendario con el diseño de la app, en lugar del calendario de Windows.
 */
export const NeoDatePicker: React.FC<NeoDatePickerProps> = ({
  value,
  onChange,
  className = '',
  minDate,
  maxDate,
  id,
  permitirVacio = false,
  placeholder = 'Elegir fecha',
  ariaLabel,
  diaBloqueado,
}) => {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const base = leer(value) ?? leer(hoyTexto())!;
  const [anio, setAnio] = useState(base.y);
  const [mes, setMes] = useState(base.m);
  const [vista, setVista] = useState<Vista>('dias');

  // Al abrir, mostrar el mes de la fecha elegida
  useEffect(() => {
    if (!abierto) return;
    const f = leer(value) ?? leer(hoyTexto())!;
    setAnio(f.y);
    setMes(f.m);
    setVista('dias');
  }, [abierto, value]);

  const cerrar = useCallback(() => setAbierto(false), []);
  const hoy = hoyTexto();
  const fueraDeRango = (s: string) => (!!minDate && s < minDate) || (!!maxDate && s > maxDate);
  const motivoBloqueo = (s: string) => (diaBloqueado ? diaBloqueado(s) : null);
  // Un mes entero queda fuera si su último día es antes del mínimo o su primero después del máximo
  const mesFuera = (y: number, m: number) =>
    (!!minDate && aTexto(y, m, new Date(y, m + 1, 0).getDate()) < minDate) ||
    (!!maxDate && aTexto(y, m, 1) > maxDate);
  const anioFuera = (y: number) =>
    (!!minDate && `${y}-12-31` < minDate) || (!!maxDate && `${y}-01-01` > maxDate);

  const elegir = (s: string) => {
    onChange(s);
    setAbierto(false);
    boton.current?.focus();
  };

  const moverMes = (delta: number) => {
    const d = new Date(anio, mes + delta, 1);
    setAnio(d.getFullYear());
    setMes(d.getMonth());
  };

  const primerDia = new Date(anio, mes, 1).getDay();
  const diasMes = new Date(anio, mes + 1, 0).getDate();
  const diasMesAnterior = new Date(anio, mes, 0).getDate();
  // 6 semanas siempre, para que el calendario no cambie de alto
  const celdas = Array.from({ length: 42 }, (_, i) => {
    const n = i - primerDia + 1;
    if (n < 1) return { dia: diasMesAnterior + n, propio: false, fecha: '' };
    if (n > diasMes) return { dia: n - diasMes, propio: false, fecha: '' };
    return { dia: n, propio: true, fecha: aTexto(anio, mes, n) };
  });

  const inicioDecada = anio - (anio % 12);
  const flecha =
    'w-8 h-8 rounded-full flex items-center justify-center text-[#0e1c2e] hover:bg-[#f0f3ff] cursor-pointer transition-colors disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent';

  const titulo =
    vista === 'dias'
      ? `${MESES[mes]} ${anio}`
      : vista === 'meses'
        ? String(anio)
        : `${inicioDecada} – ${inicioDecada + 11}`;

  const anterior = () => {
    if (vista === 'dias') moverMes(-1);
    else if (vista === 'meses') setAnio((a) => a - 1);
    else setAnio((a) => a - 12);
  };
  const siguiente = () => {
    if (vista === 'dias') moverMes(1);
    else if (vista === 'meses') setAnio((a) => a + 1);
    else setAnio((a) => a + 12);
  };
  const sinAnterior =
    vista === 'dias'
      ? mesFuera(new Date(anio, mes - 1, 1).getFullYear(), new Date(anio, mes - 1, 1).getMonth())
      : vista === 'meses'
        ? anioFuera(anio - 1)
        : anioFuera(inicioDecada - 1);
  const sinSiguiente =
    vista === 'dias'
      ? mesFuera(new Date(anio, mes + 1, 1).getFullYear(), new Date(anio, mes + 1, 1).getMonth())
      : vista === 'meses'
        ? anioFuera(anio + 1)
        : anioFuera(inicioDecada + 12);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={boton}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        onClick={() => setAbierto((a) => !a)}
        className={`w-full h-11 px-3.5 rounded-xl bg-[#f5f7fb] border border-[#e6e9f0] text-sm font-medium flex items-center justify-between gap-2 cursor-pointer transition-all hover:bg-white ${
          abierto ? 'bg-white ring-2 ring-[#86f2e4]' : ''
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          <span className="material-symbols-outlined text-lg text-[#006a61] shrink-0">calendar_month</span>
          <span className={`truncate ${value ? 'text-[#0e1c2e]' : 'text-gray-400'}`}>
            {value ? textoFecha(value) : placeholder}
          </span>
        </span>
        <span className={`material-symbols-outlined text-base text-gray-500 transition-transform ${abierto ? 'rotate-180' : ''}`}>
          expand_more
        </span>
      </button>

      <Flotante ancla={boton} abierto={abierto} onCerrar={cerrar} ancho={300} etiqueta="Calendario">
        <div className="flex items-center justify-between gap-1 mb-2">
          <button type="button" className={flecha} onClick={anterior} disabled={sinAnterior} aria-label="Anterior">
            <span className="material-symbols-outlined text-xl">chevron_left</span>
          </button>
          <button
            type="button"
            onClick={() => setVista(vista === 'dias' ? 'meses' : vista === 'meses' ? 'anios' : 'dias')}
            className="flex items-center gap-0.5 px-3 h-8 rounded-full text-sm font-semibold text-[#0e1c2e] hover:bg-[#f0f3ff] cursor-pointer transition-colors"
            aria-label="Cambiar mes o año"
          >
            {titulo}
            <span className="material-symbols-outlined text-base text-[#006a61]">
              {vista === 'anios' ? 'expand_less' : 'expand_more'}
            </span>
          </button>
          <button type="button" className={flecha} onClick={siguiente} disabled={sinSiguiente} aria-label="Siguiente">
            <span className="material-symbols-outlined text-xl">chevron_right</span>
          </button>
        </div>

        {vista === 'dias' && (
          <>
            <div className="grid grid-cols-7 mb-1">
              {DIAS.map((d) => (
                <span key={d} className="h-7 flex items-center justify-center text-[11px] font-semibold text-gray-400">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-0.5">
              {celdas.map((c, i) => {
                if (!c.propio) {
                  return (
                    <span key={i} className="h-9 flex items-center justify-center text-xs text-gray-300">
                      {c.dia}
                    </span>
                  );
                }
                const elegido = c.fecha === value;
                const esHoy = c.fecha === hoy;
                const motivo = motivoBloqueo(c.fecha);
                const bloqueado = fueraDeRango(c.fecha) || motivo !== null;
                return (
                  <span key={i} className="h-9 flex items-center justify-center">
                    <button
                      type="button"
                      title={motivo ?? undefined}
                      disabled={bloqueado}
                      onClick={() => elegir(c.fecha)}
                      aria-label={`${c.dia} de ${MESES[mes].toLowerCase()} de ${anio}`}
                      aria-pressed={elegido}
                      className={`w-9 h-9 rounded-full text-[13px] flex items-center justify-center transition-colors ${
                        elegido
                          ? 'bg-[#006a61] text-white font-semibold'
                          : bloqueado
                            ? 'text-gray-300 cursor-default'
                            : esHoy
                              ? 'text-[#006a61] font-semibold ring-1 ring-inset ring-[#86f2e4] bg-[#86f2e4]/25 hover:bg-[#86f2e4]/50 cursor-pointer'
                              : 'text-[#0e1c2e] hover:bg-[#f0f3ff] cursor-pointer'
                      }`}
                    >
                      {c.dia}
                    </button>
                  </span>
                );
              })}
            </div>
          </>
        )}

        {vista === 'meses' && (
          <div className="grid grid-cols-3 gap-1.5 py-1">
            {MESES.map((nombre, m) => {
              const bloqueado = mesFuera(anio, m);
              const actual = leer(value);
              const elegido = actual?.y === anio && actual.m === m;
              return (
                <button
                  key={nombre}
                  type="button"
                  disabled={bloqueado}
                  onClick={() => {
                    setMes(m);
                    setVista('dias');
                  }}
                  className={`h-11 rounded-xl text-[13px] transition-colors ${
                    elegido
                      ? 'bg-[#006a61] text-white font-semibold'
                      : bloqueado
                        ? 'text-gray-300 cursor-default'
                        : 'text-[#0e1c2e] hover:bg-[#f0f3ff] cursor-pointer'
                  }`}
                >
                  {nombre.slice(0, 3)}
                </button>
              );
            })}
          </div>
        )}

        {vista === 'anios' && (
          <div className="grid grid-cols-3 gap-1.5 py-1">
            {Array.from({ length: 12 }, (_, i) => inicioDecada + i).map((y) => {
              const bloqueado = anioFuera(y);
              const elegido = leer(value)?.y === y;
              return (
                <button
                  key={y}
                  type="button"
                  disabled={bloqueado}
                  onClick={() => {
                    setAnio(y);
                    setVista('meses');
                  }}
                  className={`h-11 rounded-xl text-[13px] transition-colors ${
                    elegido
                      ? 'bg-[#006a61] text-white font-semibold'
                      : bloqueado
                        ? 'text-gray-300 cursor-default'
                        : 'text-[#0e1c2e] hover:bg-[#f0f3ff] cursor-pointer'
                  }`}
                >
                  {y}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-2 pt-2 border-t border-[#eef0f5] flex items-center justify-between">
          {permitirVacio ? (
            <button
              type="button"
              onClick={() => elegir('')}
              className="px-3 h-8 rounded-full text-xs font-semibold text-gray-500 hover:bg-[#f5f7fb] hover:text-[#ba1a1a] cursor-pointer transition-colors"
            >
              Borrar
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={fueraDeRango(hoy) || motivoBloqueo(hoy) !== null}
            onClick={() => elegir(hoy)}
            className="px-3 h-8 rounded-full text-xs font-semibold text-[#006a61] hover:bg-[#86f2e4]/35 cursor-pointer transition-colors flex items-center gap-1 disabled:opacity-40 disabled:cursor-default"
          >
            <span className="material-symbols-outlined text-sm">today</span>
            Hoy
          </button>
        </div>
      </Flotante>
    </div>
  );
};
