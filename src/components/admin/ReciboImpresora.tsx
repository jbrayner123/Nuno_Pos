// Datos que salen en el recibo y la impresora que se usa.
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { Venta } from '../../types';
import { listaImpresoras, imprimirHtmlRecibo, type Impresora } from '../../services/impresora';
import { esDeRecibos, htmlRecibo, usuarioInstagram } from '../../utils/recibo';
import { Aviso, Segmentos, botonChico, campo, etiqueta } from '../common/formulario';
import { TituloTarjeta, tarjeta } from './piezas';

const PRUEBA: Venta = {
  id: 'prueba',
  numero: 'PRUEBA',
  fecha_hora: new Date().toISOString(),
  empleado_id: '',
  turno_id: '',
  total: 25000,
  estado: 'completada',
  items: [{ id: 'p', venta_id: 'prueba', producto_id: 'p', cantidad: 1, precio_unitario: 25000, subtotal: 25000, nombre_producto: 'Recibo de prueba' }],
  pagos: [{ id: 'p', venta_id: 'prueba', metodo: 'efectivo', monto: 25000 }],
};

export const ReciboImpresora: React.FC = () => {
  const { configuracion: cfg, updateConfiguracion } = useApp();
  const [impresoras, setImpresoras] = useState<Impresora[]>([]);
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'error' | 'info'; texto: string } | null>(null);
  const [datos, setDatos] = useState({ telefono_contacto: cfg.telefono_contacto || '', instagram: cfg.instagram || '', nit: cfg.nit || '', direccion: cfg.direccion || '', mensaje_recibo: cfg.mensaje_recibo || '' });

  useEffect(() => {
    void listaImpresoras().then(setImpresoras);
  }, []);

  const guardarDato = (k: keyof typeof datos) => {
    if ((cfg[k] || '') !== datos[k]) updateConfiguracion({ [k]: datos[k].trim() });
  };

  const probar = async () => {
    setEstado({ tipo: 'info', texto: 'Imprimiendo la prueba…' });
    const html = htmlRecibo(PRUEBA, { negocio: cfg.nombre_negocio, nit: datos.nit, direccion: datos.direccion, telefono: datos.telefono_contacto, instagram: datos.instagram, mensaje: datos.mensaje_recibo, anchoMm: cfg.papel_mm === 58 ? 58 : 80 });
    const r = await imprimirHtmlRecibo(html, cfg);
    setEstado(r.ok ? { tipo: 'ok', texto: 'Listo: revisa que haya salido bien.' } : 'cancelado' in r && r.cancelado ? null : { tipo: 'error', texto: r.error || 'No se pudo imprimir.' });
  };

  return (
    <section className={`${tarjeta} p-5 flex flex-col gap-4`}>
      <TituloTarjeta icono="print" texto="Recibo e impresora" tinte="bg-[#fadadd] text-[#1c1c1e]" />
      <div>
        <label htmlFor="cfg-impresora" className={etiqueta}>
          Impresora
        </label>
        <select
          id="cfg-impresora"
          value={cfg.impresora || ''}
          onChange={(e) => {
            const impresora = e.target.value;
            // El nombre dice el papel (POS-58, 5890…); se puede cambiar abajo
            updateConfiguracion({ impresora, recibo_directo: esDeRecibos(impresora), ...(esDeRecibos(impresora) && /58/.test(impresora) ? { papel_mm: 58 as const } : {}) });
          }}
          className={`${campo} cursor-pointer`}
        >
          <option value="">Preguntar cada vez</option>
          {impresoras.map((i) => (
            <option key={i.nombre} value={i.nombre}>
              {i.visible}
              {i.porDefecto ? ' (la de siempre de Windows)' : ''}
            </option>
          ))}
        </select>
        {impresoras.length === 0 && <p className="text-xs text-gray-500 mt-1">No se ve ninguna impresora instalada en este computador.</p>}
      </div>
      <div>
        <span className={etiqueta}>Ancho del papel</span>
        <Segmentos etiquetaAria="Ancho del papel" opciones={['80 mm (grande)', '58 mm (pequeño)']} elegida={cfg.papel_mm === 58 ? 1 : 0} onCambiar={(i) => updateConfiguracion({ papel_mm: i ? 58 : 80 })} />
      </div>
      {cfg.impresora && (
        <div>
          <span className={etiqueta}>Cómo se imprime</span>
          <Segmentos
            etiquetaAria="Cómo se imprime"
            opciones={['Directo (de recibos)', 'Hoja de Windows']}
            elegida={(cfg.recibo_directo ?? esDeRecibos(cfg.impresora)) ? 0 : 1}
            onCambiar={(i) => updateConfiguracion({ recibo_directo: i === 0 })}
          />
          <p className="text-xs text-gray-500 mt-1">Directo es para impresoras térmicas: el papel sale del largo justo. En una impresora normal usa “Hoja de Windows”.</p>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm text-[#1c1c1e] cursor-pointer">
        <input type="checkbox" checked={!!cfg.imprimir_siempre} onChange={(e) => updateConfiguracion({ imprimir_siempre: e.target.checked })} className="w-4 h-4 accent-[#1c1c1e]" />
        Imprimir solo al terminar cada venta
      </label>
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label htmlFor="cfg-tel" className={etiqueta}>
            WhatsApp del negocio
          </label>
          <input id="cfg-tel" value={datos.telefono_contacto} onChange={(e) => setDatos({ ...datos, telefono_contacto: e.target.value })} onBlur={() => guardarDato('telefono_contacto')} placeholder="Ej: 300 123 4567" className={campo} />
        </div>
        <div>
          <label htmlFor="cfg-insta" className={etiqueta}>
            Instagram (sale en el QR del recibo)
          </label>
          <input id="cfg-insta" value={datos.instagram} onChange={(e) => setDatos({ ...datos, instagram: e.target.value })} onBlur={() => guardarDato('instagram')} placeholder="Ej: @nunopetshop" className={campo} />
          {datos.instagram.trim() && !usuarioInstagram(datos.instagram) ? (
            <p className="text-xs text-[#93000a] mt-1">Eso no parece un usuario de Instagram. Escríbelo como @usuario o pega el enlace del perfil.</p>
          ) : (
            !datos.instagram.trim() && <p className="text-xs text-gray-500 mt-1">Si está vacío, el recibo sale sin QR.</p>
          )}
        </div>
        <div>
          <label htmlFor="cfg-nit" className={etiqueta}>
            NIT o cédula (opcional)
          </label>
          <input id="cfg-nit" value={datos.nit} onChange={(e) => setDatos({ ...datos, nit: e.target.value })} onBlur={() => guardarDato('nit')} placeholder="Ej: 1.234.567.890-1" className={campo} />
        </div>
        <div>
          <label htmlFor="cfg-dir" className={etiqueta}>
            Dirección (opcional)
          </label>
          <input id="cfg-dir" value={datos.direccion} onChange={(e) => setDatos({ ...datos, direccion: e.target.value })} onBlur={() => guardarDato('direccion')} placeholder="Ej: Calle 10 # 5-20, Bogotá" className={campo} />
        </div>
        <div>
          <label htmlFor="cfg-msg" className={etiqueta}>
            Mensaje al final (opcional)
          </label>
          <input id="cfg-msg" value={datos.mensaje_recibo} onChange={(e) => setDatos({ ...datos, mensaje_recibo: e.target.value })} onBlur={() => guardarDato('mensaje_recibo')} placeholder="Ej: ¡Gracias por tu compra!" className={campo} />
        </div>
      </div>
      {estado && <Aviso tipo={estado.tipo}>{estado.texto}</Aviso>}
      <button type="button" className={`${botonChico} self-start`} onClick={() => void probar()}>
        <span className="material-symbols-outlined text-base">print</span>
        Imprimir una prueba
      </button>
    </section>
  );
};
