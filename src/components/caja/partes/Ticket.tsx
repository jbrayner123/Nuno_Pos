// El ticket: pestañas (tickets en espera), cliente, productos, descuentos, domicilio y Cobrar.
import React, { useEffect, useRef, useState } from 'react';
import type { Cliente, Mascota } from '../../../types';
import { formatCOP } from '../../../utils/formatters';
import { confirmar } from '../../../utils/dialogos';
import { conPuntos, soloDigitos } from '../../common/formulario';
import { ElegirCliente } from './ElegirCliente';
import { Tecla } from './verAtajos';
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
      <div className="flex p-0.5 rounded-full bg-white border border-[#ecedf2] shrink-0">
        {(['%', '$'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModo(m)}
            className={`w-8 h-8 rounded-full text-xs font-bold cursor-pointer transition-colors ${modo === m ? 'bg-[#1c1c1e] text-white' : 'text-gray-500 hover:text-[#1c1c1e]'}`}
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
            className="w-full h-9 rounded-full bg-white border border-[#ecedf2] pl-3 pr-8 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#fadadd]"
          />
        ) : (
          <input
            inputMode="numeric"
            value={valor > 0 ? conPuntos(String(valor)) : ''}
            data-scanner-ignore="true"
            onChange={(e) => onCambiar(Math.min(base, Number(soloDigitos(e.target.value)) || 0))}
            placeholder="Ej: 5.000"
            className="w-full h-9 rounded-full bg-white border border-[#ecedf2] pl-3 pr-8 text-xs font-semibold font-mono focus:outline-none focus:ring-2 focus:ring-[#fadadd]"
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
      activo ? 'bg-[#1c1c1e] text-white' : 'bg-[#e8e9ef] text-[#1c1c1e] hover:bg-[#fadadd]'
    }`}
  >
    {children}
  </button>
);

const Linea: React.FC<{ l: LineaTicket; c: Cuentas; editando: boolean; onEditar: () => void; ultima?: boolean }> = ({ l, c, editando, onEditar, ultima = false }) => {
  const comun = esComun(l.producto);
  const desc = descuentoLinea(l);
  return (
    <div className="anim-subir @container bg-[#f5f6fa] rounded-[28px] p-2.5 pr-3 flex flex-col gap-2">
      {/* Si el ticket es angosto, los botones bajan a una segunda fila en vez de salirse */}
      <div className="flex items-center gap-x-3 gap-y-2 flex-wrap @[620px]:flex-nowrap">
        <div className={`w-[52px] h-[52px] rounded-2xl shrink-0 overflow-hidden flex items-center justify-center ${comun ? 'bg-[#f6d066]' : 'bg-white text-[#2f7d7d]'}`}>
          {l.producto.imagen_url ? (
            <img src={l.producto.imagen_url} alt="" className="w-full h-full object-contain" />
          ) : (
            <span className="material-symbols-outlined text-xl">{comun ? 'local_offer' : 'pets'}</span>
          )}
        </div>
        <div className="flex-1 min-w-0 basis-[calc(100%-64px)] @[620px]:basis-auto">
          <p className="text-[15px] font-semibold text-[#1c1c1e] leading-tight truncate" title={l.producto.nombre}>{l.producto.nombre}</p>
          <p className="text-xs text-[#6e6e76] mt-0.5">{comun ? 'Producto común' : `${l.producto.unidad_medida} · quedan ${l.producto.stock_actual}`}</p>
        </div>
        <div className="flex items-center rounded-full bg-white p-1 shrink-0 ml-[64px] @[620px]:ml-0">
          <button type="button" aria-label="Uno menos" onClick={() => c.sumar(l.producto.id, -1)} className="w-8 h-8 rounded-full bg-[#f5f6fa] hover:bg-[#ffdad6] font-bold cursor-pointer">
            −
          </button>
          <span className="w-9 text-center text-[15px] font-bold font-mono">{l.cantidad}</span>
          <button
            type="button"
            aria-label="Uno más"
            onClick={() => c.sumar(l.producto.id, 1)}
            disabled={!comun && l.cantidad >= l.producto.stock_actual}
            className="w-8 h-8 rounded-full bg-[#f5f6fa] hover:bg-[#a6dcd4] font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            +
          </button>
        </div>
        <button
          type="button"
          onClick={onEditar}
          className={`h-9 rounded-full px-3 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
            desc > 0 ? 'bg-[#fadadd] text-[#7a3b46]' : 'bg-white text-[#1c1c1e] hover:bg-[#fadadd]'
          }`}
        >
          <span className="material-symbols-outlined text-base">sell</span>
          {desc > 0 ? `-${formatCOP(desc)}` : 'Descuento'}
        </button>
        <div className="text-right shrink-0 min-w-[92px] ml-auto @[620px]:ml-0">
          {desc > 0 && <p className="text-[10px] text-gray-400 line-through font-mono">{formatCOP(brutoLinea(l))}</p>}
          <p className="text-base font-bold font-mono text-[#1c1c1e] leading-tight">{formatCOP(brutoLinea(l) - desc)}</p>
          <p className="text-[11px] font-mono text-[#6e6e76]">{formatCOP(l.producto.precio_venta)} c/u</p>
        </div>
        {ultima && <Tecla k="Supr" className="shrink-0 -mr-1" />}
        <button type="button" onClick={() => c.quitar(l.producto.id)} title={ultima ? 'Quitar del ticket (Supr)' : 'Quitar del ticket'} className="w-8 h-8 rounded-full text-[#a0a0a8] hover:text-[#d9534f] hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer shrink-0">
          <span className="material-symbols-outlined text-lg">delete</span>
        </button>
      </div>
      {editando && (
        <div className="anim-subir rounded-[22px] bg-white p-2.5 flex flex-col gap-2">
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
    <section className="h-full min-h-0 bg-white rounded-[32px] flex flex-col overflow-hidden">
      {/* Tickets en espera */}
      <div className="shrink-0 px-4 pt-4 pb-1 flex items-center gap-2">
        <button type="button" onClick={c.anterior} disabled={c.indice <= 0} title="Ticket anterior (flecha izquierda)" className="w-9 h-9 rounded-full bg-[#f5f6fa] hover:bg-[#a6dcd4] flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0">
          <span className="material-symbols-outlined text-lg">chevron_left</span>
        </button>
        <div ref={pestanas} className="flex items-center gap-1.5 overflow-x-auto flex-1 min-w-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {cuentas.map((k, i) => {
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
                className={`h-11 pl-4 pr-1.5 rounded-full text-[15px] font-semibold flex items-center gap-2 cursor-pointer transition-colors shrink-0 ${
                  activa ? 'bg-[#1c1c1e] text-white' : n > 0 ? 'bg-[#f6d066] text-[#1c1c1e] hover:bg-[#f2c544]' : 'bg-[#e8e9ef] text-[#1c1c1e] hover:bg-[#dfe0e8]'
                }`}
              >
                <span className="material-symbols-outlined text-lg">{n > 0 && !activa ? 'pause_circle' : 'point_of_sale'}</span>
                <span className="truncate">
                  Caja {k.numero}
                  {cli ? ` · ${cli.nombre_completo.split(' ')[0]}` : ''}
                </span>
                {i === c.indice + 1 && <Tecla k="F5" />}
                <span className={`min-w-8 h-8 px-2 rounded-full flex items-center justify-center font-mono text-sm font-bold ${activa ? 'bg-white text-[#1c1c1e]' : 'bg-white/80'}`}>{n}</span>
                {cuentas.length > 1 && (
                  <span
                    role="button"
                    title="Cerrar este ticket"
                    onClick={(e) => {
                      e.stopPropagation();
                      void cerrarCuenta(k.id);
                    }}
                    className={`material-symbols-outlined text-base rounded-full p-1 ${activa ? 'hover:bg-white/20' : 'hover:bg-[#ffdad6] text-gray-500'}`}
                  >
                    close
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={c.siguiente} disabled={c.indice >= cuentas.length - 1} title="Ticket siguiente (flecha derecha)" className="w-9 h-9 rounded-full bg-[#f5f6fa] hover:bg-[#a6dcd4] flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0">
          <span className="material-symbols-outlined text-lg">chevron_right</span>
        </button>
        <div ref={menuRef} className="relative shrink-0">
          <button type="button" onClick={() => setMenu(!menu)} title="Más opciones" aria-label="Más opciones" className="w-11 h-11 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] flex items-center justify-center cursor-pointer">
            <span className="material-symbols-outlined text-lg">more_vert</span>
          </button>
          {menu && (
            <div className="anim-subir absolute right-0 top-full mt-2 z-40 w-64 bg-white rounded-2xl border border-[#ecedf2] shadow-xl p-1.5">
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
                  className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 cursor-pointer ${o.peligro ? 'hover:bg-[#ffdad6]/60' : 'hover:bg-[#f5f6fa]'}`}
                >
                  <span className={`material-symbols-outlined w-8 h-8 rounded-full flex items-center justify-center text-lg shrink-0 ${o.peligro ? 'bg-[#ffdad6] text-[#d9534f]' : 'bg-[#a6dcd4]/40 text-[#2f7d7d]'}`}>
                    {o.icono}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-[#1c1c1e]">{o.titulo}</span>
                    <span className="block text-[11px] text-gray-500">{o.detalle}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        {onAbrirCajon && (
          <button type="button" onClick={onAbrirCajon} title="Abrir el cajón de la plata" aria-label="Abrir cajón" className="w-11 h-11 rounded-full bg-[#f5f6fa] hover:bg-[#f6d066] flex items-center justify-center cursor-pointer shrink-0">
            <span className="material-symbols-outlined text-lg">inbox</span>
          </button>
        )}
        <button type="button" onClick={c.nueva} title="Abrir otro ticket (F6)" aria-label="Abrir otro ticket" className="relative w-11 h-11 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] flex items-center justify-center cursor-pointer shrink-0">
          <span className="material-symbols-outlined text-lg">add</span>
          <Tecla k="F6" className="absolute -top-1.5 -right-1.5" />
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
      <div className="shrink-0 px-4 py-3 flex gap-2.5 items-center relative z-20">
        <ElegirCliente clientes={clientes} mascotas={mascotas} elegido={cuenta.selectedClienteId} verTelefono={verTelefono} saldo={saldo} onElegir={c.cliente} onNuevo={onNuevoCliente} conAtajo />
        <button type="button" onClick={onNuevoCliente} title="Nuevo cliente" aria-label="Nuevo cliente" className="w-12 h-12 rounded-full bg-[#fadadd] hover:bg-[#f7c6cc] text-[#1c1c1e] flex items-center justify-center shrink-0 cursor-pointer">
          <span className="material-symbols-outlined text-lg">person_add</span>
        </button>
      </div>

      {/* Productos */}
      <div className="flex-1 min-h-[96px] overflow-y-auto px-4 pb-3 flex flex-col gap-2">
        {cuenta.cart.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 text-gray-500 py-6">
            <span className="material-symbols-outlined text-3xl text-gray-300">shopping_basket</span>
            <p className="text-sm">Aún no hay productos en el ticket.</p>
            {!cajaAbierta && <p className="text-xs">Primero abre la caja para poder vender.</p>}
          </div>
        ) : (
          cuenta.cart.map((l, i) => (
            <Linea key={l.producto.id} l={l} c={c} ultima={i === cuenta.cart.length - 1} editando={editando === l.producto.id} onEditar={() => setEditando(editando === l.producto.id ? null : l.producto.id)} />
          ))
        )}
      </div>

      {/* Descuento y domicilio */}
      <div className="shrink min-h-0 max-h-[40vh] overflow-y-auto px-4 pt-2 pb-2 flex flex-col gap-2 text-sm">
        <div className="flex justify-between text-[#6e6e76] text-xs px-2">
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
          <div className="rounded-[26px] bg-[#f5f6fa] px-4 py-3 flex flex-col gap-2">
            <button type="button" onClick={() => setAbierto(abierto === 'descuento' ? null : 'descuento')} className="w-full flex justify-between items-center cursor-pointer">
              <span className="flex items-center gap-1 font-semibold text-[#1c1c1e]">
                <span className="material-symbols-outlined text-lg text-[#1c1c1e]">sell</span>
                Descuento
                <span className={`material-symbols-outlined text-base transition-transform ${abierto === 'descuento' ? 'rotate-180' : ''}`}>expand_more</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 font-bold font-mono ${t.alTicket > 0 ? 'bg-[#fadadd] text-[#7a3b46]' : 'text-[#1c1c1e]'}`}>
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
          <div className="rounded-[26px] bg-[#f5f6fa] px-4 py-3 flex flex-col gap-2">
            <button type="button" onClick={() => setAbierto(abierto === 'domicilio' ? null : 'domicilio')} className="w-full flex justify-between items-center cursor-pointer">
              <span className="flex items-center gap-1 font-semibold text-[#1c1c1e]">
                <span className="material-symbols-outlined text-lg text-[#1c1c1e]">moped</span>
                Domicilio
                <span className={`material-symbols-outlined text-base transition-transform ${abierto === 'domicilio' ? 'rotate-180' : ''}`}>expand_more</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 font-bold font-mono ${cuenta.domicilioFee > 0 ? 'bg-[#a6dcd4] text-[#1c1c1e]' : 'text-[#1c1c1e]'}`}>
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
                        className={`h-8 rounded-full text-xs font-bold cursor-pointer transition-colors ${cuenta.domicilioFee === v ? 'bg-[#1c1c1e] text-white' : 'bg-white hover:bg-[#a6dcd4]'}`}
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
                    className="w-full h-9 pl-7 pr-3 rounded-full bg-white border border-[#ecedf2] text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#a6dcd4]"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Total y cobrar: barra negra como el boceto */}
      <div className="shrink-0 px-4 pb-4 pt-1">
        <div className="rounded-[30px] bg-[#1c1c1e] text-white pl-6 pr-2.5 py-2.5 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-white/70">Total{t.unidades > 0 ? ` · ${articulos(t.unidades)}` : ''}</p>
            <p className="font-display font-bold text-3xl leading-tight truncate">{formatCOP(t.conDomicilio)}</p>
          </div>
          {cajaAbierta ? (
            <button
              type="button"
              onClick={onCobrar}
              disabled={cuenta.cart.length === 0}
              title="Cobrar (F12)"
              className="h-14 px-7 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] disabled:bg-white/10 disabled:text-white/50 text-[#1c1c1e] text-base font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-xl">payments</span>
              {cuenta.cart.length === 0 ? 'Agrega productos para cobrar' : 'Cobrar'}
              <Tecla k="F12" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('nuno:abrir-caja'))}
              className="h-14 px-6 rounded-full bg-[#fadadd] hover:bg-[#f7c6cc] text-[#1c1c1e] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-xl">lock_open</span>
              Abre la caja para cobrar
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
