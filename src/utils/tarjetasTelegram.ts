// Tarjetas (imágenes) que la caja manda por Telegram: el aviso de inventario con
// las fotos de los productos y el resumen del cierre de caja.
// Aquí solo se arma el HTML; el proceso principal lo convierte en una foto PNG.
import type { DatosCierre } from './avisosTelegram.ts';
import { esc, plata } from './avisosTelegram.ts';

export interface RecursosTarjeta {
  fuenteTitulo?: string; // URL de Bricolage Grotesque Bold
  fuenteTexto?: string; // URL de Figtree (normal)
  fuenteTextoFuerte?: string; // URL de Figtree ExtraBold
  logo?: string; // URL del logo de NUNO
}

export interface ProductoTarjeta {
  nombre: string;
  stock: number;
  minimo: number;
  precio: number;
  imagen?: string; // URL ya lista para cargar (nuno-img://, data:, file:, http)
  categoria?: string;
  color?: string; // color de la categoría
}

/** Solo se aceptan URLs de imagen seguras dentro de url("…") y src="…". */
const urlSegura = (u?: string) => {
  if (!u) return '';
  const t = String(u).trim();
  if (!/^(nuno-img:|data:image\/|file:|https?:)/i.test(t)) return '';
  return t.replace(/["\\\n\r<>]/g, '');
};
const colorSeguro = (c?: string) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#cddbf4');

const base = (r: RecursosTarjeta) => `
@font-face{font-family:T;src:url("${urlSegura(r.fuenteTitulo)}");font-weight:700}
@font-face{font-family:B;src:url("${urlSegura(r.fuenteTexto)}");font-weight:400}
@font-face{font-family:B;src:url("${urlSegura(r.fuenteTextoFuerte)}");font-weight:800}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#f6f8fb}
body{width:480px;zoom:2;font-family:B,'Segoe UI',sans-serif;color:#0e1c2e;-webkit-font-smoothing:antialiased}
.t{font-family:T,'Segoe UI',sans-serif;font-weight:700;letter-spacing:-.01em}
.card{background:#f6f8fb;overflow:hidden}
.top{position:relative;padding:22px 24px 20px;color:#fff;overflow:hidden}
.top .huella{position:absolute;right:-18px;top:-22px;font-size:120px;opacity:.12;transform:rotate(-18deg)}
.marca{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;opacity:.92}
.marca img,.marca .sinlogo{width:30px;height:30px;border-radius:50%;background:#fff;object-fit:contain;padding:3px}
.top h1{font-size:30px;line-height:1.05;margin-top:14px}
.top p{font-size:14px;margin-top:6px;opacity:.9}
.cuerpo{padding:16px}
.pie{display:flex;justify-content:space-between;align-items:center;padding:12px 22px 16px;font-size:12px;color:#6b778a}
.pie b{color:#006a61}
`;

const marca = (r: RecursosTarjeta) =>
  `<div class="marca">${r.logo ? `<img src="${urlSegura(r.logo)}">` : '<span class="sinlogo"></span>'}NUNO Pet Shop</div>`;

const fechaLarga = (iso: string) => {
  const d = new Date(iso);
  const dia = d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
  return dia.charAt(0).toUpperCase() + dia.slice(1);
};
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });

const documento = (r: RecursosTarjeta, css: string, cuerpo: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${base(r)}${css}</style></head><body>${cuerpo}</body></html>`;

// ---------- Aviso de inventario ----------

const CSS_STOCK = `
.top{background:linear-gradient(135deg,#006a61 0%,#0b8a7e 55%,#35b3a3 100%)}
.top.rojo{background:linear-gradient(135deg,#93000a 0%,#ba1a1a 55%,#e0574f 100%)}
.prod{display:flex;gap:14px;background:#fff;border-radius:22px;padding:12px;margin-bottom:10px;box-shadow:0 1px 2px rgba(14,28,46,.05),0 8px 20px -14px rgba(14,28,46,.25)}
.foto{width:96px;height:96px;border-radius:18px;flex:none;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:42px;position:relative}
.foto img{width:100%;height:100%;object-fit:cover;display:block}
.foto.gris{filter:grayscale(1);opacity:.75}
.sello{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-12deg);background:#ba1a1a;color:#fff;font-size:11px;font-weight:800;letter-spacing:.08em;padding:4px 8px;border-radius:6px;border:2px solid #fff;filter:none}
.info{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:6px}
.nombre{font-size:18px;line-height:1.15;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.chip{font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px}
.estado{font-size:12px}
.estado.pocos{background:#fef3c7;color:#854d0e}
.estado.agotado{background:#ffdad6;color:#93000a}
.barra{height:8px;border-radius:999px;background:#eef0f5;overflow:hidden}
.barra i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#f8b500,#f8db42)}
.fila{display:flex;justify-content:space-between;font-size:12px;color:#6b778a}
.fila b{color:#0e1c2e}
.mas{text-align:center;font-size:13px;color:#6b778a;padding:4px 0 2px}
`;

export const MAX_PRODUCTOS_TARJETA = 6;

const tarjetaProducto = (p: ProductoTarjeta) => {
  const agotado = p.stock <= 0;
  const img = urlSegura(p.imagen);
  const fondo = `background-color:${colorSeguro(p.color)}`;
  const pct = agotado ? 0 : Math.max(8, Math.min(100, Math.round((p.stock / Math.max(1, p.minimo)) * 100)));
  const foto = `<div class="foto${agotado ? ' gris' : ''}" style='${fondo}'>${img ? `<img src="${img}" onerror="this.replaceWith('🐾')">` : '🐾'}</div>`;
  return `<div class="prod">
    ${agotado ? `<div style="position:relative;flex:none">${foto}<span class="sello">AGOTADO</span></div>` : foto}
    <div class="info">
      <div class="nombre t">${esc(p.nombre)}</div>
      <div class="chips">
        <span class="chip estado ${agotado ? 'agotado' : 'pocos'}">${agotado ? 'AGOTADO' : `QUEDAN ${p.stock}`}</span>
        ${p.categoria ? `<span class="chip" style="background:${colorSeguro(p.color)}">${esc(p.categoria)}</span>` : ''}
      </div>
      ${agotado ? '' : `<div class="barra"><i style="width:${pct}%"></i></div>`}
      <div class="fila"><span>Mínimo <b>${p.minimo}</b></span><span>Precio <b>${plata(p.precio)}</b></span></div>
    </div>
  </div>`;
};

export const tarjetaStock = (
  c: { agotados: ProductoTarjeta[]; pocos: ProductoTarjeta[] },
  cuando: string,
  r: RecursosTarjeta = {}
): string | null => {
  const todos = [...c.agotados, ...c.pocos];
  if (!todos.length) return null;
  const vistos = todos.slice(0, MAX_PRODUCTOS_TARJETA);
  const sobran = todos.length - vistos.length;
  const soloAgotados = c.agotados.length > 0 && c.pocos.length === 0;
  const titulo =
    c.agotados.length && c.pocos.length
      ? 'Hay que reponer'
      : c.agotados.length
      ? c.agotados.length > 1
        ? `Se agotaron ${c.agotados.length} productos`
        : 'Se agotó un producto'
      : c.pocos.length > 1
      ? `Quedan pocos de ${c.pocos.length} productos`
      : 'Quedan pocas unidades';
  const sub = [
    c.agotados.length ? `${c.agotados.length} agotado${c.agotados.length > 1 ? 's' : ''}` : '',
    c.pocos.length ? `${c.pocos.length} con pocas unidades` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return documento(
    r,
    CSS_STOCK,
    `<div class="card">
      <div class="top${soloAgotados ? ' rojo' : ''}"><span class="huella">🐾</span>${marca(r)}
        <h1 class="t">${titulo}</h1><p>${sub} · ${hora(cuando)}</p></div>
      <div class="cuerpo">${vistos.map(tarjetaProducto).join('')}${
        sobran > 0 ? `<div class="mas">y ${sobran} producto${sobran > 1 ? 's' : ''} más en Inventario</div>` : ''
      }</div>
      <div class="pie"><span>${fechaLarga(cuando)}</span><span>Revísalo en <b>Inventario</b></span></div>
    </div>`
  );
};

// ---------- Cierre de caja ----------

const CSS_CIERRE = `
.top{background:linear-gradient(135deg,#0e1c2e 0%,#1d3557 60%,#2c5282 100%)}
.quien{display:flex;align-items:center;gap:8px;margin-top:12px;font-size:14px}
.quien span{background:rgba(255,255,255,.14);padding:4px 10px;border-radius:999px}
.bloque{background:#fff;border-radius:22px;padding:16px 18px;margin-bottom:10px;box-shadow:0 1px 2px rgba(14,28,46,.05),0 8px 20px -14px rgba(14,28,46,.25)}
.eti{font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#6b778a}
.grande{font-size:40px;line-height:1;margin-top:6px;color:#006a61}
.grande small{font-family:B;font-size:14px;font-weight:800;color:#6b778a;margin-left:8px;letter-spacing:0}
.tira{display:flex;gap:2px;height:14px;border-radius:999px;overflow:hidden;margin:14px 0 12px;background:#eef0f5}
.tira i{display:block;height:100%}
.tira i:first-child{border-radius:999px 0 0 999px}.tira i:last-child{border-radius:0 999px 999px 0}
.leyenda{display:grid;grid-template-columns:1fr 1fr;gap:8px 16px}
.leyenda div{display:flex;align-items:center;gap:8px;font-size:14px}
.leyenda s{width:10px;height:10px;border-radius:3px;flex:none}
.leyenda b{margin-left:auto;font-weight:800}
.dos{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}
.mini{background:#fff;border-radius:20px;padding:12px 14px;box-shadow:0 1px 2px rgba(14,28,46,.05)}
.mini b{display:block;font-size:20px;margin-top:2px}
.filas div{display:flex;justify-content:space-between;font-size:15px;padding:7px 0;border-bottom:1px dashed #e6e9f0}
.filas div:last-child{border-bottom:0}
.filas b{font-weight:800}
.resultado{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:12px;padding:12px;border-radius:16px;font-size:20px}
.resultado.ok{background:#dcfce7;color:#15803d}
.resultado.sobra{background:#fef3c7;color:#854d0e}
.resultado.falta{background:#ffdad6;color:#93000a}
.aviso{display:flex;gap:10px;align-items:center;background:#fff7d6;border:1px solid #f8db42;border-radius:18px;padding:12px 14px;font-size:14px;margin-bottom:10px}
.aviso span{font-size:22px}
.nota{background:#fff;border-left:4px solid #86f2e4;border-radius:12px;padding:10px 14px;font-size:14px;color:#3b4a5e;margin-bottom:10px}
`;

const COLORES_PAGO: Record<keyof DatosCierre['porMetodo'], [string, string]> = {
  efectivo: ['Efectivo', '#0b8a7e'],
  transferencia: ['Transferencia', '#3a7bd5'],
  datafono: ['Datáfono', '#8e6cc9'],
  fiado: ['Fiado', '#e2a400'],
};

export const tarjetaCierre = (d: DatosCierre, r: RecursosTarjeta = {}): string => {
  const metodos = (Object.keys(COLORES_PAGO) as (keyof DatosCierre['porMetodo'])[]).filter((k) => d.porMetodo[k] > 0);
  const total = metodos.reduce((a, k) => a + d.porMetodo[k], 0);
  const tira = metodos
    .map((k) => `<i style="width:${((d.porMetodo[k] / Math.max(1, total)) * 100).toFixed(2)}%;background:${COLORES_PAGO[k][1]}"></i>`)
    .join('');
  const leyenda = metodos
    .map((k) => `<div><s style="background:${COLORES_PAGO[k][1]}"></s>${COLORES_PAGO[k][0]}<b>${plata(d.porMetodo[k])}</b></div>`)
    .join('');
  const resultado =
    d.diferencia === 0
      ? '<div class="resultado ok t">✓ Cuadró exacto</div>'
      : d.diferencia > 0
      ? `<div class="resultado sobra t">Sobró ${plata(d.diferencia)}</div>`
      : `<div class="resultado falta t">Faltó ${plata(-d.diferencia)}</div>`;
  const extras =
    d.deudasSaldadas || d.devoluciones
      ? `<div class="dos">
          <div class="mini"><span class="eti">🤝 Deudas saldadas</span><b class="t">${plata(d.deudasSaldadas)}</b></div>
          <div class="mini"><span class="eti">↩️ Devoluciones</span><b class="t">${plata(d.devoluciones)}</b></div>
        </div>`
      : '';
  const transf =
    d.transferenciasPorRevisar && d.transferenciasPorRevisar.cuantas > 0
      ? `<div class="aviso"><span>⏳</span><div><b>${d.transferenciasPorRevisar.cuantas} transferencia${
          d.transferenciasPorRevisar.cuantas > 1 ? 's' : ''
        } sin confirmar</b> por ${plata(d.transferenciasPorRevisar.total)}<br>Revísalas en Transferencias.</div></div>`
      : '';
  const nota = d.nota && d.nota.trim() ? `<div class="nota">📝 ${esc(d.nota.trim().slice(0, 300))}</div>` : '';
  return documento(
    r,
    CSS_CIERRE,
    `<div class="card">
      <div class="top"><span class="huella">🐾</span>${marca(r)}
        <h1 class="t">Cierre de caja</h1><p>${fechaLarga(d.cerrado_en)}</p>
        <div class="quien"><span>👤 ${esc(d.empleado)}</span><span>🕗 ${hora(d.abierto_en)} → ${hora(d.cerrado_en)}</span></div>
      </div>
      <div class="cuerpo">
        <div class="bloque"><span class="eti">Vendieron</span>
          <div class="grande t">${plata(total)}<small>${d.ventas} venta${d.ventas === 1 ? '' : 's'}</small></div>
          ${metodos.length ? `<div class="tira">${tira}</div><div class="leyenda">${leyenda}</div>` : ''}
        </div>
        ${extras}
        <div class="bloque"><span class="eti">🗄 Cajón</span>
          <div class="filas" style="margin-top:6px">
            <div><span>Base</span><b>${plata(d.base)}</b></div>
            <div><span>Debía haber</span><b>${plata(d.esperado)}</b></div>
            <div><span>Contaron</span><b>${plata(d.contado)}</b></div>
          </div>
          ${resultado}
        </div>
        ${transf}${nota}
      </div>
      <div class="pie"><span>Enviado por la caja</span><span><b>NUNO</b> Pet Shop</span></div>
    </div>`
  );
};

// ---------- Textos cortos que van debajo de la foto ----------

export const leyendaStock = (c: { agotados: { nombre: string }[]; pocos: { nombre: string; stock_actual: number }[] }) => {
  const partes: string[] = [];
  if (c.agotados.length) partes.push(`🔴 <b>Se agotó:</b> ${c.agotados.map((p) => esc(p.nombre)).join(', ')}`);
  if (c.pocos.length) partes.push(`🟡 <b>Quedan pocos:</b> ${c.pocos.map((p) => `${esc(p.nombre)} (${p.stock_actual})`).join(', ')}`);
  const t = partes.join('\n');
  return t.length > 900 ? `${t.slice(0, 897)}…` : t;
};

export const leyendaCierre = (d: DatosCierre) => {
  const total = d.porMetodo.efectivo + d.porMetodo.transferencia + d.porMetodo.datafono + d.porMetodo.fiado;
  const res = d.diferencia === 0 ? '✅ Cuadró exacto' : d.diferencia > 0 ? `🟡 Sobró ${plata(d.diferencia)}` : `🔴 Faltó ${plata(-d.diferencia)}`;
  return `🧾 <b>Cierre de caja</b> · ${esc(d.empleado)}\n💰 Vendieron <b>${plata(total)}</b> · ${res}`;
};
