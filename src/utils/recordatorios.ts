// Entender un recordatorio dicho o escrito en español:
//   "Recuérdame mañana a las 3 llamar a Agroventa"
//   "el viernes a las 10 de la mañana pagar el arriendo"
//   "en media hora sacar la ropa de los baños"
// Devuelve cuándo avisar y qué recordar. Todo en la hora del computador de la tienda.

export interface RecordatorioEntendido {
  cuando: Date;
  que: string;
}

// Quitar tildes sin cambiar el largo del texto (para poder recortar el original)
const SIN_TILDE: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', ñ: 'n', à: 'a', è: 'e', ì: 'i', ò: 'o', ù: 'u' };
const plano = (t: string) => [...t.toLowerCase()].map((c) => SIN_TILDE[c] ?? c).join('');

const NUMEROS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50,
};
const NUM = `(\\d{1,2}|${Object.keys(NUMEROS).join('|')})`;
const num = (t: string) => (/^\d+$/.test(t) ? parseInt(t, 10) : NUMEROS[t] ?? NaN);

const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const HORA_SIN_HORA = 9; // "mañana" sin hora: a las 9 a. m.

export const entenderRecordatorio = (texto: string, ahora: Date = new Date()): RecordatorioEntendido | null => {
  const original = String(texto || '').replace(/\s+/g, ' ').trim();
  if (!original) return null;
  // El texto de trabajo: sin tildes y con los mismos índices que el original
  let t = plano(original);
  const usado: boolean[] = new Array(t.length).fill(false);
  const tomar = (re: RegExp): RegExpExecArray | null => {
    re.lastIndex = 0;
    const m = re.exec(t);
    if (!m) return null;
    for (let i = m.index; i < m.index + m[0].length; i++) usado[i] = true;
    t = t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length);
    return m;
  };

  let dia: Date | null = null;
  let relativoMin: number | null = null;
  let hora: number | null = null;
  let minuto = 0;
  let parte: 'am' | 'pm' | null = null;

  // ---- La hora ----
  // "a las 3 y media de la tarde", "a la 1:30 pm", "10 de la mañana", "3 p. m."
  const reHora = new RegExp(
    `\\b(?:a\\s+las?\\s+|las?\\s+)?${NUM}(?:\\s*(?::|\\.|h)\\s*(\\d{2}))?(?:\\s+y\\s+(media|cuarto|${NUM}))?(?:\\s+menos\\s+cuarto)?` +
      `\\s*(de\\s+la\\s+manana|de\\s+la\\s+tarde|de\\s+la\\s+noche|del\\s+mediodia|a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)?(?=\\s|$|[,.;!?])`,
    'g'
  );
  // Solo cuenta como hora si dice "a las"/"la" antes, o ":" o am/pm/de la tarde después
  {
    reHora.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = reHora.exec(t))) {
      const conA = /^(a\s+las?\s+|las?\s+)/.test(m[0]);
      const conPunto = m[2] !== undefined;
      const conParte = m[5] !== undefined;
      if (!(conA || conPunto || conParte)) continue;
      // "en 2 horas" o "el 24 de diciembre" no son horas
      const despues = t.slice(m.index + m[0].length, m.index + m[0].length + 12);
      if (/^\s*(minutos?|horas?|dias?|de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre))/.test(despues)) continue;
      const h = num(m[1]);
      if (!(h >= 0 && h <= 23)) continue;
      hora = h;
      if (m[2]) minuto = parseInt(m[2], 10);
      if (m[3]) minuto = m[3] === 'media' ? 30 : m[3] === 'cuarto' ? 15 : num(m[3]) || 0;
      if (/menos\s+cuarto/.test(m[0])) {
        hora = (hora + 23) % 24;
        minuto = 45;
      }
      const p = m[5] || '';
      if (/manana|a\.?\s?m/.test(p)) parte = 'am';
      else if (/tarde|noche|p\.?\s?m/.test(p)) parte = 'pm';
      else if (/mediodia/.test(p)) parte = 'pm';
      for (let i = m.index; i < m.index + m[0].length; i++) usado[i] = true;
      t = t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length);
      break;
    }
  }
  if (hora === null) {
    if (tomar(/\b(?:al|a\s+el|a)\s+mediodia\b/g)) {
      hora = 12;
      parte = 'pm';
    } else if (tomar(/\b(?:por\s+la|en\s+la)\s+manana\b/g)) hora = 9;
    else if (tomar(/\b(?:por\s+la|en\s+la|esta)\s+tarde\b/g)) hora = 15;
    else if (tomar(/\b(?:por\s+la|en\s+la|esta)\s+noche\b/g)) hora = 19;
  }

  // ---- El día ----
  const rel = tomar(new RegExp(`\\b(?:dentro\\s+de|en)\\s+(media\\s+hora|un\\s+cuarto\\s+de\\s+hora|${NUM}\\s+(minutos?|min|horas?|dias?))\\b`, 'g'));
  if (rel) {
    if (/^.*media\s+hora/.test(rel[1])) relativoMin = 30;
    else if (/cuarto/.test(rel[1])) relativoMin = 15;
    else {
      const n = num(rel[2]);
      const u = rel[3];
      relativoMin = /^min/.test(u) ? n : /^hora/.test(u) ? n * 60 : n * 24 * 60;
    }
  }
  const hoy0 = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const masDias = (n: number) => new Date(hoy0.getFullYear(), hoy0.getMonth(), hoy0.getDate() + n);
  if (relativoMin === null) {
    if (tomar(/\bpasado\s+manana\b/g)) dia = masDias(2);
    else if (tomar(/\bhoy\b/g)) dia = masDias(0);
    else if (tomar(/\bmanana\b/g)) dia = masDias(1);
    if (!dia) {
      const f = tomar(/\b(?:el\s+)?(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/g);
      if (f) {
        const d = parseInt(f[1], 10);
        const mes = parseInt(f[2], 10) - 1;
        let a = f[3] ? parseInt(f[3], 10) : hoy0.getFullYear();
        if (a < 100) a += 2000;
        dia = new Date(a, mes, d);
        if (!f[3] && dia < hoy0) dia = new Date(a + 1, mes, d);
      }
    }
    if (!dia) {
      const f = tomar(new RegExp(`\\b(?:el\\s+)?(?:(?:${DIAS.join('|')})\\s+)?(\\d{1,2})\\s+de\\s+(${MESES.join('|')})\\b`, 'g'));
      if (f) {
        const d = parseInt(f[1], 10);
        const mes = MESES.indexOf(f[2]);
        dia = new Date(hoy0.getFullYear(), mes, d);
        if (dia < hoy0) dia = new Date(hoy0.getFullYear() + 1, mes, d);
      }
    }
    if (!dia) {
      const f = tomar(new RegExp(`\\b(?:el\\s+|este\\s+|el\\s+proximo\\s+|el\\s+otro\\s+|proximo\\s+)?(${DIAS.join('|')})(?:\\s+que\\s+viene)?\\b`, 'g'));
      if (f) {
        const quiere = DIAS.indexOf(f[1]);
        const faltan = (quiere - hoy0.getDay() + 7) % 7 || 7;
        dia = masDias(faltan);
      }
    }
    if (!dia) {
      const f = tomar(/\b(?:el\s+(?:dia\s+)?)(\d{1,2})\b(?!\s*(?::|minutos?|horas?|dias?))/g);
      if (f) {
        const d = parseInt(f[1], 10);
        if (d >= 1 && d <= 31) {
          dia = new Date(hoy0.getFullYear(), hoy0.getMonth(), d);
          if (dia < hoy0) dia = new Date(hoy0.getFullYear(), hoy0.getMonth() + 1, d);
        }
      }
    }
  }

  // ---- Armar la fecha ----
  let cuando: Date;
  if (relativoMin !== null) {
    cuando = new Date(ahora.getTime() + relativoMin * 60000);
    cuando.setSeconds(0, 0);
  } else {
    if (!dia && hora === null) return null;
    let h = hora ?? HORA_SIN_HORA;
    if (hora !== null) {
      if (parte === 'pm' && h < 12) h += 12;
      else if (parte === 'am' && h === 12) h = 0;
      // Sin decir mañana o tarde: de 1 a 6 es por la tarde (horario de la tienda)
      else if (parte === null && h >= 1 && h <= 6) h += 12;
    }
    const base = dia ?? hoy0;
    cuando = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, minuto);
    // Solo la hora y ya pasó hoy: es mañana
    if (!dia && cuando <= ahora) cuando = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, h, minuto);
  }
  if (cuando <= ahora) return null;

  // ---- Qué recordar: lo que quedó sin usar ----
  let que = [...original].map((c, i) => (usado[i] ? ' ' : c)).join('');
  que = que
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:¡!¿?-]+|[\s,.;:¡!¿?-]+$/g, '')
    .replace(/^(?:(?:oye|nuno|hola|por\s+favor|porfa)[\s,]+)*/i, '')
    // "Recuérdame", y también como lo escribe a veces el audio: "Recuerda mi", "Recuerda me"
    .replace(/^(?:recu[ée]rd[aá]?(?:me|nos|le|\s+me|\s+mi|\s+nos)?|recordar(?:me|nos)?|av[ií]sa(?:me|nos|\s+me|\s+mi)|avisar(?:me|nos)?|no\s+olvidar|no\s+olvides)\b[\s,]*/i, '')
    .replace(/^(?:que\s+(?:tengo\s+que\s+|hay\s+que\s+|debo\s+)?|de\s+|para\s+|a\s+(?=\S))/i, '')
    .replace(/\s+(?:por\s+favor|porfa)$/i, '')
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
    .trim();
  if (!que) return null;
  que = que.charAt(0).toUpperCase() + que.slice(1);
  return { cuando, que };
};

/** "hoy a las 3:00 p. m.", "mañana a las 9:00 a. m.", "viernes 26 de dic. a las 10:00 a. m." */
export const textoCuando = (cuando: Date, ahora: Date = new Date()): string => {
  const horaTxt = cuando.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true });
  const d0 = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  const d1 = new Date(cuando.getFullYear(), cuando.getMonth(), cuando.getDate()).getTime();
  const dias = Math.round((d1 - d0) / 86400000);
  const lasA = cuando.getHours() === 1 || cuando.getHours() === 13 ? 'a la' : 'a las';
  if (dias === 0) return `hoy ${lasA} ${horaTxt}`;
  if (dias === 1) return `mañana ${lasA} ${horaTxt}`;
  const fecha = cuando.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  return `${fecha} ${lasA} ${horaTxt}`;
};

// ---------------- Lo que contesta el bot ----------------

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const AYUDA_BOT =
  '🐾 <b>Recordatorios de NUNO</b>\n\n' +
  'Mándame un <b>audio</b> o escríbeme, por ejemplo:\n' +
  '• <i>Recuérdame mañana a las 3 llamar a Agroventa</i>\n' +
  '• <i>El viernes a las 10 de la mañana pagar el arriendo</i>\n' +
  '• <i>En media hora sacar la ropa de los baños</i>\n\n' +
  'Te aviso aquí y en el computador de la caja.\n' +
  '📋 <b>lista</b>: ver los que faltan\n' +
  '🗑️ <b>borrar 2</b>: quitar el número 2 de la lista';

export type AccionBot =
  | { tipo: 'crear'; texto: string; cuando: Date; respuesta: string }
  | { tipo: 'borrar'; id: string; respuesta: string }
  | { tipo: 'responder'; respuesta: string }
  | { tipo: 'nada' };

interface RecordatorioCorto {
  id: string;
  texto: string;
  cuando: string;
  estado: string;
}

/** Los recordatorios que faltan, en orden, numerados como los ve la persona. */
export const pendientesEnOrden = <T extends RecordatorioCorto>(lista: T[]) =>
  lista.filter((r) => r.estado === 'pendiente').sort((a, b) => a.cuando.localeCompare(b.cuando));

/**
 * Qué hacer con un mensaje que le llegó al bot.
 * `pendientes`: los recordatorios que faltan de esa persona. `escuchado`: si vino por audio.
 */
export const accionDelBot = (mensaje: string, ahora: Date, pendientes: RecordatorioCorto[], escuchado = false): AccionBot => {
  const t = plano(String(mensaje || '').trim()).replace(/[¡!¿?.]+$/g, '').trim();
  if (!t) return { tipo: 'nada' };
  // El código para conectarse o /start no son recordatorios
  if (/^\/?start\b/.test(t) || /^(?:hola\s+)?\d{6}$/.test(t)) return { tipo: 'nada' };
  if (/^\/?(ayuda|help|como\s+funciona|que\s+haces)\b/.test(t) || /^(hola|buenas|buenos\s+dias|buenas\s+tardes)$/.test(t)) return { tipo: 'responder', respuesta: AYUDA_BOT };

  const orden = pendientesEnOrden(pendientes);
  if (/^\/?(lista|recordatorios|pendientes|mis\s+recordatorios|que\s+tengo)\b/.test(t)) {
    if (!orden.length) return { tipo: 'responder', respuesta: '📋 No tienes recordatorios pendientes.' };
    const filas = orden.map((r, i) => `<b>${i + 1}.</b> ${escapar(r.texto)}\n     ⏰ ${textoCuando(new Date(r.cuando), ahora)}`);
    return { tipo: 'responder', respuesta: `📋 <b>Tus recordatorios</b>\n\n${filas.join('\n')}\n\nPara quitar uno escribe <b>borrar</b> y el número.` };
  }
  const borrar = /^\/?(?:borrar|borra|quitar|quita|eliminar|cancelar)\s+(?:el\s+)?(?:numero\s+)?(\d{1,2}|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)$/.exec(t);
  if (borrar) {
    const n = num(borrar[1]);
    const r = orden[n - 1];
    if (!r) return { tipo: 'responder', respuesta: `No encontré el número ${n}. Escribe <b>lista</b> para ver tus recordatorios.` };
    return { tipo: 'borrar', id: r.id, respuesta: `🗑️ Listo, quité: <b>${escapar(r.texto)}</b>` };
  }

  const e = entenderRecordatorio(mensaje, ahora);
  const oido = escuchado ? `🎙️ Escuché: <i>«${escapar(String(mensaje).trim())}»</i>\n\n` : '';
  if (!e) {
    return {
      tipo: 'responder',
      respuesta: `${oido}🤔 No entendí ${escuchado ? 'bien ' : ''}cuándo o qué te recuerdo.\nDime por ejemplo: <i>«Recuérdame mañana a las 3 llamar a Agroventa»</i>.`,
    };
  }
  return {
    tipo: 'crear',
    texto: e.que,
    cuando: e.cuando,
    respuesta: `${oido}✅ <b>Listo</b>, te aviso ${textoCuando(e.cuando, ahora)}:\n📝 <b>${escapar(e.que)}</b>`,
  };
};

/** Mensaje de Telegram cuando suena el recordatorio. */
export const mensajeAlSonar = (texto: string, cuando: Date, ahora: Date) => {
  const tarde = ahora.getTime() - cuando.getTime() > 15 * 60000;
  return `⏰ <b>Recordatorio</b>\n\n${escapar(texto)}${tarde ? `\n\n<i>Era para ${textoCuando(cuando, ahora)} (el computador estaba apagado).</i>` : ''}`;
};
