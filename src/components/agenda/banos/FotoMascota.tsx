// Fotos de las mascotas, igual que en Nuno-Baños: burbuja con la foto (o la
// inicial), foto en grande al tocarla, y elegir una foto nueva (del equipo o
// de la cámara) acomodándola dentro del círculo.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AvatarCropper } from '../../common/AvatarCropper';

const inicial = (nombre: string) => (nombre.trim().charAt(0) || '?').toUpperCase();

/** Burbuja con la foto de la mascota, o su inicial sobre su color. */
export const AvatarMascota: React.FC<{
  nombre: string;
  foto?: string | null;
  color?: string;
  tam?: number;
  ampliar?: boolean;
  className?: string;
}> = ({ nombre, foto, color = '#c8b6ff', tam = 40, ampliar = false, className = '' }) => {
  const [cargada, setCargada] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [viendo, setViendo] = useState(false);
  const hayFoto = Boolean(foto) && !fallo;

  useEffect(() => {
    setCargada(false);
    setFallo(false);
  }, [foto]);

  const circulo = (
    <span
      className={`relative shrink-0 rounded-full overflow-hidden flex items-center justify-center font-display font-bold text-[#1c1c1e] select-none ${className}`}
      style={{ width: tam, height: tam, backgroundColor: color, fontSize: tam * 0.42 }}
      aria-hidden={!ampliar}
    >
      {(!hayFoto || !cargada) && <span>{inicial(nombre)}</span>}
      {hayFoto && (
        <img
          src={foto!}
          alt=""
          draggable={false}
          loading="lazy"
          onLoad={() => setCargada(true)}
          onError={() => setFallo(true)}
          className="foto-suave absolute inset-0 w-full h-full object-cover"
          style={{ opacity: cargada ? 1 : 0 }}
        />
      )}
    </span>
  );

  if (!ampliar || !hayFoto) return circulo;
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setViendo(true);
        }}
        title={`Ver la foto de ${nombre}`}
        aria-label={`Ampliar foto de ${nombre}`}
        className="rounded-full cursor-zoom-in levantar"
      >
        {circulo}
      </button>
      {viendo && <VisorFoto url={foto!} titulo={nombre} onCerrar={() => setViendo(false)} />}
    </>
  );
};

/** Foto en grande sobre fondo oscuro. Rueda o doble clic para acercar. */
export const VisorFoto: React.FC<{ url: string; titulo?: string; onCerrar: () => void }> = ({ url, titulo = '', onCerrar }) => {
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [fallo, setFallo] = useState(false);
  const arrastre = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onCerrar();
      }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [onCerrar]);

  const ponerZoom = (z: number) => {
    const n = Math.min(4, Math.max(1, z));
    setZoom(n);
    if (n === 1) setPos({ x: 0, y: 0 });
  };

  return createPortal(
    <div
      className="nuno-dialogo anim-fondo fixed inset-0 z-[1200] bg-[#1c1c1e]/90 flex flex-col items-center justify-center p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}
      role="dialog"
      aria-modal="true"
      aria-label={titulo ? `Foto de ${titulo}` : 'Foto'}
    >
      <div className="absolute top-4 left-6 right-4 flex items-center justify-between text-white">
        <span className="font-display font-bold text-lg">{titulo}</span>
        <button
          type="button"
          onClick={onCerrar}
          title="Cerrar"
          className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
        >
          <span className="material-symbols-outlined">close</span>
        </button>
      </div>
      {fallo ? (
        <p className="text-white/80 text-sm">No se pudo cargar la foto.</p>
      ) : (
        <div
          className="anim-visor overflow-hidden rounded-3xl max-w-[min(86vw,900px)] max-h-[80vh] touch-none"
          onWheel={(e) => ponerZoom(zoom - e.deltaY * 0.002)}
          onDoubleClick={() => ponerZoom(zoom > 1 ? 1 : 2.2)}
          onPointerDown={(e) => {
            if (zoom === 1) return;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            arrastre.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
          }}
          onPointerMove={(e) => {
            const a = arrastre.current;
            if (a) setPos({ x: a.px + (e.clientX - a.x) / zoom, y: a.py + (e.clientY - a.y) / zoom });
          }}
          onPointerUp={() => (arrastre.current = null)}
          style={{ cursor: zoom > 1 ? 'grab' : 'zoom-in' }}
        >
          <img
            src={url}
            alt={titulo ? `Foto de ${titulo}` : 'Foto'}
            draggable={false}
            onError={() => setFallo(true)}
            className="block max-w-[min(86vw,900px)] max-h-[80vh] object-contain select-none"
            style={{ transform: `scale(${zoom}) translate(${pos.x}px, ${pos.y}px)`, transition: arrastre.current ? 'none' : 'transform 160ms ease-out' }}
          />
        </div>
      )}
      <p className="mt-4 text-xs text-white/60">Doble clic o la rueda del mouse para acercar · Esc para cerrar</p>
    </div>,
    document.body
  );
};

/** dataURL → bytes, para mandarla a Nuno-Baños. */
export const bytesDe = (dataUrl: string): Uint8Array => {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/**
 * Ventana para elegir la foto: subirla desde el equipo o tomarla con la
 * cámara, y luego acomodarla (mover, acercar, girar).
 */
export const ElegirFoto: React.FC<{
  nombre: string;
  fotoActual?: string | null;
  onListo: (dataUrl: string) => void | Promise<void>;
  onCerrar: () => void;
}> = ({ nombre, fotoActual, onListo, onCerrar }) => {
  const [paso, setPaso] = useState<'elegir' | 'camara' | 'acomodar'>('elegir');
  const [fuente, setFuente] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const flujo = useRef<MediaStream | null>(null);

  const apagarCamara = () => {
    flujo.current?.getTracks().forEach((t) => t.stop());
    flujo.current = null;
  };
  useEffect(() => apagarCamara, []);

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

  const leerArchivo = (f: File | undefined) => {
    setError('');
    if (!f) return;
    if (!f.type.startsWith('image/')) return setError('Eso no es una foto. Elige un archivo JPG o PNG.');
    if (f.size > 25 * 1024 * 1024) return setError('La foto es muy pesada (más de 25 MB).');
    const lector = new FileReader();
    lector.onload = () => {
      setFuente(String(lector.result));
      setPaso('acomodar');
    };
    lector.onerror = () => setError('No se pudo leer la foto.');
    lector.readAsDataURL(f);
  };

  const abrirCamara = async () => {
    setError('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      flujo.current = s;
      setPaso('camara');
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
      });
    } catch {
      setError('No se encontró una cámara en este computador, o no dio permiso. Puedes subir una foto desde el equipo.');
    }
  };

  const tomar = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')?.drawImage(v, 0, 0);
    setFuente(c.toDataURL('image/jpeg', 0.95));
    apagarCamara();
    setPaso('acomodar');
  };

  const guardar = async (dataUrl: string) => {
    setGuardando(true);
    setError('');
    try {
      await onListo(dataUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la foto.');
      setGuardando(false);
    }
  };

  const boton =
    'h-24 rounded-3xl bg-[#f5f6fa] border border-[#ecedf2] hover:bg-[#e8e9ef] flex flex-col items-center justify-center gap-1.5 text-sm font-semibold text-[#1c1c1e] cursor-pointer transition-colors';

  return createPortal(
    <div
      className="nuno-dialogo anim-fondo fixed inset-0 z-[1100] bg-[#1c1c1e]/60 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => e.target === e.currentTarget && !guardando && onCerrar()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Foto de ${nombre}`}
        className="anim-ventana relative w-full max-w-sm bg-white border-[3px] border-[#1c1c1e] neo-shadow-xl p-6 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-[#1c1c1e]">
            {paso === 'acomodar' ? 'Acomodar foto' : `Foto de ${nombre}`}
          </h3>
          <button type="button" title="Cerrar" onClick={onCerrar} disabled={guardando} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {paso === 'elegir' && (
          <>
            {fotoActual && (
              <div className="flex justify-center">
                <AvatarMascota nombre={nombre} foto={fotoActual} tam={120} />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className={boton} onClick={() => archivo.current?.click()}>
                <span className="material-symbols-outlined text-3xl text-[#2f7d7d]">photo_library</span>
                Subir foto
              </button>
              <button type="button" className={boton} onClick={abrirCamara}>
                <span className="material-symbols-outlined text-3xl text-[#2f7d7d]">photo_camera</span>
                Tomar foto
              </button>
            </div>
            {fotoActual && (
              <button
                type="button"
                className="text-sm font-semibold text-[#2f7d7d] hover:underline cursor-pointer self-center"
                onClick={() => {
                  setFuente(fotoActual);
                  setPaso('acomodar');
                }}
              >
                Acomodar la foto que ya tiene
              </button>
            )}
            <input
              ref={archivo}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                leerArchivo(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </>
        )}

        {paso === 'camara' && (
          <div className="flex flex-col gap-3">
            <video ref={video} muted playsInline className="w-full aspect-[4/3] rounded-2xl bg-black object-cover" />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="py-3 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] font-semibold cursor-pointer"
                onClick={() => {
                  apagarCamara();
                  setPaso('elegir');
                }}
              >
                Volver
              </button>
              <button type="button" className="py-3 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white font-semibold cursor-pointer flex items-center justify-center gap-2" onClick={tomar}>
                <span className="material-symbols-outlined text-lg">photo_camera</span>
                Tomar
              </button>
            </div>
          </div>
        )}

        {paso === 'acomodar' && fuente && (
          <AvatarCropper
            src={fuente}
            salida={800}
            girar
            textoGuardar={guardando ? 'Guardando…' : 'Usar esta foto'}
            onCancel={() => setPaso('elegir')}
            onSave={(d) => !guardando && guardar(d)}
          />
        )}

        {error && (
          <p role="alert" className="rounded-2xl bg-[#ffdad6] text-[#93000a] px-4 py-2.5 text-xs font-semibold">
            {error}
          </p>
        )}
      </div>
    </div>,
    document.body
  );
};
