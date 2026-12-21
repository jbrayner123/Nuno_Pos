// Puente con la impresora (electron/impresora.cjs).
export interface Impresora {
  nombre: string;
  visible: string;
  porDefecto: boolean;
}

interface ApiImpresora {
  lista: () => Promise<Impresora[]>;
  imprimir: (html: string, opciones: { impresora?: string; anchoMm?: number; copias?: number; pdf?: boolean }) => Promise<{ ok: boolean; error?: string; cancelado?: boolean; pdf?: string }>;
  imagen?: (html: string, opciones: { anchoMm?: number }) => Promise<{ ok: boolean; imagen?: string; error?: string }>;
  copiarImagen?: (dataUrl: string) => Promise<{ ok: boolean; error?: string }>;
}

const api = (): ApiImpresora | null => {
  const e = typeof window !== 'undefined' ? (window as { electronAPI?: { impresora?: ApiImpresora } }).electronAPI : undefined;
  return e?.impresora ?? null;
};

export const hayImpresion = () => api() !== null;

export const listaImpresoras = async (): Promise<Impresora[]> => {
  const a = api();
  return a ? a.lista() : [];
};

export const imprimirHtml = async (html: string, opciones: { impresora?: string; anchoMm?: number; copias?: number }) => {
  const a = api();
  if (!a) return { ok: false, error: 'La impresión solo funciona en la app de escritorio.' };
  return a.imprimir(html, opciones);
};

/** El recibo como imagen PNG (data URL), igual a como sale en el papel. */
export const imagenRecibo = async (html: string, anchoMm: number): Promise<{ ok: boolean; imagen?: string; error?: string }> => {
  const a = api();
  if (!a?.imagen) return { ok: false, error: 'La imagen del recibo solo funciona en la app de escritorio.' };
  return a.imagen(html, { anchoMm });
};

/** Copia la imagen para pegarla con Ctrl+V en WhatsApp. */
export const copiarImagen = async (dataUrl: string): Promise<{ ok: boolean; error?: string }> => {
  const a = api();
  if (a?.copiarImagen) return a.copiarImagen(dataUrl);
  try {
    // Fuera de la app de escritorio: el portapapeles del navegador
    const blob = await (await fetch(dataUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo copiar la imagen.' };
  }
};
