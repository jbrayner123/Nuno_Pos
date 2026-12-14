// Reconocedor de voz (Whisper) que corre dentro de la app. El modelo se baja
// una sola vez y queda guardado (ver electron/voz.cjs).
import type { AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

export const MODELO_VOZ = 'onnx-community/whisper-base';

export interface AvanceVoz {
  /** 0 a 1 mientras se baja o se prepara el modelo. */
  avance: number;
  texto: string;
}

const FALSO = 'https://nuno-voz.local';

let preparado: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

export const prepararVoz = (alAvanzar?: (a: AvanceVoz) => void): Promise<AutomaticSpeechRecognitionPipeline> => {
  if (preparado) return preparado;
  preparado = (async () => {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    // La librería solo trabaja con direcciones https: se le da una falsa y
    // por dentro se lleva a nuno-voz:// (el modelo guardado en el computador)
    env.remoteHost = `${FALSO}/`;
    env.fetch = ((entrada: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
      return fetch(u.startsWith(FALSO) ? `nuno-voz://modelos${u.slice(FALSO.length)}` : u, init);
    }) as typeof fetch;
    env.remotePathTemplate = '{model}/resolve/{revision}/';
    env.useBrowserCache = false;
    env.useWasmCache = false;
    const onnx = env.backends.onnx as { wasm?: Record<string, unknown> };
    if (onnx.wasm) {
      onnx.wasm.wasmPaths = {
        mjs: 'nuno-voz://wasm/ort-wasm-simd-threaded.asyncify.mjs',
        wasm: 'nuno-voz://wasm/ort-wasm-simd-threaded.asyncify.wasm',
      };
      onnx.wasm.numThreads = 1;
      onnx.wasm.proxy = false;
    }
    // Avance de la descarga (todos los archivos juntos)
    const archivos = new Map<string, { cargado: number; total: number }>();
    const p = await pipeline('automatic-speech-recognition', MODELO_VOZ, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (d: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (!alAvanzar || !d.file) return;
        if (d.status === 'progress' && d.total) archivos.set(d.file, { cargado: d.loaded ?? 0, total: d.total });
        if (d.status === 'done') {
          const a = archivos.get(d.file);
          if (a) a.cargado = a.total;
        }
        let c = 0;
        let t = 0;
        for (const a of archivos.values()) {
          c += a.cargado;
          t += a.total;
        }
        if (t > 0) alAvanzar({ avance: Math.min(1, c / t), texto: `Preparando el lector de audios (${Math.round((t / 1048576) * (c / t))} de ${Math.round(t / 1048576)} MB)` });
      },
    });
    return p as AutomaticSpeechRecognitionPipeline;
  })();
  preparado.catch(() => {
    preparado = null; // si falló (sin internet), se puede intentar de nuevo
  });
  return preparado;
};

/** Audio (16 kHz, una sola pista) → texto en español. */
export const transcribir = async (audio: Float32Array): Promise<string> => {
  const motor = await prepararVoz();
  const r = (await motor(audio, { language: 'spanish', task: 'transcribe', chunk_length_s: 30 })) as { text: string } | { text: string }[];
  const texto = Array.isArray(r) ? r.map((x) => x.text).join(' ') : r.text;
  return limpiarTranscripcion(texto);
};

/** Whisper a veces escribe cosas cuando no se dijo nada; se quitan. */
export const limpiarTranscripcion = (t: string) => {
  const s = t.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const plano = s.toLowerCase().replace(/[^\p{L}\s]/gu, '').trim();
  const relleno = ['gracias', 'gracias por ver el video', 'subtítulos realizados por la comunidad de amaraorg', 'música', 'aplausos', 'risas'];
  if (relleno.includes(plano) || /^\[.*\]$|^\(.*\)$/.test(s)) return '';
  return s;
};

/** Grabación (webm) → audio de 16 kHz para Whisper. */
export const audioDe = async (grabacion: Blob): Promise<Float32Array> => {
  const datos = await grabacion.arrayBuffer();
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const sonido = await ctx.decodeAudioData(datos);
    if (sonido.numberOfChannels === 1) return sonido.getChannelData(0);
    const a = sonido.getChannelData(0);
    const b = sonido.getChannelData(1);
    const mezcla = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) mezcla[i] = (a[i] + b[i]) / 2;
    return mezcla;
  } finally {
    void ctx.close();
  }
};

export const estadoVoz = async (): Promise<{ modeloListo: boolean; disponible: boolean }> => {
  const e = typeof window !== 'undefined' ? (window as { electronAPI?: { voz?: { estado: () => Promise<{ modeloListo: boolean }> } } }).electronAPI : undefined;
  if (!e?.voz) return { modeloListo: false, disponible: false };
  const r = await e.voz.estado();
  return { modeloListo: r.modeloListo, disponible: true };
};
