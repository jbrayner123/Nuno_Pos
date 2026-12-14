const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,
  appVersion: '1.0.0',
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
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
  impresora: {
    lista: () => ipcRenderer.invoke('impresora:lista'),
    imprimir: (html, opciones) => ipcRenderer.invoke('impresora:imprimir', html, opciones),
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
