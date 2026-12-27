"""
Predicción de mentira por jugador, para los bots Muy difícil y Experto.

Hay dos modelos con la misma interfaz (`retrain` y `predict_bluff`), elegidos con la
variable de entorno BLUFF_MODEL:

  light    (por defecto) LightBluffModel: Python puro, sin dependencias.
  sklearn  SklearnBluffModel (game/bluff_model_sklearn.py): Gradient Boosting.
           Requiere requirements-ml.txt; si no está instalado se usa el liviano.
"""
from __future__ import annotations

import logging
import math
import os
from typing import TYPE_CHECKING

import game.config  # noqa: F401  (carga .env antes de leer BLUFF_MODEL)

if TYPE_CHECKING:
    from game.bot import _PlayerStats

log = logging.getLogger(__name__)

MIN_SAMPLES_GLOBAL = 50   # filas de historial necesarias para tener un promedio confiable
MIN_SAMPLES_PLAYER = 5    # apuestas de un jugador para opinar sobre él

# Cuántas apuestas "imaginarias" del promedio se suman a cada tasa. Con pocos datos el
# resultado queda cerca del promedio; con muchos manda lo observado.
_PRIOR_WEIGHT = 10
_MIN_TIME_SAMPLES = 3
_TIME_WEIGHT = 0.4


def _logit(p: float) -> float:
    p = min(0.98, max(0.02, p))
    return math.log(p / (1 - p))


def _shrink(bluffs: float, total: float, towards: float) -> float:
    return (bluffs + _PRIOR_WEIGHT * towards) / (total + _PRIOR_WEIGHT)


class LightBluffModel:
    """
    Suma tres señales sobre el promedio de todos los jugadores: cuánto miente esta
    persona, cuánto con esta pinta y cuánto con cantidades de este tamaño. Si sus tiempos
    al mentir y al decir la verdad se distinguen, también cuenta a cuál se parece este.

    Devuelve un valor relativo: 0,5 es "miente lo mismo que el promedio".
    """

    def __init__(self):
        self._base_rate: float | None = None

    def retrain(self, rows: list[dict]) -> None:
        total = sum(r["bids_total"] for r in rows)
        if len(rows) < MIN_SAMPLES_GLOBAL or total <= 0:
            log.info("[bluff_model] not enough data (%d rows)", len(rows))
            return
        self._base_rate = sum(r["bids_bluff"] for r in rows) / total
        log.info("[bluff_model] light model ready: %d bids, %.0f%% bluffs",
                 total, self._base_rate * 100)

    def predict_bluff(self, anon_id: str, face: int, bucket: int, elapsed: float,
                      stats: "_PlayerStats") -> float | None:
        if self._base_rate is None or stats.bids_total < MIN_SAMPLES_PLAYER:
            return None

        player = _shrink(stats.bids_bluff, stats.bids_total, self._base_rate)
        by_face = _shrink(stats.face_bluff_counts.get(face, 0),
                          stats.face_bid_counts.get(face, 0), player)
        by_size = _shrink(stats.qty_bucket_bluff.get(bucket, 0),
                          stats.qty_bucket_counts.get(bucket, 0), player)
        score = _logit(by_face) + _logit(by_size) - _logit(player) - _logit(self._base_rate)

        if (elapsed > 0 and stats.bid_time_bluff_n >= _MIN_TIME_SAMPLES
                and stats.bid_time_truth_n >= _MIN_TIME_SAMPLES):
            now = math.log1p(elapsed)
            to_bluff = abs(now - math.log1p(stats.avg_bluff_time))
            to_truth = abs(now - math.log1p(stats.avg_truth_time))
            score += _TIME_WEIGHT * (to_truth - to_bluff)

        return 1 / (1 + math.exp(-score))


def create_bluff_model(name: str | None = None):
    name = (name or os.getenv("BLUFF_MODEL", "light")).strip().lower()
    if name == "sklearn":
        try:
            import sklearn  # noqa: F401
            from game.bluff_model_sklearn import SklearnBluffModel
            return SklearnBluffModel()
        except ImportError:
            log.warning("[bluff_model] BLUFF_MODEL=sklearn pero falta requirements-ml.txt; "
                        "se usa el modelo liviano")
    elif name != "light":
        log.warning("[bluff_model] BLUFF_MODEL=%r no existe; se usa el modelo liviano", name)
    return LightBluffModel()


async def load_player_stats_into_bot(pool) -> None:
    """
    Carga player_bid_stats y player_paso_stats de la DB en la memoria del VeryHardBot.
    Se llama una sola vez al inicio del servidor.
    """
    import game.bot as bot_module
    vh = bot_module._REGISTRY.get("very_hard")
    if not isinstance(vh, bot_module.VeryHardBot):
        return

    try:
        async with pool.acquire() as conn:
            bid_rows = await conn.fetch(
                "SELECT anon_id, face, qty_bucket, bids_total, bids_bluff "
                "FROM player_bid_stats"
            )
            paso_rows = await conn.fetch(
                "SELECT anon_id, pasos_total, pasos_bluff, paso_dice_sum "
                "FROM player_paso_stats"
            )
    except Exception as exc:
        log.warning("[bluff_model] failed to load player stats: %s", exc)
        return

    # Un único _BotMemory "global" (clave "__global__"), sin bot_id concreto, para que los
    # stats de jugadores humanos estén disponibles desde el primer turno.
    mem = vh._memory["__global__"]
    for r in bid_rows:
        mem.player_stats[r["anon_id"]].merge_from_db(dict(r))
    for r in paso_rows:
        mem.player_stats[r["anon_id"]].merge_paso_from_db(dict(r))

    log.info("[bluff_model] loaded stats for %d players from DB",
             len({r["anon_id"] for r in bid_rows}))


async def load_and_train(pool) -> None:
    """Carga el historial en la memoria del bot y prepara el modelo. Se llama al iniciar."""
    await load_player_stats_into_bot(pool)
    try:
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT anon_id, face, qty_bucket, bids_total, bids_bluff "
                "FROM player_bid_stats"
            )
    except Exception as exc:
        log.warning("[bluff_model] cannot load bid rows for training: %s", exc)
        return
    bluff_model.retrain([dict(r) for r in rows])


# Singleton global
bluff_model = create_bluff_model()
