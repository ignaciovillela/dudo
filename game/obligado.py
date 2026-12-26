"""
Obligado: ronda especial la primera vez que cada jugador queda con un dado.

El que obliga elige la modalidad entre las habilitadas en la sala:
  - ciego: nadie ve sus dados; el que obliga puede elegir ver el suyo.
  - indio: cada jugador ve los dados de los demás, pero no los suyos (póker indio).

En ambas la pinta no se puede cambiar, salvo un jugador con un solo dado
(esa regla vive en Game.is_valid_bid).

Este módulo solo decide quién ve qué; el envío a cada cliente lo hace manager.
"""
from __future__ import annotations

from typing import TYPE_CHECKING

from game.models import OBLIGADO_MODES, ObligadoState

if TYPE_CHECKING:
    from game.models import Game


def enabled_modes(game: "Game") -> list[str]:
    return [m for m in OBLIGADO_MODES if m in game.rules.obligado_modes]


def should_trigger(game: "Game", player_id: str) -> bool:
    """True si este jugador acaba de quedar con un dado por primera vez y la sala tiene obligado."""
    player = game.players.get(player_id)
    if not player or player.dice_count != 1:
        return False
    if player_id in game.obligado_used:
        return False
    return bool(enabled_modes(game))


def start(game: "Game", player_id: str) -> ObligadoState:
    game.obligado = ObligadoState(player_id=player_id)
    game.obligado_used.add(player_id)
    return game.obligado


def is_choosing(game: "Game") -> bool:
    return game.obligado is not None and game.obligado.mode is None


def choose(game: "Game", player_id: str, mode, see_own=False) -> str | None:
    """Fija la modalidad. Devuelve un error o None si quedó elegida."""
    state = game.obligado
    if state is None or state.mode is not None:
        return "No hay obligado por elegir"
    if player_id != state.player_id:
        return "Solo el que obliga elige la modalidad"
    if mode not in enabled_modes(game):
        return "Modalidad no disponible en esta sala"
    state.mode = mode
    state.see_own = bool(see_own) and mode == "ciego"
    return None


def default_mode(game: "Game") -> str | None:
    modes = enabled_modes(game)
    return modes[0] if modes else None


def sees_own_dice(game: "Game", viewer_id: str) -> bool:
    state = game.obligado
    if state is None:
        return True
    if state.mode == "ciego":
        return state.see_own and viewer_id == state.player_id
    # indio, o modalidad aún sin elegir: nadie ve los suyos
    return False


def visible_dice(game: "Game", viewer_id: str) -> dict[str, list[int]]:
    """Dados ajenos que ve el jugador. Solo en póker indio y solo jugadores con dados."""
    state = game.obligado
    if state is None or state.mode != "indio":
        return {}
    viewer = game.players.get(viewer_id)
    if not viewer or viewer.dice_count <= 0:
        return {}
    return {
        pid: list(p.dice)
        for pid, p in game.players.items()
        if pid != viewer_id and p.connected and p.dice_count > 0
    }
