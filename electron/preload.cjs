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
  },
  banos: {
    estado: () => ipcRenderer.invoke('banos:estado'),
    guardarCuenta: (usuario, password) => ipcRenderer.invoke('banos:guardarCuenta', usuario, password),
    olvidarCuenta: () => ipcRenderer.invoke('banos:olvidarCuenta'),
    citas: (desde, hasta) => ipcRenderer.invoke('banos:citas', desde, hasta),
    rpc: (nombre, params) => ipcRenderer.invoke('banos:rpc', nombre, params),
    servicios: () => ipcRenderer.invoke('banos:servicios'),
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
