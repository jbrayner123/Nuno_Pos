const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,
  appVersion: ipcRenderer.sendSync('app:version'),
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  // Notificaciones de Windows (recordatorios)
  avisos: {
    windows: (titulo, cuerpo) => ipcRenderer.invoke('aviso:windows', titulo, cuerpo),
    alAbrir: (cb) => {
      const handler = () => cb();
      ipcRenderer.on('aviso:abrir', handler);
      return () => ipcRenderer.removeListener('aviso:abrir', handler);
    },
  },
  db: {
    cargarTodo: () => ipcRenderer.invoke('db:cargarTodo'),
    ejecutar: (operaciones) => ipcRenderer.sendSync('db:ejecutar', operaciones),
    guardarImagen: (sub, dataUrl) => ipcRenderer.sendSync('db:guardarImagen', sub, dataUrl),
    importarLegado: (crudo) => ipcRenderer.invoke('db:importarLegado', crudo),
    sembrar: (semilla) => ipcRenderer.invoke('db:sembrar', semilla),
    exportarRespaldo: () => ipcRenderer.invoke('db:exportarRespaldo'),
    importarRespaldo: () => ipcRenderer.invoke('db:importarRespaldo'),
    elegirCarpetaCopias: () => ipcRenderer.invoke('db:elegirCarpetaCopias'),
    copiaAutomatica: (carpeta, guardar) => ipcRenderer.invoke('db:copiaAutomatica', carpeta, guardar),
  },
  // La sesión sigue 20 minutos después de cerrar la app
  sesion: {
    recuperar: () => ipcRenderer.invoke('sesion:recuperar'),
    guardar: (id) => ipcRenderer.invoke('sesion:guardar', id),
  },
  impresora: {
    lista: () => ipcRenderer.invoke('impresora:lista'),
    imprimir: (html, opciones) => ipcRenderer.invoke('impresora:imprimir', html, opciones),
    imagen: (html, opciones) => ipcRenderer.invoke('impresora:imagen', html, opciones),
    copiarImagen: (dataUrl) => ipcRenderer.invoke('impresora:copiarImagen', dataUrl),
  },
  banos: {
    estado: () => ipcRenderer.invoke('banos:estado'),
    guardarCuenta: (usuario, password, cual) => ipcRenderer.invoke('banos:guardarCuenta', usuario, password, cual),
    olvidarCuenta: (cual) => ipcRenderer.invoke('banos:olvidarCuenta', cual),
    perfil: (rol) => ipcRenderer.invoke('banos:perfil', rol),
    citas: (desde, hasta) => ipcRenderer.invoke('banos:citas', desde, hasta),
    rpc: (nombre, params) => ipcRenderer.invoke('banos:rpc', nombre, params),
    servicios: () => ipcRenderer.invoke('banos:servicios'),
    razas: () => ipcRenderer.invoke('banos:razas'),
    subirFoto: (petId, bytes) => ipcRenderer.invoke('banos:subirFoto', petId, bytes),
    enlaceWeb: (ruta) => ipcRenderer.invoke('banos:enlaceWeb', ruta),
  },
  hw: {
    estado: () => ipcRenderer.invoke('hw:estado'),
    impresoras: () => ipcRenderer.invoke('hw:impresoras'),
    cajon: (opciones) => ipcRenderer.invoke('hw:cajon', opciones),
    prueba: (opciones) => ipcRenderer.invoke('hw:prueba', opciones),
  },
  telegram: {
    estado: () => ipcRenderer.invoke('telegram:estado'),
    guardarToken: (token) => ipcRenderer.invoke('telegram:guardarToken', token),
    olvidar: () => ipcRenderer.invoke('telegram:olvidar'),
    nuevoCodigo: () => ipcRenderer.invoke('telegram:nuevoCodigo'),
    buscarPersonas: () => ipcRenderer.invoke('telegram:buscarPersonas'),
    quitarPersona: (id) => ipcRenderer.invoke('telegram:quitarPersona', id),
    enviar: (texto, botones) => ipcRenderer.invoke('telegram:enviar', texto, botones),
    mensajes: () => ipcRenderer.invoke('telegram:mensajes'),
    bajarAudio: (fileId) => ipcRenderer.invoke('telegram:bajarAudio', fileId),
    responder: (chatId, texto) => ipcRenderer.invoke('telegram:responder', chatId, texto),
  },
  lector: {
    estado: () => ipcRenderer.invoke('lector:estado'),
    encendido: (si) => ipcRenderer.invoke('lector:encendido', si),
    qr: (modo, ip) => ipcRenderer.invoke('lector:qr', modo, ip),
    nuevaVinculacion: () => ipcRenderer.invoke('lector:nuevaVinculacion'),
    paginaWeb: (url) => ipcRenderer.invoke('lector:paginaWeb', url),
    quitarDispositivo: (id) => ipcRenderer.invoke('lector:quitarDispositivo', id),
    usb: () => ipcRenderer.invoke('lector:usb'),
    buscarAdb: () => ipcRenderer.invoke('lector:buscarAdb'),
    reintentar: () => ipcRenderer.invoke('lector:reintentar'),
    onCodigo: (callback) => {
      const handler = (_event, lectura) => callback(lectura);
      ipcRenderer.on('lector:codigo', handler);
      return () => ipcRenderer.removeListener('lector:codigo', handler);
    },
    onEstado: (callback) => {
      const handler = (_event, estado) => callback(estado);
      ipcRenderer.on('lector:estado', handler);
      return () => ipcRenderer.removeListener('lector:estado', handler);
    },
    // La caja le dice al celular qué producto es: (codigo) => {nombre, precio, stock} | null
    onBuscar: (buscar) => {
      const handler = async (_event, pedido) => {
        let producto;
        try {
          producto = await buscar(String(pedido?.codigo ?? ''));
        } catch {
          producto = undefined;
        }
        ipcRenderer.send('lector:respuesta', { id: pedido?.id, producto });
      };
      ipcRenderer.on('lector:buscar', handler);
      return () => ipcRenderer.removeListener('lector:buscar', handler);
    },
    // Lista de precios para el celular: () => [{codigos, nombre, precio}]
    onCatalogo: (dar) => {
      const handler = async (_event, pedido) => {
        let catalogo;
        try {
          catalogo = await dar();
        } catch {
          catalogo = undefined;
        }
        ipcRenderer.send('lector:respuesta', { id: pedido?.id, catalogo });
      };
      ipcRenderer.on('lector:catalogo', handler);
      return () => ipcRenderer.removeListener('lector:catalogo', handler);
    },
    // Ventas hechas en el celular con la caja apagada: (lista) => [{id, estado, numero?, motivo?}]
    onVentas: (registrar) => {
      const handler = async (_event, pedido) => {
        let resultados;
        try {
          resultados = await registrar(Array.isArray(pedido?.ventas) ? pedido.ventas : []);
        } catch {
          resultados = undefined;
        }
        ipcRenderer.send('lector:respuesta', { id: pedido?.id, resultados });
      };
      ipcRenderer.on('lector:ventas', handler);
      return () => ipcRenderer.removeListener('lector:ventas', handler);
    },
    // Productos nuevos creados en el celular: (lista) => [{id, estado, nombre?, motivo?}]
    onProductos: (registrar) => {
      const handler = async (_event, pedido) => {
        let resultados;
        try {
          resultados = await registrar(Array.isArray(pedido?.productos) ? pedido.productos : []);
        } catch {
          resultados = undefined;
        }
        ipcRenderer.send('lector:respuesta', { id: pedido?.id, resultados });
      };
      ipcRenderer.on('lector:productos', handler);
      return () => ipcRenderer.removeListener('lector:productos', handler);
    },
    // Mercancía que llegó (Rellenar inventario): (entrada) => {id, estado, filas, motivo?}
    onEntrada: (registrar) => {
      const handler = async (_event, pedido) => {
        let resultado;
        try {
          resultado = await registrar(pedido?.entrada);
        } catch {
          resultado = undefined;
        }
        ipcRenderer.send('lector:respuesta', { id: pedido?.id, resultado });
      };
      ipcRenderer.on('lector:entrada', handler);
      return () => ipcRenderer.removeListener('lector:entrada', handler);
    },
    // Tipos y presentaciones para el formulario del celular: () => {categorias, unidades}
    onFormulario: (dar) => {
      const handler = async (_event, pedido) => {
        let formulario;
        try {
          formulario = await dar();
        } catch {
          formulario = undefined;
        }
        ipcRenderer.send('lector:respuesta', { id: pedido?.id, formulario });
      };
      ipcRenderer.on('lector:formulario', handler);
      return () => ipcRenderer.removeListener('lector:formulario', handler);
    },
    // Usuario y PIN de la página web del lector: ({usuario, pin}) => {ok, nombre?, admin?}
    onLogin: (revisar) => {
      const handler = async (_event, pedido) => {
        let login;
        try {
          login = await revisar({ usuario: String(pedido?.usuario || ''), pin: String(pedido?.pin || '') });
        } catch {
          login = undefined;
        }
        ipcRenderer.send('lector:respuesta', { id: pedido?.id, login });
      };
      ipcRenderer.on('lector:login', handler);
      return () => ipcRenderer.removeListener('lector:login', handler);
    },
  },
  voz: {
    estado: () => ipcRenderer.invoke('voz:estado'),
  },
  excel: {
    exportarCuadres: (libro) => ipcRenderer.invoke('excel:exportarCuadres', libro),
  },
  onMaximizeChange: (callback) => {
    const handler = (_event, isMax) => callback(isMax);
    ipcRenderer.on('window-maximized-state', handler);
    return () => ipcRenderer.removeListener('window-maximized-state', handler);
  },
});
