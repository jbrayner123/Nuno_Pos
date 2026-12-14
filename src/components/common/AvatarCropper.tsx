import React, { useEffect, useRef, useState } from 'react';

interface AvatarCropperProps {
  src: string;
  onCancel: () => void;
  onSave: (dataUrl: string) => void;
  /** Tamaño de la foto guardada (px). */
  salida?: number;
  /** Muestra el botón para girar la foto. */
  girar?: boolean;
  textoGuardar?: string;
}

const FRAME = 240; // on-screen circle size (px)
const OUTPUT = 400; // saved image size (px)

// Lets the person drag and zoom a photo inside the round frame before saving it
export const AvatarCropper: React.FC<AvatarCropperProps> = ({ src, onCancel, onSave, salida = OUTPUT, girar = false, textoGuardar = 'Guardar foto' }) => {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fuente, setFuente] = useState(src);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [error, setError] = useState('');
  const drag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const image = new Image();
    if (/^https?:/i.test(src) && !src.startsWith(window.location.origin)) image.crossOrigin = 'anonymous';
    image.onload = () => setImg(image);
    image.onerror = () => setError('No se pudo abrir esta foto.');
    image.src = fuente;
  }, [fuente]);

  // Girar 90°: se dibuja la foto girada y esa pasa a ser la foto
  const girarFoto = () => {
    if (!img) return;
    const c = document.createElement('canvas');
    c.width = img.naturalHeight;
    c.height = img.naturalWidth;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    try {
      setFuente(c.toDataURL('image/jpeg', 0.95));
      setPos({ x: 0, y: 0 });
    } catch {
      setError('Esta foto no se puede girar.');
    }
  };

  // Scale so the photo always covers the circle, then the person's zoom on top
  const baseScale = img ? FRAME / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const scale = baseScale * zoom;
  const w = img ? img.naturalWidth * scale : FRAME;
  const h = img ? img.naturalHeight * scale : FRAME;

  const clamp = (p: { x: number; y: number }) => {
    const maxX = Math.max(0, (w - FRAME) / 2);
    const maxY = Math.max(0, (h - FRAME) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, p.x)), y: Math.min(maxY, Math.max(-maxY, p.y)) };
  };

  useEffect(() => {
    setPos((p) => clamp(p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, img]);

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startY: e.clientY, x: pos.x, y: pos.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setPos(clamp({ x: drag.current.x + e.clientX - drag.current.startX, y: drag.current.y + e.clientY - drag.current.startY }));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const handleSave = () => {
    if (!img) return;
    const k = salida / FRAME;
    const canvas = document.createElement('canvas');
    canvas.width = salida;
    canvas.height = salida;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, salida, salida);
    const left = (FRAME - w) / 2 + pos.x;
    const top = (FRAME - h) / 2 + pos.y;
    ctx.drawImage(img, left * k, top * k, w * k, h * k);
    try {
      onSave(canvas.toDataURL('image/jpeg', salida > 500 ? 0.86 : 0.9));
    } catch {
      setError('Esta foto no se puede acomodar. Súbela desde el equipo.');
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-sm text-gray-500">Arrastra la foto para acomodarla</p>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z - e.deltaY * 0.0015)))}
        className="relative rounded-full overflow-hidden bg-[#f5f7fb] cursor-grab active:cursor-grabbing touch-none select-none shadow-[0_0_0_4px_#fff,0_0_0_6px_#86f2e4,0_18px_40px_-18px_rgba(14,28,46,0.45)]"
        style={{ width: FRAME, height: FRAME }}
      >
        {img && (
          <img
            src={fuente}
            alt=""
            draggable={false}
            className="absolute max-w-none pointer-events-none"
            style={{ width: w, height: h, left: (FRAME - w) / 2 + pos.x, top: (FRAME - h) / 2 + pos.y }}
          />
        )}
      </div>

      <div className="w-full flex items-center gap-3 px-2">
        <span className="material-symbols-outlined text-gray-400 text-lg">zoom_out</span>
        <input
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="flex-1 accent-[#006a61] cursor-pointer"
          aria-label="Acercar o alejar"
        />
        <span className="material-symbols-outlined text-gray-400 text-lg">zoom_in</span>
        {girar && (
          <button
            type="button"
            onClick={girarFoto}
            disabled={!img}
            title="Girar la foto"
            aria-label="Girar la foto"
            className="ml-1 w-9 h-9 rounded-full bg-[#f5f7fb] hover:bg-[#eef0f5] text-[#0e1c2e] flex items-center justify-center cursor-pointer disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-lg">rotate_right</span>
          </button>
        )}
      </div>

      {error && (
        <p className="w-full rounded-2xl bg-[#ffdad6] text-[#ba1a1a] px-4 py-2 text-xs font-semibold text-center">{error}</p>
      )}

      <div className="w-full grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="py-3 rounded-full bg-[#f5f7fb] hover:bg-[#eef0f5] text-[#0e1c2e] font-semibold cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!img}
          className="py-3 rounded-full bg-[#006a61] hover:bg-[#005049] disabled:bg-gray-300 text-white font-semibold cursor-pointer"
        >
          {textoGuardar}
        </button>
      </div>
    </div>
  );
};
