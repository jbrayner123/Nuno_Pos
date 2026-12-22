// Ventana con el recibo de una venta: se ve como imagen (igual al papel) para copiarla
// y pegarla en el WhatsApp del cliente, o imprimirlo.
import React, { useEffect, useState } from 'react';
import type { Venta } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { formatCOP } from '../../../utils/formatters';
import { htmlRecibo } from '../../../utils/recibo';
import { Aviso, Ventana, botonPrincipal, botonSuave } from '../../common/formulario';
import { datosRecibo, imprimirRecibo } from './imprimir';
import { copiarImagen, imagenRecibo } from '../../../services/impresora';

export const Recibo: React.FC<{
  venta: Venta;
  recibido?: number;
  /** true: recién vendida (muestra "Nueva venta"). */
  nueva?: boolean;
  onCerrar: () => void;
}> = ({ venta, recibido, nueva = false, onCerrar }) => {
  const { configuracion, empleados, clientes, mascotas } = useApp();
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'error' | 'info'; texto: string } | null>(null);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [imagen, setImagen] = useState<string | null>(null);
  // La ventana se abre cuando la imagen está lista (o si tarda/falla), para que no salte de tamaño
  const [listo, setListo] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const anchoMm = configuracion.papel_mm === 58 ? 58 : 80;
  const html = htmlRecibo(venta, datosRecibo(configuracion, venta, empleados, clientes, mascotas, recibido));
  const efectivo = venta.pagos.filter((p) => p.metodo === 'efectivo').reduce((a, p) => a + p.monto, 0);
  const vuelto = recibido && recibido > efectivo && efectivo > 0 ? recibido - efectivo : 0;

  const imprimir = async () => {
    setImprimiendo(true);
    setEstado({ tipo: 'info', texto: 'Enviando a la impresora…' });
    const r = await imprimirRecibo(configuracion, venta, empleados, clientes, mascotas, recibido);
    setImprimiendo(false);
    if (r.ok) setEstado({ tipo: 'ok', texto: 'Recibo enviado a la impresora.' });
    else if ('cancelado' in r && r.cancelado) setEstado(null);
    else setEstado({ tipo: 'error', texto: r.error || 'No se pudo imprimir.' });
  };

  // El recibo se convierte en imagen (si no se puede, se muestra como antes)
  useEffect(() => {
    let vivo = true;
    const espera = setTimeout(() => vivo && setListo(true), 2500);
    void imagenRecibo(html, anchoMm).then((r) => {
      if (!vivo) return;
      if (r.ok && r.imagen) setImagen(r.imagen);
      setListo(true);
    });
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [html, anchoMm]);

  const copiar = async () => {
    if (!imagen) return;
    const r = await copiarImagen(imagen);
    if (r.ok) {
      setCopiado(true);
      setEstado({ tipo: 'ok', texto: 'Imagen copiada. Abre el chat del cliente y pégala con Ctrl+V.' });
      setTimeout(() => setCopiado(false), 2500);
    } else setEstado({ tipo: 'error', texto: r.error || 'No se pudo copiar la imagen.' });
  };

  // Si en Administración está marcado "imprimir siempre", sale solo al terminar la venta
  useEffect(() => {
    if (nueva && configuracion.imprimir_siempre && configuracion.impresora) void imprimir();
  }, []);

  if (!listo) return null;

  return (
    <Ventana
      titulo={nueva ? 'Venta registrada' : `Recibo ${venta.numero}`}
      subtitulo={nueva ? `Recibo ${venta.numero}` : venta.estado === 'anulada' ? 'Esta venta está anulada' : undefined}
      icono={nueva ? 'task_alt' : 'receipt_long'}
      onCerrar={onCerrar}
      ancho="max-w-md"
    >
      {vuelto > 0 && (
        <div className="rounded-3xl bg-[#a6dcd4]/40 px-5 py-4 flex items-center justify-between text-[#00433d]">
          <span className="text-sm font-semibold">Vuelto para el cliente</span>
          <span className="font-display font-bold text-3xl">{formatCOP(vuelto)}</span>
        </div>
      )}
      <div className="rounded-2xl bg-[#e8e9ef] p-3 flex justify-center max-h-[46vh] overflow-y-auto">
        {imagen ? (
          <img
            src={imagen}
            alt={`Recibo ${venta.numero}`}
            data-recibo-imagen
            draggable
            className="bg-white shadow-sm rounded-md h-auto self-start"
            style={{ width: anchoMm === 58 ? 219 : 302 }}
          />
        ) : (
          <iframe title="Vista del recibo" srcDoc={html} sandbox="" className="bg-white shadow-sm rounded-md" style={{ width: anchoMm === 58 ? 236 : 316, height: 560, border: 0 }} />
        )}
      </div>
      {estado && <Aviso tipo={estado.tipo}>{estado.texto}</Aviso>}
      {!configuracion.impresora && (
        <p className="text-xs text-gray-500 -mt-2">
          Aún no hay impresora elegida: al imprimir, Windows te pregunta cuál usar. Puedes dejar una fija en Administración → Recibo e impresora.
        </p>
      )}
      <button
        type="button"
        onClick={() => void copiar()}
        disabled={!imagen}
        data-copiar-recibo
        className={`${copiado ? 'bg-[#a6dcd4] text-[#00433d]' : 'bg-[#25d366] text-white hover:brightness-95'} h-12 rounded-full font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 transition-colors`}
      >
        <span className="material-symbols-outlined text-lg">{copiado ? 'check' : 'content_copy'}</span>
        {copiado ? 'Copiada' : 'Copiar imagen para WhatsApp'}
      </button>
      <div className="flex gap-2">
        <button type="button" onClick={() => void imprimir()} disabled={imprimiendo} className={`${nueva ? botonSuave : botonPrincipal} flex-1`}>
          <span className="material-symbols-outlined text-lg">print</span>
          Imprimir recibo
        </button>
        {nueva && (
          <button type="button" onClick={onCerrar} className={`${botonPrincipal} flex-1`}>
            <span className="material-symbols-outlined text-lg">add_shopping_cart</span>
            Nueva venta
          </button>
        )}
      </div>
    </Ventana>
  );
};
