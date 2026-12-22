"""Arma los dibujos y las letras del recibo (src/utils/reciboDibujos.ts): van dentro del recibo
para que salga igual en la pantalla, en la imagen de WhatsApp y en el papel.

    pip install fonttools brotli pillow && python scripts/recibo.py
"""
import base64, io, pathlib
from fontTools import subset
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFilter

raiz = pathlib.Path(__file__).parent.parent
b64 = lambda b: base64.b64encode(b).decode()


def letra(archivo):
    f = TTFont(raiz / "src/assets/fonts" / archivo)
    o = subset.Options(flavor="woff2", hinting=False)
    s = subset.Subsetter(o)
    s.populate(unicodes=[*range(0x20, 0x7F), *range(0xA0, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026])
    s.subset(f)
    f.flavor = "woff2"
    b = io.BytesIO()
    f.save(b)
    return b64(b.getvalue())


def perro():
    """El perro del logo en blanco y negro puro, con un borde blanco, sobre fondo negro."""
    im = Image.open(raiz / "src/assets/nuno-logo.webp").convert("L").crop((426, 311, 986, 886))
    im = im.point(lambda v: 0 if v < 85 else 255)
    im.paste(255, (0, 370, 170, im.height))  # un pedacito de las letras
    i = Image.new("L", (im.width + 20, im.height + 20), 255)
    i.paste(im, (20, 20))
    afuera = i.filter(ImageFilter.MinFilter(9))
    an, al = i.size
    for p in ((0, 0), (an - 1, 0), (0, al - 1)):
        if afuera.getpixel(p) == 255:
            ImageDraw.floodfill(afuera, p, 128)
    afuera = afuera.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MinFilter(17))
    d = ImageDraw.Draw(afuera)
    d.rectangle((0, 0, 8, al), fill=255)
    d.rectangle((0, 0, an - 60, 6), fill=255)
    i.paste(0, mask=afuera)
    i = i.crop((0, 0, an - 12, al)).resize((284, 297), Image.LANCZOS).convert("L", dither=0).quantize(8)
    b = io.BytesIO()
    i.save(b, "PNG", optimize=True)
    return b64(b.getvalue())


letras = [("Figtree", 500, "Figtree-Medium.ttf"), ("Figtree", 700, "Figtree-Bold.ttf"), ("Figtree", 800, "Figtree-ExtraBold.ttf"), ("Bricolage", 700, "BricolageGrotesque-Bold.ttf")]
css = "".join(f"@font-face{{font-family:R{n};font-weight:{p};src:url(data:font/woff2;base64,{letra(a)})}}" for n, p, a in letras)
sale = raiz / "src/utils/reciboDibujos.ts"
sale.write_text(f"// Lo arma scripts/recibo.py: no se edita a mano.\nexport const LETRAS =\n  '{css}';\nexport const PERRO = 'data:image/png;base64,{perro()}';\n", "utf-8")
print(sale.stat().st_size // 1024, "KB")
