// La sesión sigue abierta un rato después de cerrar la app: si se vuelve a abrir
// antes de 20 minutos entra con la misma persona; después pide usuario y PIN otra vez.
// Se guarda en sesion.json junto a la base de datos. Si la app no se cerró bien
// (se apagó el PC, se colgó), no hay hora de cierre y se pide entrar de nuevo.
const fs = require('fs');
const path = require('path');

const MINUTOS = 20;

/** Id de la persona si la sesión sigue vigente, si no null. */
const sesionVigente = (dato, ahora = Date.now(), minutos = MINUTOS) => {
  if (!dato || typeof dato.empleadoId !== 'string' || !dato.empleadoId) return null;
  const cerrada = Date.parse(dato.cerradaEn || '');
  if (!Number.isFinite(cerrada)) return null;
  const pasaron = ahora - cerrada;
  if (pasaron < 0 || pasaron > minutos * 60000) return null;
  return dato.empleadoId;
};

const crearSesion = (carpeta) => {
  const archivo = path.join(carpeta, 'sesion.json');
  let empleadoId = null;
  const leer = () => {
    try {
      return JSON.parse(fs.readFileSync(archivo, 'utf8'));
    } catch {
      return null;
    }
  };
  const escribir = (dato) => {
    try {
      fs.writeFileSync(archivo, JSON.stringify(dato));
    } catch {
      // sin permiso de escritura: simplemente no se recuerda la sesión
    }
  };
  return {
    /** Al abrir: la persona que puede entrar sin PIN (y se borra, se vuelve a guardar al entrar). */
    recuperar: (ahora = Date.now()) => {
      const id = sesionVigente(leer(), ahora);
      escribir({ empleadoId: null });
      return id;
    },
    /** Al entrar o salir (null) */
    guardar: (id) => {
      empleadoId = typeof id === 'string' && id ? id : null;
      escribir({ empleadoId });
    },
    /** Al cerrar la ventana: desde aquí corren los 20 minutos */
    alCerrar: (ahora = Date.now()) => {
      if (empleadoId) escribir({ empleadoId, cerradaEn: new Date(ahora).toISOString() });
    },
  };
};

const registrarSesion = ({ ipcMain, carpeta }) => {
  const sesion = crearSesion(carpeta);
  ipcMain.handle('sesion:recuperar', () => sesion.recuperar());
  ipcMain.handle('sesion:guardar', (_e, id) => sesion.guardar(id));
  return sesion;
};

module.exports = { MINUTOS, sesionVigente, crearSesion, registrarSesion };
