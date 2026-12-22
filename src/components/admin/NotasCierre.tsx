// Ventana corta de un cierre de caja: quién cerró, si cuadró y la nota que dejaron.
// Misma familia visual que DetalleCierre (tarjeta de color según el resultado).
import React from 'react';
import { useApp } from '../../context/AppContext';
import type { TurnoCaja } from '../../types';
import { formatCOP, formatDuracionTurno } from '../../utils/formatters';
import { Ventana, botonPrincipal, botonSuave } from '../common/formulario';

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
const fechaLarga = (iso: string) => {
  const t = new Date(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const iniciales = (n: string) =>
  n
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

const Cifra: React.FC<{ titulo: string; valor: string; fuerte?: boolean }> = ({ titulo, valor, fuerte }) => (
  <div className={`rounded-2xl px-3.5 py-2.5 min-w-0 ${fuerte ? 'bg-[#1c1c1e] text-white' : 'bg-white/80 text-[#1c1c1e]'}`}>
    <span className={`block text-[11px] ${fuerte ? 'text-white/70' : 'text-[#5b6577]'}`}>{titulo}</span>
    <strong className="block font-display text-[18px] leading-tight whitespace-nowrap">{valor}</strong>
  </div>
);

export const NotasCierre: React.FC<{ turno: TurnoCaja; onCerrar: () => void; onVerCompleto: () => void }> = ({ turno, onCerrar, onVerCompleto }) => {
  const { empleados } = useApp();
  const persona = empleados.find((e) => e.id === turno.empleado_id);
  const nombre = persona?.nombre_completo || 'Cajero';
  const abierta = turno.estado === 'abierto';
  const diferencia = turno.diferencia ?? 0;
  const nota = (turno.notas_cierre || '').trim();

  const resultado = abierta
    ? { fondo: 'bg-[#dcdaf2]', icono: 'schedule', titulo: 'La caja sigue abierta', detalle: 'El efectivo se cuenta al cerrar.' }
    : diferencia === 0
      ? { fondo: 'bg-[#a6dcd4]', icono: 'check_circle', titulo: '¡Cuadró exacto!', detalle: 'Lo contado es igual a lo que debía haber.' }
      : diferencia > 0
        ? { fondo: 'bg-[#f6d066]', icono: 'trending_up', titulo: `Sobraron ${formatCOP(diferencia)}`, detalle: 'Hay más efectivo del que debía haber.' }
        : { fondo: 'bg-[#f7b6b0]', icono: 'trending_down', titulo: `Faltaron ${formatCOP(-diferencia)}`, detalle: 'Hay menos efectivo del que debía haber.' };

  return (
    <Ventana
      titulo="Notas del cierre"
      subtitulo={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{fechaLarga(turno.abierto_en)}</span>
          <span className={`rounded-full px-2 py-px text-[11px] font-semibold ${abierta ? 'bg-[#dcdaf2] text-[#312e81]' : 'bg-[#a6dcd4]/50 text-[#134e4a]'}`}>
            {abierta ? 'Abierta' : 'Cerrada'}
          </span>
        </span>
      }
      icono="sticky_note_2"
      ancho="max-w-lg"
      onCerrar={onCerrar}
    >
      <div data-notas-cierre className="flex flex-col gap-4">
        {/* Quién cerró y cuánto duró */}
        <div className="flex items-center gap-3 rounded-[22px] bg-[#f5f6fa] p-3.5">
          {persona?.avatar_url ? (
            <img src={persona.avatar_url} alt="" className="w-12 h-12 rounded-full object-cover shrink-0" />
          ) : (
            <span className="w-12 h-12 rounded-full bg-[#a6dcd4] text-[#1c1c1e] font-display font-bold flex items-center justify-center shrink-0">{iniciales(nombre)}</span>
          )}
          <div className="min-w-0 flex-1">
            <span className="block text-[11px] text-[#5b6577]">{abierta ? 'Tiene la caja' : 'Cerró la caja'}</span>
            <strong className="block font-display text-[17px] text-[#1c1c1e] truncate">{nombre}</strong>
          </div>
          <div className="text-right shrink-0">
            <span className="flex items-center justify-end gap-1 text-[13px] font-semibold text-[#1c1c1e]">
              <span className="material-symbols-outlined text-[17px] text-[#5b6577]">schedule</span>
              {hora(turno.abierto_en)} → {turno.cerrado_en ? hora(turno.cerrado_en) : 'ahora'}
            </span>
            <span className="block text-[11px] text-[#5b6577]">{formatDuracionTurno(turno.abierto_en, turno.cerrado_en)}</span>
          </div>
        </div>

        {/* ¿Cuadró? */}
        <section className={`rounded-[26px] p-5 flex flex-col gap-4 ${resultado.fondo}`} data-resultado-notas>
          <div className="flex items-center gap-3">
            <span className="w-12 h-12 rounded-2xl bg-white/70 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[28px] text-[#1c1c1e]">{resultado.icono}</span>
            </span>
            <div className="min-w-0">
              <h4 className="font-display font-bold text-[22px] leading-tight text-[#1c1c1e]">{resultado.titulo}</h4>
              <p className="text-[13px] text-[#1c1c1e]/75">{resultado.detalle}</p>
            </div>
          </div>
          {!abierta && (
            <div className="grid grid-cols-2 gap-2">
              {turno.efectivo_sacado !== undefined && (
                <>
                  <Cifra titulo="Había que sacar" valor={formatCOP(turno.efectivo_por_sacar ?? 0)} />
                  <Cifra titulo="Se sacó" valor={formatCOP(turno.efectivo_sacado)} fuerte />
                </>
              )}
              <Cifra titulo={turno.efectivo_sacado !== undefined ? 'Debía quedar' : 'Debía haber'} valor={turno.efectivo_esperado !== undefined ? formatCOP(turno.efectivo_esperado) : '—'} />
              <Cifra titulo={turno.efectivo_sacado !== undefined ? 'Quedó' : 'Se contó'} valor={turno.efectivo_contado !== undefined ? formatCOP(turno.efectivo_contado) : '—'} fuerte />
            </div>
          )}
        </section>

        {/* La nota, como un mensaje de quien cerró */}
        <div>
          <p className="text-xs font-semibold text-[#5b6577] mb-2 px-1">Lo que anotaron al cerrar</p>
          {nota ? (
            <div className="flex items-end gap-2" data-nota-cierre>
              {persona?.avatar_url ? (
                <img src={persona.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
              ) : (
                <span className="w-8 h-8 rounded-full bg-[#fadadd] text-[#8a1c3a] text-[11px] font-bold flex items-center justify-center shrink-0">{iniciales(nombre)}</span>
              )}
              <p className="rounded-[20px] rounded-bl-md bg-[#fff4cc] px-4 py-3 text-[14px] leading-relaxed text-[#1c1c1e] whitespace-pre-wrap break-words min-w-0">{nota}</p>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-[20px] border-2 border-dashed border-[#e3e4ea] px-4 py-4 text-[#8a8f9c]">
              <span className="material-symbols-outlined text-[26px]">speaker_notes_off</span>
              <div>
                <strong className="block text-[14px] text-[#5b6577]">No dejaron notas</strong>
                <span className="text-[12px]">Al cerrar la caja se puede escribir algo, por ejemplo si faltó o sobró plata.</span>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onCerrar} className={botonSuave}>
            Cerrar
          </button>
          <button type="button" onClick={onVerCompleto} className={botonPrincipal}>
            <span className="material-symbols-outlined text-[20px]">receipt_long</span>
            Ver el cierre completo
          </button>
        </div>
      </div>
    </Ventana>
  );
};
