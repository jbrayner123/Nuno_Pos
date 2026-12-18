// Cajón de la plata conectado a la impresora térmica (lo maneja el programa nuno-hw).
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { CajonConfig } from '../../types';
import { cajonDe, estadoHw, hojaDePruebaHw, impresorasHw, abrirCajonCon } from '../../services/cajon';
import { Aviso, Segmentos, botonChico, campo, etiqueta } from '../common/formulario';
import { TituloTarjeta, tarjeta } from './piezas';

export const CajonMonedero: React.FC = () => {
  const { configuracion: cfg, updateConfiguracion } = useApp();
  const c = cajonDe(cfg);
  const [impresoras, setImpresoras] = useState<{ nombre: string; predeterminada: boolean }[]>([]);
  const [programa, setPrograma] = useState<'buscando' | 'listo' | 'falta'>('buscando');
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'error' | 'info'; texto: string } | null>(null);
  const [red, setRed] = useState({ host: c.host || '', puerto: String(c.puerto || 9100) });

  useEffect(() => {
    void estadoHw().then((r) => setPrograma(r.ok ? 'listo' : 'falta'));
    void impresorasHw().then((r) => setImpresoras(r.ok && r.impresoras ? r.impresoras : []));
  }, []);

  const cambiar = (d: Partial<CajonConfig>) => updateConfiguracion({ cajon: { ...c, ...d } });

  const guardarRed = () => {
    const puerto = Math.min(65535, Math.max(1, Number(red.puerto) || 9100));
    if (red.host.trim() !== (c.host || '') || puerto !== (c.puerto || 9100)) cambiar({ host: red.host.trim(), puerto });
  };

  const probar = async (hoja: boolean) => {
    setEstado({ tipo: 'info', texto: hoja ? 'Imprimiendo la hoja de prueba…' : 'Abriendo el cajón…' });
    const r = hoja ? await hojaDePruebaHw(cfg, c.activo) : await abrirCajonCon(cfg);
    setEstado(r.ok ? { tipo: 'ok', texto: hoja ? 'Listo: revisa que haya salido la hoja.' : 'Listo: el cajón debió abrirse.' } : { tipo: 'error', texto: r.error || 'No funcionó.' });
  };

  return (
    <section className={`${tarjeta} p-5 flex flex-col gap-4`}>
      <TituloTarjeta icono="inbox" texto="Cajón de la plata" tinte="bg-[#fef08a]/60 text-[#713f12]" />
      <p className="text-sm text-gray-500 leading-relaxed">El cajón va conectado a la impresora de recibos con su cable (RJ11). La impresora le da la orden de abrirse.</p>
      {programa === 'falta' && (
        <Aviso tipo="cruce" icono="info">
          Falta el programa del cajón en este computador. La caja sigue funcionando igual, solo sin abrir el cajón.
        </Aviso>
      )}
      <label className="flex items-center gap-2 text-sm text-[#1c1c1e] cursor-pointer">
        <input type="checkbox" checked={c.activo} onChange={(e) => cambiar({ activo: e.target.checked })} className="w-4 h-4 accent-[#1c1c1e]" />
        Tengo cajón conectado a la impresora
      </label>
      {c.activo && (
        <>
          <div>
            <span className={etiqueta}>¿Cómo está conectada la impresora?</span>
            <Segmentos etiquetaAria="Conexión de la impresora" opciones={['Por USB (Windows)', 'Por red (IP)']} elegida={c.conexion === 'red' ? 1 : 0} onCambiar={(i) => cambiar({ conexion: i ? 'red' : 'windows' })} />
          </div>
          {c.conexion === 'windows' ? (
            <div>
              <label htmlFor="cajon-impresora" className={etiqueta}>
                Impresora del cajón
              </label>
              <select id="cajon-impresora" value={c.impresora || ''} onChange={(e) => cambiar({ impresora: e.target.value })} className={`${campo} cursor-pointer`}>
                <option value="">La misma de los recibos{cfg.impresora ? ` (${cfg.impresora})` : ' (la de siempre de Windows)'}</option>
                {impresoras.map((i) => (
                  <option key={i.nombre} value={i.nombre}>
                    {i.nombre}
                    {i.predeterminada ? ' (la de siempre de Windows)' : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-[1fr_110px] gap-3">
              <div>
                <label htmlFor="cajon-host" className={etiqueta}>
                  IP de la impresora
                </label>
                <input id="cajon-host" value={red.host} onChange={(e) => setRed({ ...red, host: e.target.value })} onBlur={guardarRed} placeholder="Ej: 192.168.1.50" className={campo} />
              </div>
              <div>
                <label htmlFor="cajon-puerto" className={etiqueta}>
                  Puerto
                </label>
                <input id="cajon-puerto" inputMode="numeric" value={red.puerto} onChange={(e) => setRed({ ...red, puerto: e.target.value.replace(/\D/g, '').slice(0, 5) })} onBlur={guardarRed} className={campo} />
              </div>
            </div>
          )}
          <div>
            <span className={etiqueta}>Pin del cajón</span>
            <Segmentos etiquetaAria="Pin del cajón" opciones={['Pin 2 (casi todos)', 'Pin 5']} elegida={c.pin === 1 ? 1 : 0} onCambiar={(i) => cambiar({ pin: i ? 1 : 0 })} />
          </div>
          <label className="flex items-center gap-2 text-sm text-[#1c1c1e] cursor-pointer">
            <input type="checkbox" checked={c.al_cobrar_efectivo} onChange={(e) => cambiar({ al_cobrar_efectivo: e.target.checked })} className="w-4 h-4 accent-[#1c1c1e]" />
            Abrir solo al cobrar en efectivo
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void probar(false)} className={botonChico}>
              <span className="material-symbols-outlined text-lg">inbox</span>
              Probar cajón
            </button>
            <button type="button" onClick={() => void probar(true)} className={botonChico}>
              <span className="material-symbols-outlined text-lg">receipt</span>
              Hoja de prueba directa
            </button>
          </div>
        </>
      )}
      {estado && <Aviso tipo={estado.tipo}>{estado.texto}</Aviso>}
    </section>
  );
};
