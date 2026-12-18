// "Agendar baño": el mismo formulario de Nuno-Baños, con las mismas reglas.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NeoDatePicker, textoFecha } from '../../common/NeoDatePicker';
import { NeoSelect } from '../../common/NeoSelect';
import { formatCOP } from '../../../utils/formatters';
import { hoyLocal } from '../../../utils/cuadre';
import { motivoCerrado } from '../../../utils/festivos';
import { avisar, confirmar } from '../../../utils/dialogos';
import { razasBanos, rpcBanos, subirFotoMascotaBanos, type RazaBanos } from '../../../services/banos';
import { colorDeMascota, partesDe, textoEdad, type CitaBanosCompleta, type MascotaBanos } from '../../../utils/agendaBanos';
import {
  agregarMascota,
  buscarMascotas,
  buscarPorTelefono,
  cambiarEstado,
  citasEntre,
  crearCita,
  crearClienteConMascota,
  historialBanos,
  mascotasDelCliente,
  mascotasDelEquipo,
  ponerAdicionales,
  ponerRaza,
  type MascotaEquipo,
  type RegistroBano,
} from '../accionesBanos';
import { AvatarMascota, ElegirFoto, bytesDe } from './FotoMascota';
import {
  Aviso,
  CampoPrecio,
  CampoRaza,
  ChipDuracion,
  CATEGORIAS_ADICIONAL,
  ElegirRaza,
  GrillaHoras,
  Segmentos,
  Servicios,
  TiraDias,
  Titulo,
  Ventana,
  adicionalesLimpios,
  botonChico,
  botonPrincipal,
  botonSuave,
  campo,
  conPuntos,
  etiqueta,
  soloDigitos,
  servicioTexto,
  sumarDias,
  totalAdicionales,
  type Adicional,
} from './piezas';
import {
  ABRE,
  CIERRA,
  HORAS_DEL_DIA,
  HORARIO_TEXTO,
  cruceCon,
  eleccionDe,
  faltaRaza,
  horaDe,
  llaveTelefono,
  mesesDe,
  minutoDe,
  minutosSugeridos,
  mismaMascota,
  mismaPersona,
  nombreBonito,
  textoCruceTramo,
  textoDuracion,
  textoHora,
  type EleccionRaza,
  type TramoOcupado,
} from './reglas';

// ---------------------------------------------------------------------------
// Tipos y borrador
// ---------------------------------------------------------------------------

interface MascotaNueva {
  clave: string;
  nombre: string;
  edad: string;
  unidad: 'meses' | 'años';
  notas: string;
  raza: EleccionRaza | null;
  foto: string | null; // dataURL
}

let secuencia = 0;
const mascotaVacia = (d: Partial<MascotaNueva> = {}): MascotaNueva => ({
  clave: `m${Date.now()}-${secuencia++}`,
  nombre: '',
  edad: '',
  unidad: 'años',
  notas: '',
  raza: null,
  foto: null,
  ...d,
});
const estaVacia = (m: MascotaNueva) => !m.nombre.trim() && !m.foto;

interface Borrador {
  dia: string;
  horaElegida: number | null;
  nuevo: boolean;
  cliente: MascotaBanos | null;
  familia: MascotaBanos[];
  elegidas: string[];
  dueno: string;
  telefono: string;
  mascotas: MascotaNueva[];
  servicios: string[];
  precio: string;
  notas: string;
  adicionales: Record<string, Adicional[]>;
  separacion: number;
  horasMascota: Record<string, number>;
  guardadoEn: number;
}

const LLAVE_BORRADOR = 'nuno_borrador_cita_banos';
const leerBorrador = (): Borrador | null => {
  try {
    const b = JSON.parse(localStorage.getItem(LLAVE_BORRADOR) || 'null') as Borrador | null;
    // Un borrador de hace más de 3 días ya no sirve
    if (!b || Date.now() - b.guardadoEn > 3 * 86400000) return null;
    return b;
  } catch {
    return null;
  }
};
const guardarBorrador = (b: Borrador | null) => {
  try {
    if (b) localStorage.setItem(LLAVE_BORRADOR, JSON.stringify(b));
    else localStorage.removeItem(LLAVE_BORRADOR);
  } catch {
    // Sin espacio (fotos muy grandes): se pierde el borrador, no pasa nada
    try {
      if (b) localStorage.setItem(LLAVE_BORRADOR, JSON.stringify({ ...b, mascotas: b.mascotas.map((m) => ({ ...m, foto: null })) }));
    } catch {
      /* nada */
    }
  }
};

const SEPARACIONES = [-1, 0, 45, 60];
const minutoAhora = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const fechaCorta = (f: string) => textoFecha(f).replace(/ \d{4}$/, '');

const tramosDe = (citas: CitaBanosCompleta[], dia: string): TramoOcupado[] =>
  citas
    .filter((c) => c.status !== 'cancelled')
    .map((c) => ({ c, p: partesDe(c.scheduled_at) }))
    .filter(({ p }) => p.fecha === dia)
    .map(({ c, p }) => {
      const inicio = minutoDe(p.hora);
      return { inicio, fin: inicio + (c.duration_min && c.duration_min > 0 ? c.duration_min : 60), mascota: (c.pet_name ?? '').trim(), citaId: c.id };
    });

// ---------------------------------------------------------------------------
// Formulario
// ---------------------------------------------------------------------------

export const NuevaCitaBanos: React.FC<{
  fecha: string;
  hora: string;
  servicios: string[];
  esAdmin?: boolean;
  /** Abrir con un cliente ya elegido (desde su ficha): su mascota de Nuno-Baños o lo que se busca */
  para?: { petId: string | null; texto: string } | null;
  onCerrar: () => void;
  onGuardada: (fecha: string) => void;
}> = ({ fecha: fechaInicial, hora: horaInicial, servicios: opcionesServicio, esAdmin = false, para = null, onCerrar, onGuardada }) => {
  const hoy = hoyLocal();

  // ----- Datos de Nuno-Baños -----
  const [razas, setRazas] = useState<RazaBanos[]>([]);
  const [citas, setCitas] = useState<CitaBanosCompleta[]>([]);
  const [diasCargados, setDiasCargados] = useState<{ desde: string; hasta: string } | null>(null);
  const [historial, setHistorial] = useState<RegistroBano[]>([]);
  const [equipo, setEquipo] = useState<MascotaEquipo[]>([]);

  // ----- Cliente -----
  const [nuevo, setNuevo] = useState(false);
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<MascotaBanos[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [cliente, setCliente] = useState<MascotaBanos | null>(null);
  const [familia, setFamilia] = useState<MascotaBanos[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [errorCliente, setErrorCliente] = useState<string | null>(null);
  const [dueno, setDueno] = useState('');
  const [telefono, setTelefono] = useState('');
  const [mascotas, setMascotas] = useState<MascotaNueva[]>([mascotaVacia()]);
  const [actual, setActual] = useState(0);
  const [porTelefono, setPorTelefono] = useState<{ client_id: string; client_name: string; pet_id: string; pet_name: string }[]>([]);
  const [fotoDe, setFotoDe] = useState<{ tipo: 'guardada'; m: MascotaBanos } | { tipo: 'nueva'; clave: string } | null>(null);
  const [razaPara, setRazaPara] = useState<MascotaBanos | null>(null);

  // ----- Servicio y precio -----
  const [servicios, setServicios] = useState<string[]>([opcionesServicio[0] || 'Baño']);
  const [precio, setPrecio] = useState('');
  const [adicionales, setAdicionales] = useState<Record<string, Adicional[]>>({});

  // ----- Día y hora -----
  const [dia, setDia] = useState(fechaInicial);
  const horaClic = minutoDe(horaInicial || '00:00');
  const [horaElegida, setHoraElegida] = useState<number | null>(
    horaInicial && HORAS_DEL_DIA.includes(horaClic) && fechaInicial >= hoy ? horaClic : null
  );
  const [verAnteriores, setVerAnteriores] = useState(false);
  const [duracionManual, setDuracionManual] = useState<number | null>(null);
  const [separacion, setSeparacion] = useState(-1);
  const [horasMascota, setHorasMascota] = useState<Record<string, number>>({});
  const [forzar, setForzar] = useState(false);
  const [notas, setNotas] = useState('');
  const [ahora, setAhora] = useState(minutoAhora());

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<Borrador | null>(() => leerBorrador());
  const guardado = useRef(false);

  // Cada minuto se actualiza "ahora" (para las horas de hoy)
  useEffect(() => {
    const t = window.setInterval(() => setAhora(minutoAhora()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Al abrir: razas, citas cercanas, historial (cancelaciones) y mascotas (repetidos)
  useEffect(() => {
    let vivo = true;
    razasBanos().then((r) => vivo && r.ok && setRazas(r.razas ?? []));
    historialBanos().then((r) => vivo && setHistorial(r.datos));
    mascotasDelEquipo().then((r) => vivo && setEquipo(r.datos));
    const desde = sumarDias(hoy, -30);
    const hasta = sumarDias(hoy, 60);
    citasEntre(desde, hasta).then((r) => {
      if (!vivo) return;
      setCitas(r.citas);
      setDiasCargados({ desde, hasta });
    });
    return () => {
      vivo = false;
    };
  }, [hoy]);

  // Un día fuera de lo cargado: se piden sus citas
  useEffect(() => {
    if (!diasCargados || (dia >= diasCargados.desde && dia <= diasCargados.hasta)) return;
    let vivo = true;
    citasEntre(dia, dia).then((r) => {
      if (vivo) setCitas((c) => [...c.filter((x) => !r.citas.some((y) => y.id === x.id)), ...r.citas]);
    });
    return () => {
      vivo = false;
    };
  }, [dia, diasCargados]);

  // ----- Desde la ficha del cliente: queda elegido solo -----
  const paraUsado = useRef(false);
  useEffect(() => {
    if (!para || paraUsado.current) return;
    if (para.petId) {
      if (equipo.length === 0) return; // se espera la lista de mascotas
      const p = equipo.find((m) => m.pet_id === para.petId);
      paraUsado.current = true;
      if (p) {
        usarGuardado(p);
        return;
      }
    }
    paraUsado.current = true;
    if (para.texto) setTexto(para.texto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [para, equipo]);

  // ----- Búsqueda de clientes guardados -----
  useEffect(() => {
    if (nuevo || cliente) return;
    const q = texto.trim();
    if (!esAdmin && q.length < 2) {
      setResultados([]);
      setBuscando(false);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const t = window.setTimeout(async () => {
      const digitos = q.replace(/\D/g, '');
      let lista: MascotaBanos[];
      if (digitos.length >= 7 && digitos.length >= q.replace(/\s/g, '').length - 1) {
        const r = await buscarPorTelefono(q);
        lista = r.map((x) => {
          const e = equipo.find((m) => m.pet_id === x.pet_id);
          return {
            pet_id: x.pet_id,
            pet_name: x.pet_name,
            pet_age: e?.pet_age ?? null,
            client_id: x.client_id,
            client_name: x.client_name,
            client_phone: q,
            pet_breed: e?.pet_breed ?? '',
            pet_breed_id: e?.pet_breed_id ?? null,
            pet_size: e?.pet_size ?? null,
            pet_coat: e?.pet_coat ?? null,
            pet_photo_url: e?.pet_photo_url ?? null,
            pet_observations: e?.pet_observations ?? null,
          };
        });
      } else {
        lista = (await buscarMascotas(q)).datos;
      }
      if (vivo) {
        setResultados(lista);
        setBuscando(false);
      }
    }, 300);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
  }, [texto, nuevo, cliente, esAdmin, equipo]);

  // ----- Cliente nuevo: ¿ese teléfono ya está guardado? -----
  const llave = llaveTelefono(telefono);
  useEffect(() => {
    if (!nuevo || !llave) {
      setPorTelefono([]);
      return;
    }
    let vivo = true;
    const t = window.setTimeout(async () => {
      const r = await buscarPorTelefono(telefono);
      if (vivo) setPorTelefono(r);
    }, 400);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llave, nuevo]);

  // ----- Mascotas de la cita -----
  const elegidasLista = useMemo(
    () => (nuevo || !cliente ? [] : familia.filter((m) => elegidas.includes(m.pet_id))),
    [nuevo, cliente, familia, elegidas]
  );
  const nombres = useMemo(() => {
    if (nuevo) return mascotas.map((m) => m.nombre.trim()).filter(Boolean);
    if (elegidasLista.length) return elegidasLista.map((m) => m.pet_name);
    return cliente ? [cliente.pet_name] : [];
  }, [nuevo, mascotas, elegidasLista, cliente]);

  const minutosMascotas = useMemo(() => {
    let l: number[];
    if (nuevo) l = mascotas.filter((m) => m.nombre.trim()).map((m) => minutosSugeridos(m.raza, razas));
    else {
      const ps = elegidasLista.length ? elegidasLista : cliente ? [cliente] : [];
      l = ps.map((m) => minutosSugeridos(eleccionDe(m), razas));
    }
    if (l.length === 0) return [duracionManual ?? 60];
    if (l.length === 1 && duracionManual != null) return [duracionManual];
    return l;
  }, [nuevo, mascotas, elegidasLista, cliente, razas, duracionManual]);

  const desfase = useCallback(
    (i: number) => {
      if (separacion >= 0) return i * separacion;
      let t = 0;
      for (let k = 0; k < i && k < minutosMascotas.length; k++) t += minutosMascotas[k];
      return t;
    },
    [separacion, minutosMascotas]
  );
  const tramo = useMemo(() => minutosMascotas.reduce((max, m, i) => Math.max(max, desfase(i) + m), 0), [minutosMascotas, desfase]);

  const ocupados = useMemo(() => tramosDe(citas, dia), [citas, dia]);
  const esHoy = dia === hoy;
  const ahoraRedondo = Math.floor(ahora / 15) * 15;

  const sugerida = useMemo(() => {
    const desde = esHoy ? ahoraRedondo + (ahora % 15 === 0 ? 0 : 15) : ABRE;
    return HORAS_DEL_DIA.find((m) => m >= desde && m + tramo <= CIERRA && !cruceCon(m, tramo, ocupados)) ?? null;
  }, [esHoy, ahoraRedondo, ahora, tramo, ocupados]);
  const hora = horaElegida ?? sugerida;

  const horaDeMascota = (i: number, nombre: string) => horasMascota[nombre.toLowerCase()] ?? (hora ?? ABRE) + desfase(i);

  // ¿La hora sirve? (los cruces van aparte: se puede agendar igual)
  const problemaHora = useMemo((): string | null => {
    if (hora == null) return 'Hoy ya no quedan horas libres. Toca "Ver horas anteriores" o elige otro día.';
    const n = Math.max(1, nombres.length);
    for (let i = 0; i < n; i++) {
      const m = nombres.length ? horaDeMascota(i, nombres[i]) : hora;
      const quien = nombres.length ? nombres[i] : 'El baño';
      const yaPaso = dia < hoy || (esHoy && m <= ahora);
      if (m + minutosMascotas[i] > CIERRA && !yaPaso) return `${quien} terminaría después de las 4:30 p. m. Elige una hora más temprano.`;
      if (nombres.length && !nuevo) {
        const mascota = (elegidasLista.length ? elegidasLista : cliente ? [cliente] : []).find((p) => p.pet_name.toLowerCase() === nombres[i].toLowerCase());
        const ya = mascota && citas.some((c) => c.pet_id === mascota.pet_id && c.status !== 'cancelled' && partesDe(c.scheduled_at).fecha === dia && minutoDe(partesDe(c.scheduled_at).hora) === m);
        if (ya) return `${nombres[i]} ya tiene baño a las ${textoHora(m)}.`;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hora, nombres, minutosMascotas, horasMascota, desfase, dia, hoy, esHoy, ahora, nuevo, elegidasLista, cliente, citas]);

  const cruceAhora = useMemo((): string | null => {
    if (hora == null) return null;
    const n = Math.max(1, nombres.length);
    for (let i = 0; i < n; i++) {
      const m = nombres.length ? horaDeMascota(i, nombres[i]) : hora;
      const otro = cruceCon(m, minutosMascotas[i], ocupados);
      if (otro) return textoCruceTramo(otro);
      for (let j = 0; j < i; j++) {
        const mj = horaDeMascota(j, nombres[j]);
        if (m < mj + minutosMascotas[j] && mj < m + minutosMascotas[i]) return `${nombres[j]} y ${nombres[i]} quedan al mismo tiempo.`;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hora, nombres, minutosMascotas, horasMascota, desfase, ocupados]);

  // ----- Precio y total -----
  const cuantas = nuevo ? mascotas.length : Math.max(1, elegidasLista.length);
  const base = Number(precio) || 0;
  const extrasTotal = (nombres.length ? nombres : ['_']).reduce((t, n) => t + totalAdicionales(adicionales[n.toLowerCase()] ?? []), 0);
  const total = base * cuantas + extrasTotal;

  // Adicionales puestos antes de elegir la mascota: pasan a la primera que se elija
  useEffect(() => {
    if (nombres.length === 0 || !(adicionales['_'] ?? []).length) return;
    const k = nombres[0].toLowerCase();
    setAdicionales(({ _: sueltos, ...resto }) => ({ ...resto, [k]: [...(resto[k] ?? []), ...(sueltos ?? [])] }));
  }, [nombres, adicionales]);

  // ----- Cancelaciones anteriores -----
  const cancelaciones = useMemo(() => {
    const nombre = nuevo ? mascotas[0]?.nombre ?? '' : cliente?.pet_name ?? '';
    if (!nombre.trim() || historial.length === 0) return null;
    const ids = new Set(equipo.filter((p) => p.pet_name.trim().toLowerCase() === nombre.trim().toLowerCase()).map((p) => p.pet_id));
    if (cliente && !nuevo) ids.add(cliente.pet_id);
    const lista = historial.filter((h) => h.status === 'cancelled' && ids.has(h.pet_id)).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at));
    if (lista.length === 0) return null;
    const p = equipo.find((x) => x.pet_id === lista[0].pet_id);
    return {
      mascota: p?.pet_name ?? nombre,
      dueno: p?.client_name ?? cliente?.client_name ?? '',
      n: lista.length,
      ultimo: partesDe(lista[0].scheduled_at).fecha,
    };
  }, [nuevo, mascotas, cliente, historial, equipo]);

  // ----- Posibles repetidos al escribir un cliente nuevo -----
  const repetidos = useMemo(() => {
    if (!nuevo) return { porTelefono: [] as MascotaEquipo[], porNombre: [] as MascotaEquipo[] };
    const vistos = new Set<string>();
    const tel = porTelefono
      .map((x) => equipo.find((e) => e.pet_id === x.pet_id) ?? ({ pet_id: x.pet_id, client_id: x.client_id, pet_name: x.pet_name, client_name: x.client_name } as MascotaEquipo))
      .filter((p) => !vistos.has(p.pet_id) && vistos.add(p.pet_id));
    const nom = mascotas
      .flatMap((m) => (m.nombre.trim() ? equipo.filter((p) => mismaMascota(p.pet_name, m.nombre) && (!dueno.trim() || mismaPersona(p.client_name ?? '', dueno))) : []))
      .filter((p) => !vistos.has(p.pet_id) && vistos.add(p.pet_id));
    return { porTelefono: tel, porNombre: dueno.trim() ? nom : [] };
  }, [nuevo, porTelefono, equipo, mascotas, dueno]);

  // ----- ¿Hay algo escrito? -----
  const sucio =
    Boolean(cliente) ||
    dueno.trim() !== '' ||
    telefono.trim() !== '' ||
    precio.trim() !== '' ||
    notas.trim() !== '' ||
    Object.values(adicionales).some((l) => l.length > 0) ||
    mascotas.some((m) => !estaVacia(m));

  const foto = (): Borrador => ({
    dia,
    horaElegida,
    nuevo,
    cliente,
    familia,
    elegidas,
    dueno,
    telefono,
    mascotas,
    servicios,
    precio,
    notas,
    adicionales,
    separacion,
    horasMascota,
    guardadoEn: Date.now(),
  });

  const cerrar = () => {
    if (!guardado.current && sucio) guardarBorrador(foto());
    onCerrar();
  };

  const recuperar = (b: Borrador) => {
    setDia(b.dia);
    setHoraElegida(b.horaElegida);
    setNuevo(b.nuevo);
    setCliente(b.cliente);
    setFamilia(b.familia);
    setElegidas(b.elegidas);
    setDueno(b.dueno);
    setTelefono(b.telefono);
    setMascotas(b.mascotas.length ? b.mascotas : [mascotaVacia()]);
    setActual(0);
    setServicios(b.servicios.length ? b.servicios : [opcionesServicio[0] || 'Baño']);
    setPrecio(b.precio);
    setNotas(b.notas);
    setAdicionales(b.adicionales);
    setSeparacion(b.separacion);
    setHorasMascota(b.horasMascota);
    setBorrador(null);
    guardarBorrador(null);
  };

  const resumenBorrador = (b: Borrador) => {
    const ns = b.nuevo ? b.mascotas.map((m) => m.nombre.trim()).filter(Boolean) : b.familia.filter((m) => b.elegidas.includes(m.pet_id)).map((m) => m.pet_name);
    return [ns.length ? ns.join(', ') : b.dueno.trim(), fechaCorta(b.dia), b.precio ? formatCOP(Number(b.precio)) : ''].filter(Boolean).join(' · ');
  };

  // ----- Acciones -----
  const elegirCliente = async (m: MascotaBanos) => {
    setCliente(m);
    setFamilia([m]);
    setElegidas([m.pet_id]);
    setErrorCliente(null);
    setDuracionManual(null);
    setForzar(false);
    setError(null);
    if (!notas.trim() && (m.pet_observations ?? '').trim()) setNotas((m.pet_observations ?? '').trim());
    // Cada cliente tiene su precio: se sugiere el de su último baño
    if (!precio.trim()) {
      const ultimo = citas
        .filter((c) => c.pet_id === m.pet_id && c.status !== 'cancelled' && Number(c.price) > 0)
        .sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))[0];
      if (ultimo) setPrecio(String(Math.round(Number(ultimo.price))));
    }
    if (m.client_id) {
      const r = await mascotasDelCliente(m.client_id);
      if (r.datos.length) {
        setFamilia((f) => {
          if (f[0]?.pet_id !== m.pet_id) return f;
          // Se completan los datos que la búsqueda no trae (raza, foto)
          return r.datos.map((x) => ({ ...(equipo.find((e) => e.pet_id === x.pet_id) ?? {}), ...x }) as MascotaBanos);
        });
      }
    }
  };

  const usarGuardado = (p: MascotaEquipo) => {
    setNuevo(false);
    void elegirCliente({
      pet_id: p.pet_id,
      pet_name: p.pet_name,
      pet_age: p.pet_age ?? null,
      client_id: p.client_id,
      client_name: p.client_name ?? null,
      client_phone: p.client_phone ?? null,
      pet_breed: p.pet_breed ?? null,
      pet_breed_id: p.pet_breed_id ?? null,
      pet_size: p.pet_size ?? null,
      pet_coat: p.pet_coat ?? null,
      pet_photo_url: p.pet_photo_url ?? null,
      pet_observations: p.pet_observations ?? null,
    });
  };

  const cambiarDia = (d: string) => {
    setDia(d);
    setHoraElegida(null);
    setVerAnteriores(false);
    setForzar(false);
    setHorasMascota({});
  };

  const elegirHora = async (m: number) => {
    const otro = cruceCon(m, tramo, ocupados);
    if (otro) {
      const si = await confirmar(`${textoCruceTramo(otro)} ¿Agendar igual?`, {
        titulo: 'Esa hora está ocupada',
        aceptar: 'Agendar igual',
      });
      if (!si) return;
    }
    setHoraElegida(m);
    setHorasMascota({});
    setForzar(Boolean(otro));
  };

  const cambiarMascota = (clave: string, cambio: Partial<MascotaNueva>) => setMascotas((l) => l.map((m) => (m.clave === clave ? { ...m, ...cambio } : m)));

  /** Antes de crear un cliente nuevo: ¿ya existe? (igual que Nuno-Baños) */
  const problemaClienteNuevo = async (): Promise<string | null> => {
    const ns = mascotas.map((m) => m.nombre.trim()).filter(Boolean);
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) if (mismaMascota(ns[i], ns[j])) return `Hay dos mascotas llamadas ${ns[i]}.`;
    if (llaveTelefono(telefono)) {
      const r = await buscarPorTelefono(telefono);
      if (r.length) return `Ese teléfono ya es de ${r[0].client_name} (${r.map((p) => p.pet_name).join(', ')}). Búscalo en "Cliente guardado" y agrégale la mascota ahí.`;
    }
    if (dueno.trim()) {
      for (const n of ns) {
        const igual = equipo.find((p) => mismaMascota(p.pet_name, n) && mismaPersona(p.client_name ?? '', dueno));
        if (igual) return `${igual.pet_name} de ${igual.client_name} ya está guardado. Búscalo en "Cliente guardado".`;
      }
    }
    return null;
  };

  const guardar = async () => {
    if (guardando) return;
    setError(null);
    // Revisar lo que falta
    if (!nuevo && !cliente) return setErrorCliente('Elige un cliente de la lista o cambia a "Cliente nuevo".');
    if (nuevo) {
      if (!dueno.trim()) return setError('Escribe el nombre del cliente.');
      const falta = mascotas.findIndex((m) => !m.nombre.trim() || mesesDe(m.edad, m.unidad) <= 0);
      if (falta >= 0) {
        setActual(falta);
        return setError(!mascotas[falta].nombre.trim() ? 'Escribe el nombre de la mascota.' : `Escribe la edad de ${mascotas[falta].nombre.trim()}.`);
      }
    }
    if (servicios.length === 0) return setError('Elige qué se le va a hacer.');
    if (!precio.trim()) return setError('Escribe el precio.');
    if (problemaHora) return setError(problemaHora);
    if (motivoCerrado(dia)) {
      const si = await confirmar(`${motivoCerrado(dia)}. ¿Agendar igual ese día?`, { titulo: 'Ese día no se atiende', aceptar: 'Agendar igual' });
      if (!si) return;
    }
    let forzado = forzar;
    if (cruceAhora && !forzado) {
      const si = await confirmar(`${cruceAhora} ¿Agendar igual?`, { titulo: 'Se cruza con otro baño', aceptar: 'Agendar igual' });
      if (!si) return;
      forzado = true;
      setForzar(true);
    }

    setGuardando(true);
    try {
      // 1. Las mascotas (si el cliente es nuevo se crea con todas)
      let destino: MascotaBanos[];
      if (nuevo) {
        const problema = await problemaClienteNuevo();
        if (problema) throw new Error(problema);
        const nombreDueno = nombreBonito(dueno);
        const [primera, ...resto] = mascotas;
        const r1 = await crearClienteConMascota({
          cliente: nombreDueno,
          telefono,
          mascota: nombreBonito(primera.nombre),
          edadMeses: mesesDe(primera.edad, primera.unidad),
          notas: primera.notas,
        });
        if (!r1.ok || !r1.datos) throw new Error(r1.error || 'No se pudo guardar el cliente.');
        const creadas: [MascotaBanos, MascotaNueva][] = [[r1.datos, primera]];
        for (const m of resto) {
          const r = await agregarMascota(
            { client_id: r1.datos.client_id!, client_name: nombreDueno, client_phone: telefono.trim() },
            nombreBonito(m.nombre),
            mesesDe(m.edad, m.unidad),
            m.notas
          );
          if (!r.ok || !r.datos) throw new Error(`Se guardó el cliente, pero no ${m.nombre}: ${r.error || 'error desconocido'}.`);
          creadas.push([r.datos, m]);
        }
        for (const [p, m] of creadas) {
          if (m.raza) {
            await ponerRaza(p.pet_id, m.raza);
            p.pet_breed = m.raza.raza;
            p.pet_breed_id = m.raza.razaId;
            p.pet_size = m.raza.tamano;
            p.pet_coat = m.raza.pelo;
          }
          if (m.foto) await subirFotoMascotaBanos(p.pet_id, bytesDe(m.foto)); // si falla, se sube luego desde la cita
        }
        destino = creadas.map(([p]) => p);
      } else {
        destino = elegidasLista.length ? elegidasLista : [cliente!];
      }

      // 2. Una cita por mascota
      const agendadas: { id: string; nombre: string }[] = [];
      const varias = destino.length > 1;
      for (let i = 0; i < destino.length; i++) {
        const p = destino[i];
        const inicio = varias ? horaDeMascota(i, p.pet_name) : hora!;
        const r = await crearCita({
          mascotaId: p.pet_id,
          fecha: dia,
          hora: horaDe(inicio),
          servicio: servicioTexto(servicios),
          precio: base,
          notas,
          minutos: minutosMascotas[i] ?? minutosSugeridos(eleccionDe(p), razas),
          forzar: forzado,
        });
        if (!r.ok || !r.datos) {
          const motivo = r.cruce ? `se cruza con ${r.cruce.mascota}` : r.error || 'error desconocido';
          if (agendadas.length === 0) throw new Error(r.cruce ? `${p.pet_name} se cruza con el baño de ${r.cruce.mascota}. Elige otra hora o agenda igual.` : motivo);
          await avisar(`Se agendó ${agendadas.map((a) => a.nombre).join(', ')}, pero ${p.pet_name} no: ${motivo}.`, { titulo: 'Quedó a medias' });
          break;
        }
        const id = String(r.datos);
        agendadas.push({ id, nombre: p.pet_name });
        const extras = adicionalesLimpios(adicionales[p.pet_name.toLowerCase()] ?? []);
        if (extras.length) await ponerAdicionales(id, extras);
      }
      // 3. Un baño de un día anterior se registra ya "Listo"
      if (dia < hoy) for (const a of agendadas) await cambiarEstado(a.id, 'done');

      guardado.current = true;
      guardarBorrador(null);
      onGuardada(dia);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo agendar.');
      setGuardando(false);
    }
  };

  // ----- Cosas para dibujar -----
  const carga = (f: string) => citas.filter((c) => c.status !== 'cancelled' && partesDe(c.scheduled_at).fecha === f).length;
  const faltanRaza = (nuevo ? [] : elegidasLista.length ? elegidasLista : cliente ? [cliente] : []).filter((m) => faltaRaza(eleccionDe(m)));
  const problema = problemaHora ?? (forzar || !cruceAhora ? null : `${cruceAhora} Elige otra hora o agenda igual.`);

  const actualizarMascotaGuardada = (petId: string, cambio: Partial<MascotaBanos>) => {
    setFamilia((f) => f.map((m) => (m.pet_id === petId ? { ...m, ...cambio } : m)));
    setCliente((c) => (c && c.pet_id === petId ? { ...c, ...cambio } : c));
  };

  return (
    <Ventana titulo="Agendar baño" subtitulo="Se guarda en Nuno-Baños y se ve también en el celular" icono="shower" onCerrar={cerrar} ancho="max-w-5xl">
      {borrador && !sucio && (
        <div className="anim-subir rounded-2xl bg-[#fff4cc] px-4 py-3 flex flex-wrap items-center gap-3">
          <span className="material-symbols-outlined text-[#5c4300]">edit_note</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-[#5c4300]">Quedó una cita sin terminar</p>
            <p className="text-xs text-[#5c4300] truncate">{resumenBorrador(borrador)}</p>
          </div>
          <button type="button" className={botonChico} onClick={() => recuperar(borrador)}>
            Recuperar
          </button>
          <button
            type="button"
            className="text-xs font-semibold text-[#5c4300] hover:underline cursor-pointer"
            onClick={() => {
              setBorrador(null);
              guardarBorrador(null);
            }}
          >
            Descartar
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-4 items-start">
      <div className="flex flex-col gap-4 min-w-0">
      {/* ---------- Mascota y cliente ---------- */}
      <Bloque icono="pets" titulo="Mascota y cliente">
        <Segmentos
          etiquetaAria="Tipo de cliente"
          opciones={['Cliente guardado', 'Cliente nuevo']}
          elegida={nuevo ? 1 : 0}
          onCambiar={(i) => {
            setNuevo(i === 1);
            setErrorCliente(null);
            setError(null);
          }}
        />

        {!nuevo ? (
          cliente ? (
            <div key="elegido" className="anim-subir flex flex-col gap-3">
              <div className="flex items-center gap-3 rounded-[24px] bg-[#a6dcd4] p-3">
                <button type="button" onClick={() => setFotoDe({ tipo: 'guardada', m: cliente })} title="Ponerle o cambiarle la foto" className="relative cursor-pointer levantar rounded-full">
                  <AvatarMascota nombre={cliente.pet_name} foto={cliente.pet_photo_url} color="#ffffff" tam={52} />
                  <span className="absolute -right-1 -bottom-1 w-[22px] h-[22px] rounded-full bg-[#1c1c1e] border-2 border-[#a6dcd4] flex items-center justify-center">
                    <span className="material-symbols-outlined text-[12px] text-[#a6dcd4]">photo_camera</span>
                  </span>
                </button>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-[#1c1c1e] truncate">{cliente.pet_name}</p>
                  <p className="text-[13px] text-[#1c1c1e] truncate">
                    {[cliente.client_name, cliente.client_phone].filter(Boolean).join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  className="h-10 px-4 rounded-full bg-white text-sm font-semibold hover:bg-[#f5f6fa] cursor-pointer"
                  onClick={() => {
                    setCliente(null);
                    setFamilia([]);
                    setElegidas([]);
                  }}
                >
                  Cambiar
                </button>
              </div>
              {familia.length > 1 && (
                <div className="anim-subir">
                  <p className="text-[13px] font-semibold text-gray-500 mb-2">¿Cuáles vienen? Toca para sumar o quitar.</p>
                  <div className="flex flex-wrap gap-2">
                    {familia.map((m) => {
                      const si = elegidas.includes(m.pet_id);
                      return (
                        <button
                          key={m.pet_id}
                          type="button"
                          aria-pressed={si}
                          onClick={() =>
                            setElegidas((l) => (si ? (l.length > 1 ? l.filter((x) => x !== m.pet_id) : l) : [...l, m.pet_id]))
                          }
                          className={`h-11 pl-1 pr-3.5 rounded-full flex items-center gap-2 text-sm font-semibold cursor-pointer transition-all active:scale-95 ${
                            si ? 'bg-[#1c1c1e] text-white' : 'bg-white border border-[#ecedf2] text-[#1c1c1e] hover:bg-[#e8e9ef]'
                          }`}
                        >
                          <AvatarMascota nombre={m.pet_name} foto={m.pet_photo_url} color={colorDeMascota(m.pet_id)} tam={36} />
                          {m.pet_name}
                          {si && <span className="material-symbols-outlined text-base anim-pop">check</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {faltanRaza.length > 0 && (
                <div className="anim-subir rounded-3xl bg-white p-4 flex flex-col gap-2">
                  <p className="text-sm font-bold text-[#1c1c1e] flex items-center gap-2">
                    <span className="material-symbols-outlined text-lg">category</span>
                    Falta la raza
                  </p>
                  <p className="text-xs text-gray-600">Pónsela una vez y queda guardada: así se sabe cuánto dura el baño.</p>
                  {faltanRaza.map((m) => (
                    <div key={m.pet_id} className="flex items-center gap-2">
                      <span className="flex-1 text-sm font-semibold truncate">{m.pet_name}</span>
                      <button type="button" className={botonChico} onClick={() => setRazaPara(m)}>
                        <span className="material-symbols-outlined text-base">add</span>
                        Ponerle raza
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div key="buscar" className="anim-subir flex flex-col gap-2">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xl">search</span>
                <input
                  autoFocus
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Buscar mascota o cliente (o teléfono)"
                  aria-label="Buscar mascota o cliente"
                  className={`${campo} bg-white pl-10`}
                />
                {buscando && (
                  <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[#2f7d7d] text-lg animate-spin">progress_activity</span>
                )}
              </div>
              {resultados.length > 0 ? (
                <ul className="rounded-2xl bg-white p-1.5 max-h-56 overflow-y-auto">
                  {resultados.map((m, i) => (
                    <li key={m.pet_id} className="anim-subir" style={{ ['--i' as string]: Math.min(i, 10) }}>
                      <button type="button" onClick={() => elegirCliente(m)} className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#f2f3f8] flex items-center gap-3 cursor-pointer">
                        <AvatarMascota nombre={m.pet_name} foto={m.pet_photo_url} color={colorDeMascota(m.pet_id)} tam={38} />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-[#1c1c1e] truncate">{m.pet_name}</span>
                          <span className="block text-xs text-gray-500 truncate">
                            {[m.client_name, m.pet_breed, textoEdad(m.pet_age)].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-gray-500 px-1 py-1">
                  {buscando
                    ? 'Buscando…'
                    : texto.trim().length < 2 && !esAdmin
                      ? 'Escribe al menos 2 letras del nombre de la mascota o del cliente.'
                      : 'No hay coincidencias. Elige "Cliente nuevo" para registrarlo.'}
                </p>
              )}
              {errorCliente && <p className="text-[13px] font-semibold text-[#d9534f] px-1">{errorCliente}</p>}
            </div>
          )
        ) : (
          <div key="nuevo" className="anim-subir flex flex-col gap-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xl">person</span>
                <input value={dueno} onChange={(e) => setDueno(e.target.value)} placeholder="Nombre del cliente" aria-label="Nombre del cliente" className={`${campo} bg-white pl-10`} />
              </div>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xl">call</span>
                <input value={telefono} onChange={(e) => setTelefono(e.target.value)} inputMode="tel" placeholder="Teléfono del cliente" aria-label="Teléfono del cliente" className={`${campo} bg-white pl-10`} />
              </div>
            </div>

            {/* Mascotas del cliente nuevo */}
            <div className="flex flex-wrap items-center gap-2">
              {mascotas.map((m, i) => (
                <button
                  key={m.clave}
                  type="button"
                  onClick={() => setActual(i)}
                  aria-pressed={i === actual}
                  className={`h-10 pl-1 pr-3.5 rounded-full flex items-center gap-2 text-sm font-semibold cursor-pointer transition-all active:scale-95 ${
                    i === actual ? 'bg-[#1c1c1e] text-white' : 'bg-white border border-[#ecedf2] text-[#1c1c1e] hover:bg-[#e8e9ef]'
                  }`}
                >
                  <AvatarMascota nombre={m.nombre || '?'} foto={m.foto} color={colorDeMascota(m.clave)} tam={32} />
                  {m.nombre.trim() || `Mascota ${i + 1}`}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMascotas((l) => [...l, mascotaVacia()]);
                  setActual(mascotas.length);
                }}
                className="h-10 px-3.5 rounded-full border border-dashed border-[#9aa3b5] text-sm font-semibold text-[#1c1c1e] hover:bg-[#f5f6fa] cursor-pointer flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Otra
              </button>
            </div>
            {mascotas[actual] && (
              <TarjetaMascotaNueva
                key={mascotas[actual].clave}
                m={mascotas[actual]}
                razas={razas}
                puedeQuitar={mascotas.length > 1}
                onCambiar={(c) => cambiarMascota(mascotas[actual].clave, c)}
                onFoto={() => setFotoDe({ tipo: 'nueva', clave: mascotas[actual].clave })}
                onQuitar={() => {
                  setMascotas((l) => l.filter((_, k) => k !== actual));
                  setActual((a) => Math.max(0, a - 1));
                }}
              />
            )}

            {(repetidos.porTelefono.length > 0 || repetidos.porNombre.length > 0) && (
              <div className="anim-subir rounded-3xl bg-[#fff4cc] p-4 flex flex-col gap-2">
                <p className="text-[15px] font-bold text-[#1c1c1e] flex items-center gap-2">
                  <span className="material-symbols-outlined">person_search</span>
                  {repetidos.porTelefono.length ? `Ese teléfono ya es de ${repetidos.porTelefono[0].client_name}` : '¿Ya está guardado?'}
                </p>
                <p className="text-[13px] text-[#5c4300]">
                  {repetidos.porTelefono.length ? 'Usa el cliente guardado para no repetirlo.' : 'Si es el mismo, usa el guardado. Si es otro, sigue normal.'}
                </p>
                {[...repetidos.porTelefono, ...repetidos.porNombre].slice(0, 4).map((p) => (
                  <div key={p.pet_id} className="flex items-center gap-2.5">
                    <AvatarMascota nombre={p.pet_name} foto={p.pet_photo_url} color="#ffffff" tam={38} />
                    <span className="flex-1 text-sm font-bold truncate">
                      ¿Es {p.pet_name} de {p.client_name}?
                    </span>
                    <button type="button" className="h-9 px-4 rounded-full bg-[#1c1c1e] text-white text-[13px] font-semibold cursor-pointer hover:bg-black" onClick={() => usarGuardado(p)}>
                      Usar este
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-gray-500">Se guardará como cliente nuevo.</p>
          </div>
        )}

        {cancelaciones && (
          <Aviso tipo="error" icono="event_busy">
            <span className="font-semibold">
              {cancelaciones.mascota}
              {cancelaciones.dueno ? ` (${cancelaciones.dueno})` : ''} ha cancelado {cancelaciones.n === 1 ? '1 baño' : `${cancelaciones.n} baños`}. El último fue el{' '}
              {fechaCorta(cancelaciones.ultimo)}.
            </span>
          </Aviso>
        )}
      </Bloque>

      {/* ---------- Servicio, precio y adicionales ---------- */}
      <Bloque icono="content_cut" titulo="¿Qué se le va a hacer?">
        <Servicios opciones={opcionesServicio} elegidos={servicios} onCambiar={setServicios} />
        <div className="[&_input]:bg-white">
          <label className={etiqueta} htmlFor="cita-precio">
            {cuantas > 1 ? 'Precio base por mascota' : 'Precio base'}
          </label>
          <CampoPrecio id="cita-precio" valor={precio} onCambiar={setPrecio} placeholder="ej: 45.000" />
        </div>
        {(nombres.length ? nombres : ['_']).map((n) => (
          <AdicionalesRapidos
            key={n.toLowerCase()}
            titulo={nombres.length > 1 ? `Adicionales de ${n}` : 'Adicionales'}
            lista={adicionales[n.toLowerCase()] ?? []}
            onCambiar={(l) => setAdicionales((a) => ({ ...a, [n.toLowerCase()]: l }))}
          />
        ))}
      </Bloque>
      </div>

      <div className="flex flex-col gap-4 min-w-0">
      {/* ---------- Día y hora ---------- */}
      <Bloque
        icono="calendar_month"
        titulo="Día y hora"
        detalle={textoFecha(dia)}
        accion={
          <div className="w-40">
            <NeoDatePicker value={dia} onChange={(d) => d && cambiarDia(d)} ariaLabel="Elegir otra fecha" diaBloqueado={motivoCerrado} />
          </div>
        }
      >
        <TiraDias hoy={hoy} elegido={dia} carga={carga} cerrado={motivoCerrado} onElegir={cambiarDia} />
        {motivoCerrado(dia) && <Aviso tipo="error">{motivoCerrado(dia)}. Elige otro día.</Aviso>}
        {dia < hoy && (
          <Aviso tipo="cruce" icono="history">
            Es un día que ya pasó: el baño se guardará como <b>Listo</b>.
          </Aviso>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-gray-500">Atendemos de {HORARIO_TEXTO}</p>
          {nombres.length <= 1 && (
            <ChipDuracion
              minutos={minutosMascotas[0]}
              onCambiar={(m) => {
                setDuracionManual(m);
                setForzar(false);
              }}
            />
          )}
        </div>
        <GrillaHoras
          elegida={hora}
          minutos={tramo}
          ocupados={ocupados}
          desde={esHoy && !verAnteriores ? Math.floor(ahoraRedondo / 60) * 60 : null}
          ahora={esHoy ? ahoraRedondo : null}
          onElegir={elegirHora}
          onVerAnteriores={() => setVerAnteriores(true)}
        />
        <div
          key={problema ?? 'ok'}
          className={`anim-subir rounded-full px-4 py-2.5 flex items-center gap-2 text-[13.5px] font-bold ${problema ? 'bg-[#ffd9e0] text-[#1c1c1e]' : 'bg-[#d9f99d] text-[#1c1c1e]'}`}
        >
          <span className="material-symbols-outlined text-lg">{problema ? 'schedule' : 'check_circle'}</span>
          {problema ?? `${fechaCorta(dia)}, ${textoHora(hora ?? ABRE)}`}
        </div>

        {nombres.length >= 2 && (
          <div className="anim-subir flex flex-col gap-2 mt-2">
            <p className="text-sm font-bold text-[#1c1c1e]">Horario de cada mascota</p>
            <Segmentos
              etiquetaAria="Horario de cada mascota"
              opciones={['Seguidas', 'Juntas', '45 min', '1 hora']}
              elegida={Math.max(0, SEPARACIONES.indexOf(separacion))}
              onCambiar={(i) => {
                setSeparacion(SEPARACIONES[i]);
                setHorasMascota({});
                setForzar(false);
              }}
            />
            <div className="rounded-3xl bg-white px-4 py-1.5">
              {nombres.map((n, i) => (
                <div key={n} className="flex items-center gap-3 py-1.5 border-b last:border-b-0 border-[#f0f2f7]">
                  <span className="flex-1 text-sm font-semibold truncate">{n}</span>
                  <span className="text-xs text-gray-500">dura {textoDuracion(minutosMascotas[i] ?? 60)}</span>
                  <div className="w-36">
                    <NeoSelect
                      value={String(horaDeMascota(i, n))}
                      onChange={(v) => {
                        setHorasMascota((h) => ({ ...h, [n.toLowerCase()]: Number(v) }));
                        setForzar(false);
                      }}
                      options={HORAS_DEL_DIA.map((m) => ({ value: String(m), label: textoHora(m) }))}
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">Toca una hora para cambiarla.</p>
          </div>
        )}
      </Bloque>

      {/* ---------- Observaciones ---------- */}
      <Bloque icono="sticky_note_2" titulo="Observaciones" detalle="Opcional">
        <textarea
          id="cita-notas"
          aria-label="Observaciones"
          rows={2}
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Alergias, comportamiento, cómo la quieren…"
          className={`${campo} bg-white h-auto py-2.5 resize-none`}
        />
      </Bloque>
      </div>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}

      {/* ---------- Total y agendar ---------- */}
      <div className="sticky bottom-0 z-10 -mb-2 rounded-[28px] bg-[#1c1c1e] text-white p-2 pl-5 flex flex-wrap items-center gap-3 shadow-[0_-8px_24px_rgba(28,28,30,0.18)]">
        <div className="flex-1 min-w-[180px]">
          <p className="text-[11px] font-semibold text-white/60 uppercase tracking-wide">Total del baño</p>
          <p className="flex items-baseline gap-2 flex-wrap">
            <span className="font-display font-bold text-2xl" data-total-cita>{formatCOP(total)}</span>
            {(base > 0 || extrasTotal > 0) && (
              <span className="text-xs text-white/60">
                {[cuantas > 1 ? `${cuantas} × ${formatCOP(base)}` : `base ${formatCOP(base)}`, extrasTotal > 0 ? `adicionales ${formatCOP(extrasTotal)}` : '']
                  .filter(Boolean)
                  .join(' + ')}
              </span>
            )}
          </p>
        </div>
        <button type="button" className="h-12 px-5 rounded-full text-sm font-semibold text-white/80 hover:bg-white/10 cursor-pointer" onClick={cerrar}>
          Cerrar
        </button>
        <button
          type="button"
          className="h-12 px-6 min-w-[180px] rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] text-[#1c1c1e] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 active:scale-95 transition-all"
          disabled={guardando}
          onClick={guardar}
        >
          <span className={`material-symbols-outlined text-lg ${guardando ? 'animate-spin' : ''}`}>{guardando ? 'progress_activity' : 'event_available'}</span>
          {guardando ? 'Agendando…' : nombres.length > 1 ? `Agendar ${nombres.length} baños` : 'Agendar baño'}
        </button>
      </div>

      {fotoDe && (
        <ElegirFoto
          nombre={fotoDe.tipo === 'guardada' ? fotoDe.m.pet_name : mascotas.find((m) => m.clave === fotoDe.clave)?.nombre || 'la mascota'}
          fotoActual={fotoDe.tipo === 'guardada' ? fotoDe.m.pet_photo_url : mascotas.find((m) => m.clave === fotoDe.clave)?.foto}
          onCerrar={() => setFotoDe(null)}
          onListo={async (dataUrl) => {
            if (fotoDe.tipo === 'nueva') {
              cambiarMascota(fotoDe.clave, { foto: dataUrl });
              setFotoDe(null);
              return;
            }
            const r = await subirFotoMascotaBanos(fotoDe.m.pet_id, bytesDe(dataUrl));
            if (!r.ok) throw new Error(r.error || 'No se pudo subir la foto.');
            actualizarMascotaGuardada(fotoDe.m.pet_id, { pet_photo_url: r.url ?? dataUrl });
            setFotoDe(null);
          }}
        />
      )}
      {razaPara && (
        <ElegirRaza
          razas={razas}
          onCerrar={() => setRazaPara(null)}
          onListo={async (r) => {
            const p = razaPara;
            setRazaPara(null);
            const res = await ponerRaza(p.pet_id, r);
            if (!res.ok) {
              setError(res.error || 'No se pudo guardar la raza.');
              return;
            }
            actualizarMascotaGuardada(p.pet_id, { pet_breed: r.raza, pet_breed_id: r.razaId, pet_size: r.tamano, pet_coat: r.pelo });
            setDuracionManual(null);
          }}
        />
      )}
    </Ventana>
  );
};

/** Una parte del formulario: tarjeta suave con su icono y título. */
const Bloque: React.FC<{ icono: string; titulo: string; detalle?: React.ReactNode; accion?: React.ReactNode; children: React.ReactNode }> = ({
  icono,
  titulo,
  detalle,
  accion,
  children,
}) => (
  <section className="rounded-[28px] bg-[#f5f6fa] p-4 flex flex-col gap-3 min-w-0">
    <div className="flex items-center gap-2.5">
      <span className="material-symbols-outlined w-9 h-9 shrink-0 rounded-full bg-white text-[#1c1c1e] flex items-center justify-center text-[20px]">{icono}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-[#1c1c1e] leading-tight">{titulo}</p>
        {detalle && <p className="text-xs text-gray-500 truncate">{detalle}</p>}
      </div>
      {accion}
    </div>
    {children}
  </section>
);

/** Adicionales con un toque: se prende la categoría y se escribe el valor. */
const AdicionalesRapidos: React.FC<{ titulo: string; lista: Adicional[]; onCambiar: (l: Adicional[]) => void }> = ({ titulo, lista, onCambiar }) => {
  const [otro, setOtro] = useState<string | null>(null);
  const total = totalAdicionales(lista);
  const tiene = (c: string) => lista.some((x) => x.nombre.trim().toLowerCase() === c.toLowerCase());
  const alternar = (c: string) => onCambiar(tiene(c) ? lista.filter((x) => x.nombre.trim().toLowerCase() !== c.toLowerCase()) : [...lista, { nombre: c, valor: 0 }]);
  const cambiar = (i: number, valor: number) => onCambiar(lista.map((x, k) => (k === i ? { ...x, valor } : x)));
  const ponerOtro = () => {
    const n = (otro ?? '').trim();
    if (n && !tiene(n)) onCambiar([...lista, { nombre: n, valor: 0 }]);
    setOtro(null);
  };
  return (
    <div className="rounded-2xl bg-white p-3 flex flex-col gap-2.5" data-adicionales>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold text-[#1c1c1e]">{titulo}</span>
        {total > 0 && <span className="text-[13px] font-bold font-mono text-[#2f7d7d] anim-pop">+ {formatCOP(total)}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[...CATEGORIAS_ADICIONAL, ...lista.map((x) => x.nombre).filter((n) => n.trim() && !CATEGORIAS_ADICIONAL.some((c) => c.toLowerCase() === n.trim().toLowerCase()))].map((c) => {
          const si = tiene(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={si}
              onClick={() => alternar(c)}
              className={`h-8 px-3 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer transition-all active:scale-95 ${
                si ? 'bg-[#1c1c1e] text-white' : 'bg-[#f5f6fa] text-[#1c1c1e] hover:bg-[#e8e9ef]'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">{si ? 'check' : 'add'}</span>
              {c}
            </button>
          );
        })}
        {otro === null ? (
          <button
            type="button"
            onClick={() => setOtro('')}
            className="h-8 px-3 rounded-full border border-dashed border-[#9aa3b5] text-xs font-semibold text-[#5b6577] hover:bg-[#f5f6fa] cursor-pointer"
          >
            Otro…
          </button>
        ) : (
          <input
            autoFocus
            value={otro}
            onChange={(e) => setOtro(e.target.value)}
            onBlur={ponerOtro}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                ponerOtro();
              }
              if (e.key === 'Escape') {
                e.stopPropagation();
                setOtro(null);
              }
            }}
            placeholder="¿Cuál?"
            aria-label="Otro adicional"
            className="h-8 w-32 px-3 rounded-full bg-white border border-[#1c1c1e] text-xs focus:outline-none"
          />
        )}
      </div>
      {lista.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {lista.map((x, i) => (
            <div key={`${x.nombre}-${i}`} className="anim-subir flex items-center gap-2">
              <span className="flex-1 text-[13px] font-semibold text-[#1c1c1e] truncate">{x.nombre || 'Adicional'}</span>
              <div className="relative w-32">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">$</span>
                <input
                  inputMode="numeric"
                  value={x.valor ? conPuntos(String(x.valor)) : ''}
                  onChange={(e) => cambiar(i, Number(soloDigitos(e.target.value, 8)) || 0)}
                  placeholder="Valor"
                  aria-label={`Valor de ${x.nombre || 'adicional'}`}
                  className="w-full h-9 pl-6 pr-3 rounded-full bg-[#f5f6fa] border-[1.6px] border-transparent focus:border-[#489898] focus:outline-none text-[13px] font-mono"
                />
              </div>
              <button
                type="button"
                title="Quitar"
                onClick={() => onCambiar(lista.filter((_, k) => k !== i))}
                className="w-8 h-8 shrink-0 rounded-full hover:bg-[#f5f6fa] text-gray-400 hover:text-[#d9534f] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/** Tarjeta de una mascota de un cliente nuevo. */
const TarjetaMascotaNueva: React.FC<{
  m: MascotaNueva;
  razas: RazaBanos[];
  puedeQuitar: boolean;
  onCambiar: (c: Partial<MascotaNueva>) => void;
  onFoto: () => void;
  onQuitar: () => void;
}> = ({ m, razas, puedeQuitar, onCambiar, onFoto, onQuitar }) => (
  <div className="anim-subir rounded-3xl bg-white p-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
    <button type="button" onClick={onFoto} title="Ponerle foto" className="row-span-2 self-start relative cursor-pointer levantar rounded-full">
      {m.foto ? (
        <AvatarMascota nombre={m.nombre || '?'} foto={m.foto} tam={76} />
      ) : (
        <span className="w-[76px] h-[76px] rounded-full bg-white border-2 border-dashed border-[#b6bdcc] flex flex-col items-center justify-center text-[#5b6577]">
          <span className="material-symbols-outlined">add_a_photo</span>
          <span className="text-[10px] font-semibold">Foto</span>
        </span>
      )}
      {m.foto && (
        <span className="absolute -right-0.5 -bottom-0.5 w-6 h-6 rounded-full bg-[#1c1c1e] border-2 border-[#f5f6fa] flex items-center justify-center">
          <span className="material-symbols-outlined text-[13px] text-white">photo_camera</span>
        </span>
      )}
    </button>
    <div className="flex items-center gap-2">
      <input value={m.nombre} onChange={(e) => onCambiar({ nombre: e.target.value })} placeholder="Nombre de la mascota" aria-label="Nombre de la mascota" className={`${campo} bg-[#f5f6fa]`} />
      {puedeQuitar && (
        <button type="button" title="Quitar esta mascota" onClick={onQuitar} className="w-10 h-10 shrink-0 rounded-full hover:bg-white text-gray-500 hover:text-[#d9534f] flex items-center justify-center cursor-pointer">
          <span className="material-symbols-outlined">delete</span>
        </button>
      )}
    </div>
    <div className="grid grid-cols-[1fr_120px] gap-2">
      <input
        inputMode="numeric"
        value={m.edad}
        onChange={(e) => onCambiar({ edad: e.target.value.replace(/[^\d.,]/g, '').slice(0, 4) })}
        placeholder={m.unidad === 'años' ? 'Edad en años' : 'Edad en meses'}
        aria-label="Edad"
        className={`${campo} bg-[#f5f6fa]`}
      />
      <Segmentos opciones={['años', 'meses']} elegida={m.unidad === 'años' ? 0 : 1} onCambiar={(i) => onCambiar({ unidad: i === 0 ? 'años' : 'meses' })} etiquetaAria="Edad en" />
    </div>
    <div className="col-span-2">
      <CampoRaza razas={razas} valor={m.raza} onCambiar={(r) => onCambiar({ raza: r })} />
    </div>
    <div className="col-span-2">
      <input value={m.notas} onChange={(e) => onCambiar({ notas: e.target.value })} placeholder="Notas de la mascota (opcional)" aria-label="Notas de la mascota" className={`${campo} bg-[#f5f6fa]`} />
    </div>
  </div>
);

// Para saber si un día ya cargado necesita las citas
export { tramosDe };
