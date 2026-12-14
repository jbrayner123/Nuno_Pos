// Puente con la impresora (electron/impresora.cjs).
export interface Impresora {
  nombre: string;
  visible: string;
  porDefecto: boolean;
}

interface ApiImpresora {
  lista: () => Promise<Impresora[]>;
  imprimir: (html: string, opciones: { impresora?: string; anchoMm?: number; copias?: number; pdf?: boolean }) => Promise<{ ok: boolean; error?: string; cancelado?: boolean; pdf?: string }>;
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
