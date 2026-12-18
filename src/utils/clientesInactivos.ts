// Recordatorio de clientes habituales que llevan tiempo sin venir.
// Funciones puras: se prueban sin Telegram ni Electron.
import type { Cita, Cliente, Mascota, Venta } from '../types/index.ts';
import { esc } from './avisosTelegram.ts';

/** Días sin pedir (domicilio, compra o baño) para que llegue el recordatorio. */
export const DIAS_SIN_VENIR = 40;
/** Visitas (días distintos) para contar como cliente habitual. */
export const VISITAS_HABITUAL = 2;
/** Si ya pasó mucho más, se da por perdido: no se avisa (evita una avalancha la primera vez). */
export const DIAS_MAXIMO = 120;
/** Cuántos clientes van en un mismo mensaje (cada uno con su botón). */
export const POR_MENSAJE = 8;

/** Lo mínimo de una cita (de la caja o de Nuno-Baños) para saber si el cliente vino o va a venir. */
export interface CitaParaRecordar extends Pick<Cita, 'cliente_id' | 'mascota_id' | 'fecha' | 'estado'> {
  origen?: 'pos' | 'banos';
  remoto?: { telefono?: string | null };
}

export interface ClienteInactivo {
  id: string;
  nombre: string;
  telefono: string;
  /** Último día que vino (YYYY-MM-DD). */
  ultima: string;
  dias: number;
  visitas: number;
  /** Qué fue lo último: una compra o domicilio, o un baño. */
  ultimoQue: 'compra' | 'domicilio' | 'baño';
}

const diezDigitos = (t?: string | null) => String(t ?? '').replace(/\D/g, '').slice(-10);

/** Fecha YYYY-MM-DD en Colombia. */
export const diaColombia = (iso: string | Date) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10)) -
    Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10))) / 86_400_000);

export interface DatosRecordatorio {
  clientes: Cliente[];
  mascotas: Mascota[];
  ventas: Venta[];
  citas: CitaParaRecordar[];
  /** Hoy en Colombia (YYYY-MM-DD). */
  hoy: string;
  /** clienteId → último día que vino cuando ya se avisó. Si volvió y se volvió a perder, se avisa otra vez. */
  avisados?: Record<string, string>;
  dias?: number;
}

/**
 * Clientes habituales (2 o más visitas) que llevan 40 días o más sin pedir un
 * domicilio, comprar o bañar a su mascota. No incluye a quien tiene una cita
 * por venir, a quien ya se avisó por esta misma ausencia, ni a quien no tiene celular.
 */
export const clientesParaRecordar = (d: DatosRecordatorio): ClienteInactivo[] => {
  const limite = d.dias ?? DIAS_SIN_VENIR;
  const porBanos = new Map<string, string>(); // id de Nuno-Baños → cliente local
  const porTelefono = new Map<string, string>();
  for (const c of d.clientes) {
    if (c.banos_id) porBanos.set(c.banos_id, c.id);
    const t = diezDigitos(c.telefono);
    if (t.length === 10) porTelefono.set(t, c.id);
  }
  const mascotaDe = new Map<string, string>(); // mascota (local o de Nuno-Baños) → cliente local
  for (const m of d.mascotas) {
    mascotaDe.set(m.id, m.cliente_id);
    if (m.banos_id) mascotaDe.set(m.banos_id, m.cliente_id);
  }
  const clienteDeCita = (c: CitaParaRecordar): string | undefined => {
    if (c.origen === 'banos') {
      return porBanos.get(c.cliente_id) ?? mascotaDe.get(c.mascota_id) ?? porTelefono.get(diezDigitos(c.remoto?.telefono));
    }
    return c.cliente_id || mascotaDe.get(c.mascota_id);
  };

  // Días en que vino cada cliente (un día cuenta una vez) y qué fue lo último
  const visitas = new Map<string, Map<string, ClienteInactivo['ultimoQue']>>();
  const anotar = (id: string | undefined, dia: string, que: ClienteInactivo['ultimoQue']) => {
    if (!id || !dia || dia > d.hoy) return;
    const m = visitas.get(id) ?? new Map();
    if (!m.has(dia) || que === 'baño') m.set(dia, que);
    visitas.set(id, m);
  };
  const conCitaPorVenir = new Set<string>();
  for (const v of d.ventas) {
    if (!v.cliente_id || v.estado !== 'completada') continue;
    anotar(v.cliente_id, diaColombia(v.fecha_hora), v.domicilio ? 'domicilio' : 'compra');
  }
  for (const c of d.citas) {
    const id = clienteDeCita(c);
    if (!id) continue;
    if (c.estado === 'completada') anotar(id, c.fecha, 'baño');
    else if ((c.estado === 'programada' || c.estado === 'en_curso') && c.fecha >= d.hoy) conCitaPorVenir.add(id);
  }

  const out: ClienteInactivo[] = [];
  for (const c of d.clientes) {
    if (!c.activo || conCitaPorVenir.has(c.id)) continue;
    const dias = visitas.get(c.id);
    if (!dias || dias.size < VISITAS_HABITUAL) continue;
    const ultima = [...dias.keys()].sort().at(-1)!;
    const sin = diasEntre(ultima, d.hoy);
    if (sin < limite || sin > Math.max(DIAS_MAXIMO, limite)) continue;
    if (d.avisados?.[c.id] === ultima) continue;
    const tel = diezDigitos(c.telefono);
    if (tel.length !== 10) continue;
    out.push({ id: c.id, nombre: c.nombre_completo.trim(), telefono: tel, ultima, dias: sin, visitas: dias.size, ultimoQue: dias.get(ultima)! });
  }
  // Primero los que más vienen
  return out.sort((a, b) => b.visitas - a.visitas || a.dias - b.dias);
};

const primerNombre = (n: string) => n.trim().split(/\s+/)[0] || n;

/** Enlace de WhatsApp con un saludo ya escrito. Se manda a mano: nada sale solo. */
export const enlaceWhatsApp = (telefono: string, nombre: string) =>
  `https://wa.me/57${diezDigitos(telefono)}?text=${encodeURIComponent(
    `¡Hola ${primerNombre(nombre)}! 🐾 Te saludamos de NUNO Pet Shop. Hace rato no sabemos de ti y de tu peludito, ¿necesitas algo? Con gusto te ayudamos.`
  )}`;

const LINEA = '━━━━━━━━━━━━━━━━';
const QUE: Record<ClienteInactivo['ultimoQue'], string> = { compra: '🛍 compra', domicilio: '🛵 domicilio', baño: '🛁 baño' };

const fechaCorta = (dia: string) =>
  new Date(`${dia}T12:00:00-05:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' });

/** Celular para leer: 300 123 4567 */
export const celularLegible = (t: string) => {
  const n = diezDigitos(t);
  return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : t;
};

export interface MensajeRecordatorio {
  texto: string;
  botones: { texto: string; url: string }[];
}

/** Mensajes de Telegram (uno cada 8 clientes) con un botón de WhatsApp por cliente. */
export const mensajesRecordatorio = (lista: ClienteInactivo[]): MensajeRecordatorio[] => {
  const out: MensajeRecordatorio[] = [];
  for (let i = 0; i < lista.length; i += POR_MENSAJE) {
    const grupo = lista.slice(i, i + POR_MENSAJE);
    const uno = lista.length === 1;
    const b: string[] = [];
    b.push(
      `💌 <b>${uno ? 'CLIENTE PARA RECORDAR' : `CLIENTES PARA RECORDAR (${lista.length})`}</b>\n<i>Habituales que llevan ${DIAS_SIN_VENIR} días o más sin pedir domicilio ni baño</i>\n${LINEA}`
    );
    b.push(
      grupo
        .map(
          (c) =>
            `▸ <b>${esc(c.nombre)}</b>\n   📱 ${celularLegible(c.telefono)}\n   ⏳ <b>${c.dias} días</b> sin venir · último ${QUE[c.ultimoQue]} el ${fechaCorta(c.ultima)}\n   ⭐ ${c.visitas} visitas`
        )
        .join('\n\n')
    );
    b.push(`${LINEA}\n👉 <i>Toca su botón para escribirle por WhatsApp.</i>`);
    out.push({
      texto: b.join('\n\n'),
      botones: grupo.map((c) => ({ texto: `💬 WhatsApp a ${primerNombre(c.nombre)}`, url: enlaceWhatsApp(c.telefono, c.nombre) })),
    });
  }
  return out;
};
