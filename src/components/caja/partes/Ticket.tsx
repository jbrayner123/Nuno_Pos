// El ticket: pestañas (tickets en espera), cliente, productos, descuentos, domicilio y Cobrar.
import React, { useEffect, useRef, useState } from 'react';
import type { Cliente, Mascota } from '../../../types';
import { formatCOP } from '../../../utils/formatters';
import { confirmar } from '../../../utils/dialogos';
import { conPuntos, soloDigitos } from '../../common/formulario';
import { ElegirCliente } from './ElegirCliente';
import { articulos, brutoLinea, descuentoLinea, esComun, totalesDe, type LineaTicket } from './tipos';
import type { Cuentas } from './usarCuentas';

/** Descuento escrito en % o en $ (sobre "base"). */
const CampoDescuento: React.FC<{ base: number; valor: number; onCambiar: (monto: number) => void }> = ({ base, valor, onCambiar }) => {
  const [modo, setModo] = useState<'%' | '$'>('%');
  const [pct, setPct] = useState('');
  useEffect(() => {
    if (modo !== '%') return;
    const desdeTexto = Math.round((base * (parseFloat(pct) || 0)) / 100);
    if (desdeTexto !== valor) setPct(valor > 0 && base > 0 ? String(Math.round((valor / base) * 1000) / 10) : '');
  }, [valor, base, modo]);
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex p-0.5 rounded-full bg-white border border-[#e6e9f0] shrink-0">
        {(['%', '$'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModo(m)}
            className={`w-8 h-8 rounded-full text-xs font-bold cursor-pointer transition-colors ${modo === m ? 'bg-[#765469] text-white' : 'text-gray-500 hover:text-[#765469]'}`}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="relative flex-1">
        {modo === '%' ? (
          <input
            inputMode="decimal"
            value={pct}
            data-scanner-ignore="true"
            onChange={(e) => {
              const n = Math.min(100, Math.max(0, parseFloat(e.target.value.replace(',', '.')) || 0));
              setPct(e.target.value === '' ? '' : String(n));
              onCambiar(Math.round((base * n) / 100));
            }}
            placeholder="Ej: 10"
            className="w-full h-9 rounded-full bg-white border border-[#e6e9f0] pl-3 pr-8 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#fbcfe8]"
          />
        ) : (
          <input
            inputMode="numeric"
            value={valor > 0 ? conPuntos(String(valor)) : ''}
            data-scanner-ignore="true"
            onChange={(e) => onCambiar(Math.min(base, Number(soloDigitos(e.target.value)) || 0))}
            placeholder="Ej: 5.000"
            className="w-full h-9 rounded-full bg-white border border-[#e6e9f0] pl-3 pr-8 text-xs font-semibold font-mono focus:outline-none focus:ring-2 focus:ring-[#fbcfe8]"
          />
        )}
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-400 pointer-events-none">{modo}</span>
      </div>
    </div>
  );
};

const Chip: React.FC<{ activo: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }> = ({ activo, onClick, children, disabled }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
      activo ? 'bg-[#765469] text-white' : 'bg-[#fbcfe8]/40 text-[#765469] hover:bg-[#fbcfe8]'
    }`}
  >
    {children}
  </button>
);

const Linea: React.FC<{ l: LineaTicket; c: Cuentas; editando: boolean; onEditar: () => void }> = ({ l, c, editando, onEditar }) => {
  const comun = esComun(l.producto);
  const desc = descuentoLinea(l);
  return (
    <div className="anim-subir bg-white rounded-2xl border border-[#eef0f5] p-2.5 flex flex-col gap-2">
      <div className="flex items-center gap-2.5">
        <div className={`w-10 h-10 rounded-full shrink-0 overflow-hidden flex items-center justify-center ${comun ? 'bg-[#f8db42]' : 'bg-[#86f2e4]/40 text-[#006a61]'}`}>
          {l.producto.imagen_url ? (
            <img src={l.producto.imagen_url} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="material-symbols-outlined text-lg">{comun ? 'local_offer' : 'pets'}</span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-[#0e1c2e] leading-tight truncate">{l.producto.nombre}</p>
          <p className="text-[11px] text-gray-500">
            {comun ? 'Producto común' : `${l.producto.unidad_medida} · quedan ${l.producto.stock_actual}`}
          </p>
        </div>
        <div className="text-right shrink-0">
          {desc > 0 && <p className="text-[10px] text-gray-400 line-through font-mono">{formatCOP(brutoLinea(l))}</p>}
          <p className="text-[13px] font-bold font-mono text-[#0e1c2e]">{formatCOP(brutoLinea(l) - desc)}</p>
        </div>
        <button type="button" onClick={() => c.quitar(l.producto.id)} title="Quitar del ticket" className="w-8 h-8 rounded-full text-[#ba1a1a] hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer shrink-0">
          <span className="material-symbols-outlined text-lg">delete</span>
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center rounded-full bg-[#f5f7fb] border border-[#e6e9f0]">
          <button type="button" aria-label="Uno menos" onClick={() => c.sumar(l.producto.id, -1)} className="w-8 h-8 rounded-full hover:bg-[#ffdad6] font-bold cursor-pointer">
            −
          </button>
          <span className="w-7 text-center text-sm font-bold font-mono">{l.cantidad}</span>
          <button
            type="button"
            aria-label="Uno más"
            onClick={() => c.sumar(l.producto.id, 1)}
            disabled={!comun && l.cantidad >= l.producto.stock_actual}
            className="w-8 h-8 rounded-full hover:bg-[#86f2e4] font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            +
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEditar}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              desc > 0 ? 'bg-[#fbcfe8] text-[#765469]' : 'bg-[#f5f7fb] text-gray-500 hover:bg-[#fbcfe8]/60 hover:text-[#765469]'
            }`}
          >
            <span className="material-symbols-outlined text-sm">sell</span>
            {desc > 0 ? `-${formatCOP(desc)}` : 'Descuento'}
          </button>
          <span className="text-[11px] font-mono text-gray-500">{formatCOP(l.producto.precio_venta)} c/u</span>
        </div>
      </div>
      {editando && (
        <div className="anim-subir rounded-2xl bg-[#fbcfe8]/25 p-2.5 flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[5, 10, 15, 20].map((p) => {
              const v = Math.round((brutoLinea(l) * p) / 100);
              return (
                <Chip key={p} activo={desc === v && v > 0} onClick={() => c.descuentoEnLinea(l.producto.id, desc === v ? 0 : v)}>
                  {p}%
                </Chip>
              );
            })}
          </div>
          <CampoDescuento base={brutoLinea(l)} valor={desc} onCambiar={(m) => c.descuentoEnLinea(l.producto.id, m)} />
        </div>
      )}
    </div>
  );
};

export const Ticket: React.FC<{
  c: Cuentas;
  clientes: Cliente[];
  mascotas: Mascota[];
  verTelefono: boolean;
  saldo: (id: string) => number;
  cajaAbierta: boolean;
  aviso: string;
  onCerrarAviso: () => void;
  onNuevoCliente: () => void;
  onCobrar: () => void;
  onVentasDelDia: () => void;
  /** Solo si el cajón está prendido en Administración */
  onAbrirCajon?: () => void;
}> = ({ c, clientes, mascotas, verTelefono, saldo, cajaAbierta, aviso, onCerrarAviso, onNuevoCliente, onCobrar, onVentasDelDia, onAbrirCajon }) => {
  const { cuenta, cuentas } = c;
  const t = totalesDe(cuenta);
  const malo = /no abrió/.test(aviso);
  const [editando, setEditando] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<'descuento' | 'domicilio' | null>(null);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const pestanas = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const fuera = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [menu]);

  // La pestaña activa siempre a la vista
  useEffect(() => {
    const el = document.getElementById(`pos-tab-${cuenta.id}`);
    const caja = pestanas.current;
    if (el && caja) caja.scrollTo({ left: Math.max(0, el.offsetLeft + el.offsetWidth / 2 - caja.clientWidth / 2), behavior: 'smooth' });
  }, [cuenta.id, cuentas.length]);

  const cerrarCuenta = async (id: string) => {
    const x = cuentas.find((k) => k.id === id);
    if (x && x.cart.length > 0 && cuentas.length > 1) {
      const ok = await confirmar(`La Caja ${x.numero} tiene ${articulos(x.cart.reduce((a, l) => a + l.cantidad, 0))}. Si la cierras se pierden.`, {
        titulo: '¿Cerrar este ticket?',
        aceptar: 'Cerrar ticket',
        peligro: true,
      });
      if (!ok) return;
    }
    c.cerrar(id);
  };

  return (
    <section className="h-full min-h-0 bg-white rounded-[26px] shadow-sm flex flex-col overflow-hidden">
      {/* Tickets en espera */}
      <div className="shrink-0 bg-[#f0f3ff] p-2.5 flex items-center gap-1.5">
        <button type="button" onClick={c.anterior} disabled={c.indice <= 0} title="Ticket anterior (flecha izquierda)" className="w-8 h-8 rounded-full bg-white hover:bg-[#86f2e4] flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0">
          <span className="material-symbols-outlined text-lg">chevron_left</span>
        </button>
        <div ref={pestanas} className="flex items-center gap-1.5 overflow-x-auto flex-1 min-w-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {cuentas.map((k) => {
            const activa = k.id === cuenta.id;
            const n = k.cart.reduce((a, l) => a + l.cantidad, 0);
            const cli = clientes.find((x) => x.id === k.selectedClienteId);
            return (
              <button
                key={k.id}
                id={`pos-tab-${k.id}`}
                type="button"
                onClick={() => c.setActiva(k.id)}
                title={n > 0 ? `Caja ${k.numero}: ${articulos(n)}` : `Caja ${k.numero}`}
                className={`h-8 px-3 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${cuentas.length <= 3 ? 'flex-1 min-w-0 justify-center' : 'shrink-0'} ${
                  activa ? 'bg-[#0e1c2e] text-white' : n > 0 ? 'bg-[#fef08a] text-[#713f12] hover:bg-[#fde047]' : 'bg-white text-[#0e1c2e] hover:bg-[#eef1f7]'
                }`}
              >
                <span className="material-symbols-outlined text-sm">{n > 0 && !activa ? 'pause_circle' : 'point_of_sale'}</span>
                <span className="truncate">
                  Caja {k.numero}
                  {cli ? ` · ${cli.nombre_completo.split(' ')[0]}` : ''}
                </span>
                {n > 0 && <span className="font-mono">({n})</span>}
                {cuentas.length > 1 && (
                  <span
                    role="button"
                    title="Cerrar este ticket"
                    onClick={(e) => {
                      e.stopPropagation();
                      void cerrarCuenta(k.id);
                    }}
                    className={`material-symbols-outlined text-sm rounded-full ${activa ? 'hover:bg-white/20' : 'hover:bg-[#ffdad6] text-gray-500'}`}
                  >
                    close
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={c.siguiente} disabled={c.indice >= cuentas.length - 1} title="Ticket siguiente (flecha derecha)" className="w-8 h-8 rounded-full bg-white hover:bg-[#86f2e4] flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0">
          <span className="material-symbols-outlined text-lg">chevron_right</span>
        </button>
        <div ref={menuRef} className="relative shrink-0">
          <button type="button" onClick={() => setMenu(!menu)} title="Más opciones" aria-label="Más opciones" className="w-8 h-8 rounded-full bg-white hover:bg-[#eef1f7] flex items-center justify-center cursor-pointer">
            <span className="material-symbols-outlined text-lg">more_vert</span>
          </button>
          {menu && (
            <div className="anim-subir absolute right-0 top-full mt-2 z-40 w-64 bg-white rounded-2xl border border-[#e6e9f0] shadow-xl p-1.5">
              {[
                { icono: 'receipt_long', titulo: 'Ventas de hoy', detalle: 'Ver, reimprimir, devolver o anular', accion: onVentasDelDia },
                { icono: 'mop', titulo: 'Vaciar este ticket', detalle: `Quita todo de la Caja ${cuenta.numero}`, accion: c.vaciar },
                { icono: 'restart_alt', titulo: 'Borrar todos los tickets', detalle: 'Vuelve a empezar en Caja 1', accion: c.reiniciar, peligro: true },
              ].map((o) => (
                <button
                  key={o.titulo}
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    o.accion();
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 cursor-pointer ${o.peligro ? 'hover:bg-[#ffdad6]/60' : 'hover:bg-[#f5f7fb]'}`}
                >
                  <span className={`material-symbols-outlined w-8 h-8 rounded-full flex items-center justify-center text-lg shrink-0 ${o.peligro ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-[#86f2e4]/40 text-[#006a61]'}`}>
                    {o.icono}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-[#0e1c2e]">{o.titulo}</span>
                    <span className="block text-[11px] text-gray-500">{o.detalle}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        {onAbrirCajon && (
          <button type="button" onClick={onAbrirCajon} title="Abrir el cajón de la plata" aria-label="Abrir cajón" className="w-8 h-8 rounded-full bg-white hover:bg-[#fef08a] flex items-center justify-center cursor-pointer shrink-0">
            <span className="material-symbols-outlined text-lg">inbox</span>
          </button>
        )}
        <button type="button" onClick={c.nueva} title="Abrir otro ticket (F6)" aria-label="Abrir otro ticket" className="w-8 h-8 rounded-full bg-[#86f2e4] hover:bg-[#6bd8cb] flex items-center justify-center cursor-pointer shrink-0">
          <span className="material-symbols-outlined text-lg">add</span>
        </button>
      </div>

      {aviso && (
        <div className={`anim-subir shrink-0 mx-3 mt-3 rounded-2xl px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${malo ? 'bg-[#fff4cc] text-[#5c4300]' : 'bg-[#dcfce7] text-[#166534]'}`}>
          <span className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base">{malo ? 'warning' : 'check_circle'}</span>
            {aviso}
          </span>
          <button type="button" onClick={onCerrarAviso} title="Cerrar aviso" className="w-6 h-6 rounded-full hover:bg-white/60 flex items-center justify-center cursor-pointer">
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>
      )}

      {/* Cliente */}
      <div className="shrink-0 p-3 flex gap-2 items-center relative z-20">
        <ElegirCliente clientes={clientes} mascotas={mascotas} elegido={cuenta.selectedClienteId} verTelefono={verTelefono} saldo={saldo} onElegir={c.cliente} onNuevo={onNuevoCliente} conAtajo />
        <button type="button" onClick={onNuevoCliente} title="Nuevo cliente" aria-label="Nuevo cliente" className="w-10 h-10 rounded-full bg-[#fbcfe8] hover:bg-[#ffd8ed] text-[#2c1325] flex items-center justify-center shrink-0 cursor-pointer">
          <span className="material-symbols-outlined text-lg">person_add</span>
        </button>
      </div>

      {/* Productos */}
      <div className="flex-1 min-h-[96px] overflow-y-auto px-3 pb-3 flex flex-col gap-2">
        {cuenta.cart.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 text-gray-500 py-6">
            <span className="material-symbols-outlined text-3xl text-gray-300">shopping_basket</span>
            <p className="text-sm">Aún no hay productos en el ticket.</p>
            {!cajaAbierta && <p className="text-xs">Primero abre la caja para poder vender.</p>}
          </div>
        ) : (
          cuenta.cart.map((l) => (
            <Linea key={l.producto.id} l={l} c={c} editando={editando === l.producto.id} onEditar={() => setEditando(editando === l.producto.id ? null : l.producto.id)} />
          ))
        )}
      </div>

      {/* Descuento y domicilio */}
      <div className="shrink min-h-0 max-h-[40vh] overflow-y-auto bg-[#f8fafc] border-t border-[#eef0f5] p-3 flex flex-col gap-2 text-xs">
        <div className="flex justify-between text-gray-600">
          <span>Subtotal</span>
          <span className="font-mono">{formatCOP(t.bruto)}</span>
        </div>
        {t.enLineas > 0 && (
          <div className="flex justify-between text-[#765469]">
            <span>Descuentos en productos</span>
            <span className="font-mono">-{formatCOP(t.enLineas)}</span>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 items-start">
          <div className="rounded-2xl bg-white border border-[#e6e9f0] p-2 flex flex-col gap-2">
            <button type="button" onClick={() => setAbierto(abierto === 'descuento' ? null : 'descuento')} className="w-full flex justify-between items-center cursor-pointer">
              <span className="flex items-center gap-1 font-semibold text-[#0e1c2e]">
                <span className="material-symbols-outlined text-base text-[#765469]">sell</span>
                Descuento
                <span className={`material-symbols-outlined text-base transition-transform ${abierto === 'descuento' ? 'rotate-180' : ''}`}>expand_more</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 font-bold font-mono ${t.alTicket > 0 ? 'bg-[#fbcfe8] text-[#765469]' : 'bg-[#f5f7fb] text-gray-400'}`}>
                {t.alTicket > 0 ? `-${formatCOP(t.alTicket)}` : '$0'}
              </span>
            </button>
            {abierto === 'descuento' && (
              <div className="anim-subir flex flex-col gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 15, 20].map((p) => {
                    const base = t.bruto - t.enLineas;
                    const v = Math.round((base * p) / 100);
                    return (
                      <Chip key={p} disabled={base <= 0} activo={t.alTicket === v && v > 0} onClick={() => c.descuentoAlTicket(t.alTicket === v ? 0 : v)}>
                        {p}%
                      </Chip>
                    );
                  })}
                </div>
                <CampoDescuento base={t.bruto - t.enLineas} valor={t.alTicket} onCambiar={c.descuentoAlTicket} />
              </div>
            )}
          </div>
          <div className="rounded-2xl bg-white border border-[#e6e9f0] p-2 flex flex-col gap-2">
            <button type="button" onClick={() => setAbierto(abierto === 'domicilio' ? null : 'domicilio')} className="w-full flex justify-between items-center cursor-pointer">
              <span className="flex items-center gap-1 font-semibold text-[#0e1c2e]">
                <span className="material-symbols-outlined text-base text-[#006a61]">moped</span>
                Domicilio
                <span className={`material-symbols-outlined text-base transition-transform ${abierto === 'domicilio' ? 'rotate-180' : ''}`}>expand_more</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 font-bold font-mono ${cuenta.domicilioFee > 0 ? 'bg-[#86f2e4] text-[#00201d]' : 'bg-[#f5f7fb] text-gray-400'}`}>
                {formatCOP(cuenta.domicilioFee)}
              </span>
            </button>
            {abierto === 'domicilio' && (
              <div className="anim-subir flex flex-col gap-2">
                <div className="grid grid-cols-4 gap-1.5">
                  {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                    const v = n * 1000;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => c.domicilio(cuenta.domicilioFee === v ? 0 : v)}
                        className={`h-8 rounded-full text-xs font-bold cursor-pointer transition-colors ${cuenta.domicilioFee === v ? 'bg-[#0e1c2e] text-white' : 'bg-[#f5f7fb] hover:bg-[#86f2e4]'}`}
                      >
                        {formatCOP(v)}
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input
                    inputMode="numeric"
                    aria-label="Otro valor de domicilio"
                    data-scanner-ignore="true"
                    value={cuenta.domicilioFee > 0 ? conPuntos(String(cuenta.domicilioFee)) : ''}
                    onChange={(e) => c.domicilio(Number(soloDigitos(e.target.value, 7)) || 0)}
                    placeholder="Otro valor"
                    className="w-full h-9 pl-7 pr-3 rounded-full bg-white border border-[#e6e9f0] text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#86f2e4]"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Total y cobrar */}
      <div className="shrink-0 p-3 border-t border-[#eef0f5] flex flex-col gap-2">
        <div className="flex justify-between items-center px-1">
          <span className="font-bold text-sm text-[#0e1c2e]">Total {t.unidades > 0 && <span className="font-normal text-gray-500 text-xs">· {articulos(t.unidades)}</span>}</span>
          <span className="font-display font-bold text-2xl text-[#006a61]">{formatCOP(t.conDomicilio)}</span>
        </div>
        {cajaAbierta ? (
          <button
            type="button"
            onClick={onCobrar}
            disabled={cuenta.cart.length === 0}
            title="Cobrar (F12)"
            className="h-12 rounded-full bg-[#006a61] hover:bg-[#00504a] disabled:bg-gray-200 disabled:text-gray-400 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            <span className="material-symbols-outlined text-xl">payments</span>
            {cuenta.cart.length === 0 ? 'Agrega productos para cobrar' : 'Cobrar'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('nuno:abrir-caja'))}
            className="h-12 rounded-full bg-[#ffdad6] hover:bg-[#ffc9c2] text-[#93000a] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-xl">lock_open</span>
            La caja está cerrada: ábrela para cobrar
          </button>
        )}
      </div>
    </section>
  );
};
