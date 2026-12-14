import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Flotante } from './Flotante';

export interface Sugerencia {
  valor: string;
  detalle?: string;
}

interface Props extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> {
  value: string;
  onChange: (valor: string) => void;
  sugerencias: Sugerencia[];
  maximo?: number;
}

const normalizar = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

/**
 * Campo de texto con lista de sugerencias propia (reemplaza el <datalist>,
 * que en Windows se ve con el estilo del sistema).
 */
export const CampoConSugerencias: React.FC<Props> = ({
  value,
  onChange,
  sugerencias,
  maximo = 6,
  onFocus,
  onBlur,
  onKeyDown,
  ...resto
}) => {
  const campo = useRef<HTMLInputElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [marcada, setMarcada] = useState(-1);
  const cerrar = useCallback(() => {
    setAbierto(false);
    setMarcada(-1);
  }, []);

  const lista = useMemo(() => {
    const q = normalizar(value);
    return sugerencias
      .filter((s) => {
        const n = normalizar(s.valor);
        return n !== q && (!q || n.includes(q));
      })
      .slice(0, maximo);
  }, [sugerencias, value, maximo]);

  const elegir = (s: Sugerencia) => {
    onChange(s.valor);
    cerrar();
    campo.current?.focus();
  };

  const idLista = `${resto.id ?? 'campo'}-sugerencias`;
  const visible = abierto && lista.length > 0;

  return (
    <>
      <input
        {...resto}
        ref={campo}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={idLista}
        aria-activedescendant={visible && marcada >= 0 ? `${idLista}-${marcada}` : undefined}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          setAbierto(true);
          setMarcada(-1);
        }}
        onFocus={(e) => {
          setAbierto(true);
          onFocus?.(e);
        }}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (visible && e.key === 'ArrowDown') {
            e.preventDefault();
            setMarcada((m) => (m + 1) % lista.length);
          } else if (visible && e.key === 'ArrowUp') {
            e.preventDefault();
            setMarcada((m) => (m <= 0 ? lista.length - 1 : m - 1));
          } else if (visible && e.key === 'Enter' && marcada >= 0) {
            e.preventDefault();
            elegir(lista[marcada]);
          } else if (e.key === 'Tab') {
            cerrar();
          }
          onKeyDown?.(e);
        }}
      />
      <Flotante ancla={campo} abierto={visible} onCerrar={cerrar} ancho="ancla" relleno="p-1.5" rol="presentation">
        <ul id={idLista} role="listbox" className="max-h-64 overflow-y-auto">
          {lista.map((s, i) => (
            <li
              key={s.valor}
              id={`${idLista}-${i}`}
              role="option"
              aria-selected={i === marcada}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setMarcada(i)}
              onClick={() => elegir(s)}
              className={`px-3 py-2.5 rounded-xl text-sm flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                i === marcada ? 'bg-[#86f2e4]/35 text-[#00201d]' : 'text-[#0e1c2e]'
              }`}
            >
              <span className="truncate font-medium">{s.valor}</span>
              {s.detalle && <span className="shrink-0 text-xs font-mono text-gray-500">{s.detalle}</span>}
            </li>
          ))}
        </ul>
      </Flotante>
    </>
  );
};
