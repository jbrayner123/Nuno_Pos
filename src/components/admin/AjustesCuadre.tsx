// Ajustes del cuadre (solo administradoras): base de la caja y cuenta de Nuno-Baños.
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { estadoBanos, guardarCuentaBanos, olvidarCuentaBanos, type CuentaBanos, type EstadoConexionBanos } from '../../services/banos';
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
  const [estado, setEstado] = useState<EstadoConexionBanos>({ configurado: false, usuario: null });
  const recargar = () => estadoBanos().then(setEstado);

  useEffect(() => {
    recargar();
  }, []);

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
          lados, y el cuadre suma los baños terminados. Necesita internet.
        </p>
        <CuentaBanosForm
          cual="caja"
          titulo="Cuenta de la caja"
          ayuda="La usan los cajeros. Tiene que ser una cuenta normal de Nuno-Baños (no de administradora)."
          usuario={estado.caja ?? null}
          alCambiar={recargar}
        />
        <CuentaBanosForm
          cual="admin"
          titulo="Cuenta de administradora (opcional)"
          ayuda="Si la pones, las administradoras del POS trabajan con ella (por ejemplo milena). Si no, también usan la de la caja."
          usuario={estado.admin ?? null}
          alCambiar={recargar}
        />
        <p className="text-[11px] text-gray-500">La contraseña se guarda cifrada en este computador y no va en las copias de seguridad.</p>
      </section>
    </>
  );
};

// Una de las dos cuentas de Nuno-Baños: conectada (con botón para quitarla) o el formulario
const CuentaBanosForm: React.FC<{
  cual: CuentaBanos;
  titulo: string;
  ayuda: string;
  usuario: string | null;
  alCambiar: () => void;
}> = ({ cual, titulo: tituloCuenta, ayuda, usuario: conectada, alCambiar }) => {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [probando, setProbando] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  const conectar = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbando(true);
    setMensaje(null);
    const res = await guardarCuentaBanos(usuario, clave, cual);
    setProbando(false);
    setClave('');
    if (res.ok) {
      setMensaje({ ok: true, texto: 'Conectada.' });
      setUsuario('');
      alCambiar();
    } else {
      setMensaje({ ok: false, texto: res.error || 'No se pudo conectar.' });
    }
  };

  const desconectar = async () => {
    const aviso =
      cual === 'caja'
        ? 'Los cajeros ya no verán los baños y en el cuadre tendrán que escribirse a mano.'
        : 'Las administradoras pasarán a usar la cuenta de la caja.';
    if (!(await confirmar(aviso, { titulo: `¿Quitar la ${tituloCuenta.replace(' (opcional)', '').toLowerCase()}?`, aceptar: 'Quitar', peligro: true })))
      return;
    await olvidarCuentaBanos(cual);
    setMensaje(null);
    alCambiar();
  };

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#eef0f5] p-3.5">
      <div>
        <p className="text-sm font-bold text-[#0e1c2e]">{tituloCuenta}</p>
        <p className="text-xs text-gray-500 leading-relaxed">{ayuda}</p>
      </div>
      {conectada ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#d8f5ef] text-[#00513f] px-4 py-3 text-sm">
          <span className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-lg shrink-0">link</span>
            <span className="truncate">
              Conectada como <strong>{conectada}</strong>
            </span>
          </span>
          <button type="button" onClick={desconectar} className="text-xs font-bold underline cursor-pointer">
            Quitar
          </button>
        </div>
      ) : (
        <form onSubmit={conectar} className="flex flex-col gap-2">
          <input
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            placeholder="Usuario de Nuno-Baños"
            aria-label={`Usuario de Nuno-Baños (${tituloCuenta})`}
            autoComplete="off"
            required
            className={field}
          />
          <input
            type="password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            placeholder="Contraseña"
            aria-label={`Contraseña de Nuno-Baños (${tituloCuenta})`}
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
    </div>
  );
};
