// Recordatorios: se piden por Telegram (audio o texto) o desde la caja.
// Cuando llega la hora suenan en tres lugares:
//   1. Telegram (a quien lo pidió; si se creó en la caja, a todas las personas conectadas)
//   2. Notificación de Windows en el computador de la caja
//   3. Una tarjeta dentro de la app, que queda hasta que alguien toque "Listo"
// Todo pasa dentro de la app: el computador tiene que estar prendido.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import type { Recordatorio } from '../../types';
import { nuevoId } from '../../utils/ids';
import { accionDelBot, entenderRecordatorio, mensajeAlSonar, textoCuando } from '../../utils/recordatorios';
import {
  alTocarAvisoWindows,
  avisoWindows,
  bajarAudioTelegram,
  enviarTelegram,
  estadoTelegram,
  mensajesTelegram,
  responderTelegram,
} from '../../services/telegram';
import { Flotante } from './Flotante';

const CADA_MS = 15_000; // cada cuánto se revisa Telegram y la hora
const MAX_AUDIO_S = 120;
const EVENTO_ABRIR = 'nuno-abrir-recordatorios';

type App = ReturnType<typeof useApp>;

/** Pasa a texto una nota de voz de Telegram (el motor de voz se carga solo la primera vez). */
const escuchar = async (fileId: string): Promise<string | null> => {
  const audio = await bajarAudioTelegram(fileId);
  if (!audio) return null;
  const { audioDe, transcribir } = await import('../../services/vozMotor');
  return transcribir(await audioDe(audio));
};

/** Sin pintura: lee lo que le escriben al bot y hace sonar los recordatorios a tiempo. */
export const MotorRecordatorios = () => {
  const app = useApp();
  const vivo = useRef(app);
  vivo.current = app;
  const ocupado = useRef(false);
  const sonando = useRef(new Set<string>());
  const listo = app.estadoDatos === 'listo';

  useEffect(() => {
    if (!listo) return;
    let telegramListo = false;
    let ultimaRevisionTelegram = 0;

    const atenderMensajes = async () => {
      // El estado de Telegram se mira cada minuto (no cada vuelta)
      if (Date.now() - ultimaRevisionTelegram > 60_000) {
        const e = await estadoTelegram();
        telegramListo = e.configurado && e.chats.length > 0;
        ultimaRevisionTelegram = Date.now();
      }
      if (!telegramListo) return;
      for (const m of await mensajesTelegram()) {
        let texto = m.texto;
        let escuchado = false;
        if (m.audio) {
          if (m.audio.duracion > MAX_AUDIO_S) {
            await responderTelegram(m.chatId, '🎙️ El audio es muy largo. Mándame uno de menos de 2 minutos.');
            continue;
          }
          let oido: string | null = null;
          try {
            oido = await escuchar(m.audio.fileId);
          } catch {
            oido = null;
          }
          if (!oido) {
            await responderTelegram(m.chatId, '🎙️ No pude escuchar el audio. Intenta otra vez o escríbelo.');
            continue;
          }
          texto = oido;
          escuchado = true;
        }
        const a = vivo.current;
        const suyos = a.recordatorios.filter((r) => r.chat_id === m.chatId);
        const accion = accionDelBot(texto, new Date(), suyos, escuchado);
        if (accion.tipo === 'nada') continue;
        if (accion.tipo === 'crear') {
          const r: Recordatorio = {
            id: nuevoId('rec'),
            texto: accion.texto,
            cuando: accion.cuando.toISOString(),
            origen: 'telegram',
            chat_id: m.chatId,
            creado_por: m.nombre,
            creado_en: new Date().toISOString(),
            estado: 'pendiente',
            dicho: texto.slice(0, 500),
          };
          if (!a.guardarRecordatorio(r)) {
            await responderTelegram(m.chatId, '😕 No pude guardar el recordatorio en la caja. Intenta otra vez.');
            continue;
          }
        }
        if (accion.tipo === 'borrar') a.borrarRecordatorio(accion.id);
        await responderTelegram(m.chatId, accion.respuesta);
      }
    };

    const hacerSonar = async () => {
      const ahora = new Date();
      const a = vivo.current;
      const toca = a.recordatorios.filter((r) => r.estado === 'pendiente' && new Date(r.cuando) <= ahora && !sonando.current.has(r.id));
      for (const r of toca) {
        sonando.current.add(r.id);
        a.guardarRecordatorio({ ...r, estado: 'avisado', avisado_en: ahora.toISOString() });
        void avisoWindows('⏰ Recordatorio', r.texto);
        window.dispatchEvent(new CustomEvent('nuno-recordatorio', { detail: r.id }));
        const texto = mensajeAlSonar(r.texto, new Date(r.cuando), ahora);
        // A quien lo pidió por Telegram; si se creó en la caja, a todas las personas conectadas
        const salio = r.chat_id ? await responderTelegram(r.chat_id, texto) : await enviarTelegram(texto);
        if (!salio.ok && r.chat_id) await enviarTelegram(texto); // por si esa persona se desconectó: a todas (si no hay internet queda guardado)
      }
    };

    const vuelta = async () => {
      if (ocupado.current || vivo.current.estadoDatos !== 'listo') return;
      ocupado.current = true;
      try {
        await hacerSonar();
        await atenderMensajes();
        await hacerSonar(); // por si el recordatorio que acaban de pedir era para ya
      } catch {
        // se intenta en la próxima vuelta
      } finally {
        ocupado.current = false;
      }
    };
    const primera = setTimeout(vuelta, 3000);
    const t = setInterval(vuelta, CADA_MS);
    // Tocar la notificación de Windows abre el panel de recordatorios
    const quitar = alTocarAvisoWindows(() => window.dispatchEvent(new Event(EVENTO_ABRIR)));
    return () => {
      clearTimeout(primera);
      clearInterval(t);
      quitar();
    };
  }, [listo]);

  return null;
};

const fechaCorta = (iso: string) => textoCuando(new Date(iso), new Date());

const posponer = (app: App, r: Recordatorio, minutos: number) =>
  app.guardarRecordatorio({ ...r, estado: 'pendiente', cuando: new Date(Date.now() + minutos * 60000).toISOString(), avisado_en: undefined });

/** Tarjetas que aparecen abajo a la derecha cuando suena un recordatorio. */
export const AvisosRecordatorio = () => {
  const app = useApp();
  const sonados = app.recordatorios.filter((r) => r.estado === 'avisado').slice(-3);
  return (
    <div className="fixed right-5 bottom-5 z-[60] flex flex-col gap-3 w-[360px] max-w-[calc(100vw-2.5rem)] pointer-events-none" data-avisos-recordatorio>
      <AnimatePresence>
        {sonados.map((r) => (
          <motion.div
            key={r.id}
            layout
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 60 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="pointer-events-auto rounded-[24px] bg-[#1c1c1e] text-white shadow-2xl p-4"
            data-aviso-recordatorio
          >
            <div className="flex items-start gap-3">
              <motion.span
                animate={{ rotate: [0, -14, 14, -14, 14, 0] }}
                transition={{ repeat: Infinity, repeatDelay: 2.5, duration: 0.7 }}
                className="w-11 h-11 rounded-2xl bg-[#f6d066] text-[#1c1c1e] flex items-center justify-center shrink-0"
              >
                <span className="material-symbols-outlined text-[24px]">alarm</span>
              </motion.span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-white/60">Recordatorio · {new Date(r.cuando).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true })}</p>
                <p className="font-display font-semibold text-[17px] leading-snug break-words">{r.texto}</p>
                {r.creado_por && <p className="text-[11px] text-white/50 mt-0.5">Lo pidió {r.creado_por}</p>}
              </div>
            </div>
            <div className="flex gap-2 mt-3">
              <button type="button" onClick={() => posponer(app, r, 10)} className="flex-1 h-10 rounded-full bg-white/10 hover:bg-white/20 text-sm font-semibold cursor-pointer">
                En 10 min
              </button>
              <button
                type="button"
                onClick={() => app.guardarRecordatorio({ ...r, estado: 'listo' })}
                className="flex-1 h-10 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] text-[#1c1c1e] text-sm font-bold cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px]">check</span>
                Listo
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

/** Botón del encabezado: ver los recordatorios y crear uno escribiendo como se habla. */
export const BotonRecordatorios = () => {
  const app = useApp();
  const ancla = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [aviso, setAviso] = useState('');
  const [, setReloj] = useState(0);

  useEffect(() => {
    const abrir = () => setAbierto(true);
    window.addEventListener(EVENTO_ABRIR, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR, abrir);
  }, []);
  // Para que "en 5 minutos" se vaya actualizando con el panel abierto
  useEffect(() => {
    if (!abierto) return;
    const t = setInterval(() => setReloj((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [abierto]);

  const pendientes = useMemo(() => app.recordatorios.filter((r) => r.estado === 'pendiente'), [app.recordatorios]);
  const sonados = app.recordatorios.filter((r) => r.estado === 'avisado');
  const entendido = texto.trim() ? entenderRecordatorio(texto, new Date()) : null;

  const crear = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entendido) {
      setAviso('Dime cuándo y qué. Ejemplo: «mañana a las 3 llamar a Agroventa».');
      return;
    }
    const ok = app.guardarRecordatorio({
      id: nuevoId('rec'),
      texto: entendido.que,
      cuando: entendido.cuando.toISOString(),
      origen: 'caja',
      creado_por: app.currentUser?.nombre_completo,
      creado_en: new Date().toISOString(),
      estado: 'pendiente',
      dicho: texto.trim().slice(0, 500),
    });
    if (ok) {
      setTexto('');
      setAviso('');
    }
  };

  return (
    <>
      <motion.button
        ref={ancla}
        type="button"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.93 }}
        onClick={() => setAbierto(!abierto)}
        className="relative bg-white hover:bg-[#fff4cc] rounded-full h-11 min-w-11 px-2.5 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        title="Recordatorios"
        aria-label="Recordatorios"
        data-boton-recordatorios
      >
        <motion.span
          animate={sonados.length ? { rotate: [0, -12, 12, -12, 0] } : {}}
          transition={{ repeat: Infinity, repeatDelay: 2, duration: 0.6 }}
          className="material-symbols-outlined text-[#1c1c1e] text-[22px]"
        >
          alarm
        </motion.span>
        {(sonados.length > 0 || pendientes.length > 0) && (
          <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full ${sonados.length ? 'bg-[#f6d066] text-[#1c1c1e]' : 'bg-[#e8e9ef] text-[#1c1c1e]'}`}>
            {sonados.length || pendientes.length}
          </span>
        )}
      </motion.button>
      <Flotante ancla={ancla} abierto={abierto} onCerrar={() => setAbierto(false)} ancho={400} alinear="derecha" etiqueta="Recordatorios" relleno="p-0">
        <div className="flex flex-col max-h-[70vh]" data-panel-recordatorios>
          <div className="px-5 pt-4 pb-3">
            <h3 className="font-display font-semibold text-[18px] text-[#1c1c1e] flex items-center gap-2">
              <span className="material-symbols-outlined text-[22px]">alarm</span>
              Recordatorios
            </h3>
            <p className="text-[12px] text-[#5b6577]">También puedes mandarle un audio al bot de Telegram.</p>
          </div>
          <form onSubmit={crear} className="px-5 pb-3">
            <div className="flex gap-2">
              <input
                value={texto}
                onChange={(e) => {
                  setTexto(e.target.value);
                  setAviso('');
                }}
                placeholder="Ej: mañana a las 3 llamar a Agroventa"
                aria-label="Nuevo recordatorio"
                className="flex-1 min-w-0 h-11 rounded-full bg-[#f5f6fa] px-4 text-sm text-[#1c1c1e] placeholder:text-[#a0a0a8] focus:outline-none focus:ring-2 focus:ring-[#489898]"
                data-nuevo-recordatorio
              />
              <button type="submit" className="h-11 px-4 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white text-sm font-semibold cursor-pointer">
                Crear
              </button>
            </div>
            {entendido && (
              <p className="mt-2 text-[12px] text-[#134e4a] bg-[#a6dcd4]/35 rounded-xl px-3 py-1.5" data-vista-previa>
                ⏰ {textoCuando(entendido.cuando, new Date())} · <b>{entendido.que}</b>
              </p>
            )}
            {aviso && <p className="mt-2 text-[12px] text-[#8a1c3a]">{aviso}</p>}
          </form>
          <div className="overflow-y-auto px-3 pb-3 flex flex-col gap-1.5">
            {sonados.map((r) => (
              <FilaRecordatorio key={r.id} r={r} sonado onListo={() => app.guardarRecordatorio({ ...r, estado: 'listo' })} onBorrar={() => app.borrarRecordatorio(r.id)} />
            ))}
            {pendientes.map((r) => (
              <FilaRecordatorio key={r.id} r={r} onBorrar={() => app.borrarRecordatorio(r.id)} />
            ))}
            {!sonados.length && !pendientes.length && (
              <div className="text-center text-[13px] text-[#8a8f9c] py-6">
                <span className="material-symbols-outlined text-[30px] block mb-1">alarm_off</span>
                No hay recordatorios pendientes.
              </div>
            )}
          </div>
        </div>
      </Flotante>
    </>
  );
};

const FilaRecordatorio: React.FC<{ r: Recordatorio; sonado?: boolean; onListo?: () => void; onBorrar: () => void }> = ({ r, sonado, onListo, onBorrar }) => (
  <div className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${sonado ? 'bg-[#fff4cc]' : 'bg-[#f5f6fa]'}`} data-fila-recordatorio>
    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${sonado ? 'bg-[#f6d066]' : 'bg-white'}`}>
      <span className="material-symbols-outlined text-[19px] text-[#1c1c1e]">{r.origen === 'telegram' ? (r.dicho ? 'mic' : 'send') : 'alarm'}</span>
    </span>
    <div className="min-w-0 flex-1">
      <p className="text-[14px] font-semibold text-[#1c1c1e] leading-snug break-words">{r.texto}</p>
      <p className="text-[11px] text-[#5b6577]">
        {sonado ? 'Sonó ' : ''}
        {fechaCorta(r.cuando)}
        {r.creado_por ? ` · ${r.creado_por}` : ''}
      </p>
    </div>
    {sonado && onListo && (
      <button type="button" onClick={onListo} title="Ya lo hice" aria-label="Listo" className="w-9 h-9 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] flex items-center justify-center cursor-pointer shrink-0">
        <span className="material-symbols-outlined text-[18px]">check</span>
      </button>
    )}
    <button type="button" onClick={onBorrar} title="Quitar" aria-label="Quitar recordatorio" className="w-9 h-9 rounded-full hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer shrink-0 text-[#5b6577]">
      <span className="material-symbols-outlined text-[18px]">delete</span>
    </button>
  </div>
);
