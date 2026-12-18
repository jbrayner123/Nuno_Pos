// Audio que el cliente grabó en la página web al pedir la cita: se escucha y,
// con un toque, la app lo escribe en texto (sin micrófono y sin internet,
// salvo la primera vez que se baja el reconocedor).
import React, { useEffect, useState } from 'react';
import { enlaceWebBanos } from '../../../services/banos';
import { audioDe, prepararVoz, transcribir } from '../../../services/vozMotor';

const LLAVE = (ruta: string) => `nuno_transcripcion:${ruta}`;

export const AudioCliente: React.FC<{ ruta: string; segundos?: number }> = ({ ruta, segundos }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LLAVE(ruta));
    } catch {
      return null;
    }
  });
  const [estado, setEstado] = useState<'nada' | 'preparando' | 'escribiendo'>('nada');
  const [avance, setAvance] = useState<string>('');

  useEffect(() => {
    let vivo = true;
    enlaceWebBanos(ruta).then((r) => {
      if (!vivo) return;
      if (r.ok && r.url) setUrl(r.url);
      else setError(r.error || 'No se pudo abrir el audio.');
    });
    return () => {
      vivo = false;
    };
  }, [ruta]);

  const escribir = async () => {
    if (!url || estado !== 'nada') return;
    setError(null);
    try {
      setEstado('preparando');
      await prepararVoz((a) => setAvance(a.texto));
      setEstado('escribiendo');
      const res = await fetch(url);
      if (!res.ok) throw new Error('audio');
      const t = await transcribir(await audioDe(await res.blob()));
      const final = t || '(No se entiende lo que dice el audio)';
      setTexto(final);
      try {
        localStorage.setItem(LLAVE(ruta), final);
      } catch {
        /* sin espacio: no pasa nada */
      }
    } catch (err) {
      console.error('[audio del cliente]', err);
      setError(
        String(err).includes('audio')
          ? 'No se pudo bajar el audio. Revisa el internet.'
          : 'No se pudo escribir el audio. La primera vez se necesita internet para bajar el reconocedor de voz (unos 77 MB).'
      );
    }
    setEstado('nada');
  };

  return (
    <div className="anim-subir rounded-3xl bg-[#f2f3f8] p-4 flex flex-col gap-2.5">
      <p className="text-sm font-bold text-[#1c1c1e] flex items-center gap-2">
        <span className="material-symbols-outlined text-lg">graphic_eq</span>
        Audio del cliente{segundos ? ` · ${segundos} s` : ''}
      </p>
      {url ? <audio controls src={url} className="w-full h-10" preload="metadata" aria-label="Escuchar audio del cliente" /> : !error && <div className="esqueleto relative overflow-hidden h-10 rounded-full bg-[#e3e8f5]" />}
      {texto ? (
        <div className="anim-subir rounded-2xl bg-white px-4 py-3">
          <p className="text-[11px] font-semibold text-gray-500 mb-0.5">Lo que dice el audio</p>
          <p className="text-sm text-[#1c1c1e] leading-relaxed">“{texto}”</p>
        </div>
      ) : (
        url && (
          <button
            type="button"
            onClick={escribir}
            disabled={estado !== 'nada'}
            className="h-10 self-start px-4 rounded-full bg-white border border-[#d8deec] text-[13px] font-semibold text-[#1c1c1e] hover:bg-[#f8f9fc] cursor-pointer disabled:cursor-default flex items-center gap-2"
          >
            <span className={`material-symbols-outlined text-lg ${estado !== 'nada' ? 'animate-spin' : ''}`}>{estado === 'nada' ? 'subtitles' : 'progress_activity'}</span>
            {estado === 'preparando' ? avance || 'Preparando…' : estado === 'escribiendo' ? 'Escribiendo lo que dice…' : 'Escribir lo que dice'}
          </button>
        )
      )}
      {error && <p className="text-xs font-semibold text-[#93000a]">{error}</p>}
    </div>
  );
};
