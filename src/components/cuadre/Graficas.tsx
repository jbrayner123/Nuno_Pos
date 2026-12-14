// Gráficas sencillas en SVG para el dashboard (sin librerías).
// Reglas: marcas delgadas, una sola escala, colores en orden fijo, leyenda cuando
// hay 2 o más series y un recuadro con el valor exacto al pasar el mouse.
import React, { useState } from 'react';
import { formatCOP } from '../../utils/formatters';

export const COLORES_SERIE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

const corto = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`;
  if (a >= 1000) return `${Math.round(n / 1000).toLocaleString('es-CO')} mil`;
  return String(n);
};

const escalaBonita = (max: number) => {
  if (max <= 0) return 1;
  const pot = Math.pow(10, Math.floor(Math.log10(max)));
  const n = max / pot;
  const paso = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return paso * pot;
};

const etiquetaDia = (fecha: string) => {
  const [, m, d] = fecha.split('-');
  return `${Number(d)}/${Number(m)}`;
};

export const Leyenda: React.FC<{ series: { nombre: string; color: string }[] }> = ({ series }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2">
    {series.map((s) => (
      <span key={s.nombre} className="flex items-center gap-1.5 text-xs text-[#0e1c2e]/75">
        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />
        {s.nombre}
      </span>
    ))}
  </div>
);

interface Tip {
  x: number;
  y: number;
  titulo: string;
  lineas: { nombre: string; valor: number; color?: string }[];
}

const Recuadro: React.FC<{ tip: Tip | null; ancho: number }> = ({ tip, ancho }) => {
  if (!tip) return null;
  const izquierda = tip.x > ancho * 0.6;
  return (
    <div
      className="pointer-events-none absolute z-10 bg-white rounded-xl shadow-lg border border-[#e6e9f0] px-3 py-2 text-xs"
      style={{ top: Math.max(0, tip.y - 10), left: izquierda ? undefined : tip.x + 12, right: izquierda ? ancho - tip.x + 12 : undefined }}
    >
      <p className="font-bold text-[#0e1c2e] mb-1">{tip.titulo}</p>
      {tip.lineas.map((l) => (
        <p key={l.nombre} className="flex items-center gap-1.5 text-[#0e1c2e]/80 whitespace-nowrap">
          {l.color && <span className="w-2 h-2 rounded-sm" style={{ background: l.color }} />}
          {l.nombre}: <strong className="text-[#0e1c2e]">{formatCOP(l.valor)}</strong>
        </p>
      ))}
    </div>
  );
};

// Columnas por día (apiladas si hay varias series). Acepta negativos (diferencia).
export const ColumnasPorDia: React.FC<{
  dias: string[];
  series: { nombre: string; color: string; valores: number[] }[];
  alto?: number;
  colorPorSigno?: { positivo: string; negativo: string };
  titulo: string;
}> = ({ dias, series, alto = 220, colorPorSigno, titulo }) => {
  const [tip, setTip] = useState<Tip | null>(null);
  const ancho = 640;
  const margen = { izq: 56, der: 8, arr: 10, aba: 28 };
  const anchoUtil = ancho - margen.izq - margen.der;
  const altoUtil = alto - margen.arr - margen.aba;
  const totales = dias.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.valores[i] || 0), 0));
  const negativos = dias.map((_, i) => series.reduce((a, s) => a + Math.min(0, s.valores[i] || 0), 0));
  const max = escalaBonita(Math.max(0, ...totales));
  const min = Math.min(0, ...negativos) < 0 ? -escalaBonita(-Math.min(...negativos)) : 0;
  const rango = max - min || 1;
  const y = (v: number) => margen.arr + ((max - v) / rango) * altoUtil;
  const paso = anchoUtil / Math.max(1, dias.length);
  const anchoBarra = Math.max(3, Math.min(28, paso * 0.62));
  const marcas = [min, min + rango / 4, min + rango / 2, min + (3 * rango) / 4, max].map((v) => Math.round(v));
  const cadaCuanto = Math.ceil(dias.length / 10);

  if (dias.length === 0) return <p className="text-sm text-gray-500 py-8 text-center">Sin datos en este periodo.</p>;

  return (
    <div className="relative" onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full h-auto" role="img" aria-label={titulo}>
        {marcas.map((m) => (
          <g key={m}>
            <line x1={margen.izq} x2={ancho - margen.der} y1={y(m)} y2={y(m)} stroke={m === 0 ? '#9aa5b4' : '#eef1f6'} strokeWidth={m === 0 ? 1 : 1} />
            <text x={margen.izq - 6} y={y(m) + 3} textAnchor="end" fontSize="10" fill="#6b7686">
              {corto(m)}
            </text>
          </g>
        ))}
        {dias.map((d, i) => {
          const cx = margen.izq + paso * i + paso / 2;
          let arriba = 0;
          let abajo = 0;
          return (
            <g key={d}>
              {series.map((s, k) => {
                const v = s.valores[i] || 0;
                if (v === 0) return null;
                const desde = v >= 0 ? arriba : abajo;
                const hasta = desde + v;
                if (v >= 0) arriba = hasta;
                else abajo = hasta;
                const y1 = y(Math.max(desde, hasta));
                const h = Math.max(1, Math.abs(y(desde) - y(hasta)) - (series.length > 1 ? 2 : 0));
                const color = colorPorSigno ? (v >= 0 ? colorPorSigno.positivo : colorPorSigno.negativo) : s.color;
                return <rect key={k} x={cx - anchoBarra / 2} y={y1} width={anchoBarra} height={h} rx={Math.min(4, anchoBarra / 3)} fill={color} />;
              })}
              {i % cadaCuanto === 0 && (
                <text x={cx} y={alto - 8} textAnchor="middle" fontSize="10" fill="#6b7686">
                  {etiquetaDia(d)}
                </text>
              )}
              {/* Zona para el mouse, más grande que la barra */}
              <rect
                x={cx - paso / 2}
                y={margen.arr}
                width={paso}
                height={altoUtil}
                fill="transparent"
                onMouseMove={(e) => {
                  const caja = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  const escala = caja.width / ancho;
                  setTip({
                    x: cx * escala,
                    y: (e.clientY - caja.top),
                    titulo: d,
                    lineas: series.map((s) => ({ nombre: s.nombre, valor: s.valores[i] || 0, color: series.length > 1 ? s.color : undefined })),
                  });
                }}
              />
            </g>
          );
        })}
      </svg>
      <Recuadro tip={tip} ancho={640} />
    </div>
  );
};

// Barras horizontales (una sola serie), de mayor a menor
export const BarrasHorizontales: React.FC<{ datos: { nombre: string; valor: number; extra?: string }[]; color?: string }> = ({
  datos,
  color = COLORES_SERIE[0],
}) => {
  const max = Math.max(1, ...datos.map((d) => d.valor));
  if (datos.length === 0) return <p className="text-sm text-gray-500 py-6 text-center">Sin datos en este periodo.</p>;
  const total = datos.reduce((a, d) => a + d.valor, 0);
  return (
    <div className="flex flex-col gap-2.5">
      {datos.map((d) => (
        <div key={d.nombre} title={`${d.nombre}: ${formatCOP(d.valor)}`}>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#0e1c2e]/80 font-semibold">{d.nombre}</span>
            <span className="font-mono text-[#0e1c2e]">
              {formatCOP(d.valor)}
              <span className="text-gray-500"> · {total ? Math.round((d.valor / total) * 100) : 0}%</span>
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[#eef1f6] overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(d.valor / max) * 100}%`, background: color }} />
          </div>
        </div>
      ))}
    </div>
  );
};
