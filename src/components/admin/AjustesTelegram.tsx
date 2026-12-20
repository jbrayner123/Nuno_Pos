// Avisos por Telegram: conectar el bot, conectar a las personas y elegir qué avisos llegan.
// El token solo se escribe aquí (nunca en un chat) y se guarda cifrado en el computador.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { esAdmin } from '../../utils/permissions';
import { confirmar } from '../../utils/dialogos';
import { avisosPrendidos, textoStock } from '../../utils/avisosTelegram';
import {
  buscarPersonasTelegram,
  enviarTelegram,
  estadoTelegram,
  guardarTokenTelegram,
  nuevoCodigoTelegram,
  olvidarTelegram,
  quitarPersonaTelegram,
  type EstadoTelegram,
} from '../../services/telegram';
import type { AvisosTelegramConfig } from '../../types';
import { revisarClientesInactivos } from '../common/RecordatorioClientesTelegram';
import { revisarFiadosSinPagar } from '../common/RecordatorioFiadosTelegram';

const field =
  'w-full h-11 rounded-2xl bg-[#f5f6fa] border border-[#ecedf2] px-4 text-sm text-[#1c1c1e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#a6dcd4] transition-colors';
const boton =
  'h-10 px-4 rounded-full text-sm font-semibold cursor-pointer transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5';

const AVISOS: { k: keyof AvisosTelegramConfig; titulo: string; desc: string; icono: string; tint: string }[] = [
  { k: 'agotado', titulo: 'Se agotó', desc: 'Cuando un producto llega a cero.', icono: 'error', tint: 'bg-[#ffdad6] text-[#d9534f]' },
  { k: 'stock_bajo', titulo: 'Quedan pocos', desc: 'Cuando un producto baja de su mínimo.', icono: 'warning', tint: 'bg-[#fef9c3] text-[#854d0e]' },
  { k: 'cierre', titulo: 'Cierre de caja', desc: 'Resumen de ventas y del cajón al cerrar.', icono: 'receipt_long', tint: 'bg-[#dcdaf2]/70 text-[#1c1c1e]' },
  {
    k: 'clientes_inactivos',
    titulo: 'Clientes para recordar',
    desc: 'Habituales con 40 días o más sin pedir domicilio ni baño. Trae botón de WhatsApp.',
    icono: 'favorite',
    tint: 'bg-[#fadadd] text-[#b4325a]',
  },
  {
    k: 'fiados_sin_pagar',
    titulo: 'Fiados sin pagar',
    desc: 'Quien lleva 15 días o más sin pagar lo que se le fió. Trae botón de WhatsApp.',
    icono: 'money_off',
    tint: 'bg-[#fef3c7] text-[#92400e]',
  },
];

const Paso: React.FC<{ n: number; titulo: string; hecho?: boolean; children: React.ReactNode }> = ({ n, titulo, hecho, children }) => (
  <div className="flex gap-3">
    <span
      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold ${
        hecho ? 'bg-[#1c1c1e] text-white' : 'bg-[#e8e9ef] text-[#1c1c1e]'
      }`}
    >
      {hecho ? <span className="material-symbols-outlined text-base">check</span> : n}
    </span>
    <div className="flex-1 min-w-0 flex flex-col gap-2 pb-1">
      <p className="text-sm font-bold text-[#1c1c1e] mt-1.5">{titulo}</p>
      {children}
    </div>
  </div>
);

export const AjustesTelegram: React.FC = () => {
  const app = useApp();
  const { currentUser, configuracion, updateConfiguracion, productos, categorias } = app;
  const vivo = useRef(app);
  vivo.current = app;
  const puedeEditar = esAdmin(currentUser);
  const [estado, setEstado] = useState<EstadoTelegram | null>(null);
  const [token, setToken] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const esperando = useRef<ReturnType<typeof setInterval> | null>(null);
  const prendidos = avisosPrendidos(configuracion.telegram_avisos);

  const recargar = useCallback(() => estadoTelegram().then(setEstado), []);
  useEffect(() => {
    recargar();
  }, [recargar]);

  const pararEspera = () => {
    if (esperando.current) clearInterval(esperando.current);
    esperando.current = null;
  };
  useEffect(() => pararEspera, []);

  const conectarBot = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado('token');
    setMensaje(null);
    const r = await guardarTokenTelegram(token);
    setOcupado(null);
    setToken('');
    setMensaje(r.ok ? { ok: true, texto: `Bot conectado: @${r.bot}` } : { ok: false, texto: r.error || 'No se pudo conectar.' });
    recargar();
  };

  // Muestra un código y revisa cada 3 segundos (por 3 minutos) si alguien se lo mandó al bot
  const conectarPersona = async () => {
    setMensaje(null);
    const r = await nuevoCodigoTelegram();
    if (!r.ok || !r.codigo) return setMensaje({ ok: false, texto: r.error || 'No se pudo crear el código.' });
    setCodigo(r.codigo);
    pararEspera();
    let vueltas = 0;
    esperando.current = setInterval(async () => {
      vueltas++;
      const b = await buscarPersonasTelegram();
      if (b.ok && b.nuevas && b.nuevas.length) {
        pararEspera();
        setCodigo(null);
        setMensaje({ ok: true, texto: `${b.nuevas.map((p) => p.nombre).join(', ')} ya recibe los avisos.` });
        recargar();
      } else if (!b.ok && b.error) {
        setMensaje({ ok: false, texto: b.error });
      }
      if (vueltas >= 60) {
        pararEspera();
        setCodigo(null);
      }
    }, 3000);
  };

  const quitar = async (id: string, nombre: string) => {
    if (!(await confirmar(`¿Dejar de mandarle avisos a ${nombre}?`, { titulo: 'Quitar de Telegram' }))) return;
    await quitarPersonaTelegram(id);
    recargar();
  };

  const desconectar = async () => {
    if (!(await confirmar('Se borra el token del bot y la lista de personas. Para volver a usarlo hay que conectarlo de nuevo.', { titulo: 'Desconectar Telegram' })))
      return;
    pararEspera();
    setCodigo(null);
    await olvidarTelegram();
    setMensaje(null);
    recargar();
  };

  // Prueba: un mensaje igual a los de verdad, con los productos que tienen menos unidades
  const probar = async () => {
    setOcupado('prueba');
    setMensaje(null);
    const ejemplos = [...productos].filter((p) => p.activo).sort((a, b) => a.stock_actual - b.stock_actual).slice(0, 2);
    const completar = (p: (typeof productos)[number]) => ({
      ...p,
      categoria: categorias.find((c) => c.id === p.categoria_id)?.nombre,
      precio: p.precio_venta,
      proveedor: p.proveedor || undefined,
    });
    const ejemplo = textoStock(
      { agotados: ejemplos.filter((p) => p.stock_actual <= 0).map(completar), pocos: ejemplos.filter((p) => p.stock_actual > 0).map(completar) },
      avisosPrendidos(),
      new Date().toISOString()
    );
    const r = await enviarTelegram(
      `🐾 <b>PRUEBA DE NUNO PET SHOP</b>\nSi te llegó esto, los avisos funcionan. Así se ven:${ejemplo ? `\n\n${ejemplo}` : ''}`
    );
    setOcupado(null);
    if (r.ok) setMensaje({ ok: true, texto: `Prueba enviada a ${r.enviados} persona${r.enviados === 1 ? '' : 's'}.` });
    else if (r.guardado) setMensaje({ ok: false, texto: 'No hay internet: la prueba se manda sola cuando vuelva.' });
    else setMensaje({ ok: false, texto: r.error || 'No se pudo enviar.' });
    recargar();
  };

  // Mira ya mismo qué clientes habituales hace rato no vienen y los manda (sin esperar la revisión de cada hora)
  const revisarClientes = async () => {
    setOcupado('clientes');
    setMensaje(null);
    const r = await revisarClientesInactivos(() => vivo.current).catch((e) => ({ clientes: 0, error: e instanceof Error ? e.message : String(e) }));
    setOcupado(null);
    if (r.error) setMensaje({ ok: false, texto: r.error });
    else if (!r.clientes) setMensaje({ ok: true, texto: 'No hay clientes nuevos para recordar. A los que ya se les avisó no se les repite.' });
    else setMensaje({ ok: true, texto: `Se mandó el recordatorio de ${r.clientes} cliente${r.clientes === 1 ? '' : 's'}.` });
    recargar();
  };

  // Manda ya mismo la lista de quienes deben hace 15 días o más (aunque ya se les haya avisado)
  const revisarFiados = async () => {
    setOcupado('fiados');
    setMensaje(null);
    const r = await revisarFiadosSinPagar(() => vivo.current, true).catch((e) => ({ personas: 0, error: e instanceof Error ? e.message : String(e) }));
    setOcupado(null);
    if (r.error) setMensaje({ ok: false, texto: r.error });
    else if (!r.personas) setMensaje({ ok: true, texto: 'Nadie lleva 15 días o más sin pagar un fiado.' });
    else setMensaje({ ok: true, texto: `Se mandó el aviso de ${r.personas} persona${r.personas === 1 ? '' : 's'} que no ha${r.personas === 1 ? '' : 'n'} pagado.` });
    recargar();
  };

  const cambiarAviso = (k: keyof AvisosTelegramConfig) =>
    updateConfiguracion({ telegram_avisos: { ...prendidos, [k]: !prendidos[k] } });

  if (!estado) return <p className="text-sm text-gray-500">Cargando…</p>;

  const personas = estado.chats;
  const enlace = estado.bot ? `https://t.me/${estado.bot}` : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-3xl p-5 bg-gradient-to-br from-[#229ED9] to-[#1c7fb3] text-white flex items-center gap-4">
        <span className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-3xl">send</span>
        </span>
        <div className="min-w-0">
          <h3 className="font-display font-bold text-lg leading-tight">Avisos por Telegram</h3>
          <p className="text-sm text-white/85 mt-0.5">
            {estado.configurado
              ? `Bot @${estado.bot} · ${personas.length} persona${personas.length === 1 ? '' : 's'} recibe${personas.length === 1 ? '' : 'n'} los avisos`
              : 'La caja te avisa al celular cuando algo se agota, cuando se cierra la caja y cuando alguien no ha pagado un fiado.'}
          </p>
        </div>
        {estado.pendientes > 0 && (
          <span className="ml-auto shrink-0 text-xs font-semibold bg-white/20 rounded-full px-3 py-1">
            {estado.pendientes} esperando internet
          </span>
        )}
      </div>

      {!puedeEditar && !estado.configurado && (
        <p className="text-sm text-gray-500">Pide a una administradora que conecte el bot de Telegram.</p>
      )}

      {puedeEditar && (
        <div className="flex flex-col gap-4">
          <Paso n={1} titulo="Conectar el bot" hecho={estado.configurado}>
            {estado.configurado ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-[#a6dcd4]/40 text-[#1c1c1e] px-3 py-1 font-semibold">@{estado.bot}</span>
                <button type="button" onClick={desconectar} className={`${boton} bg-[#f5f6fa] hover:bg-[#ffdad6] text-[#1c1c1e]`}>
                  Desconectar
                </button>
              </div>
            ) : (
              <>
                <p className="text-xs text-gray-500 leading-relaxed">
                  En Telegram abre <strong>@BotFather</strong>, escribe <strong>/newbot</strong>, ponle un nombre (por ejemplo "NUNO Avisos") y
                  copia el token que te da. Pégalo aquí. No lo mandes por chat a nadie.
                </p>
                <form onSubmit={conectarBot} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="123456789:AAH…"
                    aria-label="Token del bot de Telegram"
                    autoComplete="off"
                    required
                    className={field}
                  />
                  <button type="submit" disabled={ocupado === 'token'} className={`${boton} h-11 bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white shrink-0`}>
                    {ocupado === 'token' ? 'Probando…' : 'Conectar'}
                  </button>
                </form>
              </>
            )}
          </Paso>

          {estado.configurado && (
            <Paso n={2} titulo="¿Quién recibe los avisos?" hecho={personas.length > 0}>
              {personas.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {personas.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-[#f5f6fa] px-3 py-2">
                      <span className="w-8 h-8 rounded-full bg-[#229ED9] text-white flex items-center justify-center text-sm font-bold">
                        {p.nombre.charAt(0).toUpperCase()}
                      </span>
                      <span className="text-sm font-semibold text-[#1c1c1e] flex-1 truncate">{p.nombre}</span>
                      <button
                        type="button"
                        onClick={() => quitar(p.id, p.nombre)}
                        title={`Quitar a ${p.nombre}`}
                        className="w-8 h-8 rounded-full hover:bg-[#ffdad6] text-gray-500 hover:text-[#d9534f] flex items-center justify-center cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-lg">close</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {codigo ? (
                <div className="rounded-2xl border-2 border-dashed border-[#229ED9]/50 bg-[#229ED9]/5 p-4 flex flex-col gap-2">
                  <p className="text-sm text-[#1c1c1e]">
                    Desde el celular de la persona, abre el bot{' '}
                    {enlace ? (
                      <a href={enlace} target="_blank" rel="noreferrer" className="font-semibold text-[#1c7fb3] underline">
                        @{estado.bot}
                      </a>
                    ) : null}
                    , toca <strong>Iniciar</strong> y mándale este número:
                  </p>
                  <p className="font-display font-bold text-4xl tracking-[0.3em] text-[#1c1c1e] text-center py-1">{codigo}</p>
                  <p className="text-xs text-gray-500 flex items-center gap-1.5 justify-center">
                    <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                    Esperando el mensaje… (el número sirve 15 minutos)
                  </p>
                </div>
              ) : (
                <button type="button" onClick={conectarPersona} className={`${boton} self-start bg-[#229ED9] hover:bg-[#1c7fb3] text-white`}>
                  <span className="material-symbols-outlined text-base">person_add</span>
                  Conectar a alguien
                </button>
              )}
            </Paso>
          )}

          {estado.configurado && personas.length > 0 && (
            <Paso n={3} titulo="Probar">
              <button type="button" onClick={probar} disabled={ocupado === 'prueba'} className={`${boton} self-start bg-[#f5f6fa] hover:bg-[#a6dcd4]/50 text-[#1c1c1e]`}>
                <span className="material-symbols-outlined text-base">send</span>
                {ocupado === 'prueba' ? 'Enviando…' : 'Mandar un aviso de prueba'}
              </button>
            </Paso>
          )}
        </div>
      )}

      {mensaje && (
        <p role="status" className={`text-sm font-semibold ${mensaje.ok ? 'text-[#256565]' : 'text-[#8a1010]'}`}>
          {mensaje.texto}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-sm font-bold text-[#1c1c1e]">Qué avisos llegan</p>
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-3">
          {AVISOS.map((a) => {
            const on = prendidos[a.k];
            return (
              <button
                key={a.k}
                type="button"
                role="switch"
                aria-checked={on}
                disabled={!puedeEditar}
                onClick={() => cambiarAviso(a.k)}
                className={`rounded-2xl p-4 flex items-start gap-3 text-left border transition-colors cursor-pointer disabled:cursor-default ${
                  on ? 'bg-white border-[#a6dcd4] shadow-sm' : 'bg-[#f5f6fa] border-transparent opacity-70'
                }`}
              >
                <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${a.tint}`}>
                  <span className="material-symbols-outlined">{a.icono}</span>
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-display font-bold text-[#1c1c1e]">{a.titulo}</span>
                  <span className="block text-xs text-gray-500 mt-0.5">{a.desc}</span>
                </span>
                <span className={`w-10 h-6 rounded-full p-0.5 shrink-0 transition-colors ${on ? 'bg-[#1c1c1e]' : 'bg-gray-300'}`}>
                  <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
                </span>
              </button>
            );
          })}
        </div>
        {estado.configurado && personas.length > 0 && prendidos.clientes_inactivos && (
          <div className="rounded-2xl bg-[#fadadd]/50 p-4 flex flex-wrap items-center gap-3" data-recordar-clientes>
            <span className="flex-1 min-w-[220px] text-sm text-[#1c1c1e]">
              Se revisa sola cada hora, de 9 a. m. a 6 p. m. A cada cliente se le recuerda <b>una sola vez</b> hasta que vuelva.
            </span>
            <button
              type="button"
              onClick={revisarClientes}
              disabled={!!ocupado || !puedeEditar}
              className={`${boton} bg-[#1c1c1e] text-white hover:bg-black`}
            >
              <span className="material-symbols-outlined text-lg">{ocupado === 'clientes' ? 'progress_activity' : 'person_search'}</span>
              {ocupado === 'clientes' ? 'Revisando…' : 'Revisar ahora'}
            </button>
          </div>
        )}
        {estado.configurado && personas.length > 0 && prendidos.fiados_sin_pagar && (
          <div className="rounded-2xl bg-[#fef3c7]/70 p-4 flex flex-wrap items-center gap-3" data-avisar-fiados>
            <span className="flex-1 min-w-[220px] text-sm text-[#1c1c1e]">
              <b>Fiados sin pagar:</b> se revisa solo cada hora, de 9 a. m. a 6 p. m. Mientras la persona siga debiendo, se vuelve a avisar <b>cada 15 días</b>.
            </span>
            <button
              type="button"
              onClick={revisarFiados}
              disabled={!!ocupado || !puedeEditar}
              className={`${boton} bg-[#1c1c1e] text-white hover:bg-black`}
            >
              <span className="material-symbols-outlined text-lg">{ocupado === 'fiados' ? 'progress_activity' : 'send'}</span>
              {ocupado === 'fiados' ? 'Enviando…' : 'Mandar lista ahora'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
