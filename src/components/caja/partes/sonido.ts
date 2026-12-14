// Pitido del lector de códigos (como en un supermercado).
export const pitido = (tipo: 'bien' | 'aviso' | 'error' = 'bien') => {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    const [forma, desde, hasta, dura] = {
      bien: ['sine', 880, 1046, 0.1],
      aviso: ['triangle', 440, 440, 0.22],
      error: ['sawtooth', 260, 260, 0.28],
    }[tipo] as [OscillatorType, number, number, number];
    osc.type = forma;
    osc.frequency.setValueAtTime(desde, t);
    if (hasta !== desde) osc.frequency.exponentialRampToValueAtTime(hasta, t + 0.08);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + dura);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(t + dura);
    osc.onended = () => void ctx.close();
  } catch {
    // sin sonido si el sistema no deja
  }
};
