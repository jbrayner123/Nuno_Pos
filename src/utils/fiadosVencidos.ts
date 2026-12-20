// Personas que deben un fiado y llevan 15 días o más sin pagarlo.
// Funciones puras: se prueban sin Telegram ni Electron.
import type { Cliente, MovimientoFiado } from '../types/index.ts';
import { esc, plata } from './avisosTelegram.ts';
import { celularLegible, diaColombia } from './clientesInactivos.ts';

/** Días sin pagar para que llegue el aviso. */
export const DIAS_SIN_PAGAR = 15;
/** Si sigue debiendo, se vuelve a avisar cada tantos días. */
export const REPETIR_CADA = 15;
/** Cuántas personas van en un mismo mensaje (cada una con su botón). */
export const POR_MENSAJE = 8;

export interface FiadoVencido {
  id: string;
  nombre: string;
  telefono: string;
  debe: number;
  /** Día (YYYY-MM-DD) del fiado más viejo que todavía no ha pagado. */
  desde: string;
  /** Días desde ese fiado. */
  dias: number;
  /** Último día que abonó algo (si alguna vez abonó). */
  ultimoAbono?: string;
}

const diezDigitos = (t?: string | null) => String(t ?? '').replace(/\D/g, '').slice(-10);

const diasEntre = (desde: string, hasta: string) =>
  Math.round(
    (Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10)) -
      Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10))) /
      86_400_000
  );

export interface DeudaCliente {
  debe: number;
  /** Día del fiado más viejo sin pagar (los abonos pagan primero lo más viejo). */
  desde?: string;
  ultimoAbono?: string;
}

/** Cuánto debe y desde cuándo. Los abonos y devoluciones pagan primero lo más viejo. */
export const deudaDe = (movs: MovimientoFiado[]): DeudaCliente => {
  const orden = [...movs].sort((a, b) => (a.creado_en || '').localeCompare(b.creado_en || ''));
  const cargos: { dia: string; queda: number }[] = [];
  let pagado = 0;
  let ultimoAbono: string | undefined;
  for (const m of orden) {
    if (m.tipo === 'cargo') cargos.push({ dia: diaColombia(m.creado_en), queda: m.monto });
    else {
      pagado += m.monto;
      if (m.tipo === 'abono') ultimoAbono = diaColombia(m.creado_en);
    }
  }
  for (const c of cargos) {
    const usa = Math.min(c.queda, pagado);
    c.queda -= usa;
    pagado -= usa;
  }
  const pendientes = cargos.filter((c) => c.queda > 0);
  const debe = pendientes.reduce((a, c) => a + c.queda, 0);
  return { debe, desde: pendientes[0]?.dia, ultimoAbono };
};

export interface DatosFiadosVencidos {
  clientes: Cliente[];
  movimientos: MovimientoFiado[];
  /** Hoy en Colombia (YYYY-MM-DD). */
  hoy: string;
  /** clienteId → día en que se avisó por última vez. */
  avisados?: Record<string, string>;
  dias?: number;
}

/**
 * Quienes deben y tienen un fiado de 15 días o más sin pagar. Si ya se avisó,
 * se vuelve a avisar 15 días después mientras siga debiendo.
 */
export const fiadosParaAvisar = (d: DatosFiadosVencidos, todos = false): FiadoVencido[] => {
  const limite = d.dias ?? DIAS_SIN_PAGAR;
  const porCliente = new Map<string, MovimientoFiado[]>();
  for (const m of d.movimientos) {
    const l = porCliente.get(m.cliente_id) ?? [];
    l.push(m);
    porCliente.set(m.cliente_id, l);
  }
  const out: FiadoVencido[] = [];
  for (const c of d.clientes) {
    const movs = porCliente.get(c.id);
    if (!movs) continue;
    const deuda = deudaDe(movs);
    if (deuda.debe <= 0 || !deuda.desde) continue;
    const dias = diasEntre(deuda.desde, d.hoy);
    if (dias < limite) continue;
    const avisado = d.avisados?.[c.id];
    if (!todos && avisado && diasEntre(avisado, d.hoy) < REPETIR_CADA) continue;
    out.push({
      id: c.id,
      nombre: c.nombre_completo.trim(),
      telefono: diezDigitos(c.telefono),
      debe: deuda.debe,
      desde: deuda.desde,
      dias,
      ultimoAbono: deuda.ultimoAbono,
    });
  }
  // Primero los que llevan más tiempo
  return out.sort((a, b) => b.dias - a.dias || b.debe - a.debe);
};

const primerNombre = (n: string) => n.trim().split(/\s+/)[0] || n;

/** Enlace de WhatsApp con un recordatorio amable ya escrito. Se manda a mano: nada sale solo. */
export const enlaceCobro = (telefono: string, nombre: string, debe: number) =>
  `https://wa.me/57${diezDigitos(telefono)}?text=${encodeURIComponent(
    `¡Hola ${primerNombre(nombre)}! 🐾 Te saludamos de NUNO Pet Shop. Te recordamos con cariño que tienes un saldo pendiente de ${plata(debe)}. Cuando puedas, nos avisas. ¡Gracias!`
  )}`;

const LINEA = '━━━━━━━━━━━━━━━━';

const fechaCorta = (dia: string) =>
  new Date(`${dia}T12:00:00-05:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' });

export interface MensajeFiados {
  texto: string;
  botones: { texto: string; url: string }[];
}

/** Mensajes de Telegram (uno cada 8 personas) con botón de WhatsApp para quien tiene celular. */
export const mensajesFiados = (lista: FiadoVencido[]): MensajeFiados[] => {
  const out: MensajeFiados[] = [];
  const total = lista.reduce((a, c) => a + c.debe, 0);
  for (let i = 0; i < lista.length; i += POR_MENSAJE) {
    const grupo = lista.slice(i, i + POR_MENSAJE);
    const uno = lista.length === 1;
    const b: string[] = [];
    b.push(
      `💸 <b>${uno ? 'FIADO SIN PAGAR' : `FIADOS SIN PAGAR (${lista.length})`}</b>\n<i>Llevan ${DIAS_SIN_PAGAR} días o más sin pagar · en total ${plata(total)}</i>\n${LINEA}`
    );
    b.push(
      grupo
        .map((c) =>
          [
            `▸ <b>${esc(c.nombre)}</b> · debe <b>${plata(c.debe)}</b>`,
            c.telefono.length === 10 ? `   📱 ${celularLegible(c.telefono)}` : '',
            `   ⏳ <b>${c.dias} días</b> · fiado desde el ${fechaCorta(c.desde)}`,
            `   ${c.ultimoAbono ? `💵 Último abono el ${fechaCorta(c.ultimoAbono)}` : '💵 No ha abonado nada'}`,
          ]
            .filter(Boolean)
            .join('\n')
        )
        .join('\n\n')
    );
    b.push(`${LINEA}\n👉 <i>Toca su botón para escribirle por WhatsApp.</i>`);
    out.push({
      texto: b.join('\n\n'),
      botones: grupo
        .filter((c) => c.telefono.length === 10)
        .map((c) => ({ texto: `💬 WhatsApp a ${primerNombre(c.nombre)}`, url: enlaceCobro(c.telefono, c.nombre, c.debe) })),
    });
  }
  return out;
};
