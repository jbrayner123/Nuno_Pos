// Pantalla de Caja: buscador y ticket como protagonistas; a la derecha, lo que más se vende
// en un panel que se puede agrandar, achicar o esconder (como el de la Agenda).
// Cada parte vive en ./partes para que este archivo solo las junte.
import React, { useEffect, useRef, useState } from 'react';
import type { Producto, Venta } from '../../types';
import { useApp } from '../../context/AppContext';
import { avisar } from '../../utils/dialogos';
import { NuevoCliente } from '../clientes/NuevoCliente';
import { Buscador, coincide } from './partes/Buscador';
import { Cobrar } from './partes/Cobrar';
import { ProductoComun } from './partes/ProductoComun';
import { Rapidos } from './partes/Rapidos';
import { Recibo } from './partes/Recibo';
import { Ticket } from './partes/Ticket';
import { VentasDelDia } from './partes/VentasDelDia';
import { pitido } from './partes/sonido';
import { ResizableSplit } from '../common/ResizableSplit';
import { articulos, descuentoLinea, totalesDe } from './partes/tipos';
import { usarCuentas } from './partes/usarCuentas';
import { usarLector } from './partes/usarLector';
import { EVENTO_ELEGIR_CLIENTE, usarAtajosCaja, type AccionCaja } from './partes/atajos';
import { ListaAtajos } from './partes/ListaAtajos';
import { esComun } from './partes/tipos';
import { cajonDe } from '../../services/cajon';
import { FaltanUnidades } from './partes/FaltanUnidades';

type Ventanita = null | 'cobrar' | 'cliente' | 'clienteFiado' | 'comun' | 'ventas' | 'atajos';

/** Alto disponible para que el total y el botón Cobrar siempre se vean. */
const usarAlto = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState(640);
  useEffect(() => {
    const medir = () => ref.current && setAlto(Math.max(460, Math.floor(window.innerHeight - ref.current.getBoundingClientRect().top - 28)));
    medir();
    const t = setTimeout(medir, 400);
    window.addEventListener('resize', medir);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', medir);
    };
  }, []);
  return { ref, alto };
};

/** Si el panel de lo que más se vende está visible; se recuerda entre sesiones. */
const usarPanelRapidos = () => {
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem('nuno_caja_rapidos') !== 'oculto';
    } catch {
      return true;
    }
  });
  const cambiar = () =>
    setVisible((v) => {
      try {
        localStorage.setItem('nuno_caja_rapidos', v ? 'oculto' : 'visible');
      } catch {
        // sin almacenamiento: solo dura esta sesión
      }
      return !v;
    });
  return { visible, cambiar };
};

export const CajaView: React.FC = () => {
  const { productos, categorias, clientes, mascotas, ventas, turnoActual, registrarVenta, ajustarStock, currentUser, getStockStatus, getClienteSaldoFiado, configuracion, abrirCajon } = useApp();
  const cajaAbierta = turnoActual?.estado === 'abierto';
  const esAdmin = currentUser?.rol === 'administrador';
  const c = usarCuentas();
  const { cuenta } = c;
  const { ref, alto } = usarAlto();
  const panel = usarPanelRapidos();

  const [texto, setTexto] = useState('');
  const [ventana, setVentana] = useState<Ventanita>(null);
  const [recibo, setRecibo] = useState<{ venta: Venta; recibido?: number } | null>(null);
  const [aviso, setAviso] = useState('');
  const [faltan, setFaltan] = useState<Producto | null>(null);
  const ultimoCodigo = useRef({ codigo: '', cuando: 0 });

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(''), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const enTicket = (id: string) => cuenta.cart.find((l) => l.producto.id === id)?.cantidad ?? 0;

  const pedirAbrirCaja = () =>
    void avisar('Primero abre la caja (botón "Abrir caja" arriba) para poder vender.', { titulo: 'La caja está cerrada' }).then(() =>
      window.dispatchEvent(new Event('nuno:abrir-caja'))
    );

  /** Agrega un producto al ticket. Devuelve true si se pudo. */
  const agregar = (p: Producto, cantidad = 1): boolean => {
    if (!cajaAbierta) {
      pitido('error');
      pedirAbrirCaja();
      return false;
    }
    if (!c.agregar(p, cantidad)) {
      pitido('aviso');
      if (cantidad === 1) {
        // No hay unidades en el sistema pero el producto está ahí: se pregunta cuántas sumar.
        setFaltan(p);
        return false;
      }
      setAviso(p.stock_actual <= 0 ? `${p.nombre}: no quedan unidades.` : `${p.nombre}: solo quedan ${p.stock_actual}.`);
      return false;
    }
    pitido('bien');
    return true;
  };

  // Código del lector (o Enter en el buscador): primero código exacto, luego un único resultado por nombre
  const procesarCodigo = (codigo: string) => {
    const limpio = codigo.trim();
    if (!limpio) return;
    const ahora = Date.now();
    if (ultimoCodigo.current.codigo === limpio && ahora - ultimoCodigo.current.cuando < 300) return;
    ultimoCodigo.current = { codigo: limpio, cuando: ahora };
    const q = limpio.toLowerCase();
    const activos = productos.filter((p) => p.activo);
    const exacto = activos.find((p) => (p.codigo_barras || '').trim().toLowerCase() === q || (p.sku || '').toLowerCase() === q || p.id.toLowerCase() === q);
    const parecidos = exacto ? [] : activos.filter((p) => coincide(p, limpio));
    const elegido = exacto ?? (parecidos.length === 1 ? parecidos[0] : undefined);
    if (!elegido) {
      pitido('error');
      setTexto(limpio); // se queda escrito para que se vean las opciones
      return;
    }
    if (agregar(elegido)) setTexto('');
  };

  usarLector({
    pausado: ventana !== null || recibo !== null || faltan !== null,
    onCodigo: procesarCodigo,
    onAnterior: c.anterior,
    onSiguiente: c.siguiente,
    onPausado: () => {
      pitido('aviso');
      setAviso('Llegó un código del celular: cierra la ventana de encima para seguir vendiendo.');
    },
  });

  // Atajos de teclado (F1 muestra la lista)
  const atajo = (a: AccionCaja) => {
    const ultima = cuenta.cart[cuenta.cart.length - 1];
    switch (a) {
      case 'ayuda':
        return setVentana('atajos');
      case 'buscar': {
        const b = document.getElementById('pos-buscar') as HTMLInputElement | null;
        b?.focus();
        b?.select();
        return;
      }
      case 'comun':
        return cajaAbierta ? setVentana('comun') : pedirAbrirCaja();
      case 'borrarUltimo':
        if (ultima) c.quitar(ultima.producto.id);
        return;
      case 'mas':
        if (!ultima) return;
        if (!esComun(ultima.producto) && ultima.cantidad >= ultima.producto.stock_actual) {
          pitido('aviso');
          setFaltan(productos.find((p) => p.id === ultima.producto.id) ?? ultima.producto);
          return;
        }
        return c.sumar(ultima.producto.id, 1);
      case 'menos':
        if (ultima) c.sumar(ultima.producto.id, -1);
        return;
      case 'cliente':
        window.dispatchEvent(new Event(EVENTO_ELEGIR_CLIENTE));
        return;
      case 'cobrar':
        if (!cajaAbierta) return pedirAbrirCaja();
        if (cuenta.cart.length === 0) {
          pitido('aviso');
          setAviso('El ticket está vacío: agrega un producto antes de cobrar.');
          return;
        }
        return setVentana('cobrar');
      case 'siguiente':
        if (c.cuentas.length > 1) c.setActiva(c.cuentas[(c.indice + 1) % c.cuentas.length].id);
        return;
      case 'nuevo': {
        const n = c.nueva();
        setAviso(cuenta.cart.length > 0 ? `Caja ${n} abierta. La Caja ${cuenta.numero} queda en espera.` : `Caja ${n} abierta.`);
        return;
      }
    }
  };
  usarAtajosCaja({ pausado: ventana !== null || recibo !== null || faltan !== null, hacer: atajo });

  const t = totalesDe(cuenta);
  const resumen = {
    ventasHoy: ventas.filter((v) => v.estado === 'completada' && new Date(v.fecha_hora).toDateString() === new Date().toDateString()).length,
    enTicket: t.unidades,
    tickets: c.cuentas.length,
  };

  const cobrar = (pagos: { metodo: 'efectivo' | 'transferencia' | 'datafono' | 'fiado'; monto: number; referencia?: string }[], recibido: number) => {
    const r = registrarVenta({
      items: cuenta.cart.map((l) => ({
        producto_id: l.producto.id,
        cantidad: l.cantidad,
        precio_unitario: l.producto.precio_venta,
        nombre_producto: l.producto.nombre,
        descuento: descuentoLinea(l),
      })),
      pagos,
      cliente_id: cuenta.selectedClienteId || undefined,
      domicilio: cuenta.domicilioFee,
      descuento: t.descuento,
    });
    if (!r.success || !r.venta) return r.error || 'No se pudo registrar la venta.';
    // El cajón se abre solo si pagaron algo en efectivo y está prendido; si falla, la venta ya quedó
    const cajon = cajonDe(configuracion);
    if (cajon.activo && cajon.al_cobrar_efectivo && pagos.some((p) => p.metodo === 'efectivo' && p.monto > 0)) {
      void abrirCajon('efectivo', r.venta.numero).then((x) => {
        if (!x.success) setAviso(`Venta ${r.venta!.numero} registrada, pero el cajón no abrió: ${x.error}`);
      });
    }
    const enEspera = c.cuentas.find((k) => k.id !== cuenta.id && k.cart.length > 0);
    c.cerrar(cuenta.id);
    setVentana(null);
    setRecibo({ venta: r.venta, recibido: recibido || undefined });
    setAviso(enEspera ? `Venta ${r.venta.numero} lista. Sigue la Caja ${enEspera.numero}, que estaba en espera.` : `Venta ${r.venta.numero} registrada.`);
    return null;
  };

  const botonCajon = async () => {
    if (!cajaAbierta) return pedirAbrirCaja();
    const r = await abrirCajon('boton');
    setAviso(r.success ? 'Cajón abierto.' : `El cajón no abrió: ${r.error}`);
  };

  const principal = (
    <div className="h-full min-w-0 min-h-0 flex flex-col gap-4">
      {!cajaAbierta && (
        <div className="anim-subir shrink-0 rounded-[22px] bg-[#ffdad6] text-[#93000a] px-4 py-3 flex flex-wrap items-center gap-3">
          <span className="material-symbols-outlined text-2xl">lock</span>
          <div className="flex-1 min-w-[200px]">
            <p className="font-bold text-sm">La caja está cerrada</p>
            <p className="text-xs">Para vender, primero ábrela con la plata con la que empiezas el día.</p>
          </div>
          <button type="button" onClick={() => window.dispatchEvent(new Event('nuno:abrir-caja'))} className="h-10 px-4 rounded-full bg-[#93000a] hover:bg-[#6e0007] text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer">
            <span className="material-symbols-outlined text-lg">lock_open</span>
            Abrir caja
          </button>
        </div>
      )}
      <Buscador
        productos={productos}
        categorias={categorias}
        enTicket={enTicket}
        cajaAbierta={!!cajaAbierta}
        estadoStock={getStockStatus}
        texto={texto}
        onTexto={setTexto}
        onElegir={(p) => agregar(p)}
        onEnter={procesarCodigo}
        onProductoComun={() => (cajaAbierta ? setVentana('comun') : pedirAbrirCaja())}
        onMostrarRapidos={panel.visible ? undefined : panel.cambiar}
        onAtajos={() => setVentana('atajos')}
      />
      <div className="flex-1 min-h-[560px] lg:min-h-0">
        <Ticket
          c={c}
          clientes={clientes}
          mascotas={mascotas}
          verTelefono={esAdmin}
          saldo={getClienteSaldoFiado}
          cajaAbierta={!!cajaAbierta}
          aviso={aviso}
          onCerrarAviso={() => setAviso('')}
          onNuevoCliente={() => setVentana('cliente')}
          onCobrar={() => setVentana('cobrar')}
          onVentasDelDia={() => setVentana('ventas')}
          onAbrirCajon={cajonDe(configuracion).activo ? botonCajon : undefined}
        />
      </div>
    </div>
  );

  return (
    <div ref={ref} className="font-body lg:h-[var(--alto)]" style={{ ['--alto' as string]: `${alto}px` }}>
      <ResizableSplit
        storageKey="nuno_caja_rapidos_ancho"
        defaultRightWidth={340}
        minRightWidth={240}
        minLeftWidth={640}
        className="h-full"
        left={principal}
        right={
          panel.visible ? (
            <div className="h-full min-h-[280px]">
              <Rapidos productos={productos} ventas={ventas} categorias={categorias} enTicket={enTicket} onElegir={(p) => agregar(p)} onEsconder={panel.cambiar} resumen={resumen} />
            </div>
          ) : null
        }
      />

      {(ventana === 'cobrar' || ventana === 'clienteFiado') && (
        <Cobrar
          total={t.conDomicilio}
          unidades={`${articulos(t.unidades)} · Caja ${cuenta.numero}`}
          clienteId={cuenta.selectedClienteId}
          clientes={clientes}
          mascotas={mascotas}
          verTelefono={esAdmin}
          saldo={getClienteSaldoFiado}
          onCliente={c.cliente}
          onNuevoCliente={() => setVentana('clienteFiado')}
          onCerrar={() => setVentana(null)}
          onCobrar={cobrar}
        />
      )}
      {(ventana === 'cliente' || ventana === 'clienteFiado') && (
        <NuevoCliente
          onCerrar={() => setVentana(ventana === 'clienteFiado' ? 'cobrar' : null)}
          onCreado={(nuevo) => {
            c.cliente(nuevo.id);
            setVentana(ventana === 'clienteFiado' ? 'cobrar' : null);
          }}
        />
      )}
      {ventana === 'comun' && (
        <ProductoComun
          onCerrar={() => setVentana(null)}
          onAgregar={(p, n) => {
            if (agregar(p, n)) setVentana(null);
          }}
        />
      )}
      {ventana === 'ventas' && <VentasDelDia onCerrar={() => setVentana(null)} />}
      {ventana === 'atajos' && <ListaAtajos onCerrar={() => setVentana(null)} />}
      {faltan && (
        <FaltanUnidades
          producto={faltan}
          enTicket={enTicket(faltan.id)}
          onCerrar={() => setFaltan(null)}
          onAgregar={(n) => {
            ajustarStock(faltan.id, n, 'Llegó mercancía (agregado desde la caja al vender)', 'compra');
            c.agregar({ ...faltan, stock_actual: faltan.stock_actual + n }, 1);
            pitido('bien');
            setTexto('');
            setFaltan(null);
          }}
        />
      )}
      {recibo && <Recibo venta={recibo.venta} recibido={recibo.recibido} nueva onCerrar={() => setRecibo(null)} />}
    </div>
  );
};
