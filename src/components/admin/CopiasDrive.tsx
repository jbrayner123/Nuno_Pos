// Copias automáticas en Google Drive: conectar desde el navegador, subir y recuperar.
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { alEvento } from '../../puente';
import { cancelarDrive, conectarDrive, copiarADrive, copiasEnDrive, desconectarDrive, estadoDrive, recuperarDeDrive, type CopiaDrive, type EstadoDrive } from '../../services/drive';
import { confirmar } from '../../utils/dialogos';
import { formatDateConHora } from '../../utils/formatters';
import { esAdmin } from '../../utils/permissions';
import { Aviso, botonChico, botonPrincipal, Ventana } from '../common/formulario';
import { tamano } from './CopiasAutomaticas';
import { GuiaDrive } from './GuiaDrive';
import { tarjeta, TituloTarjeta } from './piezas';

/** La fecha está en el nombre: nuno-copia-auto-2026-12-22_19-42-10.zip (hora de la tienda) */
const cuando = (c: CopiaDrive) => {
  const m = c.nombre.match(/(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)/);
  return formatDateConHora(m ? new Date(`${m[1]}T${m[2]}:${m[3]}:00`).toISOString() : c.fecha);
};

export const CopiasDrive: React.FC = () => {
  const { configuracion: cfg, currentUser, trasRecuperar } = useApp();
  const [e, setE] = useState<EstadoDrive | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error' | 'info'; texto: string } | null>(null);
  const [avance, setAvance] = useState<{ va: number; total: number } | null>(null);
  const [guia, setGuia] = useState(false);
  const [lista, setLista] = useState<CopiaDrive[] | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const recargar = useCallback(
    () =>
      estadoDrive().then((x) => {
        setE(x);
        setAvance(x.avance ?? null);
      }),
    []
  );
  useEffect(() => {
    void recargar();
    const dejar = [alEvento('drive', () => void recargar()), alEvento<{ va: number; total: number }>('drive:avance', setAvance)];
    return () => dejar.forEach((d) => d());
  }, [recargar]);

  if (!e || !esAdmin(currentUser)) return null;

  const conectar = async () => {
    setAviso(null);
    const r = await conectarDrive();
    if (!r.ok) setAviso({ tipo: 'error', texto: r.error || 'No se pudo abrir la página de Google.' });
    void recargar();
  };
  const desconectar = async () => {
    const ok = await confirmar('Las copias dejan de subir a Google Drive. Las que ya están allá no se borran.', { titulo: '¿Desconectar Google Drive?', aceptar: 'Sí, desconectar', peligro: true });
    if (!ok) return;
    const r = await desconectarDrive();
    setAviso(r.ok ? null : { tipo: 'error', texto: r.error || 'No se pudo desconectar.' });
    void recargar();
  };
  const subirYa = async () => {
    setOcupado(true);
    setAviso({ tipo: 'info', texto: 'Subiendo la copia…' });
    const r = await copiarADrive();
    setOcupado(false);
    setAviso(
      r.ok
        ? { tipo: 'ok', texto: `Copia en Google Drive (${tamano(r.bytes || 0)}). Este computador tiene ${r.quedan} guardada${r.quedan === 1 ? '' : 's'} allá.` }
        : { tipo: r.espera ? 'info' : 'error', texto: `${r.error || 'No se pudo subir.'}${r.espera ? ' La copia quedó guardada aquí y sube sola cuando se pueda.' : ''}` }
    );
    void recargar();
  };
  const verLista = async () => {
    setOcupado(true);
    const r = await copiasEnDrive();
    setOcupado(false);
    if (r.ok) setLista(r.copias || []);
    else setAviso({ tipo: 'error', texto: r.error || 'No se pudieron ver las copias.' });
  };
  const recuperar = async (c: CopiaDrive) => {
    const ok = await confirmar(`Los datos de este computador se cambian por los de la copia elegida (${cuando(c)}). Antes se guarda aquí lo que hay ahora.`, {
      titulo: '¿Recuperar esta copia?',
      aceptar: 'Sí, recuperar',
    });
    if (!ok) return;
    setLista(null);
    setOcupado(true);
    setAviso({ tipo: 'info', texto: 'Bajando la copia…' });
    const r = await recuperarDeDrive(c.id);
    setOcupado(false);
    if (r.recargar) await trasRecuperar(); // sale y se entra de nuevo con los datos recuperados
    if (!r.ok) setAviso({ tipo: 'error', texto: r.error || 'No se pudo recuperar la copia.' });
  };

  const porciento = avance && avance.total ? Math.round((avance.va / avance.total) * 100) : null;
  const mensaje = aviso ?? (e.aviso && !(e.aviso.ok && !e.correo) ? { tipo: e.aviso.ok ? ('ok' as const) : ('error' as const), texto: e.aviso.texto } : null);

  return (
    <section className={`${tarjeta} p-5 flex flex-col gap-4`} data-copias-drive>
      <TituloTarjeta icono="cloud_upload" texto="Copias en Google Drive" tinte="bg-[#a6dcd4]/60 text-[#1c1c1e]" />
      {e.correo ? (
        <>
          <div className="rounded-2xl bg-[#f5f6fa] p-3 flex flex-col gap-1">
            <span className="text-xs font-semibold text-gray-500">Conectado</span>
            <span className="text-sm font-semibold text-[#1c1c1e] break-all">{e.correo}</span>
            <span className="text-xs text-gray-500">
              {cfg.drive_ultima ? `Última copia en Drive: ${formatDateConHora(cfg.drive_ultima)}` : 'Todavía no ha subido la primera copia'}
              {e.pendiente && porciento === null ? ' · hay una esperando para subir' : ''}
            </span>
            {porciento !== null && (
              <div className="h-2 rounded-full bg-[#e8e9ef] overflow-hidden mt-1" role="progressbar" aria-valuenow={porciento} aria-label="Avance">
                <div className="h-full bg-[#2f7d7d]" style={{ width: `${porciento}%` }} />
              </div>
            )}
          </div>
          <p className="text-xs text-gray-500 leading-relaxed">
            Sube una cada día y otra al cerrar la caja, a la carpeta "NUNO Copias". Quedan las {cfg.copias_guardar || 5} más nuevas. No compartas esa carpeta: trae los datos de los clientes y
            los PIN.
          </p>
          {cfg.drive_error && !aviso && <Aviso tipo="error">{cfg.drive_error}</Aviso>}
          {mensaje && !(cfg.drive_error && !aviso) && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={botonChico} disabled={ocupado} onClick={() => void subirYa()}>
              <span className="material-symbols-outlined text-base">backup</span>
              Subir una copia ya
            </button>
            <button type="button" className={botonChico} disabled={ocupado} onClick={() => void verLista()}>
              <span className="material-symbols-outlined text-base">cloud_download</span>
              Recuperar desde Drive
            </button>
            {cfg.drive_error && (
              <button type="button" className={botonChico} onClick={() => void conectar()}>
                Conectar con Google Drive
              </button>
            )}
          </div>
          <button type="button" className="self-start text-xs text-gray-500 hover:text-[#d9534f] underline cursor-pointer" onClick={() => void desconectar()}>
            Desconectar
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-gray-500 leading-relaxed">
            Las copias suben solas a tu Google Drive, sin instalar nada más. Das el permiso en tu navegador: NUNO nunca ve tu contraseña y solo puede ver los archivos que él mismo crea.
          </p>
          {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
          {!e.esperando && (
            <>
              <button type="button" className={botonPrincipal} onClick={() => (e.configurado ? void conectar() : setGuia(true))}>
                {e.configurado ? 'Conectar con Google Drive' : 'Empezar: ver la guía'}
              </button>
              {e.configurado && (
                <button type="button" className="self-start text-xs text-gray-500 underline cursor-pointer" onClick={() => setGuia(true)}>
                  Ver la guía o cambiar el ID y el secreto
                </button>
              )}
            </>
          )}
        </>
      )}
      {e.esperando && (
        <div className="rounded-2xl bg-[#f5f6fa] p-3 flex flex-col gap-2">
          <p className="text-sm text-[#1c1c1e]">
            Se abrió tu navegador. Elige la cuenta del negocio y toca <b>Permitir</b>. Aquí se conecta solo.
          </p>
          <div className="flex gap-2">
            <button type="button" className={botonChico} onClick={() => window.open(e.esperando!, '_blank')}>
              Abrir la página otra vez
            </button>
            <button type="button" className={botonChico} onClick={() => void cancelarDrive().then(recargar)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {guia && (
        <GuiaDrive
          onCerrar={() => setGuia(false)}
          onListo={() => {
            setGuia(false);
            void conectar();
          }}
        />
      )}
      {lista && (
        <Ventana titulo="Copias en Google Drive" subtitulo={e.correo} icono="cloud_download" onCerrar={() => setLista(null)}>
          {lista.length === 0 && <p className="text-sm text-gray-500">Todavía no hay copias en esta cuenta.</p>}
          <ul className="flex flex-col gap-2">
            {lista.map((c) => (
              <li key={c.id} className="rounded-2xl bg-[#f5f6fa] p-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#1c1c1e]">{cuando(c)}</p>
                  <p className="text-xs text-gray-500 truncate">
                    {tamano(c.bytes || 0)} · {c.aqui ? 'Este computador' : `Otro computador${c.equipo ? ` (${c.equipo})` : ''}`}
                  </p>
                </div>
                <button type="button" className={botonChico} onClick={() => void recuperar(c)}>
                  Recuperar
                </button>
              </li>
            ))}
          </ul>
        </Ventana>
      )}
    </section>
  );
};
