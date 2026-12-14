/**
 * LAN-Scanner HID - NUNO Pet Shop POS Edition
 * Motor de Escaneo Móvil de Ultra-Baja Latencia
 * Diseño inspirado en Proreader con paleta de marca oficial NUNO
 */

class ScannerEngine {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.lastCode = null;
    this.lastScanTime = 0;
    this.COOLDOWN_MS = 1500; // Bloquea duplicado del mismo producto por 1.5s
    this.isTriggerActive = false; // Estado del gatillo inteligente de un toque
    this.triggerAutoCancelTimeout = null;
    this.mode = 'TRIGGER'; // 'TRIGGER' | 'CONTINUOUS'
    this.audioCtx = null;
    this.soundEnabled = true;
    this.currentSuffix = 'enter';
    this.history = [];
    this.scanCount = 0;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.pendingQueue = [];
    this.latency = 0;
    this.isUsbConnection = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    this.connectWebSocket();
  }

  // Compatibilidad con código previo
  get isTriggerPressed() {
    return this.isTriggerActive;
  }
  set isTriggerPressed(val) {
    this.isTriggerActive = !!val;
  }

  // Arma el lector para buscar hasta encontrar código
  armTrigger() {
    this.isTriggerActive = true;
    updateTriggerUI(true);
    if (navigator.vibrate) navigator.vibrate(25);
    this.playScannerBeep();

    if (this.triggerAutoCancelTimeout) {
      clearTimeout(this.triggerAutoCancelTimeout);
    }
    // Timeout de seguridad (25s) si se deja desatendido
    this.triggerAutoCancelTimeout = setTimeout(() => {
      if (this.mode === 'TRIGGER' && this.isTriggerActive) {
        console.log('[TRIGGER] Auto-cancelando búsqueda por inactividad (25s)...');
        this.disarmTrigger('timeout');
      }
    }, 25000);
  }

  // Desarma el lector tras leer producto o cancelar
  disarmTrigger(reason = 'scan') {
    this.isTriggerActive = false;
    if (this.triggerAutoCancelTimeout) {
      clearTimeout(this.triggerAutoCancelTimeout);
      this.triggerAutoCancelTimeout = null;
    }
    updateTriggerUI(false);
    if (reason === 'cancel' && navigator.vibrate) {
      navigator.vibrate([15, 30, 15]);
    }
  }

  // Alterna búsqueda con un solo toque
  toggleTrigger() {
    if (this.mode === 'CONTINUOUS') {
      this.playScannerBeep();
      return;
    }
    if (this.isTriggerActive) {
      this.disarmTrigger('cancel');
    } else {
      this.armTrigger();
    }
  }

  // Sintetizador de Beep de Pistola Lectora POS (2400Hz onda cuadrada de 80ms)
  playScannerBeep() {
    if (!this.soundEnabled) return;
    try {
      if (!this.audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          this.audioCtx = new AudioContextClass();
        }
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      if (this.audioCtx) {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(2400, this.audioCtx.currentTime);

        gain.gain.setValueAtTime(0.18, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.08);

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start();
        osc.stop(this.audioCtx.currentTime + 0.08);
      }

      if (navigator.vibrate) {
        navigator.vibrate(40);
      }
    } catch (e) {
      console.warn('Audio/Vibración no disponible aún:', e);
    }
  }

  // Solo se usa en el modo "Vincular con la caja" (Ajustes). El lector normal nunca vincula.
  isPairingCode(text) {
    if (!text) return false;
    const s = String(text).trim().toLowerCase();

    // 0. Relay propio (Cloudflare Workers): https://<relay>/phone/<sala>?pair=nuno
    if (/^https?:\/\/[^/]+\/phone\/[a-f0-9]{32}/.test(s)) {
      return true;
    }

    // 1. Firma explícita de vinculación de la caja NUNO
    if (s.includes('pair=nuno') || s.includes('nuno_pos') || s.includes('#nuno')) {
      return true;
    }

    // 2. Túnel oficial de Cloudflare generado por el ejecutable de PC de la tienda
    if (s.includes('.trycloudflare.com')) {
      return true;
    }

    // 3. Puerto 8443 en red local o localhost
    if (s.includes(':8443') && (s.includes('192.168.') || s.includes('10.') || s.includes('172.') || s.includes('localhost') || s.includes('127.0.0.1'))) {
      return true;
    }

    return false;
  }

  // Devuelve true si el QR era válido y se vinculó la caja
  handlePairingQr(qrText) {
    try {
      const noScheme = qrText.trim().replace(/^https?:\/\//i, '').split(/[?#]/)[0];
      const [host, ...pathParts] = noScheme.split('/');
      const path = pathParts.join('/');
      if (!host) return false;

      // Relay propio: se guarda host + ruta de la sala (vinculación permanente)
      const relayMatch = path.match(/^phone\/([a-f0-9]{32})$/i);
      let target = null;
      if (relayMatch) {
        target = `${host}/phone/${relayMatch[1].toLowerCase()}`;
      } else {
        const isCloudflare = host.includes('.trycloudflare.com');
        const isLocalPos = host.includes(':8443') || host === 'localhost' || host === '127.0.0.1';
        if (isCloudflare || isLocalPos) target = host;
      }
      if (!target) return false;

      localStorage.setItem('lan_scanner_host', target);
      this.wsUrl = resolveWsUrl();
      this.isUsbConnection = !relayMatch && (host.includes('localhost') || host.includes('127.0.0.1'));
      this.pcOnline = true;
      this.failCount = 0;
      flashLaserSuccess();
      this.playScannerBeep();
      updateStatusBadge('connecting', 'Conectando...');
      viewfinderIndicator.textContent = '¡Caja vinculada! Conectando...';
      this.connectWebSocket(true);
      return true;
    } catch (e) {
      console.warn('Error en handlePairingQr:', e);
      return false;
    }
  }

  // Etiqueta del tipo de conexión para el indicador de estado
  connectionLabel() {
    if (this.isUsbConnection) return 'USB';
    if (this.wsUrl && (this.wsUrl.includes('/phone/') || this.wsUrl.includes('trycloudflare.com'))) return 'Internet';
    return 'Wi-Fi';
  }

  // Lector normal: solo productos. Los QR de vinculación se ignoran aquí
  // (se vinculan únicamente desde Ajustes → Vincular con la caja).
  onBarcodeDetected(code, format = 'BARCODE') {
    const clean = String(code).trim();
    if (!clean) return;

    // Cualquier código ES UN PRODUCTO PARA VENDER y debe enviarse a la caja
    if (this.mode === 'TRIGGER' && !this.isTriggerActive) {
      return;
    }

    const now = performance.now();
    // Smart Debounce: Evita duplicar el mismo código si se mantiene en el foco
    if (clean === this.lastCode && (now - this.lastScanTime) < this.COOLDOWN_MS) {
      return;
    }

    this.lastCode = clean;
    this.lastScanTime = now;

    // Feedback visual en la mira láser
    flashLaserSuccess();

    const scanPayload = {
      type: 'SCAN',
      code: clean,
      format: format,
      timestamp: Date.now()
    };

    // Con relay, el socket puede estar abierto pero la caja (PC) apagada: en ese caso se encola
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.pcOnline !== false) {
      this.ws.send(JSON.stringify(scanPayload));
      this.playScannerBeep();
      this.addHistory(clean, format);

      // En modo TRIGGER: al leer bien el código, se detiene de inmediato automáticamente
      if (this.mode === 'TRIGGER') {
        this.disarmTrigger('scan');
      }
    } else {
      // Si la red tuvo micro-corte temporal, encolar el producto y reintentar de inmediato
      console.warn('Micro-corte de red al escanear. Encolando producto para envío inmediato...');
      this.pendingQueue.push(scanPayload);
      this.playScannerBeep();
      this.addHistory(clean, format);
      viewfinderIndicator.textContent = this.pcOnline === false
        ? 'Caja apagada: se enviará al conectarse'
        : 'Enviando producto a la caja...';
      this.connectWebSocket();

      if (this.mode === 'TRIGGER') {
        this.disarmTrigger('scan');
      }
    }
  }

  resendCode(code, format = 'BARCODE') {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'SCAN',
        code: code,
        format: format,
        timestamp: Date.now()
      }));
      this.playScannerBeep();
      flashLaserSuccess();
    }
  }

  addHistory(code, format) {
    this.scanCount++;
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dateStr = now.toISOString().split('T')[0];
    const item = { code, format, time: timeStr, date: dateStr, id: Date.now() };

    this.history.unshift(item);
    if (this.history.length > 50) {
      this.history.pop();
    }

    // Actualizar preview rápido y vista de historial
    updateLastScanCard(item);
    renderHistory(this.history, this.scanCount);
  }

  connectWebSocket(force = false) {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (!this.wsUrl) {
      updateStatusBadge('disconnected', 'Escanear QR de PC');
      viewfinderIndicator.textContent = 'Sin caja vinculada: Ajustes ⚙ → Vincular con la caja';
      return;
    }

    // Si ya está abierto o conectando y no es forzado, no duplicar socket
    if (!force && this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    // Limpiar socket anterior
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try { this.ws.close(); } catch (e) {}
      this.ws = null;
    }

    try {
      updateStatusBadge('connecting', 'Conectando...');
      const socket = new WebSocket(this.wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.failCount = 0;
        this.pcOnline = true; // en relay, el primer PC_STATUS lo corrige si la caja está apagada
        updateStatusBadge('connected', this.connectionLabel());
        viewfinderIndicator.textContent = 'Listo para escanear a la caja';
        this.startPing();
        this.flushPendingQueue();
      };

      socket.onmessage = (event) => {
        if (event.data === 'pong') {
          // Respuesta del relay al keep-alive
          this.lastPongAt = performance.now();
          if (this.relayPingSentAt) {
            this.latency = Math.round(this.lastPongAt - this.relayPingSentAt);
            if (this.pcOnline !== false) {
              updateStatusBadge('connected', `${this.connectionLabel()} • ${this.latency}ms`);
            }
          }
          return;
        }
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'PONG') {
            const rtt = Math.round(performance.now() - data.client_time);
            this.latency = rtt;
            if (this.pcOnline === false) {
              this.pcOnline = true;
              this.flushPendingQueue();
            }
            updateStatusBadge('connected', `${this.connectionLabel()} • ${rtt}ms`);
          } else if (data.type === 'PC_STATUS') {
            // Mensaje del relay: la caja (PC) se conectó o se apagó
            const wasOffline = this.pcOnline === false;
            this.pcOnline = !!data.online;
            if (this.pcOnline) {
              updateStatusBadge('connected', this.connectionLabel());
              if (wasOffline) viewfinderIndicator.textContent = 'Caja conectada: listo para escanear';
              this.flushPendingQueue();
            } else {
              updateStatusBadge('connecting', 'Caja apagada');
              viewfinderIndicator.textContent = 'La caja (PC) no está conectada al relay';
            }
          } else if (data.type === 'CONFIG_SYNC') {
            if (data.suffix) {
              setSuffixUI(data.suffix);
            }
          }
        } catch (err) {}
      };

      socket.onclose = () => {
        if (this.ws === socket) {
          this.stopPing();
          this.failCount = (this.failCount || 0) + 1;
          const isInternetLink = this.wsUrl && this.wsUrl.includes('trycloudflare.com');
          if (isInternetLink && this.failCount >= 4) {
            // Enlace temporal antiguo (trycloudflare): muere al reiniciar el programa del PC.
            // La vinculación por relay es permanente y nunca llega aquí.
            updateStatusBadge('disconnected', 'Enlace caducado');
            viewfinderIndicator.textContent = 'Enlace antiguo caducado: Ajustes ⚙ → Vincular con la caja';
            this.scheduleReconnect(4000);
          } else {
            updateStatusBadge('disconnected', 'Reconectando...');
            viewfinderIndicator.textContent = 'Reconectando a la caja...';
            this.scheduleReconnect(1000);
          }
        }
      };

      socket.onerror = (err) => {
        console.warn('WebSocket error:', err);
        try { socket.close(); } catch (e) {}
      };
    } catch (e) {
      console.error('Fallo iniciando WebSocket:', e);
      this.scheduleReconnect(1500);
    }
  }

  // Envía los productos encolados (micro-cortes o caja apagada)
  flushPendingQueue() {
    if (!this.pendingQueue.length || !this.ws || this.ws.readyState !== WebSocket.OPEN || this.pcOnline === false) {
      return;
    }
    const queue = [...this.pendingQueue];
    this.pendingQueue = [];
    queue.forEach(item => {
      try {
        this.ws.send(JSON.stringify(item));
      } catch (err) {
        this.pendingQueue.push(item);
      }
    });
  }

  scheduleReconnect(delayMs = 1200) {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connectWebSocket();
    }, delayMs);
  }

  isRelayConnection() {
    return !!this.wsUrl && this.wsUrl.includes('/phone/');
  }

  startPing() {
    this.stopPing();

    if (this.isRelayConnection()) {
      // Relay (Cloudflare): "ping" de texto cada 20 s, respondido por Cloudflare sin
      // despertar la sala ni consumir la cuota gratuita. La caja avisa su estado con PC_STATUS.
      this.lastPongAt = performance.now();
      const sendRelayPing = () => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        if (performance.now() - this.lastPongAt > 45000) {
          // Conexión muerta sin cierre (cambio de red, suspensión): forzar reconexión
          try { this.ws.close(); } catch (e) {}
          return;
        }
        this.relayPingSentAt = performance.now();
        try { this.ws.send('ping'); } catch (e) {}
      };
      sendRelayPing();
      this.pingTimer = setInterval(sendRelayPing, 20000);
      return;
    }

    // Wi-Fi local / USB: PING al PC cada 2 s (sin coste, mide la latencia real)
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({
          type: 'PING',
          client_time: performance.now()
        }));
      }
    }, 2000);
  }

  stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  setSuffix(suffix) {
    this.currentSuffix = suffix;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'SET_SUFFIX',
        suffix: suffix
      }));
    }
  }
}

// -------------------------------------------------------------
// CONTROLADOR DE CÁMARA Y DETECCIÓN
// -------------------------------------------------------------
let cameraStream = null;
let videoTrack = null;
let barcodeDetector = null;
let isDetecting = false;
let html5QrScanner = null;
let wakeLock = null;

// Elementos de UI
const videoElem = document.getElementById('camera-video');
const laserBeam = document.getElementById('laser-beam');
const statusBadge = document.getElementById('connection-status');
const statusText = document.getElementById('status-text');
const btnTorch = document.getElementById('btn-torch');
const btnAudio = document.getElementById('btn-audio');
const btnModeToggle = document.getElementById('btn-mode-toggle');
const btnTrigger = document.getElementById('btn-trigger');
const triggerLabel = document.getElementById('trigger-label');
const triggerHint = document.getElementById('trigger-hint');
const viewfinderIndicator = document.getElementById('viewfinder-indicator');
const permissionNotice = document.getElementById('permission-notice');
const btnRequestCam = document.getElementById('btn-request-cam');

// Asistencia de Enfoque y Zoom Macro
const focusRing = document.getElementById('focus-ring');
const btnFocus = document.getElementById('btn-focus');
const btnZoom = document.getElementById('btn-zoom');
const zoomLabel = document.getElementById('zoom-label');
const viewfinderElem = document.getElementById('viewfinder');

const lastScanCard = document.getElementById('last-scan-card');
const lastScanText = document.getElementById('last-scan-text');
const lastScanBadge = document.getElementById('last-scan-badge');

const viewScanner = document.getElementById('view-scanner');
const viewHistory = document.getElementById('view-history');
const navScan = document.getElementById('nav-scan');
const navHistory = document.getElementById('nav-history');
const dockHistoryBadge = document.getElementById('dock-history-badge');
const filterToday = document.getElementById('filter-today');
const filterAll = document.getElementById('filter-all');
const historyList = document.getElementById('history-list');

function getTargetHost() {
  const saved = localStorage.getItem('lan_scanner_host');
  if (saved) return saved;
  if (window.location.host && window.location.protocol !== 'file:') {
    return window.location.host;
  }
  return '';
}

function resolveWsUrl() {
  const host = getTargetHost();
  if (!host) return null;
  // Relay propio: el host guardado ya incluye la ruta de la sala (siempre TLS)
  if (host.includes('/phone/')) return `wss://${host}`;
  const protocol = window.location.protocol === 'http:' ? 'ws:' : 'wss:';
  return `${protocol}//${host}/ws`;
}

function isRelayHost(host) {
  return !!host && host.includes('/phone/');
}

const scannerEngine = new ScannerEngine(resolveWsUrl());

// Modal de Configuración de Host / USB
const hostModal = document.getElementById('host-modal');
const btnHostConfig = document.getElementById('btn-host-config');
const inputHost = document.getElementById('input-host');
const btnSaveHost = document.getElementById('btn-save-host');
const btnSetUsbHost = document.getElementById('btn-set-usb-host');
const btnCloseHostModal = document.getElementById('btn-close-host-modal');

function openHostModal() {
  const savedHost = getTargetHost();
  inputHost.value = isRelayHost(savedHost) ? '' : savedHost;
  if (typeof updateLinkStatus === 'function') updateLinkStatus();
  inputHost.placeholder = 'ej: 192.168.0.15:8443';
  hostModal.classList.add('visible');
}

function closeHostModal() {
  hostModal.classList.remove('visible');
}

btnHostConfig.addEventListener('click', openHostModal);
statusBadge.addEventListener('click', openHostModal);
btnCloseHostModal.addEventListener('click', closeHostModal);

btnSaveHost.addEventListener('click', () => {
  let val = inputHost.value.trim().replace(/^https?:\/\//i, '').split('/')[0].trim();
  if (val) {
    localStorage.setItem('lan_scanner_host', val);
    closeHostModal();
    scannerEngine.wsUrl = resolveWsUrl();
    scannerEngine.isUsbConnection = val.includes('localhost') || val.includes('127.0.0.1');
    if (scannerEngine.ws) scannerEngine.ws.close();
  }
});

btnSetUsbHost.addEventListener('click', () => {
  inputHost.value = 'localhost:8443';
  localStorage.setItem('lan_scanner_host', 'localhost:8443');
  closeHostModal();
  scannerEngine.wsUrl = resolveWsUrl();
  scannerEngine.isUsbConnection = true;
  if (scannerEngine.ws) scannerEngine.ws.close();
});

// En APK nativa (file:), mostrar modal inicial si no hay IP guardada
// (si el onboarding está visible, se abre al terminarlo)
function maybeOpenInitialHostModal() {
  if (window.location.protocol === 'file:' && !localStorage.getItem('lan_scanner_host')) {
    setTimeout(openHostModal, 600);
  }
}
if (!shouldShowOnboarding()) {
  maybeOpenInitialHostModal();
}

// Mantener pantalla encendida
async function requestScreenWakeLock() {
  if ('wakeLock' in navigator) {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    } catch (e) {
      console.warn('WakeLock no disponible:', e);
    }
  }
}

let isCameraStarting = false;
let cameraRestartTimeout = null;
let animFrameId = null;

function stopCamera() {
  console.log('[CAMERA] Deteniendo y liberando cámara...');
  isDetecting = false;
  if (animFrameId) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }

  if (html5QrScanner) {
    try {
      html5QrScanner.stop().catch(() => {});
    } catch (e) {}
  }

  if (cameraStream) {
    try {
      cameraStream.getTracks().forEach(track => {
        try {
          track.stop();
        } catch (e) {}
      });
    } catch (e) {}
    cameraStream = null;
  }
  videoTrack = null;
  isTorchOn = false;
  if (btnTorch) {
    btnTorch.classList.remove('active');
    btnTorch.style.display = 'none';
  }

  if (videoElem) {
    try {
      videoElem.pause();
      videoElem.srcObject = null;
      videoElem.style.transform = '';
    } catch (e) {}
  }
}

// Inicializar cámara trasera de forma segura
async function startCamera() {
  if (isCameraStarting) return;
  isCameraStarting = true;

  try {
    // 1. Asegurar que cualquier sesión previa esté 100% cerrada
    stopCamera();

    permissionNotice.classList.remove('visible');

    const constraints = {
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        advanced: [{ focusMode: "continuous" }]
      },
      audio: false
    };

    cameraStream = await navigator.mediaDevices.getUserMedia(constraints);
    videoElem.srcObject = cameraStream;

    videoTrack = cameraStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        console.warn('[CAMERA] El track de la cámara finalizó. Reiniciando...');
        if (document.visibilityState === 'visible') {
          scheduleCameraRestart(250);
        }
      };
    }

    try {
      await videoElem.play();
    } catch (playErr) {
      console.warn('[CAMERA] Esperando interacción para videoElem.play():', playErr);
    }

    checkTorchSupport();
    checkZoomSupport();
    initBarcodeEngine();
    requestScreenWakeLock();
    console.log('[CAMERA] Cámara lista y escaneando.');
  } catch (err) {
    console.error('Error accediendo a cámara:', err);
    permissionNotice.classList.add('visible');
  } finally {
    isCameraStarting = false;
  }
}

function scheduleCameraRestart(delayMs = 200) {
  if (cameraRestartTimeout) {
    clearTimeout(cameraRestartTimeout);
  }
  cameraRestartTimeout = setTimeout(() => {
    if (document.visibilityState !== 'hidden') {
      startCamera();
    }
  }, delayMs);
}

// Manejo de cambio de visibilidad (cambio de app, bloqueo de pantalla)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    console.log('[LIFECYCLE] App en segundo plano -> Liberando cámara...');
    stopCamera();
  } else if (document.visibilityState === 'visible') {
    console.log('[LIFECYCLE] App en primer plano -> Reactivando cámara y conexión...');
    requestScreenWakeLock();
    scheduleCameraRestart(200);
    if (typeof scannerEngine !== 'undefined' && scannerEngine) {
      if (!scannerEngine.ws || scannerEngine.ws.readyState !== WebSocket.OPEN) {
        scannerEngine.connectWebSocket();
      }
    }
  }
});

// Hooks invocados por MainActivity de Android nativo
window.onAppBackground = function() {
  console.log('[NATIVE] onAppBackground -> Liberando hardware...');
  stopCamera();
};

window.onAppForeground = function() {
  console.log('[NATIVE] onAppForeground -> Restaurando cámara y conexión...');
  requestScreenWakeLock();
  scheduleCameraRestart(200);
  if (typeof scannerEngine !== 'undefined' && scannerEngine) {
    if (!scannerEngine.ws || scannerEngine.ws.readyState !== WebSocket.OPEN) {
      scannerEngine.connectWebSocket();
    }
  }
};

window.addEventListener('pagehide', () => stopCamera());
window.addEventListener('pageshow', () => scheduleCameraRestart(200));

function checkTorchSupport() {
  if (videoTrack) {
    const capabilities = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
    if (capabilities.torch) {
      btnTorch.style.display = 'flex';
    } else {
      btnTorch.style.display = 'none';
    }
  }
}

let isTorchOn = false;
async function toggleTorch() {
  if (videoTrack) {
    try {
      isTorchOn = !isTorchOn;
      await videoTrack.applyConstraints({
        advanced: [{ torch: isTorchOn }]
      });
      btnTorch.classList.toggle('active', isTorchOn);
    } catch (e) {
      console.warn('Error en linterna:', e);
    }
  }
}

// Motor de Detección 1D / 2D
async function initBarcodeEngine() {
  if ('BarcodeDetector' in window) {
    try {
      const supportedFormats = await window.BarcodeDetector.getSupportedFormats();
      const targetFormats = [
        'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e',
        'itf', 'qr_code', 'data_matrix'
      ].filter(fmt => supportedFormats.includes(fmt));

      barcodeDetector = new window.BarcodeDetector({
        formats: targetFormats.length ? targetFormats : supportedFormats
      });

      console.log('BarcodeDetector nativo activado:', targetFormats);
      startNativeDetectionLoop();
      return;
    } catch (e) {
      console.warn('Fallo en BarcodeDetector nativo:', e);
    }
  }

  startHtml5QrCodeFallback();
}

function startNativeDetectionLoop() {
  isDetecting = true;
  if (animFrameId) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }

  async function detectFrame() {
    if (!isDetecting) return;

    if (videoElem && videoElem.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const isConnected = scannerEngine.ws && scannerEngine.ws.readyState === WebSocket.OPEN;
      if (isConnected && !pairingMode && scannerEngine.mode === 'TRIGGER' && !scannerEngine.isTriggerActive) {
        if (isDetecting) animFrameId = requestAnimationFrame(detectFrame);
        return;
      }

      try {
        if (barcodeDetector) {
          const barcodes = await barcodeDetector.detect(videoElem);
          if (barcodes && barcodes.length > 0) {
            routeDetections(barcodes);
          }
        }
      } catch (err) {}
    }
    if (isDetecting) {
      animFrameId = requestAnimationFrame(detectFrame);
    }
  }
  animFrameId = requestAnimationFrame(detectFrame);
}

function startHtml5QrCodeFallback() {
  const fallbackContainer = document.getElementById('html5-fallback-scanner');
  if (typeof Html5Qrcode !== 'undefined') {
    fallbackContainer.style.display = 'block';
    videoElem.style.display = 'none';

    html5QrScanner = new Html5Qrcode("html5-fallback-scanner");
    const config = {
      fps: 25,
      qrbox: { width: 300, height: 140 },
      aspectRatio: 1.777778
    };

    html5QrScanner.start(
      { facingMode: "environment" },
      config,
      (decodedText, decodedResult) => {
        const format = decodedResult?.result?.format?.formatName || 'CODE';
        routeDetections([{ rawValue: decodedText, format }]);
      },
      (error) => {}
    ).catch(err => {
      console.error("Html5Qrcode no pudo iniciar:", err);
    });
  }
}

// Confirmación visual de lectura: destello + contracción elástica del marco
let successFlashTimer = null;
function flashLaserSuccess() {
  laserBeam.classList.remove('dormant');
  viewfinderElem.classList.remove('is-success');
  void viewfinderElem.offsetWidth; // reinicia la animación si llegan lecturas seguidas
  viewfinderElem.classList.add('is-success');

  if (successFlashTimer) clearTimeout(successFlashTimer);
  successFlashTimer = setTimeout(() => {
    viewfinderElem.classList.remove('is-success');
    if (scannerEngine.mode === 'TRIGGER' && !scannerEngine.isTriggerActive) {
      laserBeam.classList.add('dormant');
    }
  }, 440);
}

// El estado "buscando" del visor (láser + pulso de esquinas) sigue al láser
new MutationObserver(() => {
  viewfinderElem.classList.toggle('is-scanning', laserBeam.classList.contains('firing'));
}).observe(laserBeam, { attributes: true, attributeFilter: ['class'] });

function updateStatusBadge(state, text) {
  statusBadge.className = `status-badge ${state}`;
  statusText.textContent = text;
}

function updateTriggerUI(active) {
  if (active) {
    btnTrigger.classList.add('armed');
    btnTrigger.classList.remove('pressed');
    laserBeam.classList.remove('dormant');
    laserBeam.classList.add('firing');
    viewfinderIndicator.textContent = 'BUSCANDO CÓDIGO...';
    triggerLabel.textContent = 'BUSCANDO CÓDIGO...';
    triggerHint.textContent = 'Apunta al producto • Toca para cancelar';
  } else {
    btnTrigger.classList.remove('armed');
    btnTrigger.classList.remove('pressed');
    laserBeam.classList.remove('firing');
    if (scannerEngine.mode === 'TRIGGER') {
      laserBeam.classList.add('dormant');
      viewfinderIndicator.textContent = 'Toca para enfocar • Alinea el código';
      triggerLabel.textContent = 'TOCAR PARA ESCANEAR';
      triggerHint.textContent = 'Un toque: busca hasta leer el producto';
    }
  }
}

function updateLastScanCard(item) {
  lastScanText.textContent = item.code;
  lastScanText.classList.remove('is-empty');
  lastScanBadge.textContent = 'ENVIADO';
  lastScanCard.classList.add('is-sent');
  const lastScanTime = document.getElementById('last-scan-time');
  if (lastScanTime) lastScanTime.textContent = '· ' + item.time;

  // Pequeña animación de pulso
  lastScanCard.classList.remove('pop');
  void lastScanCard.offsetWidth;
  lastScanCard.classList.add('pop');
}

let activeFilter = 'today';
let lastRenderedTopId = null;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

const BARCODE_ICON = '<svg viewBox="0 0 24 24"><path d="M4 6h2v12H4zm3 0h1v12H7zm3 0h2v12h-2zm3 0h3v12h-3zm4 0h1v12h-1zm2 0h2v12h-2z"/></svg>';

function renderHistory(items, totalCount) {
  dockHistoryBadge.hidden = !totalCount;
  if (dockHistoryBadge.textContent !== String(totalCount)) {
    dockHistoryBadge.textContent = totalCount;
    dockHistoryBadge.classList.remove('bump');
    void dockHistoryBadge.offsetWidth;
    dockHistoryBadge.classList.add('bump');
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const filtered = activeFilter === 'today'
    ? items.filter(item => item.date === todayStr)
    : items;

  if (filtered.length === 0) {
    lastRenderedTopId = null;
    historyList.innerHTML = `
      <div class="history-empty">
        <span class="empty-blob">${BARCODE_ICON}</span>
        Ningún código registrado ${activeFilter === 'today' ? 'hoy' : 'aún'}.
      </div>`;
    return;
  }

  const isNewTop = lastRenderedTopId !== null && filtered[0].id !== lastRenderedTopId;
  lastRenderedTopId = filtered[0].id;

  historyList.innerHTML = filtered.map((item, idx) => {
    const code = escapeHtml(item.code);
    const isNew = idx === 0 && isNewTop ? ' is-new' : '';
    return `
    <div class="history-card${isNew}" style="--i:${idx}" data-code="${code}">
      <div class="card-icon-box">${BARCODE_ICON}</div>
      <div class="card-details">
        <span class="card-code" title="${code}">${code}</span>
        <span class="card-meta">${escapeHtml(item.format)} • ${escapeHtml(item.time)}</span>
      </div>
      <div class="card-right">
        <button class="btn-card-action btn-resend" title="Reenviar a la caja" aria-label="Reenviar a la caja" data-code="${code}">
          <svg viewBox="0 0 24 24"><path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/></svg>
        </button>
      </div>
    </div>`;
  }).join('');

  // Listeners para reenviar código
  historyList.querySelectorAll('.btn-resend').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const code = btn.dataset.code;
      scannerEngine.resendCode(code);
      showToast(`Reenviado: ${code}`);
    });
  });
}

function setMode(newMode) {
  scannerEngine.mode = newMode;
  if (newMode === 'TRIGGER') {
    scannerEngine.isTriggerActive = false;
    btnModeToggle.classList.remove('active');
    btnModeToggle.title = 'Cambiar a Modo Continuo';
    btnTrigger.classList.remove('continuous-active', 'armed');
    triggerLabel.textContent = 'TOCAR PARA ESCANEAR';
    triggerHint.textContent = 'Un toque: busca hasta leer el producto';
    laserBeam.classList.remove('firing');
    laserBeam.classList.add('dormant');
    viewfinderIndicator.textContent = 'Toca para enfocar • Alinea el código';
  } else {
    scannerEngine.isTriggerActive = true;
    btnModeToggle.classList.add('active');
    btnModeToggle.title = 'Modo Continuo Activo (Toca para Manual)';
    btnTrigger.classList.add('continuous-active');
    btnTrigger.classList.remove('armed');
    triggerLabel.textContent = 'ESCANEANDO EN VIVO';
    triggerHint.textContent = 'Smart Debounce activo (1.5s)';
    laserBeam.classList.remove('dormant');
    laserBeam.classList.add('firing');
    viewfinderIndicator.textContent = 'Escaneo continuo activo';
  }
}

function setSuffixUI(suffix) {
  const pills = document.querySelectorAll('.suffix-pill');
  pills.forEach(pill => {
    if (pill.dataset.suffix === suffix) {
      pill.classList.add('active');
    } else {
      pill.classList.remove('active');
    }
  });
}

// -------------------------------------------------------------
// NAVEGACIÓN ENTRE VISTAS (ESCANER / HISTORIAL)
// -------------------------------------------------------------
function switchView(viewName) {
  if (viewName === 'scanner') {
    viewScanner.classList.add('active');
    viewHistory.classList.remove('active');
    navScan.classList.add('active');
    navHistory.classList.remove('active');
  } else {
    viewHistory.classList.add('active');
    viewScanner.classList.remove('active');
    navHistory.classList.add('active');
    navScan.classList.remove('active');
    replayHistoryStagger();
  }
}

// Aparición escalonada de las tarjetas del historial
function replayHistoryStagger() {
  historyList.classList.remove('stagger');
  void historyList.offsetWidth;
  historyList.classList.add('stagger');
  historyList.scrollTop = 0;
  clearTimeout(replayHistoryStagger.timer);
  // Retirar la clase al terminar para que los escaneos nuevos no re-animen toda la lista
  replayHistoryStagger.timer = setTimeout(() => historyList.classList.remove('stagger'), 1000);
}

navScan.addEventListener('click', () => switchView('scanner'));
navHistory.addEventListener('click', () => switchView('history'));

// Filtros de historial (Hoy / Todos)
const segmentedPills = document.getElementById('segmented-pills');

function applyHistoryFilter(filter) {
  activeFilter = filter;
  filterToday.classList.toggle('active', filter === 'today');
  filterAll.classList.toggle('active', filter === 'all');
  segmentedPills.dataset.active = filter;
  renderHistory(scannerEngine.history, scannerEngine.scanCount);
  replayHistoryStagger();
}

filterToday.addEventListener('click', () => applyHistoryFilter('today'));
filterAll.addEventListener('click', () => applyHistoryFilter('all'));

// Toggle de modo con el botón de acciones rápidas
btnModeToggle.addEventListener('click', () => {
  const nextMode = scannerEngine.mode === 'TRIGGER' ? 'CONTINUOUS' : 'TRIGGER';
  setMode(nextMode);
});

// Evento de Gatillo Inteligente de Un Toque
btnTrigger.addEventListener('click', (e) => {
  e.preventDefault();
  if (pairingMode) {
    stopPairingMode();
    return;
  }
  scannerEngine.toggleTrigger();
});

// =============================================================
// ASISTENCIA DE ENFOQUE (TAP-TO-FOCUS & RE-ENFOQUE MANUAL)
// =============================================================
let focusHideTimeout = null;

async function triggerCameraFocus(normX = 0.5, normY = 0.5, screenX = null, screenY = null) {
  if (focusRing) {
    if (focusHideTimeout) clearTimeout(focusHideTimeout);

    if (screenX !== null && screenY !== null) {
      focusRing.style.left = `${screenX}px`;
      focusRing.style.top = `${screenY}px`;
    } else {
      focusRing.style.left = '50%';
      focusRing.style.top = '50%';
    }

    focusRing.classList.remove('focused');
    focusRing.classList.add('active');

    if (navigator.vibrate) navigator.vibrate(20);

    if (viewfinderIndicator && !scannerEngine.isTriggerActive) {
      const prev = viewfinderIndicator.textContent;
      viewfinderIndicator.textContent = 'Enfocando cámara...';
      setTimeout(() => {
        if (viewfinderIndicator.textContent === 'Enfocando cámara...') {
          viewfinderIndicator.textContent = scannerEngine.isTriggerActive ? 'BUSCANDO CÓDIGO...' : 'Toca para enfocar • Alinea el código';
        }
      }, 1000);
    }

    if (videoTrack) {
      try {
        const caps = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
        const advanced = [];
        if (caps.focusMode && caps.focusMode.includes('continuous')) {
          advanced.push({ focusMode: 'continuous' });
        }
        if (caps.pointsOfInterest) {
          advanced.push({
            pointsOfInterest: [{ x: Math.max(0, Math.min(1, normX)), y: Math.max(0, Math.min(1, normY)) }]
          });
        }
        if (advanced.length > 0) {
          await videoTrack.applyConstraints({ advanced });
          console.log('[CAMERA] Enfoque hardware aplicado:', advanced);
        }
      } catch (err) {
        console.warn('[CAMERA] Error aplicando foco:', err);
      }
    }

    setTimeout(() => {
      if (focusRing) focusRing.classList.add('focused');
    }, 320);

    focusHideTimeout = setTimeout(() => {
      if (focusRing) focusRing.classList.remove('active', 'focused');
    }, 1100);
  }
}

// Tap en cualquier parte del visor para enfocar
if (viewfinderElem) {
  viewfinderElem.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const rect = viewfinderElem.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const normX = clickX / rect.width;
    const normY = clickY / rect.height;
    triggerCameraFocus(normX, normY, clickX, clickY);
  });
}

// Botón de re-enfoque dedicado
if (btnFocus) {
  btnFocus.addEventListener('click', () => {
    triggerCameraFocus(0.5, 0.5, null, null);
    btnFocus.style.transform = 'scale(0.88)';
    setTimeout(() => btnFocus.style.transform = '', 160);
  });
}

// =============================================================
// ZOOM / MACRO PARA CÓDIGOS PEQUEÑOS Y DIFÍCILES DE ENFOCAR
// =============================================================
let currentZoomIndex = 0;
const zoomLevels = [1.0, 1.5, 2.0];

function checkZoomSupport() {
  if (videoTrack) {
    const caps = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
    if (caps.zoom) {
      console.log('[CAMERA] Zoom hardware nativo disponible:', caps.zoom);
    }
  }
}

async function cycleZoom() {
  currentZoomIndex = (currentZoomIndex + 1) % zoomLevels.length;
  const targetZoom = zoomLevels[currentZoomIndex];
  await applyZoom(targetZoom);
}

async function applyZoom(targetZoom) {
  if (zoomLabel) {
    zoomLabel.textContent = `${targetZoom}x`;
  }
  if (btnZoom) {
    btnZoom.classList.toggle('active', targetZoom > 1.0);
  }
  if (navigator.vibrate) navigator.vibrate(15);

  let hwZoomSuccess = false;
  if (videoTrack) {
    try {
      const caps = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
      if (caps.zoom) {
        const min = caps.zoom.min || 1;
        const max = caps.zoom.max || 1;
        const clamped = Math.min(Math.max(targetZoom, min), max);
        await videoTrack.applyConstraints({
          advanced: [{ zoom: clamped }]
        });
        hwZoomSuccess = true;
        console.log(`[CAMERA] Zoom hardware aplicado: ${clamped}x`);
      }
    } catch (e) {
      console.warn('[CAMERA] Zoom hardware fallo, usando zoom visual:', e);
    }
  }

  if (!hwZoomSuccess && videoElem) {
    if (targetZoom > 1.0) {
      videoElem.style.transform = `scale(${targetZoom})`;
      videoElem.style.transformOrigin = 'center center';
    } else {
      videoElem.style.transform = '';
    }
    console.log(`[CAMERA] Zoom CSS aplicado: ${targetZoom}x`);
  }

  if (viewfinderIndicator) {
    const text = targetZoom > 1.0 ? `Zoom Macro ${targetZoom}x (aleja el cel 15cm para nitidez)` : 'Zoom normal 1x';
    viewfinderIndicator.textContent = text;
    setTimeout(() => {
      if (viewfinderIndicator.textContent === text) {
        viewfinderIndicator.textContent = scannerEngine.isTriggerActive ? 'BUSCANDO CÓDIGO...' : 'Toca para enfocar • Alinea el código';
      }
    }, 1600);
  }

  triggerCameraFocus(0.5, 0.5, null, null);
}

if (btnZoom) {
  btnZoom.addEventListener('click', cycleZoom);
}

// Linterna y Sonido
btnTorch.addEventListener('click', toggleTorch);
btnAudio.addEventListener('click', () => {
  scannerEngine.soundEnabled = !scannerEngine.soundEnabled;
  btnAudio.classList.toggle('active', scannerEngine.soundEnabled);
});

// Sufijo de teclado
document.querySelectorAll('.suffix-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    const suf = pill.dataset.suffix;
    setSuffixUI(suf);
    scannerEngine.setSuffix(suf);
  });
});

btnRequestCam.addEventListener('click', () => {
  startCamera();
});

window.addEventListener('DOMContentLoaded', () => {
  startCamera();
});

// =============================================================
// CAPA DE UI: BARRAS DEL SISTEMA, TOAST, SHEETS, ONBOARDING,
// INGRESO MANUAL Y LECTURA DESDE GALERÍA
// =============================================================

// --- Contraste de iconos de las barras del sistema (APK nativa) ---
// darkStatusIcons: iconos oscuros arriba (fondo claro). La barra inferior
// siempre está sobre un sheet blanco => iconos oscuros.
function setSystemBars(darkStatusIcons) {
  try {
    if (window.NativeUI && typeof window.NativeUI.setSystemBars === 'function') {
      window.NativeUI.setSystemBars(!!darkStatusIcons, true);
    }
  } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', darkStatusIcons ? '#ffffff' : '#19232d');
}

// --- Toast ---
const toastElem = document.getElementById('toast');
let toastTimer = null;
function showToast(message, ms = 1800) {
  if (!toastElem) return;
  toastElem.textContent = message;
  toastElem.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElem.classList.remove('visible'), ms);
}

// --- Cerrar sheets modales tocando el fondo ---
[hostModal, document.getElementById('manual-modal')].forEach(overlay => {
  if (!overlay) return;
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.classList.remove('visible');
  });
});

// --- Gesto del tirador: arrastrar para abrir/cerrar historial ---
function attachSheetDrag(handle, onDragDown, onDragUp) {
  if (!handle) return;
  let startY = null;
  let delta = 0;
  handle.addEventListener('pointerdown', (e) => {
    startY = e.clientY;
    delta = 0;
    handle.setPointerCapture(e.pointerId);
    if (onDragDown) viewHistory.classList.add('dragging');
  });
  handle.addEventListener('pointermove', (e) => {
    if (startY === null) return;
    delta = e.clientY - startY;
    if (onDragDown && delta > 0) {
      viewHistory.style.transform = `translateY(${delta}px)`;
    }
  });
  const end = () => {
    if (startY === null) return;
    startY = null;
    viewHistory.classList.remove('dragging');
    viewHistory.style.transform = '';
    if (onDragDown && delta > 90) onDragDown();
    else if (onDragUp && delta < -40) onDragUp();
    else if (Math.abs(delta) < 6) (onDragDown || onDragUp)();
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
attachSheetDrag(document.getElementById('history-handle'), () => switchView('scanner'), null);
attachSheetDrag(document.getElementById('scanner-handle'), null, () => switchView('history'));

// --- Envío de un código obtenido fuera de la cámara (manual / galería) ---
// Reutiliza el flujo normal onBarcodeDetected; en modo gatillo se arma
// temporalmente para que el código pase por la misma ruta de envío.
function submitExternalCode(code, format) {
  const clean = String(code || '').trim();
  if (!clean) return false;
  const wasActive = scannerEngine.isTriggerActive;
  scannerEngine.isTriggerActive = true;
  scannerEngine.onBarcodeDetected(clean, format);
  if (scannerEngine.mode === 'TRIGGER' && !wasActive && scannerEngine.isTriggerActive) {
    scannerEngine.isTriggerActive = false;
  }
  return true;
}

// --- Ingreso manual ---
const manualModal = document.getElementById('manual-modal');
const inputManual = document.getElementById('input-manual-code');
const btnManual = document.getElementById('btn-manual');

function openManualModal() {
  inputManual.value = '';
  manualModal.classList.add('visible');
  setTimeout(() => inputManual.focus(), 350);
}
function closeManualModal() {
  inputManual.blur();
  manualModal.classList.remove('visible');
}
function sendManualCode() {
  const code = inputManual.value.trim();
  if (!code) {
    inputManual.focus();
    return;
  }
  closeManualModal();
  if (submitExternalCode(code, 'MANUAL')) showToast(`Enviado: ${code}`);
}

btnManual.addEventListener('click', openManualModal);
document.getElementById('btn-close-manual').addEventListener('click', closeManualModal);
document.getElementById('btn-send-manual').addEventListener('click', sendManualCode);
inputManual.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    sendManualCode();
  }
});

// --- Lectura desde galería ---
const galleryInput = document.getElementById('gallery-input');
const btnGallery = document.getElementById('btn-gallery');

async function decodeImageFile(file) {
  if (barcodeDetector && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const found = await barcodeDetector.detect(bitmap);
      if (bitmap.close) bitmap.close();
      if (found && found.length) return { text: found[0].rawValue, format: found[0].format };
    } catch (e) {
      console.warn('[GALERIA] BarcodeDetector no pudo leer la imagen:', e);
    }
  }
  if (typeof Html5Qrcode !== 'undefined') {
    const decoder = new Html5Qrcode('gallery-decoder');
    try {
      const result = await decoder.scanFileV2(file, false);
      return { text: result.decodedText, format: result?.result?.format?.formatName || 'CODE' };
    } catch (e) {
      console.warn('[GALERIA] Html5Qrcode no encontró código:', e);
    } finally {
      try { decoder.clear(); } catch (e) {}
    }
  }
  return null;
}

btnGallery.addEventListener('click', () => {
  galleryInput.value = '';
  galleryInput.click();
});

galleryInput.addEventListener('change', async () => {
  const file = galleryInput.files && galleryInput.files[0];
  if (!file) return;
  showToast('Analizando imagen...', 4000);
  const result = await decodeImageFile(file);
  if (result && result.text && is2DFormat(result.format)) {
    showToast('Los códigos QR no se leen aquí. Usa Ajustes → Vincular con la caja');
  } else if (result && result.text) {
    submitExternalCode(result.text, result.format);
    showToast(`Leído: ${result.text}`);
  } else {
    showToast('No se encontró un código en la imagen');
    if (navigator.vibrate) navigator.vibrate([15, 30, 15]);
  }
});

// --- Onboarding ---
function shouldShowOnboarding() {
  try {
    return localStorage.getItem('nuno_onboarding_done') !== '1';
  } catch (e) {
    return false;
  }
}

(function initOnboarding() {
  const root = document.getElementById('onboarding');
  if (!root) return;
  if (!shouldShowOnboarding()) {
    setSystemBars(false);
    return;
  }

  const track = document.getElementById('onboarding-track');
  const dots = Array.from(document.querySelectorAll('#onboarding-dots span'));
  const btnNext = document.getElementById('onboarding-next');
  const btnSkip = document.getElementById('onboarding-skip');
  const total = dots.length;
  let index = 0;

  root.hidden = false;
  setSystemBars(true);

  function update(i) {
    index = i;
    dots.forEach((d, n) => d.classList.toggle('active', n === i));
    btnNext.textContent = i === total - 1 ? 'Comenzar' : 'Siguiente';
  }

  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== index) update(Math.min(total - 1, Math.max(0, i)));
  }, { passive: true });

  function finish() {
    try { localStorage.setItem('nuno_onboarding_done', '1'); } catch (e) {}
    root.classList.add('leaving');
    setSystemBars(false);
    setTimeout(() => {
      root.hidden = true;
      maybeOpenInitialHostModal();
    }, 520);
  }

  btnNext.addEventListener('click', () => {
    if (index >= total - 1) {
      finish();
    } else {
      track.scrollTo({ left: (index + 1) * track.clientWidth, behavior: 'smooth' });
    }
  });
  btnSkip.addEventListener('click', finish);
})();

// =============================================================
// VINCULACIÓN CON LA CAJA (solo desde Ajustes)
// El lector normal ignora los códigos QR / 2D para evitar que un
// cliente cambie la conexión por accidente al escanear productos.
// =============================================================
let pairingMode = false;
let pairingTimeout = null;
let pairingWrongToastAt = 0;

const scannerTitle = document.getElementById('scanner-title');
const scannerDesc = document.getElementById('scanner-desc');
const btnStartPairing = document.getElementById('btn-start-pairing');
const linkStatus = document.getElementById('link-status');
const linkStatusText = document.getElementById('link-status-text');
const SCANNER_TITLE = scannerTitle ? scannerTitle.textContent : '';
const SCANNER_DESC = scannerDesc ? scannerDesc.textContent : '';

function is2DFormat(format) {
  return /qr|data_?matrix|aztec|maxicode/i.test(String(format || ''));
}

// Punto único por donde pasan todas las detecciones de la cámara
function routeDetections(list) {
  if (!list || !list.length) return;
  if (pairingMode) {
    const qr = list.find(b => is2DFormat(b.format));
    if (qr) handlePairingScan(qr.rawValue);
    return;
  }
  const barcode = list.find(b => !is2DFormat(b.format));
  if (barcode) scannerEngine.onBarcodeDetected(barcode.rawValue, barcode.format);
}

function handlePairingScan(text) {
  if (scannerEngine.isPairingCode(text) && scannerEngine.handlePairingQr(text)) {
    stopPairingMode(true);
    showToast('¡Caja vinculada correctamente!');
    return;
  }
  const now = Date.now();
  if (now - pairingWrongToastAt > 2500) {
    pairingWrongToastAt = now;
    showToast('Este QR no es de una caja NUNO');
    if (navigator.vibrate) navigator.vibrate([15, 30, 15]);
  }
}

function startPairingMode() {
  pairingMode = true;
  closeHostModal();
  switchView('scanner');
  if (scannerEngine.mode === 'TRIGGER' && scannerEngine.isTriggerActive) {
    scannerEngine.disarmTrigger('pairing');
  }

  viewfinderElem.classList.add('is-pairing');
  if (scannerTitle) scannerTitle.textContent = 'Vincular con la caja';
  if (scannerDesc) scannerDesc.textContent = 'Apunta al código QR que aparece en la pantalla del PC';
  btnTrigger.classList.remove('armed', 'continuous-active');
  btnTrigger.classList.add('pairing');
  triggerLabel.textContent = 'CANCELAR VINCULACIÓN';
  triggerHint.textContent = 'El lector de productos vuelve al terminar';
  laserBeam.classList.remove('dormant');
  laserBeam.classList.add('firing');
  viewfinderIndicator.textContent = 'Buscando el QR de la caja...';

  clearTimeout(pairingTimeout);
  pairingTimeout = setTimeout(() => {
    if (pairingMode) {
      stopPairingMode(false);
      showToast('Vinculación cancelada por tiempo');
    }
  }, 60000);
}

function stopPairingMode(success = false) {
  pairingMode = false;
  clearTimeout(pairingTimeout);
  viewfinderElem.classList.remove('is-pairing');
  btnTrigger.classList.remove('pairing');
  if (scannerTitle) scannerTitle.textContent = SCANNER_TITLE;
  if (scannerDesc) scannerDesc.textContent = SCANNER_DESC;

  const indicatorText = viewfinderIndicator.textContent;
  setMode(scannerEngine.mode); // restaura botón, láser e indicador del modo actual
  if (success) viewfinderIndicator.textContent = indicatorText;
}

// Estado de la vinculación actual, visible en Ajustes
function updateLinkStatus() {
  if (!linkStatus || !linkStatusText) return;
  const host = getTargetHost();
  let text = 'Sin caja vinculada';
  let state = 'none';
  if (isRelayHost(host)) {
    text = 'Vinculada por Internet · permanente';
    state = 'ok';
  } else if (host && host.includes('trycloudflare.com')) {
    text = 'Internet temporal (cambia al reiniciar el PC)';
    state = 'warn';
  } else if (host && (host.includes('localhost') || host.includes('127.0.0.1'))) {
    text = 'Cable USB';
    state = 'ok';
  } else if (host) {
    text = `Wi-Fi local · ${host}`;
    state = 'ok';
  }
  linkStatusText.textContent = text;
  linkStatus.dataset.state = state;
}

if (btnStartPairing) btnStartPairing.addEventListener('click', startPairingMode);
updateLinkStatus();
