//! Comandos ESC/POS (los que entienden casi todas las impresoras térmicas:
//! Epson, Xprinter, 3nStar, Bixolon, Star en modo ESC/POS...).
//! Aquí solo se arman los bytes; enviarlos es trabajo de `salida`.

pub const ESC: u8 = 0x1B;
pub const GS: u8 = 0x1D;

/// Pulso para abrir el cajón conectado a la impresora (cable RJ11).
/// `pin`: 0 = pin 2 (el normal), 1 = pin 5 (algunos cajones).
/// 25 × 2 ms = 50 ms encendido, 250 × 2 ms = 500 ms de espera.
pub fn pulso_cajon(pin: u8) -> [u8; 5] {
    [ESC, b'p', if pin == 1 { 1 } else { 0 }, 25, 250]
}

/// Letras con tilde y ñ en la tabla PC850 (la que trae la mayoría de impresoras).
/// Lo que no está en la tabla sale como "?" para no imprimir basura.
pub fn a_pc850(texto: &str) -> Vec<u8> {
    texto
        .chars()
        .map(|c| match c {
            '\n' => b'\n',
            c if (c as u32) >= 0x20 && (c as u32) < 0x7F => c as u8,
            'á' => 0xA0,
            'é' => 0x82,
            'í' => 0xA1,
            'ó' => 0xA2,
            'ú' => 0xA3,
            'ñ' => 0xA4,
            'Ñ' => 0xA5,
            'Á' => 0xB5,
            'É' => 0x90,
            'Í' => 0xD6,
            'Ó' => 0xE0,
            'Ú' => 0xE9,
            'ü' => 0x81,
            'Ü' => 0x9A,
            '¿' => 0xA8,
            '¡' => 0xAD,
            '°' => 0xF8,
            '·' => 0xFA,
            '×' => 0x9E,
            '–' | '—' => b'-',
            '\u{2026}' => b'.',
            '“' | '”' => b'"',
            '‘' | '’' => b'\'',
            _ => b'?',
        })
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Alineacion {
    Izquierda,
    Centro,
}

/// Armador de un ticket. Al final siempre se puede llamar `cortar()`.
#[derive(Default)]
pub struct Ticket {
    bytes: Vec<u8>,
}

impl Ticket {
    /// Reinicia la impresora y elige la tabla PC850 (para tildes y ñ).
    pub fn nuevo() -> Self {
        let mut t = Ticket { bytes: Vec::with_capacity(512) };
        t.bytes.extend_from_slice(&[ESC, b'@', ESC, b't', 2]);
        t
    }

    pub fn alinear(&mut self, a: Alineacion) -> &mut Self {
        let n = match a {
            Alineacion::Izquierda => 0,
            Alineacion::Centro => 1,
        };
        self.bytes.extend_from_slice(&[ESC, b'a', n]);
        self
    }

    pub fn negrita(&mut self, si: bool) -> &mut Self {
        self.bytes.extend_from_slice(&[ESC, b'E', si as u8]);
        self
    }

    /// Letra al doble de ancho y alto (títulos).
    pub fn grande(&mut self, si: bool) -> &mut Self {
        self.bytes.extend_from_slice(&[GS, b'!', if si { 0x11 } else { 0 }]);
        self
    }

    pub fn texto(&mut self, t: &str) -> &mut Self {
        self.bytes.extend(a_pc850(t));
        self
    }

    pub fn linea(&mut self, t: &str) -> &mut Self {
        self.texto(t);
        self.bytes.push(b'\n');
        self
    }

    pub fn raya(&mut self, columnas: usize) -> &mut Self {
        self.linea(&"-".repeat(columnas))
    }

    /// Una imagen en blanco y negro (GS v 0). `filas`: cada una de `ancho/8` bytes, 1 = punto negro.
    /// Va en franjas cortas porque las impresoras económicas tienen poca memoria.
    pub fn imagen(&mut self, ancho_bytes: usize, puntos: &[u8]) -> &mut Self {
        for f in puntos.chunks(ancho_bytes * 64) {
            let alto = f.len() / ancho_bytes;
            self.bytes.extend_from_slice(&[GS, b'v', b'0', 0, ancho_bytes as u8, 0, alto as u8, 0]);
            self.bytes.extend_from_slice(f);
        }
        self
    }

    pub fn cajon(&mut self, pin: u8) -> &mut Self {
        self.bytes.extend_from_slice(&pulso_cajon(pin));
        self
    }

    /// Avanza el papel y corta (corte parcial; si la impresora no corta, solo avanza).
    pub fn cortar(&mut self) -> &mut Self {
        self.bytes.extend_from_slice(&[GS, b'V', 66, 3]);
        self
    }

    pub fn bytes(&self) -> Vec<u8> {
        self.bytes.clone()
    }
}

/// El recibo (PNG a 8 puntos por mm) listo para la térmica. Se quitan los bordes que no pinta
/// (58 mm → 384 puntos, 80 mm → 576) y lo blanco del final.
pub fn recibo(png: &[u8], ancho_mm: u32) -> Option<Vec<u8>> {
    let mut d = png::Decoder::new(std::io::Cursor::new(png));
    d.set_transformations(png::Transformations::normalize_to_color8());
    let mut l = d.read_info().ok()?;
    let mut p = vec![0; l.output_buffer_size().filter(|n| *n < 100_000_000)?];
    let i = l.next_frame(&mut p).ok()?;
    let c = i.color_type.samples();
    let util: usize = if ancho_mm <= 58 { 384 } else { 576 };
    let sobra = (i.width as usize).checked_sub(util)? / 2;
    let mut puntos = Vec::with_capacity(util / 8 * i.height as usize);
    for f in p.chunks_exact(i.line_size) {
        let negro = |x: usize| {
            let q = &f[(sobra + x) * c..][..c];
            let gris = if c >= 3 { (q[0] as u32 * 299 + q[1] as u32 * 587 + q[2] as u32 * 114) / 1000 } else { q[0] as u32 };
            let a = if c % 2 == 0 { q[c - 1] } else { 255 };
            a > 127 && gris < 150
        };
        puntos.extend((0..util / 8).map(|b| (0..8).fold(0u8, |v, k| v << 1 | negro(b * 8 + k) as u8)));
    }
    let fin = puntos.iter().rposition(|b| *b != 0)? / (util / 8) + 1;
    puntos.truncate(fin * util / 8);
    let mut t = Ticket::nuevo();
    t.imagen(util / 8, &puntos).texto("\n\n\n\n").cortar();
    Some(t.bytes())
}

/// Cuántas letras caben por línea con la letra normal.
pub fn columnas(ancho_mm: u32) -> usize {
    if ancho_mm <= 58 {
        32
    } else {
        48
    }
}

/// Hoja de prueba: logo en texto, tildes, ancho del papel y corte.
pub fn hoja_de_prueba(ancho_mm: u32, pie: Option<&str>) -> Vec<u8> {
    let cols = columnas(ancho_mm);
    let mut t = Ticket::nuevo();
    t.alinear(Alineacion::Centro)
        .grande(true)
        .linea("NUNO Pet Shop")
        .grande(false)
        .linea("Prueba de impresora")
        .raya(cols)
        .alinear(Alineacion::Izquierda)
        .linea("Tildes: á é í ó ú ñ Ñ ¿? ¡!")
        .negrita(true)
        .linea("Esta línea va en negrita")
        .negrita(false)
        .linea(&format!("Papel de {} mm: {} letras por línea", if ancho_mm <= 58 { 58 } else { 80 }, cols))
        .linea(&"1234567890".repeat(cols / 10 + 1)[..cols])
        .raya(cols);
    if let Some(p) = pie {
        t.alinear(Alineacion::Centro).linea(p);
    }
    t.texto("\n\n\n").cortar();
    t.bytes()
}

#[cfg(test)]
mod pruebas {
    use super::*;

    /// 58 mm: solo los 384 puntos que pinta, sin lo blanco del final, en franjas de 64
    #[test]
    fn el_recibo_sale_del_ancho_que_pinta_la_impresora() {
        let (an, al) = (464usize, 100usize);
        let mut gris = vec![255u8; an * al];
        for y in 0..70 {
            gris[y * an + 40] = 0; // primer punto útil
            gris[y * an + 39] = 0; // borde: no sale
        }
        let mut b = Vec::new();
        let mut e = png::Encoder::new(&mut b, an as u32, al as u32);
        e.set_color(png::ColorType::Grayscale);
        e.write_header().unwrap().write_image_data(&gris).unwrap();
        let r = recibo(&b, 58).unwrap();
        assert_eq!(r[5..13], [GS, b'v', b'0', 0, 48, 0, 64, 0]);
        assert_eq!(r[13..16], [0x80, 0, 0]);
        let segunda = 13 + 48 * 64;
        assert_eq!(r[segunda..segunda + 8], [GS, b'v', b'0', 0, 48, 0, 6, 0]);
        assert_eq!(r.len(), segunda + 8 + 48 * 6 + 4 + 4);
        assert!(recibo(b"nada", 58).is_none());
    }
    #[test]
    fn pulso_del_cajon_es_el_estandar() {
        assert_eq!(pulso_cajon(0), [0x1B, 0x70, 0x00, 0x19, 0xFA]);
        assert_eq!(pulso_cajon(1), [0x1B, 0x70, 0x01, 0x19, 0xFA]);
        assert_eq!(pulso_cajon(7), [0x1B, 0x70, 0x00, 0x19, 0xFA], "un pin raro usa el normal");
    }

    #[test]
    fn tildes_en_pc850() {
        assert_eq!(a_pc850("Año ¿más?"), vec![b'A', 0xA4, b'o', b' ', 0xA8, b'm', 0xA0, b's', b'?']);
        assert_eq!(a_pc850("€"), vec![b'?']);
        // Un carácter de control no se cuela (podría ser un comando)
        assert_eq!(a_pc850("a\u{1B}b"), vec![b'a', b'?', b'b']);
    }

    #[test]
    fn la_hoja_de_prueba_empieza_reiniciando_y_termina_cortando() {
        for ancho in [58, 80] {
            let b = hoja_de_prueba(ancho, Some("pie"));
            assert_eq!(&b[..5], &[ESC, b'@', ESC, b't', 2]);
            assert_eq!(&b[b.len() - 4..], &[GS, b'V', 66, 3]);
            let linea = "1234567890".repeat(6)[..columnas(ancho)].to_string();
            assert!(b.windows(linea.len()).any(|w| w == linea.as_bytes()));
        }
    }
}
