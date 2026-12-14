// Arma el menú lateral y la barra de arriba (iguales en todas las pantallas del boceto)
(function () {
  const b = document.body.dataset;
  const items = [['caja','point_of_sale','Caja'],['inventario','inventory_2','Inventario','1'],['agenda','calendar_month','Agenda'],['clientes','group','Clientes'],['fiados','payments','Fiados'],['cuadre','calculate','Cuadre del día'],['dashboard','bar_chart','Dashboard'],['admin','admin_panel_settings','Administración']];
  const rapido = { caja: ['add_shopping_cart','Nueva venta'], inventario: ['add','Nuevo producto'], clientes: ['person_add','Nuevo cliente'], fiados: ['add','Anotar fiado'], agenda: ['event','Agendar cita'], admin: ['person_add','Agregar al equipo'], dashboard: ['download','Descargar Excel'] }[b.pantalla] || ['add_shopping_cart','Nueva venta'];
  const side = `<aside class="side">
    <div class="marca"><img src="../../public/nuno-logo.png"><div><b>Nuno Pet Shop</b><small>Caja de la tienda</small></div><span class="plegar"><span class="i" style="font-size:20px">keyboard_double_arrow_left</span></span></div>
    <div class="rapido"><span class="i">${rapido[0]}</span>${rapido[1]}</div>
    ${items.map(([id, ic, t, n]) => `<div class="it ${id === b.pantalla ? 'on' : ''}"><span class="i">${ic}</span>${t}${n ? `<span class="n">${n}</span>` : ''}</div>`).join('')}
    <div class="yo"><img src="../../public/avatars/avatar-katherin.png"><div><b>Katherin</b><small>Administradora</small></div><span class="i" style="margin-left:auto;color:#6E6E76">settings</span></div>
  </aside>`;
  const acc = (b.acciones || '').split('|').filter(Boolean).map((a) => { const [ic, t, on] = a.split(':'); return `<span class="chip ${on || ''}">${ic === 'dot' ? '<span class="dot"></span>' : `<span class="i">${ic}</span>`}${t}</span>`; }).join('');
  const barra = `<div class="barra"><h1>${b.titulo}</h1><span class="fecha">Lunes 14 de diciembre</span><div class="acc">${acc}<span class="chip" style="width:48px;padding:0;justify-content:center;position:relative"><span class="i">notifications</span><span style="position:absolute;top:8px;right:9px;width:9px;height:9px;border-radius:50%;background:#D9534F"></span></span></div></div>`;
  const app = document.querySelector('.app');
  app.insertAdjacentHTML('afterbegin', side);
  document.querySelector('.centro').insertAdjacentHTML('afterbegin', barra);
})();
