/**
 * Avisos y preguntas con el diseño de la app, en lugar de las ventanitas
 * de Windows (alert / confirm). Se pueden llamar desde cualquier parte:
 *
 *   await avisar('No se pudo guardar.');
 *   if (await confirmar('¿Borrar el gasto?', { peligro: true })) { ... }
 */

export interface OpcionesDialogo {
  titulo?: string;
  /** Texto del botón principal. */
  aceptar?: string;
  /** Texto del botón para no hacer nada (solo en confirmar). */
  cancelar?: string;
  /** Pinta el botón principal en rojo (borrar, cerrar sesión...). */
  peligro?: boolean;
}

export interface Dialogo extends OpcionesDialogo {
  id: number;
  tipo: 'aviso' | 'confirmar';
  mensaje: string;
  responder: (si: boolean) => void;
}

type Oyente = (cola: Dialogo[]) => void;

let cola: Dialogo[] = [];
let siguienteId = 1;
const oyentes = new Set<Oyente>();

const avisarOyentes = () => oyentes.forEach((o) => o(cola));

const abrir = (tipo: Dialogo['tipo'], mensaje: string, opciones: OpcionesDialogo = {}) =>
  new Promise<boolean>((resolver) => {
    const id = siguienteId++;
    cola = [
      ...cola,
      {
        ...opciones,
        id,
        tipo,
        mensaje,
        responder: (si) => {
          cola = cola.filter((d) => d.id !== id);
          avisarOyentes();
          resolver(si);
        },
      },
    ];
    avisarOyentes();
  });

export const avisar = (mensaje: string, opciones?: OpcionesDialogo): Promise<void> =>
  abrir('aviso', mensaje, opciones).then(() => undefined);

export const confirmar = (mensaje: string, opciones?: OpcionesDialogo): Promise<boolean> =>
  abrir('confirmar', mensaje, opciones);

export const escucharDialogos = (oyente: Oyente) => {
  oyentes.add(oyente);
  oyente(cola);
  return () => {
    oyentes.delete(oyente);
  };
};
