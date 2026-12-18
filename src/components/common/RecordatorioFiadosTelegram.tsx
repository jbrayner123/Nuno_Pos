// Cada hora (de 9 a. m. a 6 p. m.) mira quién lleva 15 días o más sin pagar un
// fiado y lo avisa por Telegram, con un botón para escribirle por WhatsApp.
// Mientras siga debiendo se vuelve a avisar cada 15 días. No pinta nada y
// nunca escribe solo por WhatsApp: el botón lo toca una persona.
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { avisosPrendidos } from '../../utils/avisosTelegram';
import { diaColombia } from '../../utils/clientesInactivos';
import { fiadosParaAvisar, mensajesFiados } from '../../utils/fiadosVencidos';
import { enviarTelegram, estadoTelegram } from '../../services/telegram';

const PRIMERA_MS = 90_000;
const CADA_MS = 60 * 60_000;
const HORA_DESDE = 9;
const HORA_HASTA = 18;

const horaColombia = () => Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Bogota' })) % 24;

type App = ReturnType<typeof useApp>;

export interface ResultadoFiados {
  personas: number;
  error?: string;
}

/**
 * Busca a quién avisar y lo manda por Telegram. Con `todos` (botón "Revisar ahora")
 * manda la lista completa de quienes deben hace 15 días o más, aunque ya se haya avisado.
 */
export const revisarFiadosSinPagar = async (leer: () => App, todos = false): Promise<ResultadoFiados> => {
  const t = await estadoTelegram();
  if (!t.configurado) return { personas: 0, error: 'Telegram no está configurado.' };
  if (!t.chats.length) return { personas: 0, error: 'Nadie está conectado al bot todavía.' };
  const hoy = diaColombia(new Date());
  const b = leer();
  const avisados = b.configuracion.telegram_fiados_avisados ?? {};
  const lista = fiadosParaAvisar({ clientes: b.clientes, movimientos: b.movimientosFiado, hoy, avisados }, todos);
  if (!lista.length) return { personas: 0 };
  let salio = false;
  let error: string | undefined;
  for (const m of mensajesFiados(lista)) {
    const r = await enviarTelegram(m.texto, m.botones);
    if (r.ok || r.guardado) salio = true;
    else error = r.error;
  }
  if (!salio) return { personas: 0, error: error || 'No se pudo enviar.' };
  // Se guarda a quién se avisó hoy; quien ya no debe se borra para no crecer sin fin
  const nuevos: Record<string, string> = {};
  const app = leer();
  for (const [id, dia] of Object.entries(app.configuracion.telegram_fiados_avisados ?? {})) {
    if (app.getClienteSaldoFiado(id) > 0) nuevos[id] = dia;
  }
  for (const c of lista) nuevos[c.id] = hoy;
  app.updateConfiguracion({ telegram_fiados_avisados: nuevos });
  return { personas: lista.length };
};

export const RecordatorioFiadosTelegram = () => {
  const app = useApp();
  const vivo = useRef(app);
  vivo.current = app;
  const revisando = useRef(false);
  const listo = app.estadoDatos === 'listo';

  useEffect(() => {
    if (!listo) return;
    const revisar = async () => {
      const a = vivo.current;
      if (revisando.current || a.estadoDatos !== 'listo') return;
      if (!avisosPrendidos(a.configuracion.telegram_avisos).fiados_sin_pagar) return;
      const h = horaColombia();
      if (h < HORA_DESDE || h >= HORA_HASTA) return;
      revisando.current = true;
      try {
        await revisarFiadosSinPagar(() => vivo.current);
      } catch {
        // se intenta en la próxima vuelta
      } finally {
        revisando.current = false;
      }
    };
    const primera = window.setTimeout(() => void revisar(), PRIMERA_MS);
    const tic = window.setInterval(() => void revisar(), CADA_MS);
    return () => {
      window.clearTimeout(primera);
      window.clearInterval(tic);
    };
  }, [listo]);

  return null;
};
