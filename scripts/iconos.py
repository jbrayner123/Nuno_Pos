"""Arma la letra de los íconos solo con los que usa el programa (4 MB -> unos pocos KB).

    pip install fonttools brotli && python scripts/iconos.py

Si se usa un ícono nuevo, `npm test` avisa que hay que volver a correrlo.
"""
import json, pathlib, re
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

raiz = pathlib.Path(__file__).parent.parent
base = raiz / "node_modules/material-symbols"
nombres = set(re.findall(r'"(\w+)"', (base / "index.d.ts").read_text()))
texto = " ".join(p.read_text("utf-8") for d, e in (("src", "ts*"), ("rust/nucleo/src", "*s*")) for p in sorted((raiz / d).rglob(f"*.{e}")) if ".test." not in p.name)
usados = sorted(nombres & set(re.findall(r"\w+", texto)))
f = TTFont(base / "material-symbols-outlined.woff2")
LETRAS = "abcdefghijklmnopqrstuvwxyz0123456789_"
letra = {f.getBestCmap()[ord(c)]: c for c in LETRAS}
glifos, rellenos = set(), {}
for t in f["GSUB"].table.LookupList.Lookup:
    for s in t.SubTable:
        s = getattr(s, "ExtSubTable", s)
        rellenos.update(getattr(s, "mapping", {}))  # el mismo ícono, relleno
        for a, ls in getattr(s, "ligatures", {}).items():
            glifos.update(l.LigGlyph for l in ls if "".join(letra.get(g, "?") for g in [a, *l.Component]) in usados)
glifos |= {rellenos[g] for g in glifos if g in rellenos}
o = subset.Options(layout_closure=False, layout_features=["*"], flavor="woff2", notdef_outline=True)
s = subset.Subsetter(o)
s.populate(glyphs=glifos, text=LETRAS + " ")
s.subset(f)
# La app siempre usa este grosor y tamaño (ver .material-symbols-outlined en index.css)
f = instancer.instantiateVariableFont(f, {"GRAD": 0, "opsz": 24, "wght": 500})
destino = raiz / "src/assets/fonts"
subset.save_font(f, destino / "iconos.woff2", o)
(destino / "iconos.json").write_text(json.dumps(usados, indent=0) + "\n")
print(len(usados), "íconos", len(glifos), "dibujos", (destino / "iconos.woff2").stat().st_size // 1024, "KB")
