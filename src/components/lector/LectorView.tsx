// Pantalla "Lector celular": vincular celulares con QR y ver los códigos que llegan.
// Hace lo mismo que el NUNO Lector .exe, pero dentro de la app.
import React, { useEffect, useState } from 'react';
import { apiLector, celularesConectados, usarEstadoLector, type EstadoLector, type ModoLector, type OrigenLectura } from '../../services/lector';
import { Aviso, botonChico, botonPrincipal } from '../common/formulario';
import { TituloTarjeta, tarjeta } from '../admin/piezas';
import { confirmar } from '../../utils/dialogos';

const MODOS: { id: ModoLector; texto: string; icono: string }[] = [
  { id: 'internet', texto: 'Internet (datos o cualquier Wi-Fi)', icono: 'public' },
  { id: 'iphone', texto: 'iPhone (página web, sin app)', icono: 'phone_iphone' },
  { id: 'wifi', texto: 'Wi-Fi de la tienda', icono: 'wifi' },
  { id: 'usb', texto: 'Cable USB', icono: 'usb' },
];

const ORIGEN: Record<OrigenLectura, { texto: string; icono: string }> = {
  internet: { texto: 'Internet', icono: 'public' },
  wifi: { texto: 'Wi-Fi', icono: 'wifi' },
  usb: { texto: 'Cable', icono: 'usb' },
};

const hora = (t?: number) => (t ? new Date(t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '');

const Punto: React.FC<{ color: 'verde' | 'amarillo' | 'rojo' | 'gris' }> = ({ color }) => (
  <span
    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
      { verde: 'bg-[#16a34a]', amarillo: 'bg-[#eab308] animate-pulse', rojo: 'bg-[#dc2626]', gris: 'bg-gray-300' }[color]
    }`}
  />
);

const Fila: React.FC<{ color: 'verde' | 'amarillo' | 'rojo' | 'gris'; titulo: string; detalle: string }> = ({ color, titulo, detalle }) => (
  <div className="flex items-start gap-3 rounded-2xl bg-[#f5f6fa] px-4 py-3">
    <span className="mt-1.5">
      <Punto color={color} />
    </span>
    <div className="min-w-0">
      <p className="text-sm font-semibold text-[#1c1c1e]">{titulo}</p>
      <p className="text-xs text-gray-500 leading-relaxed">{detalle}</p>
    </div>
  </div>
);

const pasos: Record<ModoLector, string[]> = {
  internet: [
    'El celular puede estar con datos móviles o en cualquier Wi-Fi.',
    'En la app NUNO Lector toca el engranaje ⚙ y luego "Vincular con la caja".',
    'Apunta la cámara a este QR.',
    'La primera vez pide tu usuario y PIN de la caja. Después ese celular entra solo.',
  ],
  iphone: [
    'Sirve para iPhone o cualquier celular sin la app. Puede estar con datos o en cualquier Wi-Fi.',
    'Abre la cámara del iPhone, apunta a este QR y toca el enlace que aparece.',
    'Entra con tu usuario y PIN de la caja (se pide cada vez que se conecta).',
    'Para tenerlo como app: en Safari toca Compartir → "Agregar a inicio".',
  ],
  wifi: [
    'El celular y este computador deben estar en el mismo Wi-Fi.',
    'En la app NUNO Lector toca el engranaje ⚙ y luego "Vincular con la caja".',
    'Apunta la cámara a este QR. Si Windows pregunta por el firewall, toca "Permitir".',
    'La primera vez pide tu usuario y PIN de la caja. Después ese celular entra solo.',
  ],
  usb: [
    'Conecta el celular al computador con el cable.',
    'En el celular activa la "Depuración USB" (Opciones de desarrollador).',
    'Toca "Conectar por cable" y luego, en la app NUNO Lector, vincula con este QR.',
  ],
};

export const LectorView: React.FC = () => {
  const api = apiLector();
  const [estado, setEstado] = usarEstadoLector();
  const [modo, setModo] = useState<ModoLector>('internet');
  const [ip, setIp] = useState('');
  const [qr, setQr] = useState<{ texto: string; imagen: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [usb, setUsb] = useState<{ ok: boolean; mensaje: string; sinAdb?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [pagina, setPagina] = useState<string | null>(null); // lo que se escribe; null = aún no se toca
  const [avisoPagina, setAvisoPagina] = useState<{ ok: boolean; mensaje: string } | null>(null);

  const ipElegida = ip && estado?.ips.includes(ip) ? ip : estado?.ip || '';
  const ipsTexto = estado?.ips.join(',') ?? '';

  // El QR se pide de nuevo al cambiar de pestaña, de red o de vinculación
  const llave = `${modo}|${ipElegida}|${ipsTexto}|${estado?.relay === 'conectado'}|${estado?.paginaWeb ?? ''}`;
  useEffect(() => {
    if (!api) return;
    let vivo = true;
    void api.qr(modo, modo === 'wifi' ? ipElegida : undefined).then((r) => vivo && setQr(r));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llave]);

  if (!api) {
    return (
      <div className="max-w-xl">
        <Aviso tipo="info">El lector con el celular solo funciona en la app de escritorio de NUNO Pet Shop.</Aviso>
      </div>
    );
  }

  const hacer = async (accion: () => Promise<EstadoLector>) => {
    setOcupado(true);
    try {
      setEstado(await accion());
    } finally {
      setOcupado(false);
    }
  };

  const copiar = async () => {
    if (!qr?.texto) return;
    await navigator.clipboard.writeText(qr.texto).catch(() => undefined);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const nuevoQr = async () => {
    const si = await confirmar(
      'Todos los celulares quedan desvinculados: habrá que escanear el QR nuevo y entrar con usuario y PIN en cada uno. Si solo quieres quitar un celular, usa la lista "Celulares con permiso".',
      { titulo: '¿Hacer un QR nuevo?', aceptar: 'Sí, hacer uno nuevo', peligro: true }
    );
    if (si) {
      await hacer(() => api.nuevaVinculacion());
      const r = await api.qr('internet');
      setQr(r);
    }
  };

  const guardarPagina = async () => {
    if (!api.paginaWeb) return;
    setOcupado(true);
    try {
      const r = await api.paginaWeb(pagina ?? estado?.paginaWeb ?? '');
      setEstado(r.estado);
      setAvisoPagina({ ok: r.ok, mensaje: r.mensaje });
      if (r.ok) setPagina(null);
    } finally {
      setOcupado(false);
    }
  };

  const quitarCelular = async (d: { id: string; equipo: string; nombre: string }) => {
    const si = await confirmar(`${d.equipo} (${d.nombre}) dejará de mandar códigos. Para volver a usarlo habrá que entrar otra vez con usuario y PIN.`, {
      titulo: '¿Quitar este celular?',
      aceptar: 'Sí, quitarlo',
      peligro: true,
    });
    if (si && api.quitarDispositivo) await hacer(() => api.quitarDispositivo!(d.id));
  };

  const conectarUsb = async () => {
    setOcupado(true);
    setUsb({ ok: true, mensaje: 'Buscando el celular…' });
    try {
      setUsb(await api.usb());
    } finally {
      setOcupado(false);
    }
  };

  const encendido = estado?.encendido ?? false;
  const total = celularesConectados(estado);

  // Estado del servidor local (Wi-Fi y cable)
  const local = !estado
    ? { color: 'gris' as const, titulo: 'Cargando…', detalle: '' }
    : estado.servidor === 'listo'
      ? { color: 'verde' as const, titulo: 'Wi-Fi y cable: listos', detalle: `Este computador escucha en ${estado.ip}:${estado.puerto}.` }
      : estado.servidor === 'encendiendo'
        ? { color: 'amarillo' as const, titulo: 'Encendiendo…', detalle: 'Un momento.' }
        : estado.servidor === 'apagado'
          ? { color: 'gris' as const, titulo: 'Lector apagado', detalle: 'Enciéndelo con el botón de arriba.' }
          : { color: 'rojo' as const, titulo: 'Wi-Fi y cable: no funcionan', detalle: estado.error };

  const internet = !estado
    ? { color: 'gris' as const, titulo: 'Cargando…', detalle: '' }
    : {
        conectado: { color: 'verde' as const, titulo: 'Internet: conectado', detalle: 'Los celulares pueden mandar códigos desde cualquier red.' },
        conectando: { color: 'amarillo' as const, titulo: 'Internet: conectando…', detalle: 'Si tarda, revisa que el computador tenga internet.' },
        'sin-conexion': { color: 'rojo' as const, titulo: 'Internet: sin conexión', detalle: 'Se vuelve a intentar solo. Mientras tanto puedes usar el Wi-Fi o el cable.' },
        apagado: { color: 'gris' as const, titulo: 'Internet: apagado', detalle: estado.servidor === 'ocupado' ? 'Primero cierra el NUNO Lector .exe.' : 'Se enciende junto con el lector.' },
      }[estado.relay];

  return (
    <div className="flex flex-col gap-6 font-body">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-sm text-gray-500">
            Escanea con la cámara del celular y el producto entra solo al ticket de la Caja. Ya no hace falta abrir el NUNO Lector .exe.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={encendido}
          disabled={ocupado || !estado}
          onClick={() => void hacer(() => api.encendido(!encendido))}
          className={`h-11 pl-2 pr-5 rounded-full flex items-center gap-3 text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
            encendido ? 'bg-[#1c1c1e] text-white hover:bg-[#3a3a3e]' : 'bg-[#f5f6fa] border border-[#ecedf2] text-[#1c1c1e] hover:bg-[#e8e9ef]'
          }`}
        >
          <span className={`w-12 h-7 rounded-full relative transition-colors ${encendido ? 'bg-white/30' : 'bg-gray-300'}`}>
            <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${encendido ? 'left-6' : 'left-1'}`} />
          </span>
          {encendido ? 'Lector encendido' : 'Lector apagado'}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start">
        {/* QR para vincular */}
        <section className={`${tarjeta} p-5 flex flex-col gap-4`}>
          <TituloTarjeta icono="qr_code_2" texto="Vincular un celular" tinte="bg-[#a6dcd4]/50 text-[#00433d]" />

          <div className="grid grid-cols-4 gap-1 rounded-full bg-[#f5f6fa] border border-[#ecedf2] p-1" role="tablist">
            {MODOS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={modo === m.id}
                onClick={() => setModo(m.id)}
                title={m.texto}
                className={`h-10 rounded-full flex items-center justify-center gap-1.5 text-[13px] font-semibold cursor-pointer transition-colors ${
                  modo === m.id ? 'bg-[#1c1c1e] text-white shadow' : 'text-gray-600 hover:bg-white'
                }`}
              >
                <span className="material-symbols-outlined text-base">{m.icono}</span>
                <span className="truncate">{m.id === 'internet' ? 'Internet' : m.id === 'iphone' ? 'iPhone' : m.id === 'wifi' ? 'Wi-Fi' : 'Cable'}</span>
              </button>
            ))}
          </div>

          {modo === 'wifi' && estado && estado.ips.length > 1 && (
            <label className="flex items-center justify-between gap-3 text-xs text-gray-600">
              Red de este computador
              <select
                value={ipElegida}
                onChange={(e) => setIp(e.target.value)}
                className="h-9 rounded-full bg-[#f5f6fa] border border-[#ecedf2] px-3 text-xs font-semibold cursor-pointer font-mono"
              >
                {estado.ips.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="flex flex-col sm:flex-row gap-5 items-center">
            <div className="w-56 h-56 shrink-0 rounded-3xl bg-white border border-[#ecedf2] p-3 flex items-center justify-center">
              {modo === 'iphone' && !estado?.paginaWeb ? (
                <span className="text-center text-xs text-gray-500 leading-snug px-2">
                  <span className="material-symbols-outlined text-4xl text-gray-300 block mb-1">phone_iphone</span>
                  Falta guardar la dirección de la página web (abajo).
                </span>
              ) : qr?.imagen ? (
                <img src={qr.imagen} alt="Código QR para vincular el celular" className={`w-full h-full ${encendido ? '' : 'opacity-30'}`} />
              ) : (
                <span className="material-symbols-outlined text-4xl text-gray-300 animate-spin">progress_activity</span>
              )}
            </div>
            <ol className="flex flex-col gap-2.5 text-sm text-[#1c1c1e]">
              {pasos[modo].map((p, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#fadadd] text-[#2c1325] text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                  <span className="leading-snug">{p}</span>
                </li>
              ))}
            </ol>
          </div>

          {!encendido && <Aviso tipo="cruce">El lector está apagado: el celular no podrá conectarse hasta que lo enciendas.</Aviso>}

          <div className="rounded-2xl bg-[#f5f6fa] px-4 py-2.5 flex items-center gap-2">
            <span className="font-mono text-xs text-[#00433d] break-all flex-1">{qr?.texto || '—'}</span>
            <button type="button" className={botonChico} onClick={() => void copiar()} disabled={!qr?.texto}>
              <span className="material-symbols-outlined text-base">{copiado ? 'check' : 'content_copy'}</span>
              {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </div>

          {modo === 'usb' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <button type="button" className={botonPrincipal} disabled={ocupado || !encendido} onClick={() => void conectarUsb()}>
                  <span className="material-symbols-outlined text-lg">cable</span>
                  Conectar por cable
                </button>
                <button type="button" className={botonChico} disabled={ocupado} onClick={() => void hacer(() => api.buscarAdb())}>
                  <span className="material-symbols-outlined text-base">folder_open</span>
                  Buscar adb.exe
                </button>
              </div>
              {usb && <Aviso tipo={usb.ok ? (usb.mensaje.startsWith('Buscando') ? 'info' : 'ok') : 'error'}>{usb.mensaje}</Aviso>}
              {estado?.adb && <p className="text-xs text-gray-500 break-all">adb: {estado.adb}</p>}
            </div>
          )}

          {modo === 'iphone' && (
            <div className="rounded-2xl border border-[#ecedf2] p-4 flex flex-col gap-2.5">
              <label htmlFor="pagina-web" className="text-sm font-semibold text-[#1c1c1e]">
                Dirección de la página web del lector
              </label>
              <p className="text-xs text-gray-500 leading-relaxed">
                Es la dirección donde se publicó la página (por ejemplo en Cloudflare Pages). Se guarda una vez y el QR de iPhone sale con ella.
              </p>
              <div className="flex gap-2">
                <input
                  id="pagina-web"
                  data-pagina-web
                  value={pagina ?? estado?.paginaWeb ?? ''}
                  onChange={(e) => {
                    setPagina(e.target.value);
                    setAvisoPagina(null);
                  }}
                  placeholder="https://nuno-lector.pages.dev"
                  spellCheck={false}
                  className="flex-1 min-w-0 h-10 rounded-full bg-[#f5f6fa] border border-[#ecedf2] px-4 text-sm font-mono"
                />
                <button type="button" className={botonChico} disabled={ocupado || pagina === null} onClick={() => void guardarPagina()}>
                  <span className="material-symbols-outlined text-base">save</span>
                  Guardar
                </button>
              </div>
              {avisoPagina && <Aviso tipo={avisoPagina.ok ? 'ok' : 'error'}>{avisoPagina.mensaje}</Aviso>}
            </div>
          )}

          {modo === 'iphone' && (
            <p className="text-xs text-gray-500 leading-relaxed">
              En el Wi-Fi de la tienda el iPhone también puede usar el QR de "Wi-Fi": Safari avisa que el sitio no es seguro (es el certificado propio de la caja); toca
              "Mostrar detalles" → "visitar este sitio web". En los dos casos pide usuario y PIN.
            </p>
          )}

          {(modo === 'internet' || modo === 'iphone') && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-gray-500 leading-relaxed">
                Con este QR se llega a la caja, pero para entrar hace falta un usuario y su PIN. Aun así, no lo mandes por chat.
              </p>
              <button type="button" className="self-start text-xs text-gray-500 hover:text-[#d9534f] underline cursor-pointer" onClick={() => void nuevoQr()}>
                Hacer un QR nuevo (desvincula los celulares)
              </button>
            </div>
          )}
        </section>

        <div className="flex flex-col gap-6">
          {/* Estado */}
          <section className={`${tarjeta} p-5 flex flex-col gap-3`}>
            <TituloTarjeta
              icono="smartphone"
              texto="Cómo está"
              tinte="bg-[#fadadd] text-[#2c1325]"
              extra={
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${total ? 'bg-[#a6dcd4]/50 text-[#00433d]' : 'bg-[#f5f6fa] text-gray-500'}`}>
                  {total === 1 ? '1 celular conectado' : `${total} celulares conectados`}
                </span>
              }
            />
            <Fila {...local} />
            <Fila {...internet} />
            {estado && total > 0 && (
              <p className="text-xs text-gray-500 px-1">
                Por Internet: {estado.celulares.internet} · Por Wi-Fi: {estado.celulares.wifi} · Por cable: {estado.celulares.usb}
              </p>
            )}
            {estado && (estado.servidor === 'ocupado' || estado.servidor === 'error') && (
              <div className="flex flex-col gap-2">
                <Aviso tipo="error">
                  {estado.servidor === 'ocupado'
                    ? 'Otro programa está usando el lector. Cierra el NUNO Lector .exe (clic derecho en su icono junto al reloj → "Cerrar") y toca "Intentar otra vez".'
                    : estado.error}
                </Aviso>
                <button type="button" className={`${botonChico} self-start`} disabled={ocupado} onClick={() => void hacer(() => api.reintentar())}>
                  <span className="material-symbols-outlined text-base">refresh</span>
                  Intentar otra vez
                </button>
              </div>
            )}
            {estado?.secretoDelExe && (
              <Aviso tipo="info">
                Los celulares que ya estaban vinculados con el NUNO Lector .exe siguen funcionando sin volver a escanear el QR. Ya puedes quitarle al .exe el inicio automático
                (con "Desinstalar_Inicio_Automatico.bat") para que no se abran los dos.
              </Aviso>
            )}
          </section>

          {/* Celulares con permiso */}
          <section className={`${tarjeta} p-5 flex flex-col gap-3`} data-celulares-permiso>
            <TituloTarjeta icono="verified_user" texto="Celulares con permiso" tinte="bg-[#a6dcd4]/50 text-[#00433d]" />
            {!!estado?.sinLlave && (
              <Aviso tipo="cruce" icono="system_update">
                Un celular quiso mandar algo sin permiso. Si es de la tienda, instálale la app nueva (2.5.0) y entra con tu usuario y PIN.
              </Aviso>
            )}
            {!estado?.dispositivos?.length ? (
              <p className="text-sm text-gray-500">Ninguno todavía. Aparecen aquí cuando alguien entra en la app con su usuario y PIN.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-[#e8e9ef]">
                {estado.dispositivos.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-2">
                    <span className="material-symbols-outlined text-lg text-[#2f7d7d]">smartphone</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#1c1c1e] truncate">{d.equipo}</p>
                      <p className="text-xs text-gray-500 truncate">
                        {d.nombre} · se usó el {new Date(d.visto).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                      </p>
                    </div>
                    <button type="button" className={botonChico} disabled={ocupado} onClick={() => void quitarCelular(d)}>
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-gray-500 leading-relaxed">Si se pierde un celular o alguien deja de trabajar aquí, quítalo de esta lista. La página web (iPhone) no sale: pide el PIN cada vez.</p>
          </section>

          {/* Últimos códigos */}
          <section className={`${tarjeta} p-5 flex flex-col gap-3`}>
            <TituloTarjeta icono="barcode_reader" texto="Últimos códigos que llegaron" tinte="bg-[#f2f3f8] text-[#2b3a55]" />
            {!estado?.ultimos.length ? (
              <p className="text-sm text-gray-500">Todavía no llega ninguno. Escanea un producto con el celular para probar.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-[#e8e9ef]">
                {estado.ultimos.map((l, i) => (
                  <li key={`${l.hora}-${i}`} className="flex items-center gap-3 py-2">
                    <span className="material-symbols-outlined text-lg text-[#2f7d7d]" title={ORIGEN[l.origen].texto}>
                      {ORIGEN[l.origen].icono}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[#1c1c1e] flex-1 break-all">{l.codigo}</span>
                    <span className="text-xs text-gray-500 whitespace-nowrap">{hora(l.hora)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-gray-500 leading-relaxed">
              Con la Caja abierta, cada código entra directo al ticket, aunque estés en otro programa. En otra pantalla, se escribe en la casilla donde esté el cursor.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
