// Ajustes del cuadre (solo administradoras): base de la caja y cuenta de Nuno-Baños.
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { estadoBanos, guardarCuentaBanos, olvidarCuentaBanos } from '../../services/banos';
import { BASE_CAJA_POR_DEFECTO } from '../../utils/billetes';
import { formatCOP } from '../../utils/formatters';
import { confirmar } from '../../utils/dialogos';

const card =
  'bg-white rounded-3xl border border-[#e6e9f0] shadow-[0_1px_2px_rgba(14,28,46,0.04),0_10px_28px_-16px_rgba(14,28,46,0.18)]';
const field =
  'w-full h-11 rounded-2xl bg-[#f5f7fb] border border-[#e6e9f0] px-4 text-sm text-[#0e1c2e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#86f2e4] transition-colors';
const titulo = (icono: string, texto: string) => (
  <div className="flex items-center gap-2.5">
    <span className="w-9 h-9 rounded-2xl bg-[#cddbf4]/60 text-[#0e1c2e] flex items-center justify-center">
      <span className="material-symbols-outlined text-lg">{icono}</span>
    </span>
    <h3 className="font-display font-bold text-base text-[#0e1c2e]">{texto}</h3>
  </div>
);

export const AjustesCuadre: React.FC = () => {
  const { configuracion, updateConfiguracion } = useApp();
  const base = configuracion.base_caja ?? BASE_CAJA_POR_DEFECTO;
  const [baseTexto, setBaseTexto] = useState('');
  const [estado, setEstado] = useState<{ configurado: boolean; usuario: string | null }>({ configurado: false, usuario: null });
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [probando, setProbando] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    estadoBanos().then(setEstado);
  }, []);

  const conectar = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbando(true);
    setMensaje(null);
    const res = await guardarCuentaBanos(usuario, clave);
    setProbando(false);
    setClave('');
    if (res.ok) {
      setMensaje({ ok: true, texto: 'Conectado. La caja ya puede leer los baños.' });
      setEstado(await estadoBanos());
      setUsuario('');
    } else {
      setMensaje({ ok: false, texto: res.error || 'No se pudo conectar.' });
    }
  };

  const desconectar = async () => {
    if (
      !(await confirmar('Los baños tendrán que escribirse a mano en el cuadre.', {
        titulo: '¿Desconectar Nuno-Baños?',
        aceptar: 'Desconectar',
        peligro: true,
      }))
    )
      return;
    await olvidarCuentaBanos();
    setEstado(await estadoBanos());
    setMensaje(null);
  };

  return (
    <>
      <section className={`${card} p-5 flex flex-col gap-4`}>
        {titulo('account_balance_wallet', 'Base de la caja')}
        <p className="text-sm text-gray-500 leading-relaxed">
          Con cuánto se abre la caja cada día. Ahora es <strong className="text-[#0e1c2e]">{formatCOP(base)}</strong>.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = parseInt(baseTexto.replace(/\D/g, '') || '0', 10);
            if (n <= 0) return;
            updateConfiguracion({ base_caja: n });
            setBaseTexto('');
          }}
          className="flex gap-2"
        >
          <input
            inputMode="numeric"
            value={baseTexto}
            onChange={(e) => setBaseTexto(e.target.value.replace(/\D/g, ''))}
            placeholder={String(base)}
            aria-label="Nueva base de la caja"
            className={`${field} flex-1`}
          />
          <button type="submit" className="px-4 rounded-full bg-[#006a61] hover:bg-[#005049] text-white text-sm font-semibold cursor-pointer shrink-0">
            Guardar
          </button>
        </form>
      </section>

      <section className={`${card} p-5 flex flex-col gap-4`}>
        {titulo('shower', 'Conexión con Nuno-Baños')}
        <p className="text-sm text-gray-500 leading-relaxed">
          Con esta cuenta la <strong>Agenda</strong> del POS y Nuno-Baños son una sola: las citas se crean, mueven y cancelan en los dos
          lados, y el cuadre suma los baños terminados. Usa una cuenta de trabajadora creada en Nuno-Baños (por ejemplo{' '}
          <em>cajapos</em>). Las cuentas de administradora no se aceptan en la caja. Necesita internet.
        </p>
        {estado.configurado ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#d8f5ef] text-[#00513f] px-4 py-3 text-sm">
            <span className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">link</span>
              Conectada como <strong>{estado.usuario}</strong>
            </span>
            <button type="button" onClick={desconectar} className="text-xs font-bold underline cursor-pointer">
              Desconectar
            </button>
          </div>
        ) : (
          <form onSubmit={conectar} className="flex flex-col gap-2">
            <input
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder="Usuario de Nuno-Baños"
              aria-label="Usuario de Nuno-Baños"
              autoComplete="off"
              required
              className={field}
            />
            <input
              type="password"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              placeholder="Contraseña"
              aria-label="Contraseña de Nuno-Baños"
              autoComplete="new-password"
              required
              className={field}
            />
            <button
              type="submit"
              disabled={probando}
              className="h-11 rounded-full bg-[#006a61] hover:bg-[#005049] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {probando ? 'Probando…' : 'Conectar'}
            </button>
          </form>
        )}
        {mensaje && (
          <p role="status" className={`text-sm font-semibold ${mensaje.ok ? 'text-[#00513f]' : 'text-[#8a1010]'}`}>
            {mensaje.texto}
          </p>
        )}
        <p className="text-[11px] text-gray-500">La contraseña se guarda cifrada en este computador y no va en las copias de seguridad.</p>
      </section>
    </>
  );
};
