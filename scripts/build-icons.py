"""Genera static/icons.css y static/vendor/icons-*.woff2 solo con los íconos de Font Awesome Free
que usa el juego (el paquete completo son ~200 KB; esto, unos pocos).

Uso, desde la raíz del repo:
    npm pack @fortawesome/fontawesome-free@6.7.2 && tar xzf fortawesome-*.tgz -C /tmp
    pip install fonttools brotli
    python scripts/build-icons.py /tmp/package

Hay que volver a generarlo al usar un ícono nuevo: tests/test_http.py avisa si falta alguno.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
STATIC = ROOT / "static"
STYLES = {"solid": 900, "regular": 400}
HEADER = ("/* Font Awesome Free 6.7.2 (https://fontawesome.com), recortado y renombrado para Dudo.\n"
          "   Íconos CC BY 4.0, fuente SIL OFL 1.1. Generado con scripts/build-icons.py */\n")


def used_icons() -> dict[str, set[str]]:
    """Íconos por estilo. Los que se escriben sin estilo al lado van en los dos."""
    used = {style: set() for style in STYLES}
    for path in [STATIC / "index.html", *STATIC.glob("*.js")]:
        text = path.read_text(encoding="utf-8")
        styled = re.findall(r"fa-(solid|regular)\s+fa-([a-z0-9-]+)", text)
        for style, name in styled:
            used[style].add(name)
        known = {name for _, name in styled} | set(STYLES)
        for name in set(re.findall(r"\bfa-([a-z][a-z0-9-]*)", text)) - known:
            for names in used.values():
                names.add(name)
    return used


def main(package: pathlib.Path) -> None:
    from fontTools import subset
    from fontTools.ttLib import TTFont

    meta = json.loads((package / "metadata" / "icon-families.json").read_text(encoding="utf-8"))
    aliases = {alias: name for name, icon in meta.items() for alias in icon.get("aliases", {}).get("names", [])}
    css, codes = [HEADER], {}
    for style, weight in STYLES.items():
        points = set()
        for name in sorted(used_icons()[style]):
            icon = meta.get(aliases.get(name, name))
            if not icon or not any(f["style"] == style for f in icon["familyStylesByLicense"]["free"]):
                continue
            codes[name] = icon["unicode"]
            points.add(int(icon["unicode"], 16))
        font = TTFont(package / "webfonts" / f"fa-{style}-{weight}.woff2")
        options = subset.Options(flavor="woff2", layout_features=[], name_IDs=[0, 1, 2, 4, 6, 13, 14], notdef_outline=True)
        cutter = subset.Subsetter(options)
        cutter.populate(unicodes=points)
        cutter.subset(font)
        for record in font["name"].names:  # el nombre original está reservado por su licencia
            if record.nameID in (1, 4):
                record.string = "Dudo Icons"
            elif record.nameID == 6:
                record.string = "DudoIcons"
        out = STATIC / "vendor" / f"icons-{style}.woff2"
        font.flavor = "woff2"
        font.save(out)
        css.append(f"@font-face {{ font-family: 'Dudo Icons'; font-weight: {weight}; font-display: block; "
                   f"src: url('/static/vendor/{out.name}?v=VERSION') format('woff2'); }}\n")
        print(f"{out.relative_to(ROOT)}: {len(points)} íconos, {out.stat().st_size / 1024:.1f} KB")
    css.append(".fa-solid, .fa-regular { display: inline-block; font-family: 'Dudo Icons'; font-style: normal; "
               "font-variant: normal; line-height: 1; text-rendering: auto; -webkit-font-smoothing: antialiased; }\n"
               ".fa-solid { font-weight: 900; }\n.fa-regular { font-weight: 400; }\n")
    css += [f".fa-{name}::before {{ content: '\\{code}'; }}\n" for name, code in sorted(codes.items())]
    import hashlib
    version = hashlib.sha256("".join(sorted(codes.values())).encode()).hexdigest()[:8]
    (STATIC / "icons.css").write_text("".join(css).replace("VERSION", version), encoding="utf-8")


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
