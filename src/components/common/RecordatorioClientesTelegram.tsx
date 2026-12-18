// Cada hora (de 9 a. m. a 6 p. m.) mira qué clientes habituales llevan 40 días o
// más sin pedir domicilio, comprar o bañar a su mascota y lo avisa por Telegram,
// con un botón para escribirles por WhatsApp. A cada cliente se le recuerda una
// sola vez por cada ausencia: si vuelve y se vuelve a perder, se avisa otra vez.
// No pinta nada y nunca escribe solo por WhatsApp: el botón lo toca una persona.
import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { avisosPrendidos } from '../../utils/avisosTelegram';
import { aCitaVista, instanteDe, type CitaBanosCompleta } from '../../utils/agendaBanos';
import { clientesParaRecordar, diaColombia, DIAS_MAXIMO, mensajesRecordatorio, type CitaParaRecordar } from '../../utils/clientesInactivos';
import { enviarTelegram, estadoTelegram } from '../../services/telegram';
import { citasBanos, estadoBanos } from '../../services/banos';

const PRIMERA_MS = 60_000;
const CADA_MS = 60 * 60_000;
const HORA_DESDE = 9;
const HORA_HASTA = 18;

const horaColombia = () => Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Bogota' })) % 24;
const sumarDias = (dia: string, n: number) => {
  const f = new Date(`${dia}T12:00:00`);
  f.setDate(f.getDate() + n);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};

/** Citas de Nuno-Baños de los últimos meses y las que vienen. null si hay cuenta pero no se pudieron traer. */
const citasDeBanos = async (hoy: string): Promise<CitaParaRecordar[] | null> => {
  const e = await estadoBanos().catch(() => null);
  if (!e || !e.configurado) return [];
  const r = await citasBanos(instanteDe(sumarDias(hoy, -(DIAS_MAXIMO + 250)), '00:00'), instanteDe(sumarDias(hoy, 180), '00:00')).catch(() => null);
  if (!r || !r.ok) return null; // sin saber de los baños se podría avisar a quien sí vino: mejor esperar
  return ((r.citas as CitaBanosCompleta[] | undefined) ?? []).map(aCitaVista);
};

type App = ReturnType<typeof useApp>;

export interface ResultadoRecordatorio {
  clientes: number;
  error?: string;
}

/**
 * Busca los clientes para recordar y los manda por Telegram. Recibe una función
 * que devuelve el estado de la app al momento (puede cambiar mientras espera).
 */
export const revisarClientesInactivos = async (leer: () => App): Promise<ResultadoRecordatorio> => {
  const t = await estadoTelegram();
  if (!t.configurado) return { clientes: 0, error: 'Telegram no está configurado.' };
  if (!t.chats.length) return { clientes: 0, error: 'Nadie está conectado al bot todavía.' };
  const hoy = diaColombia(new Date());
  const deBanos = await citasDeBanos(hoy);
  if (!deBanos) return { clientes: 0, error: 'No se pudieron traer los baños de Nuno-Baños. Se intenta más tarde.' };
  const b = leer();
  const avisados = b.configuracion.telegram_recordados ?? {};
  const lista = clientesParaRecordar({ clientes: b.clientes, mascotas: b.mascotas, ventas: b.ventas, citas: [...b.citas, ...deBanos], hoy, avisados });
  if (!lista.length) return { clientes: 0 };
  let salio = false;
  let error: string | undefined;
  for (const m of mensajesRecordatorio(lista)) {
    const r = await enviarTelegram(m.texto, m.botones);
    if (r.ok || r.guardado) salio = true;
    else error = r.error;
  }
  if (!salio) return { clientes: 0, error: error || 'No se pudo enviar.' };
  // Se recuerda a quién ya se le avisó; lo muy viejo se borra para no crecer sin fin
  const corte = sumarDias(hoy, -(DIAS_MAXIMO + 60));
  const nuevos: Record<string, string> = {};
  for (const [id, dia] of Object.entries(leer().configuracion.telegram_recordados ?? {})) if (dia >= corte) nuevos[id] = dia;
  for (const c of lista) nuevos[c.id] = c.ultima;
  leer().updateConfiguracion({ telegram_recordados: nuevos });
  return { clientes: lista.length };
};

export const RecordatorioClientesTelegram = () => {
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
      if (!avisosPrendidos(a.configuracion.telegram_avisos).clientes_inactivos) return;
      const h = horaColombia();
      if (h < HORA_DESDE || h >= HORA_HASTA) return;
      revisando.current = true;
      try {
        await revisarClientesInactivos(() => vivo.current);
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
