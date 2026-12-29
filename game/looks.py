"""Estilo de dados y cacho que ve toda la mesa (la mesa de cada uno es solo suya y no llega acá)."""
import json
import math
import pathlib
import re

_STATIC = pathlib.Path(__file__).parent.parent / "static"
STICKERS = frozenset(json.loads((_STATIC / "stickers.json").read_text(encoding="utf-8")))
_HEX = re.compile(r"#[0-9a-fA-F]{6}")
_SHAPES = ("clasico", "redondo", "bola", "gema")
_ONES = ("punto", "joker", "calavera", "corona", "estrella", "corazon", "rayo", "gato")
_MARKS = ("punto", "estrella", "corazon", "rombo", "cuadrado", "trebol")
_PATTERNS = ("cuero", "rayas", "lunares", "zigzag", "cuadros")
_MAX_STICKERS = 4


def _color(value, default):
    return value.lower() if isinstance(value, str) and _HEX.fullmatch(value) else default


def _choice(value, options):
    return value if isinstance(value, str) and value in options else options[0]


def _unit(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return 0.5
    return round(min(1.0, max(0.0, float(value))), 3)


def normalize_look(value) -> dict | None:
    """Lo que venga del cliente, reducido a valores conocidos. None: usa su juego de dados."""
    if not isinstance(value, dict):
        return None
    die = value.get("die") if isinstance(value.get("die"), dict) else {}
    cup = value.get("cup") if isinstance(value.get("cup"), dict) else {}
    stickers = cup.get("stickers") if isinstance(cup.get("stickers"), list) else []
    return {
        "die": {
            "color": _color(die.get("color"), "#f4efe6"),
            "pip": _color(die.get("pip"), "#1c2b3a"),
            "shape": _choice(die.get("shape"), _SHAPES),
            "one": _choice(die.get("one"), _ONES),
            "mark": _choice(die.get("mark"), _MARKS),
        },
        "cup": {
            "color": _color(cup.get("color"), "#68391d"),
            "trim": _color(cup.get("trim"), "#e8b86d"),
            "pattern": _choice(cup.get("pattern"), _PATTERNS),
            "stickers": [
                {"e": s["e"], "x": _unit(s.get("x")), "y": _unit(s.get("y"))}
                for s in stickers[:_MAX_STICKERS * 2]
                if isinstance(s, dict) and isinstance(s.get("e"), str) and s["e"] in STICKERS
            ][:_MAX_STICKERS],
        },
    }
