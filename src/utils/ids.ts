// IDs únicos aunque se creen varios en el mismo milisegundo
// (p. ej. venta, cargo de fiado y auditoría de una misma acción).
const ESPACIO = 36 ** 4;
let contador = Math.floor(Math.random() * ESPACIO);

export const nuevoId = (prefijo: string): string => {
  contador = (contador + 1) % ESPACIO;
  return `${prefijo}-${Date.now()}-${contador.toString(36).padStart(4, '0')}`;
};
