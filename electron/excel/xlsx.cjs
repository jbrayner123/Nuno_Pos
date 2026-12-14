// Escritor mínimo de archivos .xlsx (Office Open XML) con fórmulas, estilos fijos
// y gráficas nativas de Excel (columnas, barras, líneas y torta).
// Recibe un "libro" ya armado por la ventana (src/utils/excelCuadre.ts) y lo vuelve archivo.
const AdmZip = require('adm-zip');

const esc = (t) =>
  String(t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Caracteres de control que Excel no acepta
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

// ---------- Estilos (índices de cellXfs) ----------
const FORMATO_PESOS = '"$"\\ #,##0;\\-"$"\\ #,##0;"$"\\ 0';
const ESTILOS = [
  // [nombre, fuente, relleno, borde, formato, alineación]
  ['normal', 0, 0, 0, 0, null],
  ['titulo', 1, 0, 0, 0, null],
  ['encabezado', 2, 2, 1, 0, 'center'],
  ['texto', 0, 0, 1, 0, null],
  ['pesos', 0, 0, 1, 164, null],
  ['pesosNegrita', 3, 0, 1, 164, null],
  ['etiqueta', 3, 0, 1, 0, null],
  ['total', 3, 3, 1, 164, null],
  ['amarillo', 3, 4, 1, 164, null],
  ['verde', 3, 5, 1, 164, null],
  ['rosado', 3, 6, 1, 164, null],
  ['numero', 0, 0, 1, 1, 'center'],
  ['nota', 4, 0, 0, 0, null],
  ['subtitulo', 5, 0, 0, 0, null],
  ['kpiValor', 6, 7, 1, 164, 'center'],
  ['kpiEtiqueta', 7, 7, 1, 0, 'center'],
  ['kpiNumero', 6, 7, 1, 1, 'center'],
  ['etiquetaRosada', 3, 6, 1, 0, null],
  ['etiquetaAmarilla', 3, 4, 1, 0, null],
  ['etiquetaVerde', 3, 5, 1, 0, null],
];
const INDICE_ESTILO = Object.fromEntries(ESTILOS.map((e, i) => [e[0], i]));

const stylesXml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="${esc(FORMATO_PESOS)}"/></numFmts>
<fonts count="8">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF0E1C2E"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
<font><i/><sz val="9"/><color rgb="FF5F6B7A"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><color rgb="FF006A61"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF0E1C2E"/><name val="Calibri"/></font>
<font><sz val="9"/><color rgb="FF5F6B7A"/><name val="Calibri"/></font>
</fonts>
<fills count="8">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF006A61"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE7EEFF"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF92D050"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFF9999"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF4F7FB"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFB8C2CE"/></left><right style="thin"><color rgb="FFB8C2CE"/></right><top style="thin"><color rgb="FFB8C2CE"/></top><bottom style="thin"><color rgb="FFB8C2CE"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${ESTILOS.length}">
${ESTILOS.map(
  ([, f, r, b, n, al]) =>
    `<xf numFmtId="${n}" fontId="${f}" fillId="${r}" borderId="${b}" xfId="0"${f ? ' applyFont="1"' : ''}${r ? ' applyFill="1"' : ''}${b ? ' applyBorder="1"' : ''}${n ? ' applyNumberFormat="1"' : ''}${al ? ` applyAlignment="1"><alignment horizontal="${al}" vertical="center" wrapText="1"/></xf>` : '/>'}`
).join('\n')}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// ---------- Referencias de celdas ----------
const letraColumna = (n) => {
  let s = '';
  let x = n + 1;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
};
const parseRef = (ref) => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) throw new Error(`Referencia inválida: ${ref}`);
  const col = m[1].split('').reduce((a, ch) => a * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
  return { col, fila: Number(m[2]) - 1 };
};

const celdaXml = (ref, celda) => {
  if (celda === null || celda === undefined) return '';
  const c = typeof celda === 'object' ? celda : { v: celda };
  const s = c.s ? INDICE_ESTILO[c.s] : 0;
  if (s === undefined) throw new Error(`Estilo desconocido: ${c.s}`);
  const sAttr = s ? ` s="${s}"` : '';
  if (c.f) {
    const valor =
      typeof c.v === 'number' && Number.isFinite(c.v)
        ? `<v>${c.v}</v>`
        : c.v !== undefined && c.v !== null && c.v !== ''
        ? `<v>${esc(c.v)}</v>`
        : '';
    const tipo = typeof c.v === 'string' ? ' t="str"' : '';
    return `<c r="${ref}"${sAttr}${tipo}><f>${esc(c.f.replace(/^=/, ''))}</f>${valor}</c>`;
  }
  if (typeof c.v === 'number' && Number.isFinite(c.v)) return `<c r="${ref}"${sAttr}><v>${c.v}</v></c>`;
  if (c.v === undefined || c.v === null || c.v === '') return sAttr ? `<c r="${ref}"${sAttr}/>` : '';
  return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
};

const hojaXml = (hoja, tieneDibujo) => {
  const filas = hoja.filas || [];
  const cols = (hoja.columnas || [])
    .map((ancho, i) => `<col min="${i + 1}" max="${i + 1}" width="${ancho}" customWidth="1"/>`)
    .join('');
  const filasXml = filas
    .map((fila, i) => {
      if (!fila || fila.length === 0) return '';
      const celdas = fila.map((c, j) => celdaXml(`${letraColumna(j)}${i + 1}`, c)).join('');
      return celdas ? `<row r="${i + 1}">${celdas}</row>` : '';
    })
    .join('');
  const combinadas = (hoja.combinadas || []).length
    ? `<mergeCells count="${hoja.combinadas.length}">${hoja.combinadas.map((r) => `<mergeCell ref="${r}"/>`).join('')}</mergeCells>`
    : '';
  const congelar = hoja.congelar
    ? (() => {
        const { col, fila } = parseRef(hoja.congelar);
        return `<sheetViews><sheetView workbookViewId="0"><pane${col ? ` xSplit="${col}"` : ''}${fila ? ` ySplit="${fila}"` : ''} topLeftCell="${hoja.congelar}" activePane="${fila && col ? 'bottomRight' : fila ? 'bottomLeft' : 'topRight'}" state="frozen"/></sheetView></sheetViews>`;
      })()
    : '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
${congelar}<sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${filasXml}</sheetData>${combinadas}${tieneDibujo ? '<drawing r:id="rId1"/>' : ''}
</worksheet>`;
};

// ---------- Gráficas ----------
const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

const colorSp = (hex) => `<c:spPr><a:solidFill><a:srgbClr val="${hex.replace('#', '')}"/></a:solidFill></c:spPr>`;
const lineaSp = (hex) =>
  `<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${hex.replace('#', '')}"/></a:solidFill><a:round/></a:ln></c:spPr>`;
const textoTitulo = (t) =>
  `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="es-CO" sz="1200" b="1"/><a:t>${esc(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;

const serieXml = (s, i, tipo, categorias, colores) => {
  const nombre = `<c:tx><c:v>${esc(s.nombre)}</c:v></c:tx>`;
  const cat = `<c:cat><c:strRef><c:f>${esc(categorias)}</c:f></c:strRef></c:cat>`;
  const val = `<c:val><c:numRef><c:f>${esc(s.valores)}</c:f></c:numRef></c:val>`;
  if (tipo === 'torta') {
    const puntos = (colores || [])
      .map((c, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/>${colorSp(c)}</c:dPt>`)
      .join('');
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${nombre}${puntos}<c:dLbls><c:numFmt formatCode="0%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="1"/></c:dLbls>${cat}${val}</c:ser>`;
  }
  if (tipo === 'linea') {
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${nombre}${lineaSp(s.color)}<c:marker><c:symbol val="circle"/><c:size val="5"/>${colorSp(s.color)}</c:marker>${cat}${val}<c:smooth val="0"/></c:ser>`;
  }
  return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${nombre}${colorSp(s.color)}<c:invertIfNegative val="0"/>${cat}${val}</c:ser>`;
};

const ejes = (formato = FORMATO_PESOS) =>
  `<c:catAx><c:axId val="500"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:txPr><a:bodyPr rot="-2700000"/><a:p><a:pPr><a:defRPr sz="800"/></a:pPr><a:endParaRPr lang="es-CO"/></a:p></c:txPr><c:crossAx val="600"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
  `<c:valAx><c:axId val="600"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E1E6EC"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${esc(formato)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:txPr><a:bodyPr/><a:p><a:pPr><a:defRPr sz="800"/></a:pPr><a:endParaRPr lang="es-CO"/></a:p></c:txPr><c:crossAx val="500"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;

const graficaXml = (g) => {
  const series = g.series.map((s, i) => serieXml(s, i, g.tipo, g.categorias, g.colores)).join('');
  let cuerpo;
  if (g.tipo === 'torta') {
    cuerpo = `<c:pieChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/></c:pieChart>`;
  } else if (g.tipo === 'linea') {
    cuerpo = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/><c:axId val="500"/><c:axId val="600"/></c:lineChart>${ejes(g.formato)}`;
  } else {
    const dir = g.tipo === 'barra' ? 'bar' : 'col';
    const apilada = g.apilada ? 'stacked' : 'clustered';
    cuerpo = `<c:barChart><c:barDir val="${dir}"/><c:grouping val="${apilada}"/><c:varyColors val="0"/>${series}<c:gapWidth val="60"/>${g.apilada ? '<c:overlap val="100"/>' : ''}<c:axId val="500"/><c:axId val="600"/></c:barChart>${ejes(g.formato)}`;
  }
  const leyenda = g.series.length > 1 || g.tipo === 'torta'
    ? `<c:legend><c:legendPos val="${g.tipo === 'torta' ? 'r' : 'b'}"/><c:overlay val="0"/></c:legend>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<c:lang val="es-CO"/><c:roundedCorners val="0"/>
<c:chart>${textoTitulo(g.titulo)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${cuerpo}</c:plotArea>${leyenda}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>
<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="D0D7E0"/></a:solidFill></a:ln></c:spPr>
<c:txPr><a:bodyPr/><a:p><a:pPr><a:defRPr sz="900"><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="es-CO"/></a:p></c:txPr>
</c:chartSpace>`;
};

const dibujoXml = (graficas, primerId) => {
  const anclas = graficas
    .map((g, i) => {
      const d = parseRef(g.desde);
      const h = parseRef(g.hasta);
      return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${d.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${d.fila}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${h.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${h.fila}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${primerId + i + 1}" name="Gráfica ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_A}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anclas}</xdr:wsDr>`;
};

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relsXml = (lista) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lista
    .map(([id, tipo, destino]) => `<Relationship Id="${id}" Type="${tipo}" Target="${destino}"/>`)
    .join('')}</Relationships>`;

const nombreHojaValido = (n) => String(n).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Hoja';

// libro = { hojas: [{ nombre, columnas, filas, combinadas, congelar, graficas: [{tipo, titulo, desde, hasta, categorias, series:[{nombre, valores, color}], colores, apilada, formato}] }] }
const crearXlsx = (libro) => {
  if (!libro || !Array.isArray(libro.hojas) || libro.hojas.length === 0) throw new Error('El libro no tiene hojas');
  const zip = new AdmZip();
  const agregar = (ruta, texto) => zip.addFile(ruta, Buffer.from(texto, 'utf8'));

  const tipos = [];
  let numGrafica = 0;
  let numDibujo = 0;
  const nombres = new Set();

  libro.hojas.forEach((hoja, i) => {
    const n = i + 1;
    const nombre = nombreHojaValido(hoja.nombre);
    if (nombres.has(nombre)) throw new Error(`Hoja repetida: ${nombre}`);
    nombres.add(nombre);
    const graficas = hoja.graficas || [];
    agregar(`xl/worksheets/sheet${n}.xml`, hojaXml(hoja, graficas.length > 0));
    tipos.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    if (graficas.length > 0) {
      numDibujo++;
      agregar(`xl/worksheets/_rels/sheet${n}.xml.rels`, relsXml([['rId1', `${REL}/drawing`, `../drawings/drawing${numDibujo}.xml`]]));
      agregar(`xl/drawings/drawing${numDibujo}.xml`, dibujoXml(graficas, numGrafica));
      tipos.push(`<Override PartName="/xl/drawings/drawing${numDibujo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      const relsDibujo = [];
      graficas.forEach((g, k) => {
        numGrafica++;
        agregar(`xl/charts/chart${numGrafica}.xml`, graficaXml(g));
        tipos.push(`<Override PartName="/xl/charts/chart${numGrafica}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        relsDibujo.push([`rId${k + 1}`, `${REL}/chart`, `../charts/chart${numGrafica}.xml`]);
      });
      agregar(`xl/drawings/_rels/drawing${numDibujo}.xml.rels`, relsXml(relsDibujo));
    }
  });

  agregar(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><bookViews><workbookView activeTab="${Math.max(0, Math.min(libro.hojaActiva || 0, libro.hojas.length - 1))}"/></bookViews><sheets>${libro.hojas
      .map((h, i) => `<sheet name="${esc(nombreHojaValido(h.nombre))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`
  );
  agregar(
    'xl/_rels/workbook.xml.rels',
    relsXml([
      ...libro.hojas.map((_, i) => [`rId${i + 1}`, `${REL}/worksheet`, `worksheets/sheet${i + 1}.xml`]),
      [`rId${libro.hojas.length + 1}`, `${REL}/styles`, 'styles.xml'],
    ])
  );
  agregar('xl/styles.xml', stylesXml());
  agregar('_rels/.rels', relsXml([['rId1', `${REL}/officeDocument`, 'xl/workbook.xml']]));
  agregar(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tipos.join('')}</Types>`
  );
  return zip.toBuffer();
};

module.exports = { crearXlsx, letraColumna, ESTILOS: Object.keys(INDICE_ESTILO) };
