// Ficha de una cita de baño: lo mismo que se ve al tocar una cita en Nuno-Baños.
import React, { useEffect, useMemo, useState } from 'react';
import { NeoDatePicker, textoFecha } from '../../common/NeoDatePicker';
import { NeoTimePicker } from '../../common/NeoTimePicker';
import { formatCOP } from '../../../utils/formatters';
import { motivoCerrado } from '../../../utils/festivos';
import { confirmar } from '../../../utils/dialogos';
import { enlaceWebBanos, razasBanos, subirFotoMascotaBanos, type CruceBanos, type RazaBanos } from '../../../services/banos';
import {
  COLOR_ESTADO_BANOS,
  ETIQUETA_ESTADO_BANOS,
  colorDeMascota,
  idBanos,
  partesDe,
  textoCruce,
  textoEdad,
  type CitaVista,
  type EstadoBanos,
} from '../../../utils/agendaBanos';
import { cambiarEstado, confirmarCitaWeb, historialBanos, moverCita, ponerAdicionales, ponerNotaBano, ponerRaza, type RegistroBano } from '../accionesBanos';
import { AvatarMascota, ElegirFoto, VisorFoto, bytesDe } from './FotoMascota';
import { AudioCliente } from './AudioCliente';
import {
  Aviso,
  CampoPrecio,
  ChipDuracion,
  EditorAdicionales,
  ElegirRaza,
  Segmentos,
  Servicios,
  Ventana,
  adicionalesLimpios,
  botonPrincipal,
  botonSuave,
  campo,
  etiqueta,
  servicioLista,
  servicioTexto,
  totalAdicionales,
  type Adicional,
} from './piezas';
import { eleccionDe, enlaceWhatsApp, faltaRaza, mensajeListo } from './reglas';

const ESTADOS: EstadoBanos[] = ['pending', 'in_bath', 'done'];

const Fila: React.FC<{ nombre: string; valor: React.ReactNode; fuerte?: boolean }> = ({ nombre, valor, fuerte }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5 border-b border-[#f0f2f7] last:border-b-0">
    <span className="text-[13px] text-gray-500">{nombre}</span>
    <span className={`text-sm text-right ${fuerte ? 'font-bold text-[#1c1c1e]' : 'font-medium text-[#1c1c1e]'}`}>{valor}</span>
  </div>
);

export const FichaCitaBanos: React.FC<{
  cita: CitaVista;
  servicios: string[];
  onCerrar: () => void;
  onCambio: () => void;
}> = ({ cita, servicios, onCerrar, onCambio }) => {
  const r = cita.remoto!;
  const id = idBanos(cita);
  const [estado, setEstado] = useState<EstadoBanos>(r.estado);
  const [precio, setPrecio] = useState(r.precio);
  const [extras, setExtras] = useState(r.extras);
  const [foto, setFoto] = useState(r.foto);
  const [raza, setRaza] = useState(eleccionDe({ pet_breed: r.raza, pet_breed_id: r.razaId, pet_size: r.tamano, pet_coat: r.pelo }));
  const [porConfirmar, setPorConfirmar] = useState(r.porConfirmar);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<'estado' | 'cancelar' | 'editar' | 'precio' | 'web'>(r.porConfirmar && r.solicitudWeb ? 'web' : 'estado');
  const [motivo, setMotivo] = useState('');
  const [deshacer, setDeshacer] = useState<{ antes: EstadoBanos; texto: string } | null>(null);
  const [historial, setHistorial] = useState<RegistroBano[]>([]);
  const [razas, setRazas] = useState<RazaBanos[]>([]);
  const [eligiendoFoto, setEligiendoFoto] = useState(false);
  const [eligiendoRaza, setEligiendoRaza] = useState(false);
  const [fotoWeb, setFotoWeb] = useState<string | null>(null);
  const [viendoFotoWeb, setViendoFotoWeb] = useState(false);
  const [precioPedido, setPrecioPedido] = useState('');
  const [cruce, setCruce] = useState<CruceBanos | null>(null);

  // Nota de este baño
  const [nota, setNota] = useState(r.notaBano);
  const [notaGuardada, setNotaGuardada] = useState(r.notaBano);
  const [mensajeNota, setMensajeNota] = useState<string | null>(null);

  // Editar cita
  const [form, setForm] = useState({
    fecha: cita.fecha,
    hora: cita.hora,
    servicio: servicioLista(cita.servicio),
    precio: String(r.precio || ''),
    minutos: cita.duracion_min,
    extras: r.extras.map((x) => ({ nombre: x.nombre, valor: x.valor })) as Adicional[],
  });

  useEffect(() => {
    let vivo = true;
    historialBanos().then((h) => vivo && setHistorial(h.datos));
    razasBanos().then((x) => vivo && x.ok && setRazas(x.razas ?? []));
    if (r.fotoWeb) enlaceWebBanos(r.fotoWeb).then((x) => vivo && x.ok && x.url && setFotoWeb(x.url));
    return () => {
      vivo = false;
    };
  }, [r.fotoWeb]);

  const delaMascota = useMemo(() => historial.filter((h) => h.pet_id === r.mascotaId), [historial, r.mascotaId]);
  const cancelacionesAntes = delaMascota.filter((h) => h.status === 'cancelled' && h.id !== id).length;
  const notasAntes = delaMascota
    .filter((h) => h.id !== id && (h.observations ?? '').trim())
    .sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))
    .slice(0, 4);

  const total = Math.round(precio + extras.reduce((s, x) => s + x.valor, 0));
  const cancelada = estado === 'cancelled';
  const telefono = r.telefono && r.telefono.trim() ? r.telefono.trim() : '';
  const whatsListo = telefono ? enlaceWhatsApp(telefono, mensajeListo(r.cliente, r.mascota)) : '';
  const whatsEscribir = telefono ? enlaceWhatsApp(telefono) : '';
  const abrir = (u: string) => window.open(u, '_blank');

  const hacer = async (accion: () => Promise<{ ok: boolean; error?: string; cruce?: CruceBanos | null }>) => {
    setOcupado(true);
    setError(null);
    const res = await accion();
    setOcupado(false);
    if (!res.ok) setError(res.cruce ? textoCruce(res.cruce) : res.error || 'No se pudo guardar.');
    return res.ok;
  };

  const ponerEstado = async (nuevo: EstadoBanos, razon = '') => {
    // Una cita de la web sin precio no se marca Listo: primero, ¿cuánto pagó?
    if (nuevo === 'done' && r.deLaWeb && precio <= 0) {
      setPanel('precio');
      return;
    }
    const antes = estado;
    if (await hacer(() => cambiarEstado(id, nuevo, razon))) {
      setEstado(nuevo);
      setPanel('estado');
      setDeshacer(nuevo === 'cancelled' ? null : { antes, texto: `${r.mascota}: ${ETIQUETA_ESTADO_BANOS[nuevo]}` });
      onCambio();
    }
  };

  const guardarPrecioYListo = async () => {
    const n = Number(precioPedido);
    if (!n) return setError('Escribe cuánto pagó (solo números).');
    const ok = await hacer(() =>
      moverCita({ id, fecha: cita.fecha, hora: cita.hora, servicio: cita.servicio, precio: n, minutos: cita.duracion_min, forzar: true })
    );
    if (!ok) return;
    setPrecio(n);
    const antes = estado;
    if (await hacer(() => cambiarEstado(id, 'done'))) {
      setEstado('done');
      setPanel('estado');
      setDeshacer({ antes, texto: `${r.mascota}: Listo` });
      onCambio();
    }
  };

  const guardarEdicion = async (forzar: boolean) => {
    if (form.servicio.length === 0) return setError('Elige qué se le va a hacer.');
    const res = await moverCita({
      id,
      fecha: form.fecha,
      hora: form.hora,
      servicio: servicioTexto(form.servicio),
      precio: Number(form.precio) || 0,
      minutos: form.minutos,
      forzar,
    });
    if (!res.ok) {
      if (res.cruce) setCruce(res.cruce);
      else setError(res.error || 'No se pudo guardar.');
      return;
    }
    const limpios = adicionalesLimpios(form.extras);
    const antes = JSON.stringify(r.extras.map((x) => ({ name: x.nombre, amount: x.valor })));
    if (JSON.stringify(limpios) !== antes) {
      const e = await ponerAdicionales(id, limpios);
      if (!e.ok) return setError(e.error || 'Se guardó la cita, pero no los adicionales.');
    }
    setCruce(null);
    onCambio();
    onCerrar();
  };

  const confirmarWeb = async (conWhats: boolean) => {
    const n = precioPedido ? Number(precioPedido) : null;
    const res = await confirmarCitaWeb(r.solicitudWeb, n);
    if (!res.ok) return setError(res.error || 'No se pudo confirmar.');
    setPorConfirmar(false);
    if (n) setPrecio(n);
    setPanel('estado');
    onCambio();
    if (conWhats && whatsEscribir) {
      const dia = textoFecha(cita.fecha);
      abrir(
        enlaceWhatsApp(
          telefono,
          `Hola ${r.cliente.split(' ')[0]}, te confirmamos el baño de ${r.mascota} el ${dia} a las ${cita.hora}. ¡Te esperamos! Nuno Pet Shop`
        )
      );
    }
  };

  const guardarNota = async () => {
    setMensajeNota(null);
    const ok = await hacer(() => ponerNotaBano(id, nota));
    if (ok) {
      setNotaGuardada(nota.trim());
      setMensajeNota(`Nota guardada en el historial de ${r.mascota}.`);
      onCambio();
    }
  };

  const subtitulo = [r.raza || (raza?.raza ?? ''), textoEdad(r.edadMeses)].filter(Boolean).join(' · ');

  return (
    <Ventana
      titulo={r.mascota}
      subtitulo={subtitulo || undefined}
      onCerrar={onCerrar}
      ancho="max-w-lg"
      cabecera={<span className="w-2" />}
    >
      {/* Foto grande: tocar para verla o cambiarla */}
      <div className="flex flex-col items-center gap-2 -mt-2">
        <div className="relative anim-pop">
          <AvatarMascota nombre={r.mascota} foto={foto} color={colorDeMascota(r.mascotaId || r.mascota)} tam={112} ampliar />
          <button
            type="button"
            onClick={() => setEligiendoFoto(true)}
            title={foto ? 'Cambiar la foto' : 'Ponerle foto'}
            aria-label={foto ? 'Cambiar la foto' : 'Ponerle foto'}
            className="absolute right-0 bottom-0 w-9 h-9 rounded-full bg-[#1c1c1e] text-white border-[3px] border-white flex items-center justify-center cursor-pointer hover:scale-105 transition-transform"
          >
            <span className="material-symbols-outlined text-lg">photo_camera</span>
          </button>
        </div>
        <div className="flex flex-wrap justify-center gap-1.5">
          <span
            className="px-3 h-7 rounded-full text-xs font-bold text-[#1c1c1e] flex items-center"
            style={{ backgroundColor: cancelada ? '#ffd9e0' : COLOR_ESTADO_BANOS[estado] }}
          >
            {ETIQUETA_ESTADO_BANOS[estado]}
          </span>
          {r.deLaWeb && (
            <span className="px-3 h-7 rounded-full text-xs font-bold bg-[#fff4cc] text-[#5c4300] flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">language</span>
              {porConfirmar ? 'Web · por confirmar' : 'Web'}
            </span>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-[#f8f9fc] px-4 py-1.5">
        <Fila nombre="Día" valor={textoFecha(cita.fecha)} />
        <Fila nombre="Hora" valor={`${cita.hora} · ${cita.duracion_min} min`} />
        <Fila nombre="Servicio" valor={cita.servicio} />
        <Fila nombre="Cliente" valor={r.cliente} />
        {(r.raza || raza?.raza) && <Fila nombre="Raza" valor={r.raza || raza?.raza} />}
        {telefono && <Fila nombre="Teléfono" valor={<span className="font-mono">{telefono}</span>} />}
        {extras.length === 0 && precio > 0 && <Fila nombre="Precio" valor={formatCOP(precio)} fuerte />}
        {extras.length > 0 && (
          <>
            <Fila nombre="Precio base" valor={formatCOP(precio)} />
            {extras.map((x) => (
              <Fila key={x.nombre} nombre={`+ ${x.nombre}`} valor={formatCOP(x.valor)} />
            ))}
            <Fila nombre="Total" valor={<span className="text-[#2f7d7d]">{formatCOP(total)}</span>} fuerte />
          </>
        )}
        {precio <= 0 && extras.length === 0 && <Fila nombre="Precio" valor={<span className="text-[#93000a]">Sin precio</span>} />}
        {cancelacionesAntes > 0 && <Fila nombre="Cancelaciones" valor={cancelacionesAntes === 1 ? '1 anterior' : `${cancelacionesAntes} anteriores`} />}
      </div>

      {!cancelada && faltaRaza(raza) && (
        <div className="anim-subir rounded-3xl bg-[#f2f3f8] p-4 flex items-center gap-3">
          <span className="material-symbols-outlined">category</span>
          <div className="flex-1">
            <p className="text-sm font-bold">Falta la raza</p>
            <p className="text-xs text-gray-600">Pónsela una vez y queda guardada: así se sabe cuánto dura el baño.</p>
          </div>
          <button type="button" className="h-9 px-3.5 rounded-full bg-white border border-[#ecedf2] text-[13px] font-semibold cursor-pointer hover:bg-[#e8e9ef]" onClick={() => setEligiendoRaza(true)}>
            Ponerle raza
          </button>
        </div>
      )}

      {/* Lo que mandó el cliente por la web */}
      {r.deLaWeb && (r.serviciosWeb.length > 0 || r.clienteProvisional || fotoWeb) && (
        <div className="anim-subir rounded-3xl bg-[#fffaf0] border border-[#f5e6b8] p-4 flex items-center gap-3">
          {fotoWeb && (
            <button type="button" onClick={() => setViendoFotoWeb(true)} title="Ver la foto que mandó" className="shrink-0 cursor-zoom-in levantar rounded-2xl overflow-hidden">
              <img src={fotoWeb} alt="" className="w-16 h-16 object-cover bg-[#f5e6b8]" onError={() => setFotoWeb(null)} />
            </button>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#5c4300]">Lo pidió por la página web</p>
            {r.serviciosWeb.length > 0 && <p className="text-xs text-[#5c4300]">Pidió: {r.serviciosWeb.join(', ')}</p>}
            {r.clienteProvisional && <p className="text-xs text-[#5c4300]">Cliente nuevo de la web (aún sin revisar).</p>}
          </div>
        </div>
      )}
      {r.audioWeb && !cancelada && <AudioCliente ruta={r.audioWeb} segundos={r.segundosAudio} />}

      {/* Baño terminado: avisarle al dueño */}
      {estado === 'done' && whatsListo && (
        <button type="button" onClick={() => abrir(whatsListo)} className="anim-subir h-12 rounded-full bg-[#25d366] text-white font-semibold flex items-center justify-center gap-2 cursor-pointer hover:brightness-95">
          <span className="material-symbols-outlined">chat</span>
          Avisar que ya terminó
        </button>
      )}

      {/* ---------- Paneles ---------- */}
      <div key={panel + estado} className="anim-subir flex flex-col gap-3">
        {cancelada ? (
          <div className="rounded-3xl bg-[#ffd9e0]/60 p-4 flex flex-col gap-2">
            <p className="font-bold flex items-center gap-2">
              <span className="material-symbols-outlined">event_busy</span>
              Baño cancelado
            </p>
            <p className="text-sm">
              {r.cliente} canceló{r.canceladoPor ? `, lo registró ${r.canceladoPor}` : ''}.
            </p>
            {r.motivoCancelacion && <p className="text-sm">Motivo: {r.motivoCancelacion}</p>}
            <button type="button" className={botonSuave} disabled={ocupado} onClick={() => ponerEstado('pending')}>
              <span className="material-symbols-outlined text-lg">undo</span>
              {ocupado ? 'Restaurando…' : 'Restaurar baño'}
            </button>
          </div>
        ) : panel === 'web' ? (
          <div className="rounded-3xl bg-[#fff4cc] p-4 flex flex-col gap-3">
            <p className="font-bold text-[#1c1c1e]">Confirmar cita web</p>
            <p className="text-xs text-[#5c4300]">Revisa la hora y lo que pidió. Al confirmar queda como una cita normal.</p>
            <div>
              <label className={etiqueta} htmlFor="precio-web">
                Precio (opcional)
              </label>
              <CampoPrecio id="precio-web" valor={precioPedido} onCambiar={setPrecioPedido} placeholder="Se puede poner al terminar" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={`${botonSuave} bg-white`} onClick={() => setPanel('estado')}>
                Después
              </button>
              <button type="button" className={botonPrincipal} disabled={ocupado} onClick={() => confirmarWeb(false)}>
                Confirmar
              </button>
            </div>
            {whatsEscribir && (
              <button type="button" className="h-11 rounded-full bg-[#25d366] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer hover:brightness-95" onClick={() => confirmarWeb(true)}>
                <span className="material-symbols-outlined text-lg">chat</span>
                Confirmar y escribir por WhatsApp
              </button>
            )}
            <p className="text-[11px] text-[#5c4300]">La confirma quien ve los teléfonos.</p>
          </div>
        ) : panel === 'precio' ? (
          <div className="rounded-3xl bg-[#fff4cc] p-4 flex flex-col gap-3">
            <p className="font-bold">¿Cuánto pagó?</p>
            <p className="text-sm">{r.mascota} pidió por la web y no tiene precio. Sin precio no se marca Listo.</p>
            <CampoPrecio id="precio-listo" valor={precioPedido} onCambiar={setPrecioPedido} placeholder="Ej: 45.000" grande />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={`${botonSuave} bg-white`} onClick={() => setPanel('estado')}>
                Volver
              </button>
              <button type="button" className={botonPrincipal} disabled={ocupado} onClick={guardarPrecioYListo}>
                Guardar y marcar Listo
              </button>
            </div>
          </div>
        ) : panel === 'cancelar' ? (
          <div className="rounded-3xl bg-[#ffd9e0]/60 p-4 flex flex-col gap-3">
            <p className="font-bold">¿Cancelar el baño de {r.mascota}?</p>
            <p className="text-sm">No se borra: queda en la agenda y en el historial de {r.cliente}, y la hora se libera.</p>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (opcional)" aria-label="Motivo" className={`${campo} bg-white`} autoFocus />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={`${botonSuave} bg-white`} onClick={() => setPanel('estado')}>
                Volver
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => ponerEstado('cancelled', motivo)}
                className="h-11 rounded-full bg-[#d9534f] text-white text-sm font-semibold hover:bg-[#93000a] cursor-pointer disabled:opacity-50"
              >
                {ocupado ? 'Cancelando…' : 'Cancelar baño'}
              </button>
            </div>
          </div>
        ) : panel === 'editar' ? (
          <div className="rounded-3xl border border-[#e8e9ef] p-4 flex flex-col gap-3">
            <p className="font-bold">Editar cita</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={etiqueta}>Día</span>
                <NeoDatePicker value={form.fecha} onChange={(d) => d && setForm({ ...form, fecha: d })} ariaLabel="Nuevo día" diaBloqueado={motivoCerrado} />
              </div>
              <div>
                <span className={etiqueta}>Hora de llegada</span>
                <NeoTimePicker value={form.hora} onChange={(h) => setForm({ ...form, hora: h })} />
              </div>
            </div>
            <div>
              <span className={etiqueta}>Duración</span>
              <ChipDuracion minutos={form.minutos} onCambiar={(m) => setForm({ ...form, minutos: m })} />
            </div>
            <div>
              <span className={etiqueta}>¿Qué se le va a hacer?</span>
              <Servicios opciones={servicios} elegidos={form.servicio} onCambiar={(s) => setForm({ ...form, servicio: s })} />
            </div>
            <div>
              <label className={etiqueta} htmlFor="editar-precio">
                Precio base
              </label>
              <CampoPrecio id="editar-precio" valor={form.precio} onCambiar={(d) => setForm({ ...form, precio: d })} />
            </div>
            <EditorAdicionales lista={form.extras} onCambiar={(l) => setForm({ ...form, extras: l })} />
            {(Number(form.precio) > 0 || totalAdicionales(form.extras) > 0) && (
              <p className="text-sm font-bold">
                Total: <span className="text-[#2f7d7d]">{formatCOP((Number(form.precio) || 0) + totalAdicionales(form.extras))}</span>
              </p>
            )}
            {cruce && (
              <Aviso tipo="cruce">
                <p className="font-semibold">{textoCruce(cruce)}</p>
                <p className="text-xs mt-0.5">Elige otra hora, o guárdala igual si de verdad caben las dos.</p>
              </Aviso>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={botonSuave}
                onClick={() => {
                  setPanel('estado');
                  setCruce(null);
                }}
              >
                Volver
              </button>
              <button type="button" className={botonPrincipal} disabled={ocupado} onClick={() => guardarEdicion(Boolean(cruce))}>
                {cruce ? 'Guardar igual' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <Segmentos
              etiquetaAria="Estado del baño"
              opciones={ESTADOS.map((e) => ETIQUETA_ESTADO_BANOS[e])}
              elegida={Math.max(0, ESTADOS.indexOf(estado))}
              onCambiar={(i) => ESTADOS[i] !== estado && !ocupado && ponerEstado(ESTADOS[i])}
            />
            {deshacer && (
              <div className="anim-subir rounded-full bg-[#1c1c1e] text-white pl-4 pr-1.5 h-11 flex items-center justify-between gap-3">
                <span className="text-sm">{deshacer.texto}</span>
                <button
                  type="button"
                  className="h-8 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-sm font-semibold cursor-pointer"
                  onClick={async () => {
                    const antes = deshacer.antes;
                    if (await hacer(() => cambiarEstado(id, antes))) {
                      setEstado(antes);
                      setDeshacer(null);
                      onCambio();
                    }
                  }}
                >
                  Deshacer
                </button>
              </div>
            )}
            {porConfirmar && r.solicitudWeb && (
              <button type="button" className="h-12 rounded-full bg-[#fff4cc] text-[#5c4300] font-semibold flex items-center justify-center gap-2 cursor-pointer hover:brightness-95" onClick={() => setPanel('web')}>
                <span className="material-symbols-outlined">task_alt</span>
                Confirmar cita web
              </button>
            )}
            <button type="button" className={botonSuave} onClick={() => setPanel('editar')}>
              <span className="material-symbols-outlined text-lg">edit</span>
              Editar cita
            </button>
            {estado !== 'done' && (
              <button type="button" className={botonSuave} onClick={() => setPanel('editar')}>
                <span className="material-symbols-outlined text-lg">update</span>
                Posponer (otro día u hora)
              </button>
            )}
            {whatsEscribir && estado !== 'done' && (
              <button type="button" className={botonSuave} onClick={() => abrir(whatsEscribir)}>
                <span className="material-symbols-outlined text-lg text-[#25a35a]">chat</span>
                Escribir por WhatsApp
              </button>
            )}
            <button
              type="button"
              className="h-11 rounded-full border-[1.5px] border-[#1c1c1e] text-sm font-semibold text-[#1c1c1e] hover:bg-[#ffd9e0]/50 cursor-pointer flex items-center justify-center gap-2"
              onClick={async () => {
                if (estado === 'done') {
                  const ok = await confirmar('Este baño ya está como Listo. Si lo cancelas deja de contar en el cuadre.', {
                    titulo: '¿Cancelar un baño ya hecho?',
                    aceptar: 'Sí, seguir',
                    peligro: true,
                  });
                  if (!ok) return;
                }
                setPanel('cancelar');
              }}
            >
              <span className="material-symbols-outlined text-lg">event_busy</span>
              Cancelar baño
            </button>
          </>
        )}
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}

      {/* ---------- Notas ---------- */}
      {r.notasMascota && (
        <div className="rounded-3xl bg-[#fff4cc] p-4">
          <p className="text-sm font-bold flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">push_pin</span>
            Sobre {r.mascota}
          </p>
          <p className="text-sm mt-1">{r.notasMascota}</p>
        </div>
      )}
      <div className="rounded-3xl border border-[#e8e9ef] p-4 flex flex-col gap-2">
        <p className="text-sm font-bold flex items-center gap-2">
          <span className="material-symbols-outlined text-lg">edit_note</span>
          Nota de este baño
        </p>
        <textarea
          rows={2}
          maxLength={1000}
          value={nota}
          onChange={(e) => {
            setNota(e.target.value);
            setMensajeNota(null);
          }}
          placeholder="Ej.: tenía pulgas, corte corto, se portó muy bien…"
          aria-label="Nota de este baño"
          className={`${campo} h-auto py-2.5 resize-none`}
        />
        {nota.trim() !== notaGuardada.trim() && (
          <button type="button" className={`${botonPrincipal} self-end h-10`} disabled={ocupado} onClick={guardarNota}>
            Guardar nota
          </button>
        )}
        {mensajeNota && <p className="anim-subir text-xs font-semibold text-[#2f7d7d]">{mensajeNota}</p>}
        {notasAntes.length > 0 && (
          <div className="mt-1">
            <p className="text-xs font-semibold text-gray-500 mb-1">Notas de baños anteriores</p>
            <ul className="flex flex-col gap-1">
              {notasAntes.map((h) => (
                <li key={h.id} className="text-[13px] text-[#1c1c1e]">
                  <span className="text-gray-500">{textoFecha(partesDe(h.scheduled_at).fecha).replace(/ \d{4}$/, '')}:</span> {h.observations}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <button type="button" className={botonPrincipal} onClick={onCerrar}>
        Listo
      </button>

      {eligiendoFoto && (
        <ElegirFoto
          nombre={r.mascota}
          fotoActual={foto}
          onCerrar={() => setEligiendoFoto(false)}
          onListo={async (dataUrl) => {
            const res = await subirFotoMascotaBanos(r.mascotaId, bytesDe(dataUrl));
            if (!res.ok) throw new Error(res.error || 'No se pudo subir la foto.');
            setFoto(res.url ?? dataUrl);
            setEligiendoFoto(false);
            onCambio();
          }}
        />
      )}
      {eligiendoRaza && (
        <ElegirRaza
          razas={razas}
          onCerrar={() => setEligiendoRaza(false)}
          onListo={async (x) => {
            setEligiendoRaza(false);
            if (await hacer(() => ponerRaza(r.mascotaId, x))) {
              setRaza(x);
              onCambio();
            }
          }}
        />
      )}
      {viendoFotoWeb && fotoWeb && <VisorFoto url={fotoWeb} titulo={`${r.mascota} (foto de la web)`} onCerrar={() => setViendoFotoWeb(false)} />}
    </Ventana>
  );
};
