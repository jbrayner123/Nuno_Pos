/**
 * NUNO Lector — el celular como lector de códigos de la caja.
 *
 * Lee con la cámara y manda cada código a la caja por WebSocket
 * (Wi-Fi local, cable USB o Internet por el relay). La caja contesta
 * con el nombre y el precio del producto, o dice que no existe.
 *
 * Mensajes:
 *   celular → caja: LOGIN {usuario, pin, recordar?} (la app recibe su llave en LOGIN_OK), LLAVE {llave},
 *                   PING, SCAN {code, format, id}, LOOKUP {code, id}, SET_SUFFIX,
 *                   VENTAS {ventas: [{id, code, nombre, cantidad, precio, metodo, ts}]},
 *                   FORM_REQUEST, PRODUCTOS_NUEVOS {productos: [{id, code, nombre, categoria, unidad, costo, precio, unidades, minimo, proveedor, notas, foto?}]}
 *   caja → celular: PONG, SCAN_ACK {code, id, producto?}, LOOKUP_RESULT {code, id, producto?},
 *                   VENTAS_ACK {resultados: [{id, estado: registrada|espera|error, numero?, motivo?}]},
 *                   (ENTRADA {entrada: {id, proveedor, items: [{code, cantidad, costo?}], ts}}: mercancía que llegó)
 *                   FORM_DATA {categorias, unidades, trozos, entradas}, ENTRADA_ACK {resultado: {id, estado, filas}}, PRODUCTOS_ACK {resultados: [{id, estado: creado|existe|espera|error, nombre?, motivo?}]},
 *                   CONFIG_SYNC, PC_STATUS (relay: la caja se conectó o se apagó)
 *   producto: {nombre, precio, stock} | null (no existe) | ausente (la caja no sabe / versión vieja)
 */
'use strict';

// =============================================================
// ICONOS (trazos, como en el resto de la caja)
// =============================================================
const ICONOS = {
  engranaje: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  linterna: '<path d="M8 2h8l-1 6H9z"/><path d="M9 8h6v4l-1.5 2v8h-3v-8L9 12z"/><path d="M12 15v2"/>',
  teclado: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  barras: '<path d="M4 6v12M7 6v12M10.5 6v12M13 6v12M16.5 6v12M20 6v12"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.2" r=".6"/>',
  globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  usb: '<path d="M12 3v14M9 6l3-3 3 3M7 10v3l5 3 5-3v-3"/><circle cx="12" cy="19" r="2"/>',
  atras: '<path d="M15 5l-7 7 7 7"/>',
  qr: '<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><path d="M14.5 14.5h2v2h-2zM18.5 18.5h2v2h-2zM14.5 18.5v2M18.5 14.5h2"/>',
  borrar: '<path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>',
  galeria: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/>',
  flecha: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  menos: '<path d="M5 12h14"/>',
  camara: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  candado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sube: '<path d="M4 17l6-6 4 4 6-7"/><path d="M15 8h5v5"/>',
  ojo: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  nube: '<path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5z"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  carrito: '<path d="M3 4h2.5l2.2 10.5a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.2L21 8H6.2"/><circle cx="10" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  caja: '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  camion: '<path d="M2.5 6.5h11v9h-11zM13.5 9.5h4l3 3v3h-7z"/><circle cx="6.5" cy="17.5" r="1.7"/><circle cx="17" cy="17.5" r="1.7"/>',
};
const TAM_ICONO = { mas: [22, 2.4], menos: [18, 2.4], barras: [40, 2.4], cerrar: [34, 2.4], borrar: [26, 1.8], atras: [20, 2.2], flecha: [20, 2.2] };

function svgIcono(nombre, tam, grosor) {
  const [t, g] = TAM_ICONO[nombre] || [22, 1.8];
  return `<svg width="${tam || t}" height="${tam || t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${grosor || g}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[nombre] || ''}</svg>`;
}
document.querySelectorAll('[data-ico]').forEach((el) => { el.innerHTML = svgIcono(el.dataset.ico); });

// =============================================================
// UTILIDADES
// =============================================================
const $ = (id) => document.getElementById(id);
// En el navegador (iPhone o cualquiera) se entra con usuario y PIN cada vez que se conecta.
// Dentro de la app del celular (APK) no hace falta: esa ya quedó vinculada con el QR.
const ES_WEB = !window.NativeUI;

// Enlace del QR "iPhone" de la caja: https://<página>/#<relay>/phone/<sala>.
// Se guarda como la caja de este celular y se quita de la barra de direcciones.
(function vincularDesdeEnlace() {
  try {
    const m = decodeURIComponent(location.hash || '').match(/^#([a-z0-9.-]+(?::\d+)?)\/phone\/([a-f0-9]{32})$/i);
    if (!m) return;
    localStorage.setItem('lan_scanner_host', `${m[1].toLowerCase()}/phone/${m[2].toLowerCase()}`);
    localStorage.setItem('nuno_lector_vinculado', String(Date.now()));
    history.replaceState(null, '', location.pathname + location.search);
  } catch (e) {}
})();
const escapar = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = (n) => '$' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const diaLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function horaCorta(ts) {
  const d = new Date(ts);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const pm = h >= 12;
  h = h % 12 || 12;
  return { hm: `${h}:${m}`, larga: `${h}:${m} ${pm ? 'p. m.' : 'a. m.'}` };
}

function fechaLarga(d = new Date()) {
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${dias[d.getDay()]} ${d.getDate()} ${meses[d.getMonth()]} ${d.getFullYear()}`;
}

function vibrar(patron) {
  try { if (navigator.vibrate) navigator.vibrate(patron); } catch (e) {}
}

// =============================================================
// LO QUE SE ESCANEÓ (se guarda en el celular)
// estado: enviando | ok | no | espera | consulta (caja apagada, solo preguntó) | vendido
// venta (solo si se vendió con la caja apagada): {cantidad, precio, metodo, ts,
//   estado: pendiente | registrada | error, numero?, motivo?}
// =============================================================
const CLAVE_HISTORIAL = 'nuno_lector_historial';
const historial = {
  items: [],
  cargar() {
    try {
      const datos = JSON.parse(localStorage.getItem(CLAVE_HISTORIAL) || '[]');
      this.items = Array.isArray(datos) ? datos.filter((x) => x && x.code && x.id).slice(0, 300) : [];
      // Lo que quedó "enviando" al cerrar la app ya no tiene respuesta pendiente
      this.items.forEach((x) => { if (x.estado === 'enviando') x.estado = 'ok'; });
    } catch (e) {
      this.items = [];
    }
  },
  guardar() {
    try { localStorage.setItem(CLAVE_HISTORIAL, JSON.stringify(this.items.slice(0, 300))); } catch (e) {}
  },
  agregar(item) {
    this.items.unshift(item);
    if (this.items.length > 300) this.items.length = 300;
    this.guardar();
  },
  buscar(id, code) {
    if (id) {
      const porId = this.items.find((x) => x.id === id);
      if (porId) return porId;
    }
    return this.items.find((x) => x.code === code && (x.estado === 'enviando' || x.estado === 'espera'));
  },
  deHoy() {
    const hoy = diaLocal();
    return this.items.filter((x) => diaLocal(new Date(x.ts)) === hoy);
  },
  borrar(soloHoy) {
    if (soloHoy) {
      const hoy = diaLocal();
      this.items = this.items.filter((x) => diaLocal(new Date(x.ts)) !== hoy || porPasar(x));
    } else {
      this.items = this.items.filter(porPasar);
    }
    this.guardar();
  },
};
historial.cargar();

// Lo que todavía falta mandar a la caja (no se borra con "Borrar esta lista")
function porPasar(x) {
  return x.estado === 'espera' || (x.estado === 'vendido' && x.venta && x.venta.estado === 'pendiente');
}

// =============================================================
// LISTA DE PRECIOS GUARDADA EN EL CELULAR
// La caja la manda cada vez que el celular se conecta (solo si cambió).
// Sirve para ver nombre y precio aunque la caja esté apagada.
// =============================================================
const CLAVE_LISTA = 'nuno_lector_precios';
const listaPrecios = {
  version: '',
  fecha: 0,
  productos: [],
  mapa: new Map(),
  recibiendo: null,
  cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE_LISTA) || 'null');
      if (d && Array.isArray(d.productos)) this.usar(d);
    } catch (e) {}
  },
  usar(d) {
    this.version = String(d.version || '');
    this.fecha = Number(d.fecha) || 0;
    this.productos = d.productos;
    this.mapa = new Map();
    for (const fila of d.productos) {
      if (!Array.isArray(fila)) continue;
      const [codigos, nombre, precio] = fila;
      (Array.isArray(codigos) ? codigos : []).forEach((c) => this.mapa.set(String(c).toLowerCase(), { nombre: String(nombre || ''), precio: Number(precio) || 0 }));
    }
  },
  guardar() {
    try {
      localStorage.setItem(CLAVE_LISTA, JSON.stringify({ version: this.version, fecha: this.fecha, productos: this.productos }));
    } catch (e) {}
  },
  buscar(code) {
    return this.mapa.get(String(code || '').trim().toLowerCase()) || null;
  },
  // Llega por partes (para no mandar mensajes muy grandes por Internet)
  recibirParte(m) {
    const partes = Math.max(1, Math.min(500, Number(m.partes) || 1));
    const parte = Number(m.parte) || 0;
    if (!this.recibiendo || this.recibiendo.version !== m.version || this.recibiendo.partes.length !== partes) {
      this.recibiendo = { version: String(m.version || ''), partes: new Array(partes), llegaron: 0 };
    }
    const r = this.recibiendo;
    if (parte < 0 || parte >= partes || !Array.isArray(m.productos) || r.partes[parte]) return;
    r.partes[parte] = m.productos;
    r.llegaron++;
    if (r.llegaron === partes) {
      this.recibiendo = null;
      this.usar({ version: r.version, fecha: Date.now(), productos: [].concat(...r.partes) });
      this.guardar();
      pintarLista();
    }
  },
  confirmar(m) {
    if (m.version !== this.version) return;
    this.fecha = Date.now();
    this.guardar();
    pintarLista();
  },
};
listaPrecios.cargar();

function cuandoFue(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const hora = horaCorta(ts).larga;
  if (diaLocal(d) === diaLocal()) return `hoy ${hora}`;
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d.getDate()} ${meses[d.getMonth()]}, ${hora}`;
}

// Pide la lista a la caja (si ya está al día, la caja solo lo confirma)
function pedirLista() {
  if (typeof scannerEngine === 'undefined') return;
  scannerEngine.send({ type: 'CATALOG_REQUEST', version: listaPrecios.version });
  // De paso: los tipos de producto de la caja y los productos nuevos que quedaron en espera
  if (typeof cajaRecibeProductos !== 'undefined') cajaRecibeProductos = false; // conexión nueva: hay que volver a preguntar
  if (typeof cajaRecibeEntradas !== 'undefined') cajaRecibeEntradas = false;
  scannerEngine.send({ type: 'FORM_REQUEST' });
}

// =============================================================
// CONEXIÓN CON LA CAJA
// =============================================================
// =============================================================
// MENSAJES GRANDES EN TROZOS
// El relay de Internet bota todo mensaje de más de 8 KB: lo grande va en partes
// {type: 'TROZO', id, i, n, d} y del otro lado se vuelve a juntar.
// =============================================================
function partirEnTrozos(msg) {
  const texto = JSON.stringify(msg);
  if (texto.length <= 7000) return [msg];
  const id = nuevoId();
  const partes = [];
  for (let i = 0; i < texto.length; ) {
    let largo = 6000;
    while (largo > 500 && JSON.stringify(texto.slice(i, i + largo)).length > 7000) largo = Math.floor(largo / 2);
    partes.push(texto.slice(i, i + largo));
    i += largo;
  }
  return partes.map((d, i) => ({ type: 'TROZO', id, i, n: partes.length, d }));
}

const trozosLlegando = new Map();
function juntarTrozo(t) {
  const n = Number(t.n);
  const i = Number(t.i);
  if (typeof t.id !== 'string' || !Number.isInteger(n) || n < 1 || n > 60 || !Number.isInteger(i) || i < 0 || i >= n || typeof t.d !== 'string') return null;
  const ahora = Date.now();
  trozosLlegando.forEach((v, k) => { if (ahora - v.hora > 60000) trozosLlegando.delete(k); });
  let x = trozosLlegando.get(t.id);
  if (!x) {
    x = { n, partes: new Array(n), hora: ahora };
    trozosLlegando.set(t.id, x);
  }
  if (x.n !== n) return null;
  x.partes[i] = t.d;
  x.hora = ahora;
  for (let k = 0; k < n; k++) if (x.partes[k] === undefined) return null;
  trozosLlegando.delete(t.id);
  try {
    const junto = JSON.parse(x.partes.join(''));
    return junto && typeof junto === 'object' && junto.type !== 'TROZO' ? junto : null;
  } catch (e) {
    return null;
  }
}

class ScannerEngine {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.lastCode = null;
    this.lastScanTime = 0;
    this.COOLDOWN_MS = 1500; // el mismo código no se repite antes de 1,5 s
    this.isTriggerActive = false;
    this.triggerAutoCancelTimeout = null;
    this.mode = 'TRIGGER'; // TRIGGER (un toque) | CONTINUOUS (seguido)
    this.audioCtx = null;
    this.soundEnabled = localStorage.getItem('nuno_lector_sonido') !== '0';
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.pendingQueue = [];
    this.latency = 0;
    this.pcOnline = undefined;
    this.isUsbConnection = esHostUsb(getTargetHost());
    this.lookupCallbacks = new Map();

    // Lo que quedó en espera la última vez se vuelve a mandar
    historial.items.filter((x) => x.estado === 'espera').reverse().forEach((x) => {
      this.pendingQueue.push({ type: 'SCAN', code: x.code, format: x.format, id: x.id, timestamp: x.ts });
    });

    this.connectWebSocket();
  }

  // ---------- gatillo ----------
  armTrigger() {
    this.isTriggerActive = true;
    updateTriggerUI();
    vibrar(25);
    clearTimeout(this.triggerAutoCancelTimeout);
    // Si nadie lo usa en 25 s, se apaga solo
    this.triggerAutoCancelTimeout = setTimeout(() => {
      if (this.mode === 'TRIGGER' && this.isTriggerActive) this.disarmTrigger('timeout');
    }, 25000);
  }

  disarmTrigger(reason = 'scan') {
    this.isTriggerActive = false;
    clearTimeout(this.triggerAutoCancelTimeout);
    this.triggerAutoCancelTimeout = null;
    updateTriggerUI();
    if (reason === 'cancel') vibrar([15, 30, 15]);
  }

  toggleTrigger() {
    if (this.isTriggerActive) {
      this.disarmTrigger('cancel');
    } else if (this.mode === 'CONTINUOUS') {
      this.isTriggerActive = true;
      updateTriggerUI();
      vibrar(25);
    } else {
      this.armTrigger();
    }
  }

  // ---------- sonido: pitido de pistola lectora ----------
  playScannerBeep(tipo = 'bien') {
    if (this.soundEnabled) {
      try {
        if (!this.audioCtx) {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) this.audioCtx = new Ctx();
        }
        if (this.audioCtx && this.audioCtx.state === 'suspended') this.audioCtx.resume();
        if (this.audioCtx) {
          const t = this.audioCtx.currentTime;
          const tonos = tipo === 'mal' ? [[520, 0, 0.12], [380, 0.14, 0.16]] : [[2400, 0, 0.08]];
          tonos.forEach(([f, inicio, dur]) => {
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(f, t + inicio);
            gain.gain.setValueAtTime(0.16, t + inicio);
            gain.gain.exponentialRampToValueAtTime(0.001, t + inicio + dur);
            osc.connect(gain);
            gain.connect(this.audioCtx.destination);
            osc.start(t + inicio);
            osc.stop(t + inicio + dur);
          });
        }
      } catch (e) {}
    }
    vibrar(tipo === 'mal' ? [40, 60, 40] : 40);
  }

  // ---------- vinculación (solo desde "Conectar con la caja") ----------
  isPairingCode(text) {
    if (!text) return false;
    const s = String(text).trim().toLowerCase();
    if (/^https?:\/\/[^/]+\/phone\/[a-f0-9]{32}/.test(s)) return true; // relay por Internet
    if (s.includes('pair=nuno') || s.includes('nuno_pos') || s.includes('#nuno')) return true;
    if (s.includes('.trycloudflare.com')) return true; // enlace viejo del .exe
    if (s.includes(':8443') && (s.includes('192.168.') || s.includes('10.') || s.includes('172.') || s.includes('localhost') || s.includes('127.0.0.1'))) return true;
    return false;
  }

  handlePairingQr(qrText) {
    try {
      const noScheme = qrText.trim().replace(/^https?:\/\//i, '').split(/[?#]/)[0];
      const [host, ...pathParts] = noScheme.split('/');
      const ruta = pathParts.join('/');
      if (!host) return false;
      const relayMatch = ruta.match(/^phone\/([a-f0-9]{32})$/i);
      let target = null;
      if (relayMatch) {
        target = `${host}/phone/${relayMatch[1].toLowerCase()}`;
      } else if (host.includes('.trycloudflare.com') || host.includes(':8443') || host === 'localhost' || host === '127.0.0.1') {
        target = host;
      }
      if (!target) return false;
      guardarHost(target);
      return true;
    } catch (e) {
      return false;
    }
  }

  connectionLabel() {
    if (this.isUsbConnection) return 'cable';
    if (this.wsUrl && (this.wsUrl.includes('/phone/') || this.wsUrl.includes('trycloudflare.com'))) return 'Internet';
    return 'Wi-Fi';
  }

  // ---------- un código leído ----------
  onBarcodeDetected(code, format = 'BARCODE') {
    const clean = String(code).trim();
    if (!clean) return;
    if (!this.isTriggerActive) return;
    if (pila.includes('vender-modal')) return; // primero se decide si lo compró
    if (pila.some((id) => id.startsWith('rell-'))) return; // primero se dice cuántas llegaron

    const now = performance.now();
    if (clean === this.lastCode && now - this.lastScanTime < this.COOLDOWN_MS) return;
    this.lastCode = clean;
    this.lastScanTime = now;

    enviarCodigo(clean, format);
    if (this.mode === 'TRIGGER') this.disarmTrigger('scan');
  }

  send(payload) {
    // Solo se habla con la caja después de identificarse (la app con su llave, la página web con PIN)
    if (!this.autorizado && !['LOGIN', 'LLAVE', 'PING'].includes(payload.type)) return false;
    if (ES_WEB) payload = { ...payload, web: true };
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.pcOnline !== false) {
      try {
        // Lo grande (p. ej. un producto con foto) va en partes: el relay de Internet bota lo de más de 8 KB
        for (const parte of partirEnTrozos(payload)) this.ws.send(JSON.stringify(parte));
        return true;
      } catch (e) {}
    }
    return false;
  }

  lookup(code) {
    const id = nuevoId();
    if (!this.send({ type: 'LOOKUP', code, id })) return Promise.resolve(undefined);
    return new Promise((ok) => {
      const reloj = setTimeout(() => {
        this.lookupCallbacks.delete(id);
        ok(undefined);
      }, 1500);
      this.lookupCallbacks.set(id, (r) => {
        clearTimeout(reloj);
        ok(r);
      });
    });
  }

  connectWebSocket(force = false) {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;

    if (!this.wsUrl) {
      updateStatusBadge('disconnected', 'Sin vincular');
      return;
    }
    if (!force && this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;

    if (this.ws) {
      this.ws.onopen = this.ws.onmessage = this.ws.onerror = this.ws.onclose = null;
      try { this.ws.close(); } catch (e) {}
      this.ws = null;
    }

    try {
      updateStatusBadge('connecting', 'Conectando…');
      const socket = new WebSocket(this.wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.failCount = 0;
        this.pcOnline = true; // con relay, PC_STATUS lo corrige si la caja está apagada
        updateStatusBadge('connected', `Conectado por ${this.connectionLabel()}`);
        this.vistoConectado = Date.now();
        this.startPing();
        this.autorizado = false;
        this.identificarse();
      };

      socket.onmessage = (event) => {
        if (event.data === 'pong') {
          this.lastPongAt = performance.now();
          if (this.pcOnline !== false) this.vistoConectado = Date.now();
          return;
        }
        let data;
        try { data = JSON.parse(event.data); } catch (e) { return; }
        if (!data || typeof data !== 'object') return;
        if (data.type === 'TROZO') {
          data = juntarTrozo(data);
          if (!data) return;
        }
        if (data.type === 'PONG') {
          this.latency = Math.round(performance.now() - data.client_time);
          this.vistoConectado = Date.now();
          if (this.pcOnline === false) {
            this.pcOnline = true;
            if (this.autorizado) this.sincronizar();
            else this.identificarse();
          }
          updateStatusBadge('connected', `Conectado por ${this.connectionLabel()}`);
        } else if (data.type === 'PC_STATUS') {
          this.pcOnline = !!data.online;
          if (this.pcOnline) {
            this.vistoConectado = Date.now();
            updateStatusBadge('connected', `Conectado por ${this.connectionLabel()}`);
            if (this.autorizado) this.sincronizar();
            else this.identificarse();
          } else {
            this.vistoConectado = 0;
            this.autorizado = false;
            soltarEntrada();
            sinCaja('apagada');
          }
        } else if (data.type === 'CATALOG') {
          listaPrecios.recibirParte(data);
        } else if (data.type === 'CATALOG_OK') {
          listaPrecios.confirmar(data);
        } else if (data.type === 'VENTAS_ACK') {
          recibirVentasAck(data);
        } else if (data.type === 'FORM_DATA') {
          recibirFormulario(data);
        } else if (data.type === 'ENTRADA_ACK') {
          recibirEntradaAck(data);
        } else if (data.type === 'PRODUCTOS_ACK') {
          recibirProductosAck(data);
        } else if (data.type === 'LOGIN_OK') {
          this.autorizado = true;
          if (data.llave && !ES_WEB) guardarLlave(data.llave);
          entradaLista(data.nombre, data.conLlave);
          this.sincronizar();
        } else if (data.type === 'LOGIN_FAIL') {
          entradaFallo(data.motivo);
        } else if (data.type === 'AUTH_REQUIRED') {
          this.autorizado = false;
          if (data.llaveQuitada) borrarLlave();
          this.identificarse();
        } else if (data.type === 'SCAN_ACK') {
          recibirConfirmacion(data);
        } else if (data.type === 'LOOKUP_RESULT') {
          const cb = this.lookupCallbacks.get(data.id);
          if (cb) {
            this.lookupCallbacks.delete(data.id);
            cb(data);
          }
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.autorizado = false;
        soltarEntrada();
        this.stopPing();
        this.failCount = (this.failCount || 0) + 1;
        const enlaceViejo = this.wsUrl && this.wsUrl.includes('trycloudflare.com');
        if (enlaceViejo && this.failCount >= 4) {
          updateStatusBadge('disconnected', 'Enlace vencido: vincula otra vez');
          this.scheduleReconnect(4000);
        } else {
          // Sigue intentando en silencio; mientras tanto se trabaja con lo guardado
          if (this.failCount > 2) sinCaja(this.isRelayConnection() ? 'internet' : 'apagada');
          else updateStatusBadge('connecting', 'Conectando…');
          this.scheduleReconnect(Math.min(1000 * this.failCount, 5000));
        }
      };

      socket.onerror = () => {
        try { socket.close(); } catch (e) {}
      };
    } catch (e) {
      this.scheduleReconnect(1500);
    }
  }

  // La app muestra su llave; si no tiene (o es la página web) pide usuario y PIN
  identificarse() {
    const llave = ES_WEB ? '' : leerLlave();
    if (llave) this.send({ type: 'LLAVE', llave });
    else pedirEntrada();
  }

  // Pone al día con la caja: lo que estaba en espera, la lista de precios y las ventas sin luz
  sincronizar() {
    if (!this.autorizado) return;
    this.flushPendingQueue();
    pedirLista();
    pasarVentas();
  }

  // Manda lo que estaba en espera (micro-cortes o caja apagada)
  flushPendingQueue() {
    if (!this.pendingQueue.length || !this.ws || this.ws.readyState !== WebSocket.OPEN || this.pcOnline === false) return;
    const cola = this.pendingQueue.splice(0);
    let enviados = 0;
    cola.forEach((item) => {
      if (this.send(item)) {
        enviados++;
        const h = historial.buscar(item.id, item.code);
        if (h && h.estado === 'espera') {
          h.estado = 'enviando';
          esperarConfirmacion(h);
        }
      } else {
        this.pendingQueue.push(item);
      }
    });
    if (enviados) {
      historial.guardar();
      pintarTodo();
      mostrarToast(enviados === 1 ? 'Se pasó a la caja 1 código anotado' : `Se pasaron a la caja ${enviados} códigos anotados`);
    }
  }

  scheduleReconnect(delayMs = 1200) {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connectWebSocket(), delayMs);
  }

  isRelayConnection() {
    return !!this.wsUrl && this.wsUrl.includes('/phone/');
  }

  startPing() {
    this.stopPing();
    if (this.isRelayConnection()) {
      // Relay: "ping" de texto cada 20 s (lo contesta Cloudflare sin gastar la cuota)
      this.lastPongAt = performance.now();
      const ping = () => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        if (performance.now() - this.lastPongAt > 45000) {
          try { this.ws.close(); } catch (e) {}
          return;
        }
        try { this.ws.send('ping'); } catch (e) {}
      };
      ping();
      this.pingTimer = setInterval(ping, 20000);
      return;
    }
    // Wi-Fi / cable: PING a la caja cada 2 s
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try { this.ws.send(JSON.stringify({ type: 'PING', client_time: performance.now() })); } catch (e) {}
      }
    }, 2000);
  }

  stopPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = null;
  }
}

// =============================================================
// DIRECCIÓN DE LA CAJA
// =============================================================
function getTargetHost() {
  const saved = localStorage.getItem('lan_scanner_host');
  if (saved) return saved;
  // Servida por la caja (IP:8443 o localhost) la caja es la misma página; publicada en Internet, no
  const h = window.location.host;
  if (h && window.location.protocol !== 'file:' && (/:\d+$/.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith('localhost'))) return h;
  return '';
}

function resolveWsUrl() {
  const host = getTargetHost();
  if (!host) return null;
  if (host.includes('/phone/')) return `wss://${host}`; // relay: siempre TLS
  const protocol = window.location.protocol === 'http:' ? 'ws:' : 'wss:';
  return `${protocol}//${host}/ws`;
}

const isRelayHost = (host) => !!host && host.includes('/phone/');
const esHostUsb = (host) => !!host && !isRelayHost(host) && (host.includes('localhost') || host.includes('127.0.0.1'));

function guardarHost(host) {
  localStorage.setItem('lan_scanner_host', host);
  scannerEngine.wsUrl = resolveWsUrl();
  scannerEngine.isUsbConnection = esHostUsb(host);
  scannerEngine.pcOnline = undefined;
  scannerEngine.failCount = 0;
  scannerEngine.connectWebSocket(true);
  actualizarVinculo();
}

// =============================================================
// ENVIAR UN CÓDIGO Y RECIBIR LA RESPUESTA DE LA CAJA
// =============================================================
const relojesConfirmacion = new Map();

function enviarCodigo(code, format) {
  if (apartado === 'rellenar') {
    leerParaRellenar(code);
    return null;
  }
  const item = { id: nuevoId(), code, format: String(format || 'CODE'), ts: Date.now(), estado: 'enviando' };
  const payload = { type: 'SCAN', code, format: item.format, id: item.id, timestamp: item.ts };
  const guardado = listaPrecios.buscar(code);
  if (guardado) item.producto = { nombre: guardado.nombre, precio: guardado.precio, deLaLista: true };
  const nombrePrecio = guardado ? `${escapar(guardado.nombre)} · <span class="precio">${pesos(guardado.precio)}</span>` : '';
  flashLaserSuccess();

  if (scannerEngine.send(payload)) {
    scannerEngine.playScannerBeep();
    historial.agregar(item);
    esperarConfirmacion(item);
    aviso(`${svgIcono('check', 16, 2.4)} ${nombrePrecio || 'Leído · va para la caja'}`, 'ok', 2600, true);
  } else if (!microCorte()) {
    // Caja apagada (p. ej. se fue la luz): el precio sale de la lista guardada y
    // se decide si lo compró o solo preguntó. No se manda nada a la caja como código.
    item.estado = 'consulta';
    scannerEngine.playScannerBeep(guardado ? 'bien' : 'mal');
    historial.agregar(item);
    if (guardado) {
      aviso(`${svgIcono('check', 16, 2.4)} ${nombrePrecio}`, 'ok', 3000, true);
      abrirVender(item);
    } else if (listaPrecios.mapa.size) {
      aviso('No está en la lista guardada', 'no', 3200);
      ofrecerNuevo(code);
    } else {
      aviso('Sin lista de precios: conecta una vez con la caja', 'espera', 3600);
    }
    scannerEngine.connectWebSocket();
  } else {
    // Se cortó hace un momento (la caja sigue prendida): queda en espera y se manda solo al volver.
    item.estado = 'espera';
    scannerEngine.pendingQueue.push(payload);
    scannerEngine.playScannerBeep();
    historial.agregar(item);
    if (nombrePrecio) aviso(`${svgIcono('check', 16, 2.4)} ${nombrePrecio}`, 'ok', 3000, true);
    else if (listaPrecios.mapa.size) aviso('No está en la lista guardada · quedó anotado', 'espera', 3000);
    else aviso(`${svgIcono('check', 16, 2.4)} Leído · quedó anotado`, 'ok', 2600, true);
    scannerEngine.connectWebSocket();
  }
  pintarTodo(item.id);
  return item;
}

// ¿Se cortó la conexión hace un momento con la caja prendida? (no es "caja apagada")
function microCorte() {
  return statusBadge.dataset.estado !== 'sin-caja' && Date.now() - (scannerEngine.vistoConectado || 0) < 15000;
}

// =============================================================
// VENTAS CON LA CAJA APAGADA
// Se guardan en el celular y pasan solas a la caja cuando se conecta.
// =============================================================
let ventasEnCamino = null;
function ventasPorPasar() {
  return historial.items.filter((x) => x.estado === 'vendido' && x.venta && x.venta.estado === 'pendiente');
}

function pasarVentas() {
  if (ventasEnCamino) return;
  const lista = ventasPorPasar().slice(0, 50).reverse();
  if (!lista.length) return;
  const ok = scannerEngine.send({
    type: 'VENTAS',
    ventas: lista.map((x) => ({
      id: x.id, code: x.code, nombre: x.producto ? x.producto.nombre : '',
      cantidad: x.venta.cantidad, precio: x.venta.precio, metodo: x.venta.metodo, ts: x.venta.ts,
    })),
  });
  if (!ok) return;
  ventasEnCamino = setTimeout(() => { ventasEnCamino = null; }, 12000);
}

function recibirVentasAck(data) {
  clearTimeout(ventasEnCamino);
  ventasEnCamino = null;
  const resultados = Array.isArray(data.resultados) ? data.resultados : [];
  let pasaron = 0;
  let motivoEspera = '';
  resultados.forEach((r) => {
    const x = historial.items.find((i) => i.id === r.id);
    if (!x || !x.venta || x.venta.estado !== 'pendiente') return;
    if (r.estado === 'registrada') {
      x.venta.estado = 'registrada';
      x.venta.numero = r.numero || '';
      delete x.venta.motivo;
      pasaron++;
    } else if (r.estado === 'error') {
      x.venta.estado = 'error';
      x.venta.motivo = r.motivo || 'La caja no la aceptó';
    } else {
      x.venta.motivo = r.motivo || '';
      motivoEspera = motivoEspera || x.venta.motivo;
    }
  });
  historial.guardar();
  pintarTodo();
  if (pasaron) mostrarToast(pasaron === 1 ? 'Se pasó 1 venta a la caja' : `Se pasaron ${pasaron} ventas a la caja`, 3000);
  else if (motivoEspera) mostrarToast(`Ventas esperando: ${motivoEspera}`, 3200);
  // Si quedaron más de 50, sigue con las otras
  if (pasaron && ventasPorPasar().length) setTimeout(pasarVentas, 300);
}

// ---------- hoja "¿lo compró?" ----------
let vendiendo = null;
let vCantidad = 1;
let vMetodo = 'efectivo';

function pintarVender() {
  if (!vendiendo) return;
  const precio = vendiendo.producto.precio;
  $('vender-cant').textContent = vCantidad;
  $('vender-menos').disabled = vCantidad <= 1;
  $('vender-total').textContent = vCantidad > 1 ? `${vCantidad} × ${pesos(precio)} = ${pesos(precio * vCantidad)}` : '';
  $('vender-si-txt').textContent = `Lo compró · ${pesos(precio * vCantidad)}`;
  document.querySelectorAll('#vender-pagos button').forEach((b) => {
    const si = b.dataset.metodo === vMetodo;
    b.classList.toggle('si', si);
    b.setAttribute('aria-checked', String(si));
  });
}

function abrirVender(item) {
  if (!item || !item.producto) return;
  vendiendo = item;
  vCantidad = 1;
  vMetodo = 'efectivo';
  $('vender-nombre').textContent = item.producto.nombre;
  $('vender-codigo').textContent = item.code;
  $('vender-precio').textContent = pesos(item.producto.precio);
  $('vender-cuando').textContent = Date.now() - item.ts < 60000 ? 'Precio guardado · caja apagada' : `Preguntó ${cuandoFue(item.ts)}`;
  pintarVender();
  abrir('vender-modal');
}

function cerrarVender(vendio) {
  const item = vendiendo;
  vendiendo = null;
  if (item && vendio) {
    item.estado = 'vendido';
    item.venta = { cantidad: vCantidad, precio: item.producto.precio, metodo: vMetodo, ts: Date.now(), estado: 'pendiente' };
    historial.guardar();
    vibrar(40);
    mostrarToast('Venta guardada · pasa sola a la caja', 2600);
  }
  if (pila.includes('vender-modal')) cerrar('vender-modal');
  pintarTodo();
  if (item && vendio) pasarVentas();
}

$('vender-menos').addEventListener('click', () => { if (vCantidad > 1) { vCantidad--; pintarVender(); } });
$('vender-mas').addEventListener('click', () => { if (vCantidad < 999) { vCantidad++; pintarVender(); } });
document.querySelectorAll('#vender-pagos button').forEach((b) => b.addEventListener('click', () => { vMetodo = b.dataset.metodo; pintarVender(); }));
$('vender-si').addEventListener('click', () => cerrarVender(true));
$('vender-no').addEventListener('click', () => cerrarVender(false));
$('vender-fondo').addEventListener('click', () => cerrarVender(false));

const NOMBRE_METODO = { efectivo: 'Efectivo', transferencia: 'Transferencia', datafono: 'Datáfono' };

// Si la caja no contesta en 6 s (versión vieja), se da por recibido
function esperarConfirmacion(item) {
  clearTimeout(relojesConfirmacion.get(item.id));
  relojesConfirmacion.set(item.id, setTimeout(() => {
    relojesConfirmacion.delete(item.id);
    if (item.estado === 'enviando') {
      item.estado = 'ok';
      historial.guardar();
      pintarTodo();
    }
  }, 6000));
}

function recibirConfirmacion(data) {
  const item = historial.buscar(data.id, data.code);
  if (!item) return;
  clearTimeout(relojesConfirmacion.get(item.id));
  relojesConfirmacion.delete(item.id);
  const esUltimo = historial.items[0] === item;

  if ('producto' in data && data.producto === null) {
    item.estado = 'no';
    delete item.producto;
    if (esUltimo) {
      aviso('Ese código no está en la caja', 'no', 3200);
      scannerEngine.playScannerBeep('mal');
      ofrecerNuevo(item.code);
    }
  } else {
    item.estado = 'ok';
    if (data.producto && typeof data.producto === 'object') {
      const antes = item.producto;
      item.producto = { nombre: String(data.producto.nombre || ''), precio: Number(data.producto.precio) || 0 };
      const igual = antes && antes.nombre === item.producto.nombre && antes.precio === item.producto.precio;
      if (esUltimo && !igual) aviso(`${svgIcono('check', 16, 2.4)} ${escapar(item.producto.nombre)} · <span class="precio">${pesos(item.producto.precio)}</span>`, 'ok', 2800, true);
    }
  }
  historial.guardar();
  pintarTodo();
}

// =============================================================
// CÁMARA Y DETECCIÓN
// =============================================================
let cameraStream = null;
let videoTrack = null;
let barcodeDetector = null;
let isDetecting = false;
let html5QrScanner = null;
let wakeLock = null;
let isCameraStarting = false;
let cameraRestartTimeout = null;
let animFrameId = null;
let isTorchOn = false;
let pairingMode = false;

const videoElem = $('camera-video');
const laserBeam = $('laser-beam');
const statusBadge = $('connection-status');
const statusText = $('status-text');
const btnTorch = $('btn-torch');
const btnTrigger = $('btn-trigger');
const triggerHint = $('trigger-hint');
const viewfinderIndicator = $('viewfinder-indicator');
const permissionNotice = $('permission-notice');
const focusRing = $('focus-ring');
const btnZoom = $('btn-zoom');
const zoomLabel = $('zoom-label');
const viewfinderElem = $('viewfinder');
const viewScanner = $('view-scanner');

const scannerEngine = new ScannerEngine(resolveWsUrl());

async function requestScreenWakeLock() {
  if (!('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch (e) {}
}

function stopCamera() {
  isDetecting = false;
  if (animFrameId) cancelAnimationFrame(animFrameId);
  animFrameId = null;
  if (html5QrScanner) {
    try { html5QrScanner.stop().catch(() => {}); } catch (e) {}
    html5QrScanner = null;
  }
  if (cameraStream) {
    try { cameraStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); } catch (e) {}
    cameraStream = null;
  }
  videoTrack = null;
  isTorchOn = false;
  btnTorch.classList.remove('si');
  try {
    videoElem.pause();
    videoElem.srcObject = null;
    videoElem.style.transform = '';
  } catch (e) {}
}

async function startCamera() {
  if (isCameraStarting) return;
  isCameraStarting = true;
  try {
    stopCamera();
    permissionNotice.classList.remove('visible');
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, advanced: [{ focusMode: 'continuous' }] },
      audio: false,
    });
    videoElem.srcObject = cameraStream;
    videoTrack = cameraStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        if (document.visibilityState === 'visible') scheduleCameraRestart(250);
      };
    }
    try { await videoElem.play(); } catch (e) {}
    checkTorchSupport();
    if (currentZoomIndex) applyZoom(zoomLevels[currentZoomIndex], true);
    initBarcodeEngine();
    requestScreenWakeLock();
  } catch (err) {
    console.error('Error con la cámara:', err);
    permissionNotice.classList.add('visible');
  } finally {
    isCameraStarting = false;
  }
}

function scheduleCameraRestart(delayMs = 200) {
  clearTimeout(cameraRestartTimeout);
  cameraRestartTimeout = setTimeout(() => {
    if (document.visibilityState !== 'hidden') startCamera();
  }, delayMs);
}

function alVolver() {
  requestScreenWakeLock();
  scheduleCameraRestart(200);
  if (!scannerEngine.ws || scannerEngine.ws.readyState !== WebSocket.OPEN) scannerEngine.connectWebSocket();
  pintarTodo(); // por si cambió el día
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') stopCamera();
  else alVolver();
});
// Avisos de la app de Android
window.onAppBackground = () => stopCamera();
window.onAppForeground = () => alVolver();
window.addEventListener('pagehide', () => stopCamera());
window.addEventListener('pageshow', () => scheduleCameraRestart(200));

function checkTorchSupport() {
  const caps = videoTrack && videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
  btnTorch.disabled = !caps.torch;
  btnTorch.title = caps.torch ? '' : 'Este celular no deja usar la linterna aquí';
}

async function toggleTorch() {
  if (!videoTrack) return;
  try {
    isTorchOn = !isTorchOn;
    await videoTrack.applyConstraints({ advanced: [{ torch: isTorchOn }] });
    btnTorch.classList.toggle('si', isTorchOn);
  } catch (e) {
    isTorchOn = false;
    btnTorch.classList.remove('si');
  }
}

async function initBarcodeEngine() {
  if ('BarcodeDetector' in window) {
    try {
      const soportados = await window.BarcodeDetector.getSupportedFormats();
      const quiero = ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'itf', 'qr_code', 'data_matrix'].filter((f) => soportados.includes(f));
      barcodeDetector = new window.BarcodeDetector({ formats: quiero.length ? quiero : soportados });
      startNativeDetectionLoop();
      return;
    } catch (e) {}
  }
  startHtml5QrCodeFallback();
}

function startNativeDetectionLoop() {
  isDetecting = true;
  if (animFrameId) cancelAnimationFrame(animFrameId);
  const detectFrame = async () => {
    if (!isDetecting) return;
    // Sin gatillo armado no se gasta batería buscando
    if (videoElem.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && (pairingMode || scannerEngine.isTriggerActive)) {
      try {
        const encontrados = barcodeDetector ? await barcodeDetector.detect(videoElem) : [];
        if (encontrados && encontrados.length) routeDetections(encontrados);
      } catch (e) {}
    }
    if (isDetecting) animFrameId = requestAnimationFrame(detectFrame);
  };
  animFrameId = requestAnimationFrame(detectFrame);
}

function startHtml5QrCodeFallback() {
  if (typeof Html5Qrcode === 'undefined') return;
  const cont = $('html5-fallback-scanner');
  cont.style.display = 'block';
  videoElem.style.display = 'none';
  // La cámara la abre la librería: se suelta la nuestra
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
    cameraStream = null;
  }
  html5QrScanner = new Html5Qrcode('html5-fallback-scanner');
  html5QrScanner.start(
    { facingMode: 'environment' },
    { fps: 25, qrbox: { width: 300, height: 140 }, aspectRatio: 1.777778 },
    (texto, resultado) => {
      const format = (resultado && resultado.result && resultado.result.format && resultado.result.format.formatName) || 'CODE';
      routeDetections([{ rawValue: texto, format }]);
    },
    () => {},
  ).then(() => {
    // Para la linterna y el zoom se usa la pista de video de la librería
    const v = cont.querySelector('video');
    const s = v && v.srcObject;
    videoTrack = s && s.getVideoTracks ? s.getVideoTracks()[0] : null;
    checkTorchSupport();
  }).catch(() => permissionNotice.classList.add('visible'));
}

const is2DFormat = (format) => /qr|data_?matrix|aztec|maxicode/i.test(String(format || ''));

// Todo lo que ve la cámara pasa por aquí
function routeDetections(lista) {
  if (!lista || !lista.length) return;
  // Mientras se agrega un producto la cámara solo sirve para la foto
  if (pila.some((id) => id.startsWith('nuevo-') || id.startsWith('rell-'))) return;
  if (pairingMode) {
    const qr = lista.find((b) => is2DFormat(b.format));
    if (qr) handlePairingScan(qr.rawValue);
    return;
  }
  // Los QR se ignoran al vender: así nadie cambia la conexión por accidente
  const barras = lista.find((b) => !is2DFormat(b.format));
  if (barras) scannerEngine.onBarcodeDetected(barras.rawValue, barras.format);
}

// =============================================================
// PANTALLA DE ESCANEAR
// =============================================================
let avisoReloj = null;

function textoAvisoBase() {
  if (pairingMode) return 'Apunta al QR que sale en el computador';
  if (scannerEngine.isTriggerActive) return scannerEngine.mode === 'CONTINUOUS' ? 'Leyendo seguido…' : 'Buscando código…';
  return '';
}

// Mensaje sobre la cámara. html=true solo con texto ya escapado.
let avisoHasta = 0;
function aviso(contenido, tipo = '', ms = 0, html = false) {
  clearTimeout(avisoReloj);
  avisoHasta = ms ? Date.now() + ms : 0;
  viewfinderIndicator.className = 'aviso-leido' + (tipo ? ` ${tipo}` : '');
  if (html) viewfinderIndicator.innerHTML = contenido;
  else viewfinderIndicator.textContent = contenido;
  if (ms) avisoReloj = setTimeout(() => aviso(textoAvisoBase()), ms);
}

function flashLaserSuccess() {
  viewfinderElem.classList.remove('exito');
  void viewfinderElem.offsetWidth;
  viewfinderElem.classList.add('exito');
  setTimeout(() => viewfinderElem.classList.remove('exito'), 440);
}

// Sin caja la app sigue trabajando: no "espera", usa la lista de precios guardada
function sinCaja(motivo) {
  const conLista = listaPrecios.mapa.size > 0;
  const base = motivo === 'internet' ? 'Sin Internet' : 'Caja apagada';
  updateStatusBadge('sin-caja', conLista ? `${base} · con precios guardados` : base);
}

function updateStatusBadge(state, text) {
  statusBadge.dataset.estado = state;
  statusText.textContent = text;
}

function updateTriggerUI() {
  const activo = scannerEngine.isTriggerActive;
  const seguido = scannerEngine.mode === 'CONTINUOUS';
  btnTrigger.classList.toggle('armado', activo && !seguido && !pairingMode);
  btnTrigger.classList.toggle('seguido', seguido && activo && !pairingMode);
  btnTrigger.classList.toggle('vinculando', pairingMode);
  laserBeam.classList.toggle('buscando', activo || pairingMode);
  laserBeam.classList.toggle('dormida', !activo && !pairingMode);
  if (pairingMode) {
    btnTrigger.setAttribute('aria-label', 'Cancelar la vinculación');
    triggerHint.textContent = 'Toca × para cancelar';
  } else if (seguido) {
    btnTrigger.setAttribute('aria-label', activo ? 'Pausar' : 'Seguir leyendo');
    triggerHint.textContent = activo ? 'Leyendo seguido · toca para pausar' : 'En pausa · toca para seguir leyendo';
  } else {
    btnTrigger.setAttribute('aria-label', activo ? 'Cancelar' : 'Escanear');
    triggerHint.textContent = activo ? 'Apunta al código · toca para cancelar' : 'Toca el botón y apunta al código';
  }
  // No borra un mensaje que se está mostrando (p. ej. el nombre y precio recién leído)
  if (pairingMode || Date.now() >= avisoHasta) aviso(textoAvisoBase());
}

function setMode(nuevo) {
  scannerEngine.mode = nuevo;
  scannerEngine.isTriggerActive = nuevo === 'CONTINUOUS';
  clearTimeout(scannerEngine.triggerAutoCancelTimeout);
  document.querySelectorAll('#selector-modo button').forEach((b) => {
    const si = b.dataset.modo === nuevo;
    b.classList.toggle('si', si);
    b.setAttribute('aria-checked', String(si));
  });
  updateTriggerUI();
}

document.querySelectorAll('#selector-modo button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.modo)));

btnTrigger.addEventListener('click', (e) => {
  e.preventDefault();
  if (pairingMode) {
    stopPairingMode();
    return;
  }
  scannerEngine.toggleTrigger();
});

// ---------- enfoque al tocar ----------
let focusHideTimeout = null;
async function triggerCameraFocus(normX = 0.5, normY = 0.5, x = null, y = null) {
  clearTimeout(focusHideTimeout);
  focusRing.style.left = x !== null ? `${x}px` : '50%';
  focusRing.style.top = y !== null ? `${y}px` : '50%';
  focusRing.classList.remove('listo');
  focusRing.classList.add('activo');
  vibrar(20);
  if (videoTrack) {
    try {
      const caps = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
      const advanced = [];
      if (caps.focusMode && caps.focusMode.includes('continuous')) advanced.push({ focusMode: 'continuous' });
      if (caps.pointsOfInterest) advanced.push({ pointsOfInterest: [{ x: Math.max(0, Math.min(1, normX)), y: Math.max(0, Math.min(1, normY)) }] });
      if (advanced.length) await videoTrack.applyConstraints({ advanced });
    } catch (e) {}
  }
  setTimeout(() => focusRing.classList.add('listo'), 320);
  focusHideTimeout = setTimeout(() => focusRing.classList.remove('activo', 'listo'), 1100);
}

viewfinderElem.addEventListener('pointerdown', (e) => {
  const r = viewfinderElem.getBoundingClientRect();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  triggerCameraFocus(x / r.width, y / r.height, x, y);
});

// ---------- zoom para códigos pequeños ----------
let currentZoomIndex = 0;
const zoomLevels = [1, 1.5, 2];

async function applyZoom(zoom, silencioso = false) {
  zoomLabel.textContent = `${zoom}x`;
  btnZoom.classList.toggle('si', zoom > 1);
  let hecho = false;
  if (videoTrack) {
    try {
      const caps = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
      if (caps.zoom) {
        await videoTrack.applyConstraints({ advanced: [{ zoom: Math.min(Math.max(zoom, caps.zoom.min || 1), caps.zoom.max || 1) }] });
        hecho = true;
      }
    } catch (e) {}
  }
  if (!hecho) videoElem.style.transform = zoom > 1 ? `scale(${zoom})` : '';
  if (!silencioso) {
    vibrar(15);
    if (zoom > 1) aviso(`Zoom ${zoom}x · aleja un poco el celular`, '', 1800);
    triggerCameraFocus();
  }
}

btnZoom.addEventListener('click', () => {
  currentZoomIndex = (currentZoomIndex + 1) % zoomLevels.length;
  applyZoom(zoomLevels[currentZoomIndex]);
});
btnTorch.addEventListener('click', toggleTorch);
$('btn-request-cam').addEventListener('click', startCamera);
window.addEventListener('DOMContentLoaded', startCamera);

// ---------- tira de recibo y lista ----------
const tiraFilas = $('tira-filas');
const historyList = $('history-list');
const contadorHoy = $('dock-history-badge');
let activeFilter = 'today';

function nombreDe(item) {
  if (item.producto && item.producto.nombre) return { texto: item.producto.nombre, sin: false };
  if (item.estado === 'no') return { texto: 'Código sin producto', sin: true };
  return { texto: item.format === 'MANUAL' ? 'Escrito a mano' : 'Código leído', sin: true };
}

function etiquetaDe(item) {
  if (item.estado === 'no') return '<span class="tag no">No existe</span>';
  if (item.estado === 'espera') return '<span class="tag espera">Anotado</span>';
  if (item.estado === 'consulta') return '<span class="tag consulta">Preguntó</span>';
  if (item.estado === 'vendido' && item.venta) {
    if (item.venta.estado === 'registrada') return `<span class="tag vendido-ok">Vendido${item.venta.numero ? ' · ' + escapar(item.venta.numero) : ''}</span>`;
    if (item.venta.estado === 'error') return '<span class="tag no">Venta no pasó</span>';
    return '<span class="tag vendido">Vendido · falta pasar</span>';
  }
  if (item.estado === 'enviando') return '<span class="tag enviando">Enviando</span>';
  return '';
}

function pintarTira(idNuevo) {
  const hoy = historial.deHoy();
  contadorHoy.textContent = hoy.length;
  const filas = hoy.slice(0, 3);
  if (!filas.length) {
    tiraFilas.innerHTML = '<p class="tira-vacia">Todavía no has escaneado nada hoy. Lo que leas aparece aquí con su precio.</p>';
    return;
  }
  const ahora = Date.now();
  tiraFilas.innerHTML = filas.map((x, i) => {
    const n = nombreDe(x);
    const hora = ahora - x.ts < 60000 ? 'recién' : horaCorta(x.ts).larga;
    const conPrecio = x.producto && x.estado !== 'no';
    const nueva = i === 0 && (x.id === idNuevo || ahora - x.ts < 60000) ? ' nueva' : '';
    const cant = x.estado === 'vendido' && x.venta && x.venta.cantidad > 1 ? `${x.venta.cantidad} und · ` : '';
    const codigo = `${cant}${escapar(x.code)}${conPrecio && x.estado !== 'ok' ? ' ' + etiquetaDe(x) : ''}`;
    const precio = conPrecio ? pesos(x.venta ? x.venta.precio * x.venta.cantidad : x.producto.precio) : etiquetaDe(x);
    const tocable = x.estado === 'consulta' && x.producto ? ` tocable" data-id="${escapar(x.id)}" role="button" tabindex="0` : '';
    return `<div class="fila${nueva}${tocable}"><span class="n${n.sin ? ' sin' : ''}">${escapar(n.texto)}</span><span class="p">${precio}</span><span class="c">${codigo}</span><span class="h">${x.estado === 'consulta' && x.producto ? '¿Lo compró? toca' : hora}</span></div>`;
  }).join('');
}

// Tocar algo que solo preguntó: abre "¿lo compró?" (por si se decidió después)
tiraFilas.addEventListener('click', (e) => {
  const f = e.target.closest('.fila.tocable');
  if (!f) return;
  abrirVender(historial.items.find((x) => x.id === f.dataset.id));
});

function pintarHistorial() {
  const lista = activeFilter === 'today' ? historial.deHoy() : historial.items;
  $('papel-fecha').textContent = activeFilter === 'today' ? `Lector · ${fechaLarga()}` : 'Lector · todo lo guardado';
  const enCaja = lista.filter((x) => x.estado === 'ok').length;
  const vendidos = lista.filter((x) => x.estado === 'vendido' && x.venta && x.venta.estado !== 'error');
  $('total-codigos').textContent = lista.length === 1 ? '1 código' : `${lista.length} códigos`;
  $('total-caja').textContent = vendidos.length
    ? `${vendidos.length} ${vendidos.length === 1 ? 'vendido' : 'vendidos'} · ${pesos(vendidos.reduce((s, x) => s + x.venta.precio * x.venta.cantidad, 0))}`
    : `${enCaja} en la caja`;
  if (!lista.length) {
    historyList.innerHTML = `<p class="vacio">Nada escaneado ${activeFilter === 'today' ? 'hoy' : 'todavía'}.</p>`;
    return;
  }
  let diaAnterior = '';
  historyList.innerHTML = lista.map((x) => {
    const n = nombreDe(x);
    let cabeza = '';
    if (activeFilter === 'all') {
      const dia = diaLocal(new Date(x.ts));
      if (dia !== diaAnterior) {
        cabeza = `${diaAnterior ? '<hr class="raya">' : ''}<p class="papel-sub mono">${fechaLarga(new Date(x.ts))}</p>`;
        diaAnterior = dia;
      }
    }
    const v = x.estado === 'vendido' ? x.venta : null;
    const precio = x.producto && x.estado !== 'no' ? pesos(v ? v.precio * v.cantidad : x.producto.precio) : '';
    let otra = x.estado === 'ok' || x.estado === 'no' ? `<button class="otra" type="button" data-code="${escapar(x.code)}" data-format="${escapar(x.format)}">${x.estado === 'no' ? 'Mandar otra vez' : 'Otra vez'}</button>` : '';
    if (x.estado === 'no') otra += `<button class="otra agregar" type="button" data-code="${escapar(x.code)}">Agregar</button>`;
    if (x.estado === 'consulta' && x.producto) otra = `<button class="otra compro" type="button" data-id="${escapar(x.id)}">Lo compró</button>`;
    if (v && v.estado !== 'registrada') otra = `<button class="otra quitar" type="button" data-id="${escapar(x.id)}">Quitar venta</button>`;
    const detalle = v
      ? `<span class="detalle">${v.cantidad} × ${pesos(v.precio)} · ${NOMBRE_METODO[v.metodo] || 'Efectivo'}${v.estado !== 'registrada' && v.motivo ? ' · ' + escapar(v.motivo) : ''}</span>`
      : '';
    return `${cabeza}<div class="r"><span class="h">${horaCorta(x.ts).hm}</span><span class="n${n.sin ? ' sin' : ''}">${escapar(n.texto)}</span><span class="p">${precio}</span><span class="c"><span>${escapar(x.code)}</span>${etiquetaDe(x)}${otra}</span>${detalle}</div>`;
  }).join('');
}

historyList.addEventListener('click', (e) => {
  const b = e.target.closest('.otra');
  if (!b) return;
  if (b.classList.contains('compro')) {
    abrirVender(historial.items.find((x) => x.id === b.dataset.id));
    return;
  }
  if (b.classList.contains('agregar')) {
    cerrar('view-history');
    abrirFormularioNuevo(b.dataset.code, true);
    return;
  }
  if (b.classList.contains('quitar')) {
    const x = historial.items.find((i) => i.id === b.dataset.id);
    if (!x || !x.venta || x.venta.estado === 'registrada') return;
    if (!confirm('¿Quitar esta venta? Queda como que solo preguntó y no pasa a la caja.')) return;
    x.estado = 'consulta';
    delete x.venta;
    historial.guardar();
    pintarTodo();
    pintarHistorial();
    return;
  }
  enviarCodigo(b.dataset.code, b.dataset.format || 'CODE');
  mostrarToast(`Mandado otra vez: ${b.dataset.code}`);
});

function pintarTodo(idNuevo) {
  pintarTira(idNuevo);
  if ($('view-history').classList.contains('activa')) pintarHistorial();
}

function filtrar(f) {
  activeFilter = f;
  $('filter-today').classList.toggle('si', f === 'today');
  $('filter-all').classList.toggle('si', f === 'all');
  pintarHistorial();
}
$('filter-today').addEventListener('click', () => filtrar('today'));
$('filter-all').addEventListener('click', () => filtrar('all'));

$('btn-borrar-historial').addEventListener('click', () => {
  const soloHoy = activeFilter === 'today';
  if (!confirm(soloHoy ? '¿Borrar la lista de hoy de este celular? En la caja no se borra nada.' : '¿Borrar toda la lista de este celular? En la caja no se borra nada.')) return;
  historial.borrar(soloHoy);
  pintarTodo();
  pintarHistorial();
});

// =============================================================
// PANTALLAS QUE SE ABREN ENCIMA (con el botón atrás del celular)
// =============================================================
const pila = [];
const BARRAS = { // [iconos oscuros arriba, iconos oscuros abajo, color]
  'view-scanner': [false, true, '#0e1c2e'],
  'view-history': [false, false, '#006a61'],
  'host-modal': [true, true, '#fbfbf9'],
  'manual-modal': [true, true, '#fbfbf9'],
  'vender-modal': [false, true, '#0e1c2e'],
  'nuevo-hoja': [false, true, '#0e1c2e'],
  'nuevo-form': [true, true, '#fbfbf9'],
  'nuevo-listo': [false, false, '#006a61'],
  'rell-hoja': [false, true, '#0e1c2e'],
  'rell-pedido': [true, true, '#fbfbf9'],
  'rell-listo': [false, false, '#006a61'],
  'entrar-hoja': [false, true, '#0e1c2e'],
  rellenar: [true, true, '#f8db42'],
  onboarding: [true, true, '#fbcfe8'],
};

function setSystemBars(id) {
  if (id === 'view-scanner' && typeof apartado !== 'undefined' && apartado === 'rellenar') id = 'rellenar';
  const [arriba, abajo, color] = BARRAS[id] || BARRAS['view-scanner'];
  try {
    if (window.NativeUI && typeof window.NativeUI.setSystemBars === 'function') window.NativeUI.setSystemBars(!!arriba, !!abajo);
  } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', color);
}

function barrasDeArriba() {
  if (!$('onboarding').hidden) return setSystemBars('onboarding');
  setSystemBars(pila.length ? pila[pila.length - 1] : 'view-scanner');
}

function abrir(id, alAbrir) {
  const el = $(id);
  if (!pila.includes(id)) {
    pila.push(id);
    try { history.pushState({ pantalla: id }, ''); } catch (e) {}
  }
  el.classList.add('activa');
  if (alAbrir) alAbrir();
  barrasDeArriba();
}

function cerrar(id, desdeAtras = false) {
  const i = pila.indexOf(id);
  if (i === -1) return;
  pila.splice(i, 1);
  $(id).classList.remove('activa');
  if (id === 'manual-modal') $('input-manual-code').blur();
  if (id === 'nuevo-form') soltarCamaraNuevo();
  if (id === 'vender-modal' && vendiendo) {
    vendiendo = null;
    pintarTodo();
  }
  barrasDeArriba();
  if (!desdeAtras) {
    try {
      atrasPropios++;
      history.back();
    } catch (e) {
      atrasPropios = Math.max(0, atrasPropios - 1);
    }
  }
}

// history.back() llega un poco después: si en ese momento ya se abrió otra
// pantalla (p. ej. "¿Lo agregamos?" tras escribir el código a mano), no hay que cerrarla.
let atrasPropios = 0;
window.addEventListener('popstate', () => {
  if (atrasPropios > 0) {
    atrasPropios--;
    return;
  }
  if (pila.length) cerrar(pila[pila.length - 1], true);
});

$('nav-history').addEventListener('click', () => abrir('view-history', () => filtrar(activeFilter)));
$('btn-cerrar-historial').addEventListener('click', () => cerrar('view-history'));

// =============================================================
// CONECTAR CON LA CAJA
// =============================================================
const linkStatus = $('link-status');
const linkStatusText = $('link-status-text');
const linkStatusTag = $('link-status-tag');
const inputHost = $('input-host');

function formaActual() {
  const host = getTargetHost();
  if (!host) return '';
  if (isRelayHost(host) || host.includes('trycloudflare.com')) return 'internet';
  if (esHostUsb(host)) return 'usb';
  return 'wifi';
}

function marcarForma(forma) {
  document.querySelectorAll('#formas .op').forEach((b) => {
    const si = b.dataset.forma === forma;
    b.classList.toggle('si', si);
    b.setAttribute('aria-checked', String(si));
  });
  $('a-mano').hidden = forma !== 'wifi';
  $('a-mano-usb').hidden = forma !== 'usb';
}

function actualizarVinculo() {
  const host = getTargetHost();
  const forma = formaActual();
  const vinculadoEl = localStorage.getItem('nuno_lector_vinculado');
  const cuando = vinculadoEl ? ` el ${new Date(Number(vinculadoEl)).getDate()} ${fechaLarga(new Date(Number(vinculadoEl))).split(' ')[2]}` : '';
  let texto = 'Sin caja vinculada';
  let estado = 'none';
  if (forma === 'internet' && isRelayHost(host)) {
    texto = `Vinculado${cuando} · por Internet`;
    estado = 'ok';
  } else if (forma === 'internet') {
    texto = 'Enlace viejo de Internet: vincula otra vez';
    estado = 'warn';
  } else if (forma === 'usb') {
    texto = `Vinculado${cuando} · con cable`;
    estado = 'ok';
  } else if (forma === 'wifi') {
    texto = `Wi-Fi de la tienda · ${host}`;
    estado = 'ok';
  }
  const conectado = statusBadge.dataset.estado === 'connected';
  const apagada = statusBadge.dataset.estado === 'sin-caja';
  linkStatusText.textContent = texto;
  linkStatus.dataset.state = estado === 'ok' && !conectado ? (apagada ? 'apagada' : 'warn') : estado;
  linkStatusTag.textContent = estado === 'none' ? 'Sin vincular' : conectado ? 'Conectado' : apagada ? 'Caja apagada' : 'Conectando…';
}

// El estado de la tarjeta sigue al de la conexión
new MutationObserver(actualizarVinculo).observe(statusBadge, { attributes: true, attributeFilter: ['data-estado'] });

function pintarLista() {
  const el = $('lista-texto');
  if (!el) return;
  const n = listaPrecios.mapa.size ? listaPrecios.productos.length : 0;
  el.textContent = n
    ? `${n.toLocaleString('es-CO')} ${n === 1 ? 'producto' : 'productos'} · al día ${cuandoFue(listaPrecios.fecha)}`
    : 'Todavía no hay: se baja sola al conectar con la caja';
}

function openHostModal() {
  pintarLista();
  inputHost.value = isRelayHost(getTargetHost()) ? '' : (localStorage.getItem('lan_scanner_host') || '');
  marcarForma(formaActual() || 'internet');
  actualizarVinculo();
  abrir('host-modal');
}

$('btn-host-config').addEventListener('click', openHostModal);
statusBadge.addEventListener('click', openHostModal);
$('btn-close-host-modal').addEventListener('click', () => cerrar('host-modal'));
document.querySelectorAll('#formas .op').forEach((b) => b.addEventListener('click', () => marcarForma(b.dataset.forma)));

$('btn-save-host').addEventListener('click', () => {
  const val = inputHost.value.trim().replace(/^https?:\/\//i, '').split('/')[0].trim();
  if (!val) {
    inputHost.focus();
    return;
  }
  localStorage.setItem('nuno_lector_vinculado', String(Date.now()));
  guardarHost(val.includes(':') ? val : `${val}:8443`);
  cerrar('host-modal');
  mostrarToast('Conectando con la caja…');
});

$('btn-set-usb-host').addEventListener('click', () => {
  localStorage.setItem('nuno_lector_vinculado', String(Date.now()));
  guardarHost('localhost:8443');
  cerrar('host-modal');
  mostrarToast('Conectando por cable…');
});

const btnAudio = $('btn-audio');
btnAudio.setAttribute('aria-checked', String(scannerEngine.soundEnabled));
btnAudio.addEventListener('click', () => {
  scannerEngine.soundEnabled = !scannerEngine.soundEnabled;
  localStorage.setItem('nuno_lector_sonido', scannerEngine.soundEnabled ? '1' : '0');
  btnAudio.setAttribute('aria-checked', String(scannerEngine.soundEnabled));
  if (scannerEngine.soundEnabled) scannerEngine.playScannerBeep();
});

// En la app instalada (file:) sin caja guardada, se abre sola la pantalla de conectar
function maybeOpenInitialHostModal() {
  if (window.location.protocol === 'file:' && !localStorage.getItem('lan_scanner_host')) setTimeout(openHostModal, 400);
}

// ---------- vincular escaneando el QR ----------
let pairingTimeout = null;
let pairingWrongToastAt = 0;

function handlePairingScan(text) {
  if (scannerEngine.isPairingCode(text) && scannerEngine.handlePairingQr(text)) {
    localStorage.setItem('nuno_lector_vinculado', String(Date.now()));
    scannerEngine.playScannerBeep();
    flashLaserSuccess();
    stopPairingMode();
    mostrarToast('¡Listo! Este celular quedó vinculado con la caja');
    return;
  }
  const ahora = Date.now();
  if (ahora - pairingWrongToastAt > 2500) {
    pairingWrongToastAt = ahora;
    mostrarToast('Ese QR no es el de la caja NUNO');
    vibrar([15, 30, 15]);
  }
}

function startPairingMode() {
  pairingMode = true;
  while (pila.length) cerrar(pila[pila.length - 1]);
  if (scannerEngine.isTriggerActive && scannerEngine.mode === 'TRIGGER') scannerEngine.disarmTrigger('pairing');
  viewfinderElem.classList.add('vinculando');
  viewScanner.classList.add('vinculando');
  updateTriggerUI();
  clearTimeout(pairingTimeout);
  pairingTimeout = setTimeout(() => {
    if (pairingMode) {
      stopPairingMode();
      mostrarToast('Se canceló: no apareció el QR de la caja');
    }
  }, 60000);
}

function stopPairingMode() {
  pairingMode = false;
  clearTimeout(pairingTimeout);
  viewfinderElem.classList.remove('vinculando');
  viewScanner.classList.remove('vinculando');
  setMode(scannerEngine.mode);
}

$('btn-start-pairing').addEventListener('click', startPairingMode);

// =============================================================
// ESCRIBIR EL CÓDIGO A MANO
// =============================================================
const inputManual = $('input-manual-code');
const manualAyuda = $('manual-ayuda');
const manualEncontrado = $('manual-encontrado');
const btnAbc = $('btn-abc');
let buscarReloj = null;
let ultimaBusqueda = '';

function revisarManual() {
  const v = inputManual.value.trim();
  $('btn-send-manual').disabled = !v;
  if (/^\d+$/.test(v) && v.length >= 8 && v.length < 13) {
    const faltan = 13 - v.length;
    manualAyuda.innerHTML = `Si el código tiene 13 números, faltan <b>${faltan} ${faltan === 1 ? 'número' : 'números'}</b>.`;
  } else {
    manualAyuda.textContent = 'Para cuando la etiqueta está rota o no se deja leer.';
  }
  clearTimeout(buscarReloj);
  if (v.length < 3) {
    manualEncontrado.hidden = true;
    ultimaBusqueda = '';
    return;
  }
  // Pregunta a la caja qué producto es mientras se escribe
  buscarReloj = setTimeout(async () => {
    ultimaBusqueda = v;
    const r = await scannerEngine.lookup(v);
    if (ultimaBusqueda !== v || inputManual.value.trim() !== v) return;
    if (!r || !('producto' in r)) {
      const g = listaPrecios.buscar(v);
      if (g) {
        manualEncontrado.className = 'encontrado';
        manualEncontrado.innerHTML = `<b>Coincide con: ${escapar(g.nombre)}</b><span>${pesos(g.precio)}</span>`;
        manualEncontrado.hidden = false;
      } else {
        manualEncontrado.hidden = true;
      }
    } else if (r.producto === null) {
      manualEncontrado.className = 'encontrado no';
      manualEncontrado.innerHTML = `<b>No está en la caja</b><button type="button" class="m-agregar" data-agregar="${escapar(v)}">${svgIcono('mas', 16, 2.4)} Agregarlo</button>`;
      manualEncontrado.hidden = false;
    } else {
      manualEncontrado.className = 'encontrado';
      manualEncontrado.innerHTML = `<b>Coincide con: ${escapar(r.producto.nombre)}</b><span>${pesos(r.producto.precio)}</span>`;
      manualEncontrado.hidden = false;
    }
  }, 300);
}

function modoAbc(si) {
  btnAbc.classList.toggle('si', si);
  inputManual.setAttribute('inputmode', si ? 'text' : 'none');
  if (si) {
    inputManual.blur();
    setTimeout(() => inputManual.focus(), 30);
  } else {
    inputManual.blur();
  }
}

function openManualModal() {
  inputManual.value = '';
  modoAbc(false);
  revisarManual();
  abrir('manual-modal');
}

function sendManualCode() {
  const code = inputManual.value.trim();
  if (!code) return;
  cerrar('manual-modal');
  enviarCodigo(code, 'MANUAL');
  if (apartado !== 'rellenar') mostrarToast(`Mandado a la caja: ${code}`);
}

$('teclas').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const k = b.dataset.k;
  vibrar(10);
  if (k === 'abc') {
    modoAbc(!btnAbc.classList.contains('si'));
    return;
  }
  if (k === 'borrar') inputManual.value = inputManual.value.slice(0, -1);
  else if (inputManual.value.length < 64) inputManual.value += k;
  revisarManual();
});

inputManual.addEventListener('input', revisarManual);
inputManual.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    sendManualCode();
  }
});
$('btn-manual').addEventListener('click', openManualModal);
manualEncontrado.addEventListener('click', (e) => {
  const b = e.target.closest('[data-agregar]');
  if (!b) return;
  const code = b.dataset.agregar;
  cerrar('manual-modal');
  setTimeout(() => abrirFormularioNuevo(code, true), 60);
});
$('btn-close-manual').addEventListener('click', () => cerrar('manual-modal'));
$('btn-send-manual').addEventListener('click', sendManualCode);

// =============================================================
// LEER DE UNA FOTO
// =============================================================
const galleryInput = $('gallery-input');

async function decodeImageFile(file) {
  if (barcodeDetector && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const found = await barcodeDetector.detect(bitmap);
      if (bitmap.close) bitmap.close();
      if (found && found.length) return { text: found[0].rawValue, format: found[0].format };
    } catch (e) {}
  }
  if (typeof Html5Qrcode !== 'undefined') {
    const decoder = new Html5Qrcode('gallery-decoder');
    try {
      const r = await decoder.scanFileV2(file, false);
      return { text: r.decodedText, format: (r.result && r.result.format && r.result.format.formatName) || 'CODE' };
    } catch (e) {
    } finally {
      try { decoder.clear(); } catch (e) {}
    }
  }
  return null;
}

$('btn-gallery').addEventListener('click', () => {
  galleryInput.value = '';
  galleryInput.click();
});

galleryInput.addEventListener('change', async () => {
  const file = galleryInput.files && galleryInput.files[0];
  if (!file) return;
  mostrarToast('Buscando el código en la foto…', 4000);
  const r = await decodeImageFile(file);
  if (r && r.text && pairingMode && is2DFormat(r.format)) {
    handlePairingScan(r.text);
  } else if (r && r.text && is2DFormat(r.format)) {
    mostrarToast('Los QR no se venden: para vincular usa ⚙ → Escanear el QR de la caja');
  } else if (r && r.text) {
    enviarCodigo(r.text, r.format);
    mostrarToast(`Leído de la foto: ${r.text}`);
  } else {
    mostrarToast('No se encontró un código en la foto');
    vibrar([15, 30, 15]);
  }
});

// =============================================================
// AVISO FLOTANTE
// =============================================================
const toastElem = $('toast');
let toastTimer = null;
function mostrarToast(mensaje, ms = 2000) {
  toastElem.textContent = mensaje;
  toastElem.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElem.classList.remove('visible'), ms);
}

// =============================================================
// PRIMERA VEZ
// =============================================================
function shouldShowOnboarding() {
  try { return localStorage.getItem('nuno_onboarding_done') !== '1'; } catch (e) { return false; }
}

const bienvenida = $('onboarding');
function mostrarBienvenida() {
  while (pila.length) cerrar(pila[pila.length - 1]);
  bienvenida.classList.remove('saliendo');
  bienvenida.hidden = false;
  barrasDeArriba();
}

function terminarBienvenida(despues) {
  try { localStorage.setItem('nuno_onboarding_done', '1'); } catch (e) {}
  bienvenida.classList.add('saliendo');
  setTimeout(() => {
    bienvenida.hidden = true;
    barrasDeArriba();
    despues();
  }, 320);
}

$('onboarding-next').addEventListener('click', () => terminarBienvenida(startPairingMode));
$('onboarding-skip').addEventListener('click', () => terminarBienvenida(maybeOpenInitialHostModal));
$('btn-ver-bienvenida').addEventListener('click', mostrarBienvenida);

// =============================================================
// ARRANQUE
// =============================================================
setMode('TRIGGER');
pintarTodo();
actualizarVinculo();
if (shouldShowOnboarding()) mostrarBienvenida();
else {
  barrasDeArriba();
  maybeOpenInitialHostModal();
}
// La hora "recién" de la tira se pone al día
setInterval(() => pintarTira(), 30000);
// Mientras esté conectado, la lista se revisa cada 5 minutos (si no cambió, no se manda)
setInterval(pedirLista, 5 * 60 * 1000);
setInterval(pasarVentas, 30 * 1000);
pintarLista();

// =============================================================
// AGREGAR PRODUCTOS NUEVOS DESDE EL CELULAR
// Cuando un código no está en la caja se puede crear aquí mismo. Se guarda en
// el celular y se manda a la caja (uno por uno); si no hay conexión queda
// "en espera" y entra solo cuando el celular vuelva a hablar con la caja.
// En la caja queda marcado "Del celular" para que una administradora lo mire.
// =============================================================
const CLAVE_NUEVOS = 'nuno_lector_productos_nuevos';
const CLAVE_FORMULARIO = 'nuno_lector_formulario';
const TIPOS_BASE = ['Alimento perro', 'Alimento gato', 'Snacks', 'Arena', 'Accesorios', 'Juguetes', 'Aseo'];
const UNIDADES_BASE = ['unidad', 'bolsa', 'caja', 'frasco', 'paquete', 'kg'];
const MAX_FOTO = 70 * 1024;

const nuevos = {
  items: [],
  cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE_NUEVOS) || '[]');
      this.items = Array.isArray(d) ? d.filter((x) => x && x.id && x.code).slice(0, 60) : [];
    } catch (e) {
      this.items = [];
    }
  },
  guardar() {
    // Los que ya entraron a la caja no necesitan la foto: así no se llena la memoria del celular
    this.items.forEach((x) => { if (x.estado !== 'pendiente') delete x.foto; });
    try { localStorage.setItem(CLAVE_NUEVOS, JSON.stringify(this.items.slice(0, 60))); } catch (e) {}
  },
  pendientes() {
    return this.items.filter((x) => x.estado === 'pendiente');
  },
};
nuevos.cargar();
// Lo que quedó en espera también se encuentra al escanear con la caja apagada
nuevos.pendientes().forEach((x) => listaPrecios.mapa.set(x.code.toLowerCase(), { nombre: x.nombre, precio: x.precio }));

let formularioCaja = { categorias: [], unidades: [] };
try {
  const f = JSON.parse(localStorage.getItem(CLAVE_FORMULARIO) || 'null');
  if (f && Array.isArray(f.categorias)) formularioCaja = { categorias: f.categorias, unidades: Array.isArray(f.unidades) ? f.unidades : [] };
} catch (e) {}

// Una caja con versión vieja no sabe recibir productos (y con la foto hasta corta la conexión):
// solo se le manda un producto si contestó FORM_REQUEST en esta conexión.
let cajaRecibeProductos = false;

function recibirFormulario(d) {
  // Una caja que no junta trozos no puede recibir productos con foto por Internet: se trata como versión vieja
  cajaRecibeProductos = d.trozos === true;
  if (cajaRecibeProductos) setTimeout(pasarProductos, 200);
  cajaRecibeEntradas = d.entradas === true;
  if (cajaRecibeEntradas) setTimeout(pasarEntradas, 400);
  const lista = (l) => (Array.isArray(l) ? l.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 40) : []);
  formularioCaja = { categorias: lista(d.categorias), unidades: lista(d.unidades) };
  try { localStorage.setItem(CLAVE_FORMULARIO, JSON.stringify(formularioCaja)); } catch (e) {}
}

const soloDigitos = (t) => String(t || '').replace(/\D/g, '');
const conPuntos = (t) => soloDigitos(t).replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// ---------- hoja "este código no está en la caja" ----------
let codigoOfrecido = '';
function ofrecerNuevo(code) {
  // No interrumpe si ya hay otra pantalla abierta (por ejemplo, vendiendo)
  if (!code || pila.length || pairingMode) return;
  codigoOfrecido = code;
  $('nuevo-hoja-codigo').textContent = code;
  abrir('nuevo-hoja');
}
$('nuevo-hoja-si').addEventListener('click', () => {
  cerrar('nuevo-hoja');
  setTimeout(() => abrirFormularioNuevo(codigoOfrecido, true), 60);
});
$('nuevo-hoja-no').addEventListener('click', () => cerrar('nuevo-hoja'));
$('nuevo-hoja-fondo').addEventListener('click', () => cerrar('nuevo-hoja'));

// ---------- formulario de 2 pasos ----------
let borrador = null;
let pasoNuevo = 1;

function opcionesTipo() {
  const base = formularioCaja.categorias.length ? formularioCaja.categorias : TIPOS_BASE;
  return borrador && borrador.tipo && !base.includes(borrador.tipo) ? [...base, borrador.tipo] : base;
}
function opcionesUnidad() {
  return formularioCaja.unidades.length ? formularioCaja.unidades.slice(0, 12) : UNIDADES_BASE;
}

function pintarChips() {
  const tipos = opcionesTipo();
  $('nuevo-tipos').innerHTML =
    tipos.map((t) => `<button type="button" role="radio" aria-checked="${borrador.tipo === t && !borrador.tipoOtro}" class="${borrador.tipo === t && !borrador.tipoOtro ? 'si' : ''}" data-tipo="${escapar(t)}">${escapar(t)}</button>`).join('') +
    `<button type="button" role="radio" aria-checked="${borrador.tipoOtro}" class="${borrador.tipoOtro ? 'si' : ''}" data-tipo="__otro">+ Otro</button>`;
  $('nuevo-tipo-otro').hidden = !borrador.tipoOtro;
  $('nuevo-unidades').innerHTML = opcionesUnidad()
    .map((u) => `<button type="button" role="radio" aria-checked="${borrador.unidad === u}" class="${borrador.unidad === u ? 'si' : ''}" data-unidad="${escapar(u)}">${escapar(u.charAt(0).toUpperCase() + u.slice(1))}</button>`)
    .join('');
}

function pintarFoto() {
  const img = $('nuevo-img');
  const video = $('nuevo-video');
  if (borrador.foto) {
    img.src = borrador.foto;
    img.hidden = false;
    video.hidden = true;
    $('nuevo-foto-ok').hidden = false;
    $('nuevo-tomar-txt').textContent = 'Tomar otra foto';
  } else {
    img.hidden = true;
    video.hidden = false;
    $('nuevo-foto-ok').hidden = true;
    $('nuevo-tomar-txt').textContent = 'Tomar foto';
    if (cameraStream && video.srcObject !== cameraStream) {
      video.srcObject = cameraStream;
      video.play().catch(() => {});
    }
  }
}

function pintarGanancia() {
  const costo = Number(soloDigitos($('nuevo-costo').value)) || 0;
  const precio = Number(soloDigitos($('nuevo-precio').value)) || 0;
  const caja = $('nuevo-gana');
  caja.hidden = !(costo > 0 && precio > 0);
  if (caja.hidden) return;
  const gana = precio - costo;
  caja.classList.toggle('pierde', gana < 0);
  caja.querySelector('span').innerHTML = `${svgIcono('sube', 20, 2.2)} ${gana < 0 ? 'Pierdes por cada una' : 'Ganas por cada una'}`;
  $('nuevo-gana-txt').textContent = `${pesos(Math.abs(gana))} · ${Math.round((gana / precio) * 100)}%`;
}

function pintarPaso() {
  $('nuevo-paso-1').hidden = pasoNuevo !== 1;
  $('nuevo-paso-2').hidden = pasoNuevo !== 2;
  $('nuevo-paso-txt').textContent = `Paso ${pasoNuevo} de 2`;
  $('nuevo-barra-2').classList.toggle('si', pasoNuevo === 2);
  $('nuevo-siguiente').className = `btn ${pasoNuevo === 1 ? 'btn-tinta' : 'btn-verde'}`;
  $('nuevo-siguiente').innerHTML = pasoNuevo === 1
    ? `<span>Siguiente: precio y unidades</span> ${svgIcono('flecha')}`
    : `${svgIcono('check', 22, 2.4)} <span>Mandar a la caja</span>`;
  $('nuevo-error').textContent = '';
  $('nuevo-scroll').scrollTop = 0;
  if (pasoNuevo === 2) {
    const tipo = borrador.tipoOtro ? $('nuevo-tipo-otro').value.trim() : borrador.tipo;
    $('nuevo-resumen').textContent = `${$('nuevo-nombre').value.trim()} · ${tipo}`;
    $('nuevo-unidades-n').textContent = borrador.unidades;
    $('nuevo-minimo-n').textContent = borrador.minimo;
    pintarGanancia();
  }
}

function abrirFormularioNuevo(code, fijo) {
  borrador = { id: nuevoId(), code: String(code || '').trim(), fijo: !!(fijo && code), tipo: '', tipoOtro: false, unidad: 'unidad', foto: '', unidades: 1, minimo: 2 };
  pasoNuevo = 1;
  ['nuevo-nombre', 'nuevo-tipo-otro', 'nuevo-codigo', 'nuevo-costo', 'nuevo-precio', 'nuevo-proveedor', 'nuevo-notas'].forEach((id) => {
    $(id).value = '';
    $(id).classList.remove('malo');
  });
  $('nuevo-codigo-fijo').hidden = !borrador.fijo;
  $('nuevo-codigo').hidden = borrador.fijo;
  $('nuevo-codigo-txt').textContent = borrador.code;
  if (!borrador.fijo) $('nuevo-codigo').value = borrador.code;
  pintarChips();
  pintarFoto();
  pintarPaso();
  abrir('nuevo-form');
  if (scannerEngine.ws && scannerEngine.ws.readyState === 1) scannerEngine.send({ type: 'FORM_REQUEST' });
}

function soltarCamaraNuevo() {
  const video = $('nuevo-video');
  try { video.pause(); } catch (e) {}
  video.srcObject = null;
}

// Achica la foto (máx. 420 px, JPEG) para que viaje rápido y no llene la memoria
function achicarFoto(fuente, ancho, alto) {
  if (!ancho || !alto) return '';
  const escala = Math.min(1, 420 / Math.max(ancho, alto));
  const c = document.createElement('canvas');
  c.width = Math.round(ancho * escala);
  c.height = Math.round(alto * escala);
  c.getContext('2d').drawImage(fuente, 0, 0, c.width, c.height);
  let calidad = 0.75;
  let url = c.toDataURL('image/jpeg', calidad);
  while (url.length > MAX_FOTO && calidad > 0.3) {
    calidad -= 0.1;
    url = c.toDataURL('image/jpeg', calidad);
  }
  return url.length <= MAX_FOTO ? url : '';
}

$('nuevo-tomar').addEventListener('click', () => {
  if (borrador.foto) {
    borrador.foto = '';
    pintarFoto();
    return;
  }
  const v = $('nuevo-video').videoWidth ? $('nuevo-video') : videoElem;
  if (!v || !v.videoWidth) {
    mostrarToast('La cámara no está lista: usa "De la galería"', 2800);
    return;
  }
  // Cuadrada, del centro (como se ve en el cuadro)
  const lado = Math.min(v.videoWidth, v.videoHeight);
  const c = document.createElement('canvas');
  c.width = lado;
  c.height = lado;
  c.getContext('2d').drawImage(v, (v.videoWidth - lado) / 2, (v.videoHeight - lado) / 2, lado, lado, 0, 0, lado, lado);
  const foto = achicarFoto(c, lado, lado);
  if (!foto) return mostrarToast('No se pudo tomar la foto', 2400);
  borrador.foto = foto;
  vibrar(25);
  pintarFoto();
});
$('nuevo-galeria').addEventListener('click', () => {
  $('nuevo-foto-input').value = '';
  $('nuevo-foto-input').click();
});
$('nuevo-foto-input').addEventListener('change', () => {
  const file = $('nuevo-foto-input').files && $('nuevo-foto-input').files[0];
  if (!file || !borrador) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const foto = achicarFoto(img, img.naturalWidth, img.naturalHeight);
    URL.revokeObjectURL(url);
    if (!foto) return mostrarToast('Esa foto no se pudo usar', 2400);
    borrador.foto = foto;
    pintarFoto();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    mostrarToast('Esa foto no se pudo abrir', 2400);
  };
  img.src = url;
});

$('nuevo-tipos').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tipo === '__otro') {
    borrador.tipoOtro = true;
    borrador.tipo = '';
    pintarChips();
    $('nuevo-tipo-otro').focus();
  } else {
    borrador.tipoOtro = false;
    borrador.tipo = b.dataset.tipo;
    pintarChips();
  }
  $('nuevo-tipos').classList.remove('malo');
  $('nuevo-error').textContent = '';
});
$('nuevo-unidades').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  borrador.unidad = b.dataset.unidad;
  pintarChips();
});
['nuevo-costo', 'nuevo-precio'].forEach((id) => $(id).addEventListener('input', () => {
  $(id).value = conPuntos($(id).value).slice(0, 13);
  $(id).closest('.n-campo').classList.remove('malo');
  $('nuevo-error').textContent = '';
  pintarGanancia();
}));
['nuevo-nombre', 'nuevo-codigo', 'nuevo-tipo-otro'].forEach((id) => $(id).addEventListener('input', () => {
  $(id).classList.remove('malo');
  $('nuevo-error').textContent = '';
}));
document.querySelectorAll('#nuevo-paso-2 .n-cont').forEach((caja) => caja.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const k = caja.dataset.cont;
  borrador[k] = Math.max(0, Math.min(9999, borrador[k] + Number(b.dataset.d)));
  $(`nuevo-${k}-n`).textContent = borrador[k];
  vibrar(10);
}));

function fallo(id, texto) {
  $('nuevo-error').textContent = texto;
  if (id) {
    const el = $(id);
    (el.classList.contains('n-chips') || el.tagName === 'INPUT' && !el.closest('.n-plata') ? el : el.closest('.n-campo') || el).classList.add('malo');
    if (el.focus && el.tagName === 'INPUT') el.focus();
  }
  vibrar([15, 30, 15]);
  return false;
}

function revisarPaso1() {
  if (!$('nuevo-nombre').value.trim()) return fallo('nuevo-nombre', 'Escribe el nombre del producto.');
  if (borrador.tipoOtro ? !$('nuevo-tipo-otro').value.trim() : !borrador.tipo) return fallo(borrador.tipoOtro ? 'nuevo-tipo-otro' : 'nuevo-tipos', 'Elige de qué tipo es.');
  if (!borrador.fijo) {
    borrador.code = $('nuevo-codigo').value.trim();
    if (!borrador.code) return fallo('nuevo-codigo', 'Falta el código de barras.');
  }
  return true;
}

$('nuevo-siguiente').addEventListener('click', () => {
  if (pasoNuevo === 1) {
    if (!revisarPaso1()) return;
    pasoNuevo = 2;
    pintarPaso();
    return;
  }
  const precio = Number(soloDigitos($('nuevo-precio').value)) || 0;
  if (!precio) return fallo('nuevo-precio', 'Escribe a cuánto lo vendes.');
  mandarNuevo({
    id: borrador.id,
    code: borrador.code,
    nombre: $('nuevo-nombre').value.trim().slice(0, 80),
    categoria: (borrador.tipoOtro ? $('nuevo-tipo-otro').value.trim() : borrador.tipo).slice(0, 40),
    unidad: borrador.unidad,
    costo: Number(soloDigitos($('nuevo-costo').value)) || 0,
    precio,
    unidades: borrador.unidades,
    minimo: borrador.minimo,
    proveedor: $('nuevo-proveedor').value.trim().slice(0, 80),
    notas: $('nuevo-notas').value.trim().slice(0, 300),
    foto: borrador.foto || '',
    ts: Date.now(),
    estado: 'pendiente',
  });
});
$('nuevo-atras').addEventListener('click', () => {
  if (pasoNuevo === 2) {
    pasoNuevo = 1;
    pintarPaso();
  } else cerrar('nuevo-form');
});

// ---------- mandar y "listo" ----------
let listoDe = null; // el producto que se está mostrando en la pantalla verde
let productosEnCamino = null;

function mandarNuevo(item) {
  quitarFaltante(item.code);
  nuevos.items.unshift(item);
  nuevos.guardar();
  listaPrecios.mapa.set(item.code.toLowerCase(), { nombre: item.nombre, precio: item.precio });
  // El código ahora ya tiene nombre en la lista de lo escaneado
  historial.items.forEach((x) => {
    if (x.code === item.code && x.estado === 'no') {
      x.producto = { nombre: item.nombre, precio: item.precio };
      x.estado = 'ok';
    }
  });
  historial.guardar();
  pintarTodo();
  cerrar('nuevo-form');
  listoDe = item;
  item.enviando = conectadoConCaja();
  pintarListo();
  setTimeout(() => abrir('nuevo-listo'), 80);
  pasarProductos();
}

function pintarListo() {
  const x = listoDe;
  if (!x) return;
  const estado = x.estado === 'pendiente' ? (x.enviando ? 'enviando' : x.cajaVieja ? 'vieja' : 'espera') : x.estado;
  const textos = {
    enviando: ['Mandando a la caja…', 'Un momento: la caja lo está guardando.', 'reloj', 'espera'],
    vieja: ['Quedó guardado en el celular', 'La caja está conectada pero tiene una versión vieja que no recibe productos nuevos. Instala la versión nueva en el computador de la caja y entra solo.', 'reloj', 'espera'],
    espera: ['Quedó guardado en el celular', 'No hay conexión con la caja. Entra solo al inventario cuando el celular se vuelva a conectar.', 'reloj', 'espera'],
    creado: ['¡Ya está en el inventario!', 'La caja lo recibió. Ya se puede vender y aparece en Inventario.', 'check', ''],
    existe: ['Ese código ya estaba en la caja', `Es "${x.nombreCaja || x.nombre}". No se creó otro.${x.motivo ? ' ' + x.motivo + '.' : ''}`, 'check', 'existe'],
    error: ['No se pudo agregar', x.motivo || 'La caja no lo aceptó. Revisa los datos e inténtalo otra vez.', 'cerrar', 'existe'],
  }[estado];
  $('listo-titulo').textContent = textos[0];
  $('listo-sub').textContent = textos[1];
  $('listo-icono').className = `l-ok ${textos[3]}`;
  $('listo-icono').innerHTML = svgIcono(textos[2], 40, 2.6);
  $('listo-nombre').textContent = x.nombre;
  $('listo-codigo').textContent = `${x.code} · ${x.categoria}`;
  $('listo-precio').textContent = pesos(x.precio);
  $('listo-costo').textContent = x.costo ? pesos(x.costo) : '—';
  $('listo-unidades').textContent = `${x.unidades} und.`;
  $('listo-foto').style.backgroundImage = x.foto ? `url("${x.foto}")` : '';
  document.querySelector('.l-revisar').hidden = estado === 'existe' || estado === 'error';
  $('listo-sinred').hidden = estado !== 'enviando' && estado !== 'creado';
}
$('listo-seguir').addEventListener('click', () => {
  listoDe = null;
  cerrar('nuevo-listo');
});

const conectadoConCaja = () => !!(scannerEngine.ws && scannerEngine.ws.readyState === 1 && scannerEngine.pcOnline !== false);
let relojCajaVieja = null;

function pasarProductos() {
  if (productosEnCamino) return;
  const lista = nuevos.pendientes();
  if (!lista.length) return;
  if (!cajaRecibeProductos) {
    if (!conectadoConCaja()) {
      if (listoDe && listoDe.enviando) {
        listoDe.enviando = false;
        pintarListo();
      }
      return;
    }
    // Conectado pero la caja aún no contestó: se le vuelve a preguntar; si no contesta, es una versión vieja
    scannerEngine.send({ type: 'FORM_REQUEST' });
    if (!relojCajaVieja) {
      relojCajaVieja = setTimeout(() => {
        relojCajaVieja = null;
        if (cajaRecibeProductos || !listoDe || listoDe.estado !== 'pendiente') return;
        listoDe.enviando = false;
        listoDe.cajaVieja = conectadoConCaja();
        pintarListo();
      }, 4000);
    }
    return;
  }
  const x = lista[lista.length - 1]; // el más viejo primero
  const ok = scannerEngine.send({
    type: 'PRODUCTOS_NUEVOS',
    productos: [{
      id: x.id, code: x.code, nombre: x.nombre, categoria: x.categoria, unidad: x.unidad, costo: x.costo, precio: x.precio,
      unidades: x.unidades, minimo: x.minimo, proveedor: x.proveedor, notas: x.notas, ts: x.ts, ...(x.foto ? { foto: x.foto } : {}),
    }],
  });
  if (!ok) {
    if (listoDe && listoDe.enviando) {
      listoDe.enviando = false;
      pintarListo();
    }
    return;
  }
  productosEnCamino = setTimeout(() => {
    productosEnCamino = null;
    if (listoDe && listoDe.estado === 'pendiente') {
      listoDe.enviando = false;
      pintarListo();
    }
  }, 10000);
}

function recibirProductosAck(data) {
  clearTimeout(productosEnCamino);
  productosEnCamino = null;
  let entraron = 0;
  (Array.isArray(data.resultados) ? data.resultados : []).forEach((r) => {
    const x = nuevos.items.find((i) => i.id === r.id);
    if (!x || x.estado !== 'pendiente') return;
    if (r.estado === 'creado' || r.estado === 'existe' || r.estado === 'error') {
      x.estado = r.estado;
      x.motivo = r.motivo || '';
      if (r.nombre) x.nombreCaja = r.nombre;
      if (r.estado === 'creado') entraron++;
      if (r.estado === 'existe' && r.nombre) listaPrecios.mapa.delete(x.code.toLowerCase()); // la lista de la caja trae el nombre bueno
    } else {
      x.enviando = false;
      x.motivo = r.motivo || '';
    }
    if (listoDe && listoDe.id === x.id) {
      listoDe.estado = x.estado;
      listoDe.motivo = x.motivo;
      listoDe.nombreCaja = x.nombreCaja;
      listoDe.enviando = false;
      pintarListo();
    }
  });
  nuevos.guardar();
  if (entraron && !pila.includes('nuevo-listo')) mostrarToast(entraron === 1 ? 'Un producto nuevo entró a la caja' : `${entraron} productos nuevos entraron a la caja`, 3000);
  if (entraron) pedirLista();
  else if (nuevos.pendientes().length) setTimeout(pasarProductos, 500);
}
setInterval(pasarProductos, 30 * 1000);

// =============================================================
// APARTADO "RELLENAR INVENTARIO"
// Cuando llega mercancía se escanea cada producto, se dice cuántas llegaron
// (y si el costo cambió) y se manda el pedido a la caja, que suma las unidades.
// Sin conexión el pedido queda guardado y se manda solo al volver.
// Cada pedido lleva un id: la caja nunca lo suma dos veces.
// =============================================================
const CLAVE_APARTADO = 'nuno_lector_apartado';
const CLAVE_PEDIDO = 'nuno_lector_pedido';
const CLAVE_ENTRADAS = 'nuno_lector_entradas';
var apartado = localStorage.getItem(CLAVE_APARTADO) === 'rellenar' ? 'rellenar' : 'vender';
var cajaRecibeEntradas = false;

const pedido = { proveedor: '', items: [] }; // items: {code, nombre, precio, stock?, costoAntes?, costo?, cantidad, falta?}
try {
  const d = JSON.parse(localStorage.getItem(CLAVE_PEDIDO) || 'null');
  if (d && Array.isArray(d.items)) {
    pedido.proveedor = String(d.proveedor || '').slice(0, 80);
    pedido.items = d.items.filter((x) => x && x.code).slice(0, 80);
  }
} catch (e) {}
function guardarPedido() {
  try { localStorage.setItem(CLAVE_PEDIDO, JSON.stringify(pedido)); } catch (e) {}
}

const entradas = {
  items: [], // {id, proveedor, items: [{code, nombre, cantidad, costo?}], ts, estado: pendiente|sumada|repetida|error, filas?, motivo?}
  cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE_ENTRADAS) || '[]');
      this.items = Array.isArray(d) ? d.filter((x) => x && x.id && Array.isArray(x.items)).slice(0, 30) : [];
    } catch (e) {
      this.items = [];
    }
  },
  guardar() {
    try { localStorage.setItem(CLAVE_ENTRADAS, JSON.stringify(this.items.slice(0, 30))); } catch (e) {}
  },
  pendientes() {
    return this.items.filter((x) => x.estado === 'pendiente');
  },
};
entradas.cargar();

const COLORES_INI = ['#006a61', '#7c3aed', '#c2410c', '#0369a1', '#be185d', '#4d7c0f', '#b45309', '#0e1c2e'];
function iniDe(x) {
  const nombre = String(x.nombre || x.code || '?').trim();
  let h = 0;
  for (const c of String(x.code)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="r-ini" style="background:${COLORES_INI[h % COLORES_INI.length]}">${escapar(nombre.charAt(0).toUpperCase() || '?')}</span>`;
}
const unidades = (n) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`;
const buenos = () => pedido.items.filter((x) => !x.falta);

// ---------- pestañas ----------
function ponerApartado(cual, sinVibrar) {
  apartado = cual === 'rellenar' ? 'rellenar' : 'vender';
  try { localStorage.setItem(CLAVE_APARTADO, apartado); } catch (e) {}
  viewScanner.classList.toggle('rellenar', apartado === 'rellenar');
  document.querySelectorAll('#apartados button').forEach((b) => {
    const si = b.dataset.apartado === apartado;
    b.classList.toggle('si', si);
    b.setAttribute('aria-selected', String(si));
  });
  if (apartado === 'rellenar') {
    $('globo-rellenar').hidden = true;
    try { localStorage.setItem('nuno_globo_rellenar', '1'); } catch (e) {}
  }
  if (!sinVibrar) vibrar(10);
  pintarRellenar();
  barrasDeArriba();
  if (Date.now() >= avisoHasta) aviso(textoAvisoBase());
}
document.querySelectorAll('#apartados button').forEach((b) => b.addEventListener('click', () => ponerApartado(b.dataset.apartado)));
$('globo-ok').addEventListener('click', () => {
  $('globo-rellenar').hidden = true;
  try { localStorage.setItem('nuno_globo_rellenar', '1'); } catch (e) {}
});
if (!localStorage.getItem('nuno_globo_rellenar') && apartado === 'vender') $('globo-rellenar').hidden = false;

// ---------- la tira de abajo ----------
function pintarRellenar(codeNuevo) {
  const lista = pedido.items;
  const u = buenos().reduce((a, x) => a + x.cantidad, 0);
  const r = $('rell-resumen');
  r.classList.toggle('vacio', !lista.length);
  r.textContent = lista.length ? `Ver pedido y mandar · +${u}` : 'Escanea lo que llegó';
  $('rell-filas').innerHTML = lista.length
    ? lista.slice().reverse().map((x) => {
      if (x.falta) {
        return `<div class="rfila no${x.code === codeNuevo ? ' nueva' : ''}">${iniDe({ code: x.code, nombre: '!' })}<div><b class="mono">${escapar(x.code)}</b><small>No está en la caja</small></div><button type="button" class="mas" data-crear="${escapar(x.code)}">Crearlo</button></div>`;
      }
      const sub = Number.isFinite(x.stock) ? `Había ${x.stock} · quedarán ${x.stock + x.cantidad}` : `Se suman ${unidades(x.cantidad)}`;
      return `<div class="rfila${x.code === codeNuevo ? ' nueva' : ''}" data-editar="${escapar(x.code)}">${iniDe(x)}<div><b>${escapar(x.nombre)}</b><small>${sub}</small></div><span class="mas">+${x.cantidad}</span></div>`;
    }).join('')
    : '<p class="tira-vacia">Escanea cada producto que llegó y di cuántas unidades trajeron. Al final lo mandas a la caja.</p>';
  if (pila.includes('rell-pedido')) pintarPedido();
}
$('rell-filas').addEventListener('click', (e) => {
  const crear = e.target.closest('[data-crear]');
  if (crear) return abrirFormularioNuevo(crear.dataset.crear, true);
  const fila = e.target.closest('[data-editar]');
  if (!fila) return;
  const x = pedido.items.find((i) => i.code === fila.dataset.editar);
  if (x) abrirHojaRellenar(x);
});
$('rell-cab').addEventListener('click', () => {
  if (!pedido.items.length) return mostrarToast('Primero escanea lo que llegó');
  abrir('rell-pedido', pintarPedido);
});

function quitarFaltante(code) {
  const i = pedido.items.findIndex((x) => x.falta && x.code === code);
  if (i === -1) return;
  pedido.items.splice(i, 1);
  guardarPedido();
  pintarRellenar();
}

// ---------- leer un código ----------
let leyendoRellenar = false;
async function leerParaRellenar(code) {
  if (leyendoRellenar) return;
  leyendoRellenar = true;
  flashLaserSuccess();
  try {
    let producto;
    if (conectadoConCaja()) {
      const r = await scannerEngine.lookup(code);
      if (r && 'producto' in r) producto = r.producto; // null = no existe
    }
    if (producto === undefined) {
      const guardado = listaPrecios.buscar(code);
      if (guardado) producto = { nombre: guardado.nombre, precio: guardado.precio };
      else if (listaPrecios.mapa.size) producto = null;
    }
    const ya = pedido.items.find((x) => x.code === code);
    if (producto === null) {
      scannerEngine.playScannerBeep('mal');
      if (!ya) {
        pedido.items.push({ code, falta: true, cantidad: 0 });
        guardarPedido();
      }
      pintarRellenar(code);
      aviso(`No está en la caja · toca "Crearlo" abajo`, 'no', 3600);
      return;
    }
    if (producto === undefined) {
      scannerEngine.playScannerBeep('mal');
      aviso('Sin lista de precios: conecta una vez con la caja', 'espera', 3600);
      return;
    }
    scannerEngine.playScannerBeep();
    const datos = {
      code,
      nombre: producto.nombre || code,
      precio: Number(producto.precio) || 0,
      ...(Number.isFinite(Number(producto.stock)) && producto.stock !== undefined ? { stock: Number(producto.stock) } : ya && Number.isFinite(ya.stock) ? { stock: ya.stock } : {}),
      ...(Number(producto.costo) > 0 ? { costoAntes: Number(producto.costo) } : ya && ya.costoAntes ? { costoAntes: ya.costoAntes } : {}),
    };
    abrirHojaRellenar(datos);
  } finally {
    leyendoRellenar = false;
  }
}

// ---------- hoja "¿Cuántas llegaron?" ----------
let rh = null;
function abrirHojaRellenar(datos) {
  const ya = pedido.items.find((x) => x.code === datos.code && !x.falta);
  rh = { ...datos, cantidad: 1, yaHay: ya ? ya.cantidad : 0 };
  $('rell-ini').outerHTML = iniDe(rh).replace('class="r-ini"', 'class="r-ini" id="rell-ini"');
  $('rell-nombre').textContent = rh.nombre;
  $('rell-codigo').textContent = rh.code;
  $('rell-hay').textContent = Number.isFinite(rh.stock) ? unidades(rh.stock) : '—';
  $('rell-precio').textContent = rh.precio ? pesos(rh.precio) : '—';
  $('rell-ya').hidden = !rh.yaHay;
  $('rell-ya').textContent = rh.yaHay ? `Ya anotaste ${unidades(rh.yaHay)} de este producto. Lo que pongas aquí se suma.` : '';
  $('rell-tag-txt').textContent = rh.yaHay ? 'Ya está en el pedido' : 'Ya está en la caja';
  $('rell-tag').classList.toggle('lista', !!rh.yaHay);
  $('rell-costo').value = ya && ya.costo ? conPuntos(String(ya.costo)) : '';
  $('rell-costo-antes').innerHTML = rh.costoAntes ? `Antes<br><b class="mono">${pesos(rh.costoAntes)}</b>` : '';
  pintarHoja();
  abrir('rell-hoja');
}
function pintarHoja() {
  if (!rh) return;
  $('rell-cant').value = String(rh.cantidad);
  document.querySelectorAll('#rell-atajos button').forEach((b) => b.classList.toggle('si', Number(b.dataset.n) === rh.cantidad));
  const total = rh.yaHay + rh.cantidad;
  $('rell-quedan').textContent = Number.isFinite(rh.stock) ? `${rh.stock} → ${rh.stock + total}` : `+${total}`;
  $('rell-sumar').disabled = rh.cantidad < 1;
}
function cambiarCantidad(n) {
  if (!rh) return;
  rh.cantidad = Math.max(1, Math.min(9999, Math.round(n) || 1));
  vibrar(10);
  pintarHoja();
}
$('rell-menos').addEventListener('click', () => cambiarCantidad(rh.cantidad - 1));
$('rell-mas').addEventListener('click', () => cambiarCantidad(rh.cantidad + 1));
$('rell-atajos').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) cambiarCantidad(Number(b.dataset.n));
});
$('rell-cant').addEventListener('input', () => {
  if (!rh) return;
  const v = soloDigitos($('rell-cant').value).slice(0, 4);
  rh.cantidad = Math.min(9999, Number(v) || 0);
  if (v !== $('rell-cant').value) $('rell-cant').value = v;
  const total = rh.yaHay + rh.cantidad;
  $('rell-quedan').textContent = Number.isFinite(rh.stock) ? `${rh.stock} → ${rh.stock + total}` : `+${total}`;
  document.querySelectorAll('#rell-atajos button').forEach((b) => b.classList.toggle('si', Number(b.dataset.n) === rh.cantidad));
  $('rell-sumar').disabled = rh.cantidad < 1;
});
$('rell-cant').addEventListener('blur', () => { if (rh && rh.cantidad < 1) cambiarCantidad(1); });
$('rell-costo').addEventListener('input', (e) => { e.target.value = conPuntos(e.target.value).slice(0, 13); });
$('rell-hoja-fondo').addEventListener('click', () => cerrar('rell-hoja'));
$('rell-sumar').addEventListener('click', () => {
  if (!rh || rh.cantidad < 1) return;
  const costo = Number(soloDigitos($('rell-costo').value)) || 0;
  let x = pedido.items.find((i) => i.code === rh.code && !i.falta);
  if (!x) {
    x = { code: rh.code, nombre: rh.nombre, precio: rh.precio, cantidad: 0 };
    pedido.items.push(x);
  } else {
    // va al final: es lo último que se tocó
    pedido.items.splice(pedido.items.indexOf(x), 1);
    pedido.items.push(x);
  }
  x.nombre = rh.nombre;
  x.precio = rh.precio;
  if (Number.isFinite(rh.stock)) x.stock = rh.stock;
  if (rh.costoAntes) x.costoAntes = rh.costoAntes;
  if (costo > 0) x.costo = costo;
  x.cantidad = Math.min(9999, x.cantidad + rh.cantidad);
  guardarPedido();
  const n = rh.cantidad;
  const nombre = rh.nombre;
  rh = null;
  cerrar('rell-hoja');
  pintarRellenar(x.code);
  aviso(`${svgIcono('check', 16, 2.4)} +${n} · ${escapar(nombre)}`, 'ok', 2600, true);
});

// ---------- pantalla "Pedido de hoy" ----------
function pintarPedido() {
  $('rellp-proveedor').value = pedido.proveedor;
  const lista = pedido.items.slice().reverse();
  $('rellp-lista').innerHTML = lista.length
    ? lista.map((x) => {
      if (x.falta) {
        return `<div class="rp-fila no">${iniDe({ code: x.code, nombre: '!' })}<div><b>${escapar(x.code)}</b><small>No está en la caja · no se manda</small></div><div><button type="button" class="rp-crear" data-crear="${escapar(x.code)}">${svgIcono('mas', 15, 2.6)} Crearlo</button><button type="button" class="rp-quitar" data-quitar="${escapar(x.code)}">Quitar</button></div></div>`;
      }
      const sub = [Number.isFinite(x.stock) ? `Había ${x.stock}` : '', x.costo ? `costo ${pesos(x.costo)}` : x.costoAntes ? `costo ${pesos(x.costoAntes)}` : ''].filter(Boolean).join(' · ');
      return `<div class="rp-fila">${iniDe(x)}<div><b>${escapar(x.nombre)}</b><small>${sub || escapar(x.code)}</small></div><div class="rp-mini"><button type="button" data-menos="${escapar(x.code)}" aria-label="Una menos">${svgIcono('menos')}</button><b>${x.cantidad}</b><button type="button" data-mas="${escapar(x.code)}" aria-label="Una más">${svgIcono('mas')}</button></div></div>`;
    }).join('')
    : '<p class="rp-vacio">El pedido está vacío.</p>';
  const b = buenos();
  const u = b.reduce((a, x) => a + x.cantidad, 0);
  const conCosto = b.filter((x) => x.costo || x.costoAntes);
  const plata = conCosto.reduce((a, x) => a + x.cantidad * (x.costo || x.costoAntes), 0);
  $('rellp-total').innerHTML = `<div><span>Productos</span><b>${b.length}</b></div><div><span>Unidades</span><b>${u}</b></div><div><span>Costo</span><b>${conCosto.length ? pesos(plata) : '—'}</b></div>`;
  $('rellp-mandar').disabled = !b.length;
}
$('rellp-lista').addEventListener('click', (e) => {
  const crear = e.target.closest('[data-crear]');
  if (crear) return abrirFormularioNuevo(crear.dataset.crear, true);
  const quitar = e.target.closest('[data-quitar]');
  if (quitar) return quitarFaltante(quitar.dataset.quitar);
  const b = e.target.closest('[data-menos],[data-mas]');
  if (!b) return;
  const code = b.dataset.menos || b.dataset.mas;
  const x = pedido.items.find((i) => i.code === code && !i.falta);
  if (!x) return;
  x.cantidad += b.dataset.mas ? 1 : -1;
  if (x.cantidad <= 0) pedido.items.splice(pedido.items.indexOf(x), 1);
  x.cantidad = Math.min(9999, Math.max(0, x.cantidad));
  vibrar(10);
  guardarPedido();
  pintarRellenar();
});
$('rellp-proveedor').addEventListener('input', (e) => {
  pedido.proveedor = e.target.value.slice(0, 80);
  guardarPedido();
});
$('rellp-atras').addEventListener('click', () => cerrar('rell-pedido'));
$('rellp-vaciar').addEventListener('click', () => {
  if (!pedido.items.length) return;
  if (!confirm('¿Vaciar el pedido? Se borra lo que anotaste (no se manda nada a la caja).')) return;
  pedido.items = [];
  pedido.proveedor = '';
  guardarPedido();
  pintarRellenar();
  cerrar('rell-pedido');
});
$('rellp-mandar').addEventListener('click', () => {
  const b = buenos();
  if (!b.length) return;
  const faltan = pedido.items.length - b.length;
  if (faltan && !confirm(`${faltan === 1 ? 'Un código no está' : `${faltan} códigos no están`} en la caja y no se ${faltan === 1 ? 'manda' : 'mandan'}. Puedes crearlos después. ¿Mandar el resto?`)) return;
  const e = {
    id: nuevoId(),
    proveedor: pedido.proveedor.trim(),
    items: b.map((x) => ({ code: x.code, nombre: x.nombre, cantidad: x.cantidad, ...(x.stock !== undefined ? { stock: x.stock } : {}), ...(x.costo ? { costo: x.costo } : {}) })),
    ts: Date.now(),
    estado: 'pendiente',
    enviando: conectadoConCaja(),
  };
  entradas.items.unshift(e);
  entradas.guardar();
  pedido.items = pedido.items.filter((x) => x.falta); // los que faltan se quedan para crearlos
  pedido.proveedor = '';
  guardarPedido();
  pintarRellenar();
  listoEntrada = e;
  pintarListoEntrada();
  cerrar('rell-pedido');
  setTimeout(() => abrir('rell-listo'), 80);
  pasarEntradas();
});

// ---------- mandar a la caja ----------
let listoEntrada = null;
let entradaEnCamino = null;
let relojEntradaVieja = null;

function pasarEntradas() {
  if (entradaEnCamino) return;
  const lista = entradas.pendientes();
  if (!lista.length) return;
  const parar = (vieja) => {
    if (listoEntrada && listoEntrada.estado === 'pendiente' && listoEntrada.enviando) {
      listoEntrada.enviando = false;
      listoEntrada.cajaVieja = !!vieja;
      pintarListoEntrada();
    }
  };
  if (!cajaRecibeEntradas) {
    if (!conectadoConCaja()) return parar(false);
    scannerEngine.send({ type: 'FORM_REQUEST' });
    if (!relojEntradaVieja) {
      relojEntradaVieja = setTimeout(() => {
        relojEntradaVieja = null;
        if (!cajaRecibeEntradas) parar(conectadoConCaja());
      }, 4000);
    }
    return;
  }
  const x = lista[lista.length - 1]; // el más viejo primero
  const ok = scannerEngine.send({
    type: 'ENTRADA',
    entrada: { id: x.id, proveedor: x.proveedor, ts: x.ts, items: x.items.map((i) => ({ code: i.code, cantidad: i.cantidad, ...(i.costo ? { costo: i.costo } : {}) })) },
  });
  if (!ok) return parar(false);
  entradaEnCamino = setTimeout(() => {
    entradaEnCamino = null;
    parar(false);
  }, 12000);
}

function recibirEntradaAck(data) {
  const r = data && data.resultado;
  if (!r || typeof r.id !== 'string') return;
  clearTimeout(entradaEnCamino);
  entradaEnCamino = null;
  const x = entradas.items.find((i) => i.id === r.id);
  if (!x || x.estado !== 'pendiente') return;
  if (['sumada', 'repetida', 'error'].includes(r.estado)) {
    x.estado = r.estado;
    x.filas = Array.isArray(r.filas) ? r.filas.slice(0, 80) : [];
    x.motivo = r.motivo || '';
  } else {
    x.motivo = r.motivo || '';
  }
  x.enviando = false;
  entradas.guardar();
  if (listoEntrada && listoEntrada.id === x.id) {
    Object.assign(listoEntrada, x);
    pintarListoEntrada();
  }
  if (x.estado === 'sumada' && !pila.includes('rell-listo')) {
    const u = (x.filas || []).filter((f) => !f.error).reduce((a, f) => a + (Number(f.llegaron) || 0), 0);
    mostrarToast(`Se sumaron ${unidades(u)} al inventario`, 3000);
  }
  if (x.estado !== 'pendiente' && entradas.pendientes().length) setTimeout(pasarEntradas, 500);
}
setInterval(pasarEntradas, 30 * 1000);

// ---------- pantalla "Listo" ----------
function pintarListoEntrada() {
  const x = listoEntrada;
  if (!x) return;
  const estado = x.estado === 'pendiente' ? (x.enviando ? 'enviando' : x.cajaVieja ? 'vieja' : 'espera') : x.estado;
  const filasCaja = Array.isArray(x.filas) && x.filas.length ? x.filas : null;
  const sumadas = filasCaja ? filasCaja.filter((f) => !f.error).reduce((a, f) => a + (Number(f.llegaron) || 0), 0) : 0;
  const total = x.items.reduce((a, i) => a + i.cantidad, 0);
  const textos = {
    enviando: ['Mandando a la caja…', 'Un momento: la caja está sumando las unidades.', 'reloj', 'espera'],
    espera: ['Quedó guardado en el celular', 'No hay conexión con la caja. Se suma solo cuando el celular se vuelva a conectar.', 'reloj', 'espera'],
    vieja: ['Quedó guardado en el celular', 'La caja está conectada pero tiene una versión vieja que no sabe sumar mercancía. Instala la versión nueva en el computador de la caja y entra solo.', 'reloj', 'espera'],
    sumada: [`¡Se sumaron ${unidades(sumadas)}!`, `Ya están en el inventario de la caja${x.proveedor ? ` · ${x.proveedor}` : ''}.`, 'check', ''],
    repetida: ['Este pedido ya estaba sumado', 'La caja ya lo tenía. No se sumó dos veces.', 'check', ''],
    error: ['No se pudo sumar', x.motivo || 'La caja no lo aceptó.', 'cerrar', 'existe'],
  }[estado];
  $('rl-titulo').textContent = textos[0];
  $('rl-sub').textContent = textos[1];
  $('rl-icono').className = `l-ok ${textos[3]}`;
  $('rl-icono').innerHTML = svgIcono(textos[2], 40, 2.6);
  $('rl-filas').innerHTML = filasCaja
    ? filasCaja.map((f) => {
      const item = x.items.find((i) => i.code === f.code) || {};
      const nombre = f.nombre || item.nombre || f.code;
      if (f.error) return `<div class="rl-r no"><b>${escapar(nombre)}</b><span>${escapar(f.error)}</span></div>`;
      const cambio = Number.isFinite(f.antes) && Number.isFinite(f.ahora) ? `${f.antes} → ${f.ahora} ` : '';
      return `<div class="rl-r"><b>${escapar(nombre)}</b><span>${cambio}<em>+${f.llegaron}</em></span></div>`;
    }).join('')
    : x.items.map((i) => `<div class="rl-r"><b>${escapar(i.nombre || i.code)}</b><span><em>+${i.cantidad}</em></span></div>`).join('');
  $('rl-total').textContent = unidades(filasCaja && estado === 'sumada' ? sumadas : total);
  $('rl-sinred').hidden = !['enviando', 'espera', 'vieja'].includes(estado);
}
$('rl-seguir').addEventListener('click', () => {
  listoEntrada = null;
  cerrar('rell-listo');
});

ponerApartado(apartado, true);


// =============================================================
// ENTRAR CON USUARIO Y PIN
// La página web lo pide en cada conexión; la app solo la primera vez
// (la caja le da una llave propia, que se puede quitar desde el computador).
// =============================================================
const leerLlave = () => localStorage.getItem('nuno_llave_caja') || '';
const guardarLlave = (llave) => localStorage.setItem('nuno_llave_caja', llave);
const borrarLlave = () => localStorage.removeItem('nuno_llave_caja');
const nombreEquipo = () => {
  const m = /Android [^;)]*; ([^;)]+)/.exec(navigator.userAgent || '');
  return m ? m[1].replace(/ Build.*$/, '').trim().slice(0, 40) : 'Celular';
};

function pedirEntrada() {
  const hoja = $('entrar-hoja');
  if (!hoja) return;
  $('entrar-error').textContent = '';
  $('entrar-pin').value = '';
  $('entrar-boton').disabled = false;
  $('entrar-estado').textContent = scannerEngine.pcOnline === false ? 'La caja está apagada: cuando la prendan podrás entrar.' : `Conectado por ${scannerEngine.connectionLabel()}`;
  if (!pila.includes('entrar-hoja')) abrir('entrar-hoja');
  setTimeout(() => ($('entrar-usuario').value ? $('entrar-pin') : $('entrar-usuario')).focus(), 250);
}

// Si la caja se apaga, la app se puede seguir usando con lo guardado: no se deja la hoja atravesada
function soltarEntrada() {
  if (!ES_WEB && pila.includes('entrar-hoja')) cerrar('entrar-hoja');
}

function entradaLista(nombre, callada) {
  $('entrar-pin').value = '';
  if (pila.includes('entrar-hoja')) cerrar('entrar-hoja');
  if (!callada) mostrarToast(nombre ? `Hola, ${nombre}. Ya estás conectado.` : 'Ya estás conectado.');
}

function entradaFallo(motivo) {
  $('entrar-boton').disabled = false;
  $('entrar-pin').value = '';
  $('entrar-error').textContent = motivo || 'Usuario o PIN incorrecto.';
  $('entrar-pin').focus();
}

if ($('entrar-form')) {
  if (!ES_WEB) $('entrar-porque').textContent = 'Solo se pide esta vez: la caja le da permiso a este celular y después entra solo.';
  // Solo el usuario se recuerda (nunca el PIN)
  $('entrar-usuario').value = localStorage.getItem('nuno_web_usuario') || '';
  $('entrar-pin').addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  });
  $('entrar-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const usuario = $('entrar-usuario').value.trim();
    const pin = $('entrar-pin').value.trim();
    if (!usuario) return $('entrar-usuario').focus();
    if (!/^\d{4}$/.test(pin)) {
      $('entrar-error').textContent = 'El PIN tiene 4 números.';
      return $('entrar-pin').focus();
    }
    localStorage.setItem('nuno_web_usuario', usuario);
    $('entrar-error').textContent = '';
    if (!scannerEngine.send({ type: 'LOGIN', usuario, pin, id: nuevoId(), ...(ES_WEB ? {} : { recordar: true, equipo: nombreEquipo() }) })) {
      $('entrar-error').textContent = 'No hay conexión con la caja. Intenta otra vez en un momento.';
      return;
    }
    $('entrar-boton').disabled = true;
    setTimeout(() => { if (pila.includes('entrar-hoja')) $('entrar-boton').disabled = false; }, 4000);
  });
}
