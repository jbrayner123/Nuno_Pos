// Guía para registrar NUNO en la página de Google (se hace una sola vez). La misma está en docs/google-drive.md.
import React, { useState } from 'react';
import { guardarAccesoDrive } from '../../services/drive';
import { Aviso, botonChico, botonPrincipal, campo, etiqueta, Ventana } from '../common/formulario';

const G = 'https://console.cloud.google.com';
const PASOS: { titulo: string; texto: React.ReactNode; boton?: [string, string] }[] = [
  {
    titulo: 'Crea el proyecto',
    texto: (
      <>
        Entra con la cuenta de Google del negocio. En <b>Nombre del proyecto</b> escribe <b>NUNO Copias</b> y toca <b>Crear</b>. Si es la primera vez, acepta las condiciones. No hace
        falta poner tarjeta.
      </>
    ),
    boton: ['Abrir "Proyecto nuevo"', `${G}/projectcreate`],
  },
  {
    titulo: 'Activa Google Drive API',
    texto: (
      <>
        Revisa que arriba diga <b>NUNO Copias</b> (si no, tócalo y elígelo). Después toca <b>Habilitar</b>.
      </>
    ),
    boton: ['Abrir Google Drive API', `${G}/apis/library/drive.googleapis.com`],
  },
  {
    titulo: 'Llena los datos del programa',
    texto: (
      <>
        Toca <b>Comenzar</b>. Nombre de la aplicación: <b>NUNO Copias</b>. Correo de asistencia: el tuyo. Público: <b>Usuarios externos</b>. Contacto: tu correo otra vez. Acepta y toca{' '}
        <b>Crear</b>.
      </>
    ),
    boton: ['Abrir los datos del programa', `${G}/auth/overview`],
  },
  {
    titulo: 'Déjalo publicado (importante)',
    texto: (
      <>
        En <b>Público</b> toca <b>Publicar aplicación</b> y confirma. Debe quedar <b>En producción</b>. Si se queda en "Prueba", Google desconecta NUNO cada 7 días. Esto no publica tus
        copias: solo tú puedes verlas.
      </>
    ),
    boton: ['Abrir "Público"', `${G}/auth/audience`],
  },
  {
    titulo: 'Saca el ID y el secreto',
    texto: (
      <>
        Toca <b>Crear cliente</b>. Tipo de aplicación: <b>App de escritorio</b>. Nombre: <b>Caja</b>. Toca <b>Crear</b>. Google te muestra el <b>ID de cliente</b> y el{' '}
        <b>secreto del cliente</b>. Cópialos en ese momento: el secreto no se vuelve a mostrar.
      </>
    ),
    boton: ['Abrir "Clientes"', `${G}/auth/clients`],
  },
];

export const GuiaDrive: React.FC<{ onCerrar: () => void; onListo: () => void }> = ({ onCerrar, onListo }) => {
  const [id, setId] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await guardarAccesoDrive(id, clave);
    if (!r.ok) return setError(r.error || 'No se pudo guardar.');
    setClave('');
    onListo();
  };

  return (
    <Ventana titulo="Preparar Google Drive" subtitulo="Se hace una sola vez y es gratis" icono="cloud_sync" onCerrar={onCerrar} ancho="max-w-2xl">
      <p className="text-sm text-gray-500 leading-relaxed">
        Google necesita saber qué programa es NUNO. Cada botón abre la página de ese paso en tu navegador; cuando termines uno, vuelve aquí por el siguiente. Google cambia sus páginas a
        veces: si un botón se llama distinto, busca el más parecido.
      </p>
      <ol className="flex flex-col gap-4">
        {PASOS.map((p, i) => (
          <li key={p.titulo} className="flex gap-3">
            <span className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold bg-[#1c1c1e] text-white">{i + 1}</span>
            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <p className="text-sm font-bold text-[#1c1c1e] mt-1.5">{p.titulo}</p>
              <p className="text-sm text-gray-600 leading-relaxed">{p.texto}</p>
              {p.boton && (
                <button type="button" className={`${botonChico} self-start`} onClick={() => window.open(p.boton![1], '_blank')}>
                  <span className="material-symbols-outlined text-base">open_in_new</span>
                  {p.boton[0]}
                </button>
              )}
            </div>
          </li>
        ))}
        <li className="flex gap-3">
          <span className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold bg-[#1c1c1e] text-white">{PASOS.length + 1}</span>
          <form onSubmit={(e) => void guardar(e)} className="flex-1 min-w-0 flex flex-col gap-3">
            <p className="text-sm font-bold text-[#1c1c1e] mt-1.5">Pégalos aquí</p>
            <div>
              <label className={etiqueta} htmlFor="drive-id">
                ID de cliente
              </label>
              <input id="drive-id" className={campo} value={id} onChange={(e) => setId(e.target.value)} placeholder="…apps.googleusercontent.com" autoComplete="off" spellCheck={false} />
            </div>
            <div>
              <label className={etiqueta} htmlFor="drive-clave">
                Secreto del cliente
              </label>
              <input id="drive-clave" type="password" className={campo} value={clave} onChange={(e) => setClave(e.target.value)} placeholder="GOCSPX-…" autoComplete="off" />
            </div>
            <p className="text-xs text-gray-500">No los mandes por chat ni por correo. Quedan guardados solo en este computador, con el secreto cifrado.</p>
            {error && <Aviso tipo="error">{error}</Aviso>}
            <button type="submit" className={botonPrincipal} disabled={!id.trim() || !clave.trim()}>
              Guardar y seguir
            </button>
          </form>
        </li>
      </ol>
    </Ventana>
  );
};
