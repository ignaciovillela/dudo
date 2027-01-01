"""
Momentos y títulos de fin de partida.

`record_challenge` se llama al resolver cada desafío, con los dados todavía en la
mesa y antes de aplicar el resultado. `build_highlights` y `build_titles` arman lo
que se muestra en el overlay de fin de partida.

Las probabilidades se calculan desde el punto de vista del protagonista: conoce sus
propios dados y el resto de la mesa es azar.
"""
from __future__ import annotations

import math
from collections import Counter
from functools import lru_cache
from itertools import product
from typing import TYPE_CHECKING

from game import obligado
from game.actions import CalzoResult, DudoBidResult
from game.config import face_name

if TYPE_CHECKING:
    from game.models import Bid, Game

MAX_TITLES = 7

# Suerte: con menos manos el promedio dice poco, y bajo este valor no hubo suerte que premiar
# (un reparto normal promedia 0,5).
MIN_LUCK_HANDS = 4
MIN_LUCK = 0.55

# Dudar algo casi imposible no es heroico: pide al menos esta probabilidad de ser cierta.
MIN_HEROIC_PROB = 0.25
# Una apuesta falsa solo es una gran mentira si era improbable.
MAX_BLUFF_PROB = 0.5

# Los récords le hablan a su dueño; los momentos de la partida, a toda la mesa.
_SECOND_PERSON = {"Apostó": "Apostaste", "Dudó": "Dudaste", "Calzó": "Calzaste", "Volvió": "Volviste"}


def _p_match(game: "Game", face: int) -> float:
    """Los ases son comodines, salvo en la ronda de obligado."""
    return 1 / 6 if face == 1 or game.obligado is not None else 2 / 6


def _exactly(k: int, n: int, p: float) -> float:
    if k < 0 or k > n:
        return 0.0
    return math.comb(n, k) * p ** k * (1 - p) ** (n - k)


def _hand_strength(dice) -> int:
    """Cuántos dados apuntan a una misma pinta, contando los ases como comodín."""
    counts = Counter(dice)
    return max(counts[face] + counts[1] for face in range(2, 7))


@lru_cache(maxsize=None)
def _strength_percentiles(n: int) -> dict[int, float]:
    """fuerza → proporción de las manos de n dados que supera (los empates valen la mitad)."""
    hands = Counter(_hand_strength(hand) for hand in product(range(1, 7), repeat=n))
    below, result = 0, {}
    for strength in sorted(hands):
        result[strength] = (below + hands[strength] / 2) / 6 ** n
        below += hands[strength]
    return result


def hand_luck(dice) -> float:
    """Qué tan buena fue una mano entre las posibles con esa cantidad de dados (0 a 1).

    Mide solo lo que salió al revolver: no depende de cómo se jugó.
    """
    return _strength_percentiles(len(dice))[_hand_strength(dice)]


def _luck(game: "Game", pid: str) -> float:
    hands = game.luck_count.get(pid, 0)
    return game.luck_sum.get(pid, 0) / hands if hands >= MIN_LUCK_HANDS else 0


def _luck_text(game: "Game", pid: str, possessive: str) -> str:
    return (f"{possessive} manos superaron en promedio al {_percent(_luck(game, pid))} "
            f"de las posibles ({game.luck_count[pid]} rondas)")


def _need_and_unknown(game: "Game", viewer_id: str, bid: "Bid") -> tuple[int, int]:
    """(coincidencias que faltan entre los dados que no ve, cantidad de esos dados)."""
    viewer = game.players.get(viewer_id)
    # En el obligado puede no ver los suyos y, en póker indio, ver los ajenos.
    known = list(viewer.dice) if viewer and obligado.sees_own_dice(game, viewer_id) else []
    for dice in obligado.visible_dice(game, viewer_id).values():
        known += dice
    wild = bid.face != 1 and game.obligado is None
    matches = sum(d == bid.face or (wild and d == 1) for d in known)
    on_table = sum(len(p.dice) for p in game.players.values() if p.connected)
    return bid.quantity - matches, max(0, on_table - len(known))


def prob_at_least(game: "Game", viewer_id: str, bid: "Bid") -> float:
    need, unknown = _need_and_unknown(game, viewer_id, bid)
    if need <= 0:
        return 1.0
    return sum(_exactly(k, unknown, _p_match(game, bid.face)) for k in range(need, unknown + 1))


def prob_exact(game: "Game", viewer_id: str, bid: "Bid") -> float:
    need, unknown = _need_and_unknown(game, viewer_id, bid)
    return _exactly(need, unknown, _p_match(game, bid.face))


def _add(counter: dict, pid: str, amount=1) -> None:
    counter[pid] = counter.get(pid, 0) + amount


def _keep(game: "Game", kind: str, score: float, pid: str, name: str, detail: str) -> None:
    """Guarda el momento solo si supera al mejor de su tipo (mayor score gana), tanto
    en la partida como entre los del propio jugador."""
    own = game.personal_bests.setdefault(pid, {})
    if kind not in own or own[kind]["score"] < score:
        verb, _, rest = detail.partition(" ")
        own[kind] = {"score": score, "detail": f"{_SECOND_PERSON.get(verb, verb)} {rest}"}
    best = game.highlights.get(kind)
    if best and best["score"] >= score:
        return
    game.highlights[kind] = {
        "score": score,
        "player_id": pid,
        "player_name": name,
        "round": game.round_number,
        "detail": detail,
    }


def _percent(prob: float) -> str:
    if prob < 0.01:
        return "menos de 1%"
    return f"{min(99, round(prob * 100))}%"


def _bid_text(bid: "Bid") -> str:
    return f"{bid.quantity} {face_name(bid.face, plural=bid.quantity != 1).lower()}"


def record_challenge(game: "Game", result) -> None:
    """Registra los momentos de la ronda que termina con `result`."""
    challenged = getattr(result, "bid", None)

    # En el obligado los ases no son comodín: esa mano no se compara.
    if game.obligado is None:
        for pid, player in game.players.items():
            if player.connected and player.dice:
                _add(game.luck_sum, pid, hand_luck(player.dice))
                _add(game.luck_count, pid)

    for bid in game.bid_history:
        if bid.player_id not in game.players:
            continue
        if not game.players[bid.player_id].is_bot:
            _add(game.bid_time_sum, bid.player_id, bid.elapsed_seconds)
            _add(game.bid_time_count, bid.player_id)
        if bid is challenged:
            continue
        actual = game.count_dice(bid.face)
        if actual >= bid.quantity:
            continue
        _add(game.lies_survived, bid.player_id)
        prob = prob_at_least(game, bid.player_id, bid)
        if prob > MAX_BLUFF_PROB:
            continue  # lo más probable era que fuera cierta: no es una gran mentira
        _keep(game, "bluff", 1 - prob, bid.player_id, bid.player_name,
              f"Apostó {_bid_text(bid)}, había {actual} y nadie dudó "
              f"({_percent(prob)} de probabilidad)")

    pid, name = result.challenger_id, result.challenger_name

    if isinstance(result, DudoBidResult) and not result.bid_holds:
        prob = prob_at_least(game, pid, challenged)
        if prob >= MIN_HEROIC_PROB:
            _keep(game, "dudo", prob, pid, name,
                  f"Dudó {_bid_text(challenged)} cuando tenía {_percent(prob)} de ser cierta")

    if isinstance(result, CalzoResult) and result.exact:
        prob = prob_exact(game, pid, challenged)
        _keep(game, "calzo", 1 - prob, pid, name,
              f"Calzó justo {_bid_text(challenged)} ({_percent(prob)} de probabilidad)")

    if result.is_ghost and result.challenger_gained:
        out = next((e["round"] for e in game.elimination_order if e["id"] == pid), None)
        if out is not None:
            rounds = max(1, game.round_number - out)
            _keep(game, "ghost", rounds, pid, name,
                  f"Volvió a la mesa tras {rounds} ronda{'s' if rounds != 1 else ''} fuera")


_HIGHLIGHT_LABELS = (
    ("bluff", "🎭", "Mayor mentira sobrevivida"),
    ("dudo", "🦸", "Dudo más heroico"),
    ("calzo", "🎯", "Calzo legendario"),
    ("ghost", "👻", "Regresó de la muerte"),
)


def build_highlights(game: "Game") -> list[dict]:
    items = []
    for kind, emoji, title in _HIGHLIGHT_LABELS:
        best = game.highlights.get(kind)
        if best:
            items.append({
                "kind": kind, "emoji": emoji, "title": title,
                **{k: v for k, v in best.items() if k != "score"},
            })
    return items


# Récords que se guardan entre partidas (ver manager._persist_records).
RECORD_KINDS = ("bluff", "dudo", "calzo", "ghost", "streak", "taken", "fastest", "luck")


def build_records(game: "Game", winner_id: str | None, rivals: int) -> dict[str, dict]:
    """anon_id → {tipo: {"score", "detail"}} con lo mejor de cada persona en esta partida."""
    records: dict[str, dict] = {}
    for pid, player in game.players.items():
        if player.is_bot or not player.anon_id:
            continue
        own = {k: dict(v) for k, v in game.personal_bests.get(pid, {}).items()}
        streak = game.best_streaks.get(pid, 0)
        if streak >= 2:
            own["streak"] = {"score": streak, "detail": f"{streak} desafíos acertados seguidos"}
        taken = game.dice_taken.get(pid, 0)
        if taken:
            own["taken"] = {"score": taken,
                            "detail": f"{taken} dado{'s' if taken != 1 else ''} en una partida"}
        if _luck(game, pid) >= MIN_LUCK:
            own["luck"] = {"score": _luck(game, pid), "detail": _luck_text(game, pid, "Tus")}
        if pid == winner_id and rivals > 0:
            rounds = game.round_number
            own["fastest"] = {
                "score": -rounds,
                "detail": f"Ganaste en {rounds} ronda{'s' if rounds != 1 else ''} "
                          f"contra {rivals} rival{'es' if rivals != 1 else ''}",
            }
        if own:
            records[player.anon_id] = own
    return records


def merge_records(saved: dict, new: dict, today: str) -> dict:
    """Une los récords guardados con los de una partida; a igual puntaje se queda el antiguo."""
    merged = dict(saved)
    for kind, record in new.items():
        old = merged.get(kind)
        if kind in RECORD_KINDS and (not old or record["score"] > old["score"]):
            merged[kind] = {**record, "date": today}
    return merged


def build_titles(game: "Game") -> list[dict]:
    """Un título por categoría, para quien más destacó en ella."""
    failed = {
        pid: game.dudos_count.get(pid, 0) - game.dudos_won.get(pid, 0)
        + game.calzos_count.get(pid, 0) - game.calzos_hit.get(pid, 0)
        for pid in game.players
    }
    # Promedios solo con muestras suficientes para que signifiquen algo.
    averages = {
        pid: game.bid_time_sum.get(pid, 0) / n
        for pid, n in game.bid_time_count.items() if n >= 3
    }
    fast = {pid: 5 - avg for pid, avg in averages.items() if avg < 5}
    slow = {pid: avg for pid, avg in averages.items() if avg >= 12}

    # (emoji, título, puntajes, mínimo, detalle)
    categories = (
        ("🍀", "La mejor suerte", {pid: _luck(game, pid) for pid in game.players}, MIN_LUCK,
         lambda pid, n: _luck_text(game, pid, "Sus")),
        ("🤥", "Mentiroso profesional", game.lies_survived, 2,
         lambda pid, n: f"{n} apuestas falsas que nadie dudó"),
        ("🕵️", "Detector de mentiras", game.dudos_won, 2,
         lambda pid, n: f"{n} dudos acertados"),
        ("🎯", "Ojo de águila", game.calzos_hit, 1,
         lambda pid, n: f"{n} calzo{'s' if n != 1 else ''} exacto{'s' if n != 1 else ''}"),
        ("🦅", "Rey del gavilán", game.gavilanes_won, 1,
         lambda pid, n: f"{n} acierto{'s' if n != 1 else ''} fuera de turno"),
        ("💥", "Kamikaze", failed, 2,
         lambda pid, n: f"{n} desafíos fallidos"),
        ("👣", "Paso, gracias", game.pasos_count, 2,
         lambda pid, n: f"Pasó {n} veces"),
        ("⚡", "Rayo", fast, 0.01,
         lambda pid, n: f"{averages[pid]:.1f} s por apuesta en promedio"),
        ("🦥", "Rey del reloj", slow, 12,
         lambda pid, n: f"{averages[pid]:.0f} s por apuesta en promedio"),
    )

    titles: list[dict] = []
    held: dict[str, int] = {}
    for emoji, title, scores, minimum, detail in categories:
        candidates = [pid for pid in game.players if scores.get(pid, 0) >= minimum]
        if not candidates or len(titles) >= MAX_TITLES:
            continue
        # A igual puntaje, para quien tenga menos títulos.
        pid = max(candidates, key=lambda p: (scores[p], -held.get(p, 0)))
        held[pid] = held.get(pid, 0) + 1
        titles.append({
            "emoji": emoji, "title": title,
            "player_id": pid, "player_name": game.players[pid].name,
            "detail": detail(pid, scores[pid]),
        })
    return titles
