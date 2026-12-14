import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NeoDatePicker, textoFecha } from '../common/NeoDatePicker';
import { NeoTimePicker } from '../common/NeoTimePicker';
import { NeoSelect } from '../common/NeoSelect';
import { formatCOP } from '../../utils/formatters';
import { hoyLocal } from '../../utils/cuadre';
import { motivoCerrado } from '../../utils/festivos';
import { avisar, confirmar } from '../../utils/dialogos';
import { rpcBanos, type CruceBanos } from '../../services/banos';
import {
  ETIQUETA_ESTADO_BANOS,
  COLOR_ESTADO_BANOS,
  horasSeguidas,
  idBanos,
  textoCruce,
  textoEdad,
  type CitaVista,
  type EstadoBanos,
  type MascotaBanos,
} from '../../utils/agendaBanos';
import {
  agregarMascota,
  buscarMascotas,
  cambiarEstado,
  crearCita,
  crearClienteConMascota,
  mascotasDelCliente,
  minutosDe,
  moverCita,
} from './accionesBanos';

// ---------------------------------------------------------------------------
// Piezas comunes
// ---------------------------------------------------------------------------

const etiqueta = 'block text-xs font-semibold text-[#5b6577] mb-1.5';
const campo =
  'w-full h-11 px-3.5 rounded-xl bg-[#f5f7fb] border border-[#e6e9f0] text-sm text-[#0e1c2e] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#86f2e4]';
const botonPrincipal =
  'h-11 px-5 rounded-full bg-[#006a61] text-white text-sm font-semibold hover:bg-[#00504a] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-default flex items-center justify-center gap-2';
const botonSuave =
  'h-11 px-5 rounded-full bg-[#f5f7fb] border border-[#e6e9f0] text-sm font-semibold text-[#0e1c2e] hover:bg-[#eef1f7] cursor-pointer transition-colors flex items-center justify-center gap-2';

const DURACIONES = [30, 45, 60, 75, 90, 105, 120, 150, 180, 240].map((m) => ({
  value: String(m),
  label: m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`,
}));

const soloDigitos = (t: string) => t.replace(/\D/g, '').slice(0, 9);
const conPuntos = (d: string) => (d ? Number(d).toLocaleString('es-CO') : '');

const Ventana: React.FC<{
  titulo: string;
  subtitulo?: string;
  icono: string;
  onCerrar: () => void;
  ancho?: string;
  children: React.ReactNode;
}> = ({ titulo, subtitulo, icono, onCerrar, ancho = 'max-w-xl', children }) => {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.nuno-flotante, .nuno-dialogo')) {
        e.stopPropagation();
        onCerrar();
      }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [onCerrar]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1c2e]/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`relative w-full ${ancho} bg-white border-[3px] border-[#0e1c2e] neo-shadow-xl p-6 sm:p-7 flex flex-col gap-5 my-auto`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined w-11 h-11 rounded-2xl bg-[#86f2e4]/45 text-[#006a61] flex items-center justify-center text-2xl">
              {icono}
            </span>
            <div>
              <h3 className="font-display font-bold text-lg text-[#0e1c2e] leading-tight">{titulo}</h3>
              {subtitulo && <p className="text-xs text-gray-500 mt-0.5">{subtitulo}</p>}
            </div>
          </div>
          <button type="button" title="Cerrar" onClick={onCerrar}>
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

const Aviso: React.FC<{ tipo: 'error' | 'cruce'; children: React.ReactNode }> = ({ tipo, children }) => (
  <div
    role="alert"
    className={`rounded-2xl px-4 py-3 text-sm flex gap-2.5 items-start ${
      tipo === 'error' ? 'bg-[#ffdad6] text-[#93000a]' : 'bg-[#fff4cc] text-[#5c4300]'
    }`}
  >
    <span className="material-symbols-outlined text-lg shrink-0">{tipo === 'error' ? 'error' : 'schedule'}</span>
    <div className="flex-1">{children}</div>
  </div>
);

/** Servicios: se puede elegir más de uno ("Baño + Corte de uñas"). */
const Servicios: React.FC<{ opciones: string[]; elegidos: string[]; onCambiar: (s: string[]) => void }> = ({
  opciones,
  elegidos,
  onCambiar,
}) => {
  const todas = [...opciones, ...elegidos.filter((e) => !opciones.includes(e))];
  return (
    <div className="flex flex-wrap gap-2">
      {todas.map((s) => {
        const si = elegidos.includes(s);
        return (
          <button
            key={s}
            type="button"
            aria-pressed={si}
            onClick={() => onCambiar(si ? elegidos.filter((x) => x !== s) : [...elegidos, s])}
            className={`h-9 px-3.5 rounded-full text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              si ? 'bg-[#006a61] text-white' : 'bg-[#f5f7fb] border border-[#e6e9f0] text-[#0e1c2e] hover:bg-[#eef1f7]'
            }`}
          >
            {si && <span className="material-symbols-outlined text-base">check</span>}
            {s}
          </button>
        );
      })}
    </div>
  );
};

const servicioTexto = (lista: string[]) => lista.join(' + ');
const servicioLista = (texto: string) =>
  texto
    .split('+')
    .map((s) => s.trim())
    .filter(Boolean);

const CampoPrecio: React.FC<{ id: string; valor: string; onCambiar: (d: string) => void }> = ({ id, valor, onCambiar }) => (
  <div className="relative">
    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">$</span>
    <input
      id={id}
      inputMode="numeric"
      value={conPuntos(valor)}
      onChange={(e) => onCambiar(soloDigitos(e.target.value))}
      placeholder="0"
      className={`${campo} pl-7 font-mono`}
    />
  </div>
);

const descripcionMascota = (m: MascotaBanos) =>
  [m.pet_breed, textoEdad(m.pet_age), m.client_name ? `de ${m.client_name}` : ''].filter(Boolean).join(' · ');

// ---------------------------------------------------------------------------
// Nueva cita
// ---------------------------------------------------------------------------

export const NuevaCitaBanos: React.FC<{
  fecha: string;
  hora: string;
  servicios: string[];
  onCerrar: () => void;
  onGuardada: () => void;
}> = ({ fecha: fechaInicial, hora: horaInicial, servicios, onCerrar, onGuardada }) => {
  const [elegidas, setElegidas] = useState<MascotaBanos[]>([]);
  const [minutos, setMinutos] = useState<Record<string, number>>({});
  const [modo, setModo] = useState<'buscar' | 'nuevo'>('buscar');
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<MascotaBanos[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [hermanas, setHermanas] = useState<MascotaBanos[]>([]);
  const [nuevo, setNuevo] = useState({ cliente: '', telefono: '', mascota: '', edad: '', unidad: 'meses' });
  const [otra, setOtra] = useState<{ abierta: boolean; nombre: string; edad: string; unidad: string }>({
    abierta: false,
    nombre: '',
    edad: '',
    unidad: 'meses',
  });
  const [servicio, setServicio] = useState<string[]>([servicios[0] || 'Baño']);
  const [precio, setPrecio] = useState('');
  const [fecha, setFecha] = useState(fechaInicial);
  const [hora, setHora] = useState(horaInicial);
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cruce, setCruce] = useState<CruceBanos | null>(null);
  const buscador = useRef<HTMLInputElement>(null);

  useEffect(() => buscador.current?.focus(), []);

  // Buscar mientras se escribe (nombre de mascota o dueño, o teléfono)
  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) {
      setResultados([]);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const t = window.setTimeout(async () => {
      const digitos = q.replace(/\D/g, '');
      let lista: MascotaBanos[] = [];
      if (digitos.length >= 7 && digitos.length >= q.replace(/\s/g, '').length - 1) {
        const r = await rpcBanos<{ client_id: string; client_name: string; pet_id: string; pet_name: string }[]>(
          'find_client_by_phone',
          { p_phone: q }
        );
        lista = (Array.isArray(r.datos) ? r.datos : []).map((x) => ({
          pet_id: x.pet_id,
          pet_name: x.pet_name,
          pet_age: null,
          client_id: x.client_id,
          client_name: x.client_name,
          client_phone: q,
          pet_breed: '',
          pet_breed_id: null,
          pet_size: null,
          pet_coat: null,
        }));
        if (!r.ok && vivo) setError(r.error || null);
      } else {
        const r = await buscarMascotas(q);
        lista = r.datos;
        if (!r.ok && vivo) setError(r.error || null);
      }
      if (vivo) {
        setResultados(lista.slice(0, 8));
        setBuscando(false);
      }
    }, 300);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
  }, [texto]);

  // Otras mascotas del mismo dueño, para agregarlas rápido
  const duenoId = elegidas[0]?.client_id || '';
  useEffect(() => {
    if (!duenoId) {
      setHermanas([]);
      return;
    }
    let vivo = true;
    mascotasDelCliente(duenoId).then((r) => vivo && setHermanas(r.datos));
    return () => {
      vivo = false;
    };
  }, [duenoId]);

  const elegir = async (m: MascotaBanos) => {
    setError(null);
    setCruce(null);
    if (elegidas.some((x) => x.pet_id === m.pet_id)) return;
    setElegidas((l) => [...l, m]);
    setTexto('');
    setResultados([]);
    const min = await minutosDe(m);
    setMinutos((x) => ({ ...x, [m.pet_id]: min }));
  };

  const quitar = (id: string) => {
    setElegidas((l) => l.filter((x) => x.pet_id !== id));
    setCruce(null);
  };

  const meses = (edad: string, unidad: string) => {
    const n = Number(edad);
    if (!n || n <= 0) return null;
    return unidad === 'años' ? Math.round(n * 12) : Math.round(n);
  };

  const guardarNuevo = async () => {
    setError(null);
    if (!nuevo.cliente.trim() || !nuevo.mascota.trim()) {
      setError('Escribe el nombre del dueño y de la mascota.');
      return;
    }
    setGuardando(true);
    const r = await crearClienteConMascota({
      cliente: nuevo.cliente,
      telefono: nuevo.telefono,
      mascota: nuevo.mascota,
      edadMeses: meses(nuevo.edad, nuevo.unidad),
    });
    setGuardando(false);
    if (!r.ok || !r.datos) {
      setError(r.error || 'No se pudo guardar el cliente.');
      return;
    }
    setNuevo({ cliente: '', telefono: '', mascota: '', edad: '', unidad: 'meses' });
    setModo('buscar');
    void elegir(r.datos);
  };

  const guardarOtra = async () => {
    const dueno = elegidas[0];
    const edadMeses = meses(otra.edad, otra.unidad);
    if (!dueno?.client_id || !otra.nombre.trim()) return;
    if (!edadMeses) {
      setError('Nuno-Baños pide la edad de la mascota nueva.');
      return;
    }
    setGuardando(true);
    const r = await agregarMascota(
      { client_id: dueno.client_id, client_name: dueno.client_name, client_phone: dueno.client_phone },
      otra.nombre,
      edadMeses
    );
    setGuardando(false);
    if (!r.ok || !r.datos) {
      setError(r.error || 'No se pudo agregar la mascota.');
      return;
    }
    setOtra({ abierta: false, nombre: '', edad: '', unidad: 'meses' });
    setHermanas((h) => [...h, r.datos!]);
    void elegir(r.datos);
  };

  const horas = useMemo(
    () => horasSeguidas(hora, elegidas.map((m) => minutos[m.pet_id] || 60)),
    [hora, elegidas, minutos]
  );

  const guardar = async (forzar: boolean) => {
    setError(null);
    if (elegidas.length === 0) return setError('Elige al menos una mascota.');
    if (servicio.length === 0) return setError('Elige qué se le va a hacer.');
    setGuardando(true);
    const creadas: { id: string; nombre: string }[] = [];
    for (let i = 0; i < elegidas.length; i++) {
      const m = elegidas[i];
      const r = await crearCita({
        mascotaId: m.pet_id,
        fecha,
        hora: horas[i],
        servicio: servicioTexto(servicio),
        precio: Number(precio) || 0,
        notas,
        minutos: minutos[m.pet_id] || 60,
        forzar,
      });
      if (!r.ok || !r.datos) {
        setGuardando(false);
        if (creadas.length === 0) {
          if (r.cruce) setCruce(r.cruce);
          else setError(r.error || 'No se pudo agendar.');
          return;
        }
        await avisar(
          `Se agendó ${creadas.map((c) => c.nombre).join(', ')}, pero ${m.pet_name} no: ${
            r.cruce ? textoCruce(r.cruce) : r.error || 'error desconocido.'
          }`,
          { titulo: 'Quedó a medias' }
        );
        onGuardada();
        return;
      }
      creadas.push({ id: String(r.datos), nombre: m.pet_name });
    }
    // Un baño de un día anterior se registra ya "Listo", igual que en Nuno-Baños
    if (fecha < hoyLocal()) {
      for (const c of creadas) await cambiarEstado(c.id, 'done');
    }
    setGuardando(false);
    onGuardada();
  };

  return (
    <Ventana titulo="Nueva cita" subtitulo="Se guarda en Nuno-Baños y se ve también en el celular" icono="pets" onCerrar={onCerrar}>
      {/* 1. Mascota(s) */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className={etiqueta.replace(' mb-1.5', '')}>¿Para qué mascota?</span>
          <button
            type="button"
            onClick={() => {
              setModo(modo === 'buscar' ? 'nuevo' : 'buscar');
              setError(null);
            }}
            className="text-xs font-semibold text-[#006a61] hover:underline cursor-pointer"
          >
            {modo === 'buscar' ? '+ Cliente nuevo' : 'Buscar uno guardado'}
          </button>
        </div>

        {elegidas.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {elegidas.map((m, i) => (
              <li key={m.pet_id} className="flex items-center gap-3 rounded-2xl bg-[#86f2e4]/20 px-3.5 py-2.5">
                <span className="material-symbols-outlined text-[#006a61]">pets</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#0e1c2e] truncate">{m.pet_name}</p>
                  <p className="text-[11px] text-gray-500 truncate">{descripcionMascota(m)}</p>
                </div>
                {elegidas.length > 1 && <span className="text-xs font-mono text-[#006a61]">{horas[i]}</span>}
                <button
                  type="button"
                  title={`Quitar a ${m.pet_name}`}
                  onClick={() => quitar(m.pet_id)}
                  className="w-8 h-8 rounded-full hover:bg-white text-gray-500 hover:text-[#ba1a1a] flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {modo === 'buscar' ? (
          <>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xl">
                search
              </span>
              <input
                ref={buscador}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder={elegidas.length ? 'Agregar otra mascota…' : 'Nombre de la mascota, del dueño o teléfono'}
                aria-label="Buscar mascota en Nuno-Baños"
                className={`${campo} pl-10`}
              />
              {buscando && (
                <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[#006a61] text-lg animate-spin">
                  progress_activity
                </span>
              )}
            </div>
            {texto.trim().length >= 2 && !buscando && resultados.length === 0 && (
              <p className="text-xs text-gray-500 px-1">
                No aparece en Nuno-Baños.{' '}
                <button type="button" className="text-[#006a61] font-semibold hover:underline cursor-pointer" onClick={() => setModo('nuevo')}>
                  Guardarlo como cliente nuevo
                </button>
              </p>
            )}
            {resultados.length > 0 && (
              <ul className="rounded-2xl border border-[#eef0f5] p-1.5 max-h-56 overflow-y-auto">
                {resultados.map((m) => {
                  const ya = elegidas.some((x) => x.pet_id === m.pet_id);
                  return (
                    <li key={m.pet_id}>
                      <button
                        type="button"
                        disabled={ya}
                        onClick={() => elegir(m)}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#f0f3ff] flex items-center gap-3 cursor-pointer disabled:opacity-40 disabled:cursor-default"
                      >
                        <span className="material-symbols-outlined text-[#006a61] text-lg">pets</span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-[#0e1c2e] truncate">{m.pet_name}</span>
                          <span className="block text-[11px] text-gray-500 truncate">{descripcionMascota(m)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Otras mascotas del mismo dueño */}
            {elegidas.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {hermanas
                  .filter((h) => !elegidas.some((e) => e.pet_id === h.pet_id))
                  .map((h) => (
                    <button
                      key={h.pet_id}
                      type="button"
                      onClick={() => elegir(h)}
                      className="h-8 px-3 rounded-full bg-[#f5f7fb] border border-[#e6e9f0] text-xs font-medium hover:bg-[#eef1f7] flex items-center gap-1 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm text-[#006a61]">add</span>
                      {h.pet_name}
                    </button>
                  ))}
                {elegidas[0]?.client_id && !otra.abierta && (
                  <button
                    type="button"
                    onClick={() => setOtra((o) => ({ ...o, abierta: true }))}
                    className="h-8 px-3 rounded-full text-xs font-semibold text-[#006a61] hover:bg-[#86f2e4]/30 cursor-pointer"
                  >
                    + Mascota nueva de {elegidas[0].client_name || 'este dueño'}
                  </button>
                )}
              </div>
            )}
            {otra.abierta && (
              <div className="grid grid-cols-[1fr_80px_110px_auto] gap-2 items-end rounded-2xl bg-[#f5f7fb] p-3">
                <div>
                  <label className={etiqueta} htmlFor="otra-nombre">
                    Nombre
                  </label>
                  <input id="otra-nombre" value={otra.nombre} onChange={(e) => setOtra({ ...otra, nombre: e.target.value })} className={`${campo} bg-white`} />
                </div>
                <div>
                  <label className={etiqueta} htmlFor="otra-edad">
                    Edad
                  </label>
                  <input
                    id="otra-edad"
                    inputMode="numeric"
                    value={otra.edad}
                    onChange={(e) => setOtra({ ...otra, edad: soloDigitos(e.target.value).slice(0, 3) })}
                    className={`${campo} bg-white`}
                  />
                </div>
                <NeoSelect
                  value={otra.unidad}
                  onChange={(v) => setOtra({ ...otra, unidad: v })}
                  options={[
                    { value: 'meses', label: 'meses' },
                    { value: 'años', label: 'años' },
                  ]}
                />
                <button type="button" className={botonPrincipal} disabled={guardando} onClick={guardarOtra}>
                  Agregar
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#f5f7fb] p-4">
            <div className="col-span-2 sm:col-span-1">
              <label className={etiqueta} htmlFor="nuevo-cliente">
                Dueño *
              </label>
              <input id="nuevo-cliente" value={nuevo.cliente} onChange={(e) => setNuevo({ ...nuevo, cliente: e.target.value })} className={`${campo} bg-white`} />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className={etiqueta} htmlFor="nuevo-tel">
                Teléfono
              </label>
              <input
                id="nuevo-tel"
                inputMode="tel"
                value={nuevo.telefono}
                onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })}
                className={`${campo} bg-white`}
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className={etiqueta} htmlFor="nuevo-mascota">
                Mascota *
              </label>
              <input id="nuevo-mascota" value={nuevo.mascota} onChange={(e) => setNuevo({ ...nuevo, mascota: e.target.value })} className={`${campo} bg-white`} />
            </div>
            <div className="col-span-2 sm:col-span-1 grid grid-cols-[1fr_110px] gap-2 items-end">
              <div>
                <label className={etiqueta} htmlFor="nuevo-edad">
                  Edad (opcional)
                </label>
                <input
                  id="nuevo-edad"
                  inputMode="numeric"
                  value={nuevo.edad}
                  onChange={(e) => setNuevo({ ...nuevo, edad: soloDigitos(e.target.value).slice(0, 3) })}
                  className={`${campo} bg-white`}
                />
              </div>
              <NeoSelect
                value={nuevo.unidad}
                onChange={(v) => setNuevo({ ...nuevo, unidad: v })}
                options={[
                  { value: 'meses', label: 'meses' },
                  { value: 'años', label: 'años' },
                ]}
              />
            </div>
            <div className="col-span-2 flex justify-end">
              <button type="button" className={botonPrincipal} disabled={guardando} onClick={guardarNuevo}>
                <span className="material-symbols-outlined text-lg">person_add</span>
                Guardar cliente
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Servicio y precio */}
      <section className="flex flex-col gap-3">
        <div>
          <span className={etiqueta}>¿Qué se le va a hacer?</span>
          <Servicios opciones={servicios} elegidos={servicio} onCambiar={setServicio} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={etiqueta} htmlFor="cita-precio">
              Precio {elegidas.length > 1 ? '(por mascota)' : ''}
            </label>
            <CampoPrecio id="cita-precio" valor={precio} onCambiar={setPrecio} />
          </div>
          <div>
            <label className={etiqueta} htmlFor="cita-duracion">
              Duración
            </label>
            <NeoSelect
              id="cita-duracion"
              value={String(minutos[elegidas[0]?.pet_id ?? ''] || 60)}
              onChange={(v) => {
                const n = Number(v);
                setMinutos((x) => ({ ...x, ...Object.fromEntries(elegidas.map((m) => [m.pet_id, n])) }));
              }}
              options={DURACIONES}
            />
          </div>
        </div>
      </section>

      {/* 3. Cuándo */}
      <section className="grid grid-cols-2 gap-3">
        <div>
          <span className={etiqueta}>Día</span>
          <NeoDatePicker value={fecha} onChange={(d) => d && setFecha(d)} ariaLabel="Día de la cita" diaBloqueado={motivoCerrado} />
        </div>
        <div>
          <span className={etiqueta}>Hora {elegidas.length > 1 ? '(de la primera)' : ''}</span>
          <NeoTimePicker value={hora} onChange={setHora} />
        </div>
        {motivoCerrado(fecha) && (
          <p className="col-span-2 text-xs text-[#93000a] bg-[#ffdad6] rounded-xl px-3 py-2">
            {motivoCerrado(fecha)}. Elige otro día.
          </p>
        )}
        {fecha < hoyLocal() && (
          <p className="col-span-2 text-xs text-[#5c4300] bg-[#fff4cc] rounded-xl px-3 py-2">
            Es un día que ya pasó: la cita se guardará como <b>Lista</b> (baño ya hecho).
          </p>
        )}
      </section>

      <div>
        <label className={etiqueta} htmlFor="cita-notas">
          Notas para el equipo
        </label>
        <textarea
          id="cita-notas"
          rows={2}
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Alergias, comportamiento, cómo la quieren…"
          className={`${campo} h-auto py-2.5 resize-none`}
        />
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {cruce && (
        <Aviso tipo="cruce">
          <p className="font-semibold">{textoCruce(cruce)}</p>
          <p className="text-xs mt-0.5">Cambia la hora, o agéndala igual si de verdad caben las dos.</p>
        </Aviso>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={botonSuave} onClick={onCerrar}>
          Cancelar
        </button>
        {cruce ? (
          <button type="button" className={botonPrincipal} disabled={guardando} onClick={() => guardar(true)}>
            Agendar igual
          </button>
        ) : (
          <button type="button" className={botonPrincipal} disabled={guardando || elegidas.length === 0} onClick={() => guardar(false)}>
            <span className="material-symbols-outlined text-lg">{guardando ? 'progress_activity' : 'event_available'}</span>
            {guardando ? 'Guardando…' : elegidas.length > 1 ? `Agendar ${elegidas.length} citas` : 'Agendar'}
          </button>
        )}
      </div>
    </Ventana>
  );
};

// ---------------------------------------------------------------------------
// Ver y cambiar una cita
// ---------------------------------------------------------------------------

const ESTADOS: EstadoBanos[] = ['pending', 'in_bath', 'done'];

export const GestionCitaBanos: React.FC<{
  cita: CitaVista;
  servicios: string[];
  onCerrar: () => void;
  onCambio: () => void;
}> = ({ cita, servicios, onCerrar, onCambio }) => {
  const r = cita.remoto!;
  const id = idBanos(cita);
  const [estado, setEstado] = useState<EstadoBanos>(r.estado);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [editando, setEditando] = useState(false);
  const [cruce, setCruce] = useState<CruceBanos | null>(null);
  const [form, setForm] = useState({
    fecha: cita.fecha,
    hora: cita.hora,
    servicio: servicioLista(cita.servicio),
    precio: String(r.precio || ''),
    minutos: cita.duracion_min,
  });

  const cambiar = async (nuevo: EstadoBanos, razon = '') => {
    setError(null);
    setOcupado(true);
    const res = await cambiarEstado(id, nuevo, razon);
    setOcupado(false);
    if (!res.ok) {
      setError(res.cruce ? textoCruce(res.cruce) : res.error || 'No se pudo cambiar.');
      return;
    }
    setEstado(nuevo);
    setCancelando(false);
    onCambio();
  };

  const guardarCambios = async (forzar: boolean) => {
    setError(null);
    if (form.servicio.length === 0) return setError('Elige qué se le va a hacer.');
    setOcupado(true);
    const res = await moverCita({
      id,
      fecha: form.fecha,
      hora: form.hora,
      servicio: servicioTexto(form.servicio),
      precio: Number(form.precio) || 0,
      minutos: form.minutos,
      forzar,
    });
    setOcupado(false);
    if (!res.ok) {
      if (res.cruce) setCruce(res.cruce);
      else setError(res.error || 'No se pudo guardar.');
      return;
    }
    setCruce(null);
    setEditando(false);
    onCambio();
    onCerrar();
  };

  const cancelada = estado === 'cancelled';

  return (
    <Ventana
      titulo={`${r.mascota}${r.raza ? ` · ${r.raza}` : ''}`}
      subtitulo={`${cita.servicio} · ${textoFecha(cita.fecha)} a las ${cita.hora}`}
      icono="pets"
      onCerrar={onCerrar}
      ancho="max-w-lg"
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-2xl bg-[#f5f7fb] p-4 text-sm">
        <div>
          <span className="block text-[11px] text-gray-500">Dueño</span>
          <span className="font-medium text-[#0e1c2e]">{r.cliente}</span>
          {r.telefono && <span className="block text-xs text-[#006a61] font-mono">{r.telefono}</span>}
        </div>
        <div>
          <span className="block text-[11px] text-gray-500">Duración</span>
          <span className="font-medium text-[#0e1c2e]">{DURACIONES.find((d) => Number(d.value) === cita.duracion_min)?.label ?? `${cita.duracion_min} min`}</span>
        </div>
        <div>
          <span className="block text-[11px] text-gray-500">Precio</span>
          <span className="font-mono font-semibold text-[#0e1c2e]">{formatCOP(r.precio)}</span>
        </div>
        <div>
          <span className="block text-[11px] text-gray-500">Total con adicionales</span>
          <span className="font-mono font-semibold text-[#006a61]">{formatCOP(r.total)}</span>
        </div>
        {r.extras.length > 0 && (
          <div className="col-span-2 text-xs text-gray-600">
            Adicionales: {r.extras.map((x) => `${x.nombre} ${formatCOP(x.valor)}`).join(' · ')}
          </div>
        )}
        {cita.notas && <p className="col-span-2 text-xs italic text-gray-600">“{cita.notas}”</p>}
        {r.porConfirmar && (
          <p className="col-span-2 text-xs font-semibold text-[#5c4300] bg-[#fff4cc] rounded-xl px-3 py-2">
            La pidieron por la página web y falta confirmarla en Nuno-Baños.
          </p>
        )}
        {cancelada && (
          <p className="col-span-2 text-xs text-[#93000a] bg-[#ffdad6] rounded-xl px-3 py-2">
            Cancelada{r.canceladoPor ? ` por ${r.canceladoPor}` : ''}
            {r.motivoCancelacion ? `: ${r.motivoCancelacion}` : '.'}
          </p>
        )}
      </div>

      {!editando && (
        <section>
          <span className={etiqueta}>¿Cómo va?</span>
          {cancelada ? (
            <button type="button" className={`${botonPrincipal} w-full`} disabled={ocupado} onClick={() => cambiar('pending')}>
              <span className="material-symbols-outlined text-lg">restore</span>
              Volver a agendar (quitar cancelación)
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {ESTADOS.map((e) => {
                const actual = estado === e;
                return (
                  <button
                    key={e}
                    type="button"
                    aria-pressed={actual}
                    disabled={ocupado}
                    onClick={() => !actual && cambiar(e)}
                    className={`h-11 rounded-full text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      actual ? 'text-[#0e1c2e] ring-2 ring-[#006a61]' : 'bg-[#f5f7fb] text-gray-600 hover:bg-[#eef1f7]'
                    }`}
                    style={actual ? { backgroundColor: COLOR_ESTADO_BANOS[e] } : undefined}
                  >
                    {actual && <span className="material-symbols-outlined text-base">check</span>}
                    {ETIQUETA_ESTADO_BANOS[e]}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {cancelando && (
        <div className="rounded-2xl bg-[#fff5f4] p-4 flex flex-col gap-2.5">
          <label className={etiqueta} htmlFor="motivo">
            ¿Por qué se cancela? (opcional)
          </label>
          <input id="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. El cliente avisó que no puede" className={`${campo} bg-white`} />
          <div className="flex justify-end gap-2">
            <button type="button" className={botonSuave} onClick={() => setCancelando(false)}>
              No cancelar
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => cambiar('cancelled', motivo)}
              className="h-11 px-5 rounded-full bg-[#ba1a1a] text-white text-sm font-semibold hover:bg-[#93000a] cursor-pointer disabled:opacity-50"
            >
              Sí, cancelar la cita
            </button>
          </div>
        </div>
      )}

      {editando && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#eef0f5] p-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={etiqueta}>Día</span>
              <NeoDatePicker value={form.fecha} onChange={(d) => d && setForm({ ...form, fecha: d })} ariaLabel="Nuevo día" diaBloqueado={motivoCerrado} />
            </div>
            <div>
              <span className={etiqueta}>Hora</span>
              <NeoTimePicker value={form.hora} onChange={(h) => setForm({ ...form, hora: h })} />
            </div>
            <div>
              <label className={etiqueta} htmlFor="editar-precio">
                Precio
              </label>
              <CampoPrecio id="editar-precio" valor={form.precio} onCambiar={(d) => setForm({ ...form, precio: d })} />
            </div>
            <div>
              <label className={etiqueta} htmlFor="editar-duracion">
                Duración
              </label>
              <NeoSelect
                id="editar-duracion"
                value={String(form.minutos)}
                onChange={(v) => setForm({ ...form, minutos: Number(v) })}
                options={DURACIONES.some((d) => Number(d.value) === form.minutos) ? DURACIONES : [...DURACIONES, { value: String(form.minutos), label: `${form.minutos} min` }]}
              />
            </div>
          </div>
          <div>
            <span className={etiqueta}>¿Qué se le va a hacer?</span>
            <Servicios opciones={servicios} elegidos={form.servicio} onCambiar={(s) => setForm({ ...form, servicio: s })} />
          </div>
          {cruce && (
            <Aviso tipo="cruce">
              <p className="font-semibold">{textoCruce(cruce)}</p>
              <p className="text-xs mt-0.5">Elige otra hora, o guárdala igual si de verdad caben las dos.</p>
            </Aviso>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={botonSuave}
              onClick={() => {
                setEditando(false);
                setCruce(null);
              }}
            >
              Volver
            </button>
            <button type="button" className={botonPrincipal} disabled={ocupado} onClick={() => guardarCambios(Boolean(cruce))}>
              {cruce ? 'Guardar igual' : 'Guardar cambios'}
            </button>
          </div>
        </section>
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}

      {!editando && !cancelando && (
        <div className="flex flex-wrap justify-between gap-2">
          {!cancelada ? (
            <div className="flex gap-2">
              <button type="button" className={botonSuave} onClick={() => setEditando(true)}>
                <span className="material-symbols-outlined text-lg">edit_calendar</span>
                Cambiar día, hora o precio
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (estado === 'done') {
                    const ok = await confirmar('Este baño ya está como Listo. Si lo cancelas deja de contar en el cuadre.', {
                      titulo: '¿Cancelar un baño ya hecho?',
                      aceptar: 'Sí, seguir',
                      peligro: true,
                    });
                    if (!ok) return;
                  }
                  setCancelando(true);
                }}
                className="h-11 px-4 rounded-full text-sm font-semibold text-[#ba1a1a] hover:bg-[#ffdad6] cursor-pointer transition-colors"
              >
                Cancelar cita
              </button>
            </div>
          ) : (
            <span />
          )}
          <button type="button" className={botonPrincipal} onClick={onCerrar}>
            Listo
          </button>
        </div>
      )}
    </Ventana>
  );
};
