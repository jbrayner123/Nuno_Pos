// Vuelve fáciles de leer los textos del historial de Administración (también los viejos ya guardados).
const pesos = (n: string) => `$${Number(n).toLocaleString('es-CO')}`;

export const textoMovimiento = (detalle: string): string => {
  let t = detalle;
  t = t.replace(/^Apertura de turno \S+ con base de/, 'Abrió la caja con');
  t = t.replace(/^Cierre de turno \S+\. Base: ([^|]+)\| Esperado: ([^|]+)\| Contado: ([^|]+)\| Diferencia: (.+)$/, (_, base, esp, cont, dif) => {
    const d = Number(String(dif).replace(/[^\d-]/g, ''));
    const cuadre = d === 0 ? 'cuadró exacto' : d > 0 ? `sobraron ${String(dif).replace('-', '').trim()}` : `faltaron ${String(dif).replace('-', '').trim()}`;
    return `Cerró la caja: había que tener ${esp.trim()}, contó ${cont.trim()} (${cuadre}). Base ${base.trim()}`;
  });
  t = t.replace(/^Creación de producto nuevo: (.+) \(Stock inicial: (\d+)\)$/, (_, n, s) => `Producto nuevo: ${n} (${s} ${s === '1' ? 'unidad' : 'unidades'})`);
  t = t.replace(/^Edición de producto: (.+) \(Venta: (\d+(?:\.\d+)?), Compra\/Costo: (\d+(?:\.\d+)?)\)$/, (_, n, v, c) => `Cambió el producto ${n}: se vende a ${pesos(v)}${Number(c) > 0 ? `, costó ${pesos(c)}` : ''}`);
  t = t.replace(/^Ajuste de stock \(\+?(-?\d+)\) en (.+)\. Motivo: (.+)$/, (_, n, p, m) => {
    const k = Number(n);
    return `${k >= 0 ? 'Agregó' : 'Sacó'} ${Math.abs(k)} ${Math.abs(k) === 1 ? 'unidad' : 'unidades'} de ${p} (${m})`;
  });
  t = t.replace(/^Devolución en venta (\S+) \((efectivo|transferencia|descuento_fiado)\)/, (_, v, m) => `Devolución de la venta ${v} (${m === 'descuento_fiado' ? 'se restó del fiado' : `en ${m}`})`);
  t = t.replace(/^Anulación de venta/, 'Anuló la venta');
  t = t.replace(/ -> Total: /, ' → ahora debe ');
  t = t.replace(/^(Venta \S+) a Mostrador /, '$1 a cliente de paso ');
  t = t.replace(/\bturno-\d+\b/g, 'de caja');
  return t;
};
