// Ventana para cobrar el ticket: efectivo, transferencia, datáfono, mixto o fiado.
import { Tecla } from './verAtajos';
import React, { useEffect, useRef, useState } from 'react';
import type { Cliente, Mascota, MetodoPago } from '../../../types';
import { formatCOP } from '../../../utils/formatters';
import { Aviso, CampoPrecio, Segmentos, Ventana, botonPrincipal, botonSuave, campo, etiqueta } from '../../common/formulario';
import { ElegirCliente } from './ElegirCliente';
import type { MetodoCobro } from './tipos';

export interface PagoHecho {
  metodo: MetodoPago;
  monto: number;
  referencia?: string;
}

const METODOS: { id: MetodoCobro; nombre: string }[] = [
  { id: 'efectivo', nombre: 'Efectivo' },
  { id: 'transferencia', nombre: 'Transferencia' },
  { id: 'datafono', nombre: 'Datáfono' },
  { id: 'mixto', nombre: 'Mixto' },
  { id: 'fiado', nombre: 'Fiado' },
];

const n = (d: string) => Number(d || '0');

export const Cobrar: React.FC<{
  total: number;
  unidades: string;
  clienteId: string;
  clientes: Cliente[];
  mascotas: Mascota[];
  verTelefono: boolean;
  saldo: (id: string) => number;
  onCliente: (id: string) => void;
  onNuevoCliente: () => void;
  onCerrar: () => void;
  /** Devuelve un error si no se pudo registrar. */
  onCobrar: (pagos: PagoHecho[], recibido: number) => string | null;
}> = ({ total, unidades, clienteId, clientes, mascotas, verTelefono, saldo, onCliente, onNuevoCliente, onCerrar, onCobrar }) => {
  const [metodo, setMetodo] = useState<MetodoCobro>('efectivo');
  const [recibido, setRecibido] = useState(String(total));
  const [enEfectivo, setEnEfectivo] = useState(String(Math.round(total / 2)));
  const [otro, setOtro] = useState<'transferencia' | 'datafono'>('transferencia');
  const [referencia, setReferencia] = useState('');
  const [error, setError] = useState('');
  const formulario = useRef<HTMLFormElement>(null);

  const elegir = (m: MetodoCobro) => {
    setMetodo(m);
    setError('');
    if (m === 'efectivo') setRecibido(String(total));
    if (m === 'mixto') {
      setEnEfectivo(String(Math.round(total / 2)));
      setRecibido('');
    }
  };

  // F1-F5 eligen la forma de pago y F12 confirma (solo si esta es la ventana de encima)
  const elegirRef = useRef(elegir);
  elegirRef.current = elegir;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const i = ['F1', 'F2', 'F3', 'F4', 'F5'].indexOf(e.key);
      if (i < 0 && e.key !== 'F12') return;
      const todas = document.querySelectorAll('[data-ventana-nuno]');
      const yo = formulario.current?.closest('[data-ventana-nuno]');
      if (!yo || todas[todas.length - 1] !== yo || document.querySelector('.nuno-dialogo, .nuno-flotante')) return;
      e.preventDefault();
      e.stopPropagation();
      if (i >= 0) elegirRef.current(METODOS[i].id);
      else formulario.current?.requestSubmit();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, []);

  const efectivoMixto = Math.min(total, n(enEfectivo));
  const restoMixto = total - efectivoMixto;
  const vuelto = metodo === 'efectivo' ? n(recibido) - total : metodo === 'mixto' && n(recibido) > 0 ? n(recibido) - efectivoMixto : 0;

  const confirmar = (e: React.FormEvent) => {
    e.preventDefault();
    let pagos: PagoHecho[] = [];
    let entregado = 0;
    if (metodo === 'efectivo') {
      if (n(recibido) < total) return setError(`El cliente entregó ${formatCOP(n(recibido))} y el total es ${formatCOP(total)}. Falta plata.`);
      pagos = [{ metodo: 'efectivo', monto: total }];
      entregado = n(recibido);
    } else if (metodo === 'transferencia' || metodo === 'datafono') {
      pagos = [{ metodo, monto: total, referencia: referencia.trim() || undefined }];
    } else if (metodo === 'mixto') {
      if (efectivoMixto <= 0 || restoMixto <= 0) return setError('En pago mixto escribe cuánto paga en efectivo (menos que el total).');
      if (n(recibido) > 0 && n(recibido) < efectivoMixto) return setError(`Entregó ${formatCOP(n(recibido))} en efectivo, pero esa parte es de ${formatCOP(efectivoMixto)}.`);
      pagos = [
        { metodo: 'efectivo', monto: efectivoMixto },
        { metodo: otro, monto: restoMixto, referencia: referencia.trim() || undefined },
      ];
      entregado = n(recibido);
    } else {
      if (!clienteId) return setError('Para anotar un fiado, elige primero el cliente.');
      pagos = [{ metodo: 'fiado', monto: total }];
    }
    const fallo = onCobrar(pagos, entregado);
    if (fallo) setError(fallo);
  };

  const textoBoton =
    metodo === 'fiado'
      ? 'Anotar fiado'
      : metodo === 'mixto'
        ? 'Cobrar pago mixto'
        : `Cobrar en ${METODOS.find((m) => m.id === metodo)!.nombre.toLowerCase()}`;

  return (
    <Ventana titulo="Cobrar" subtitulo={unidades} icono="payments" onCerrar={onCerrar} ancho="max-w-lg">
      <form ref={formulario} onSubmit={confirmar} className="flex flex-col gap-5">
        <div className="rounded-3xl bg-[#1c1c1e] text-white px-5 py-4 flex items-center justify-between">
          <span className="text-sm text-white/70">Total a cobrar</span>
          <span className="font-display font-bold text-3xl">{formatCOP(total)}</span>
        </div>

        <Segmentos etiquetaAria="Forma de pago" opciones={METODOS.map((m) => m.nombre)} elegida={METODOS.findIndex((m) => m.id === metodo)} onCambiar={(i) => elegir(METODOS[i].id)} teclas={METODOS.map((m, i) => <Tecla key={m.id} k={`F${i + 1}`} clara={m.id === metodo} />)} />

        {error && <Aviso tipo="error">{error}</Aviso>}

        {metodo === 'efectivo' && (
          <div className="flex flex-col gap-3">
            <div>
              <label htmlFor="cobro-recibido" className={etiqueta}>
                ¿Con cuánto paga?
              </label>
              <CampoPrecio id="cobro-recibido" valor={recibido} onCambiar={setRecibido} grande />
            </div>
            <Vuelto valor={vuelto} />
          </div>
        )}

        {(metodo === 'transferencia' || metodo === 'datafono') && (
          <div>
            <label htmlFor="cobro-ref" className={etiqueta}>
              {metodo === 'datafono' ? 'Número del voucher (opcional)' : 'Referencia o últimos números (opcional)'}
            </label>
            <input id="cobro-ref" value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ej: 482910" className={campo} />
          </div>
        )}

        {metodo === 'mixto' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cobro-mixto-efectivo" className={etiqueta}>
                  Parte en efectivo
                </label>
                <CampoPrecio id="cobro-mixto-efectivo" valor={enEfectivo} onCambiar={setEnEfectivo} />
              </div>
              <div>
                <span className={etiqueta}>Resto por {otro === 'datafono' ? 'datáfono' : 'transferencia'}</span>
                <div className="h-11 px-3.5 rounded-xl bg-[#f2f3f8] flex items-center font-mono font-bold text-[#1c1c1e]">{formatCOP(restoMixto)}</div>
              </div>
            </div>
            <Segmentos etiquetaAria="El resto se paga por" opciones={['Transferencia', 'Datáfono']} elegida={otro === 'datafono' ? 1 : 0} onCambiar={(i) => setOtro(i ? 'datafono' : 'transferencia')} />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cobro-mixto-recibido" className={etiqueta}>
                  ¿Con cuánto paga el efectivo? (opcional)
                </label>
                <CampoPrecio id="cobro-mixto-recibido" valor={recibido} onCambiar={setRecibido} placeholder={efectivoMixto ? efectivoMixto.toLocaleString('es-CO') : '0'} />
              </div>
              <div>
                <label htmlFor="cobro-ref" className={etiqueta}>
                  Referencia (opcional)
                </label>
                <input id="cobro-ref" value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ej: 482910" className={campo} />
              </div>
            </div>
            {n(recibido) > 0 && <Vuelto valor={vuelto} />}
          </div>
        )}

        {metodo === 'fiado' && (
          <div className="flex flex-col gap-2">
            <span className={etiqueta}>¿A quién se le fía?</span>
            <div className="flex gap-2 items-center relative z-20">
              <ElegirCliente obligatorio grande clientes={clientes} mascotas={mascotas} elegido={clienteId} verTelefono={verTelefono} saldo={saldo} onElegir={onCliente} onNuevo={onNuevoCliente} />
            </div>
            {clienteId && saldo(clienteId) > 0 && (
              <Aviso tipo="cruce" icono="account_balance_wallet">
                Ya debe {formatCOP(saldo(clienteId))}. Con esta compra quedaría debiendo {formatCOP(saldo(clienteId) + total)}.
              </Aviso>
            )}
          </div>
        )}

        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onCerrar} className={botonSuave}>
            Volver
          </button>
          <button type="submit" className={`${botonPrincipal} flex-1`}>
            <span className="material-symbols-outlined text-lg">check</span>
            {textoBoton}
            <Tecla k="F12" clara />
          </button>
        </div>
      </form>
    </Ventana>
  );
};

const Vuelto: React.FC<{ valor: number }> = ({ valor }) =>
  valor < 0 ? (
    <div className="rounded-2xl bg-[#ffdad6] px-4 py-3 flex justify-between items-center text-[#93000a]">
      <span className="text-sm font-semibold">Falta</span>
      <span className="font-mono font-bold text-xl">{formatCOP(-valor)}</span>
    </div>
  ) : (
    <div className="rounded-2xl bg-[#a6dcd4]/35 px-4 py-3 flex justify-between items-center text-[#00433d]">
      <span className="text-sm font-semibold">Vuelto para el cliente</span>
      <span className="font-mono font-bold text-xl">{formatCOP(valor)}</span>
    </div>
  );
