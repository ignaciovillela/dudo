import subprocess
import sys

import pytest

from game.bluff_model_sklearn import SklearnBluffModel
from game.bot import _PlayerStats
from game.player_model import LightBluffModel, create_bluff_model


def history(players=20):
    """Filas de player_bid_stats: la mitad de los jugadores casi no miente y la otra, mucho."""
    return [
        {"anon_id": f"p{i}", "face": face, "qty_bucket": bucket,
         "bids_total": 10, "bids_bluff": 8 if i % 2 else 1}
        for i in range(players) for face in (2, 5) for bucket in (1, 3)
    ]


def stats_of(rows, anon_id):
    stats = _PlayerStats()
    for row in rows:
        if row["anon_id"] == anon_id:
            stats.merge_from_db(row)
    return stats


@pytest.mark.parametrize("model_class", [LightBluffModel, SklearnBluffModel])
def test_both_models_share_the_same_contract(model_class):
    rows = history()
    honest, liar = stats_of(rows, "p0"), stats_of(rows, "p1")
    model = model_class()
    assert model.predict_bluff("p1", 5, 3, 0, liar) is None, "sin entrenar no opina"
    model.retrain(rows[:10])
    assert model.predict_bluff("p1", 5, 3, 0, liar) is None, "con poco historial tampoco"
    model.retrain(rows)
    assert model.predict_bluff("x", 5, 3, 0, _PlayerStats()) is None, "ni de un desconocido"
    assert 0 <= model.predict_bluff("p0", 5, 3, 0, honest) <= 1


def test_light_model_ranks_liars_above_honest_players():
    rows = history()
    model = LightBluffModel()
    model.retrain(rows)
    assert model.predict_bluff("p1", 5, 3, 0, stats_of(rows, "p1")) > 0.7
    assert model.predict_bluff("p0", 5, 3, 0, stats_of(rows, "p0")) < 0.3


def test_light_model_notices_the_favourite_face_to_bluff():
    model = LightBluffModel()
    model.retrain(history())
    stats = _PlayerStats()
    stats.merge_from_db({"face": 5, "qty_bucket": 1, "bids_total": 20, "bids_bluff": 18})
    stats.merge_from_db({"face": 2, "qty_bucket": 1, "bids_total": 20, "bids_bluff": 2})
    assert model.predict_bluff("p", 5, 1, 0, stats) > model.predict_bluff("p", 2, 1, 0, stats)


def test_light_model_uses_decision_time():
    model = LightBluffModel()
    model.retrain(history())
    stats = _PlayerStats()
    stats.merge_from_db({"face": 5, "qty_bucket": 1, "bids_total": 20, "bids_bluff": 9,
                         "bid_time_bluff_sum": 120, "bid_time_bluff_n": 10,
                         "bid_time_truth_sum": 30, "bid_time_truth_n": 10})
    assert model.predict_bluff("p", 5, 1, 12, stats) > model.predict_bluff("p", 5, 1, 3, stats)


def test_model_is_chosen_by_name(monkeypatch):
    monkeypatch.delenv("BLUFF_MODEL", raising=False)
    assert isinstance(create_bluff_model(), LightBluffModel)
    assert isinstance(create_bluff_model("sklearn"), SklearnBluffModel)
    assert isinstance(create_bluff_model("no-existe"), LightBluffModel)
    monkeypatch.setitem(sys.modules, "sklearn", None)  # como si no estuviera instalado
    assert isinstance(create_bluff_model("sklearn"), LightBluffModel)


def test_the_server_does_not_load_the_heavy_libraries():
    code = ("import sys, main, game.player_model;"
            "print([m for m in ('numpy', 'scipy', 'sklearn') if m in sys.modules])")
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=True)
    assert out.stdout.strip() == "[]"
