"""Partida acelerada, récords personales, asiento en curso y reloj al reconectar."""
import time

from game.highlights import build_records, merge_records, record_challenge
from game.actions import DudoAction
from game.rules import RuleEngine
from tests.helpers import bid
from tests.test_manager import manager, run, seat  # noqa: F401
from tests.test_robustness import fast, give_ids, join_as  # noqa: F401


def bots(game, *ids):
    for pid in ids:
        game.players[pid].is_bot = True


def test_eliminated_player_can_speed_up_a_table_of_bots(manager):  # noqa: F811
    game, ws = seat(manager, {"yo": [], "b": [2, 3], "c": [4, 5]}, current="b")
    bots(game, "b", "c")
    normal = manager._pace(game, 5)
    run(manager.handle_message("test", "yo", {"type": "fast_forward"}))
    assert game.is_fast() and ws["yo"].of_type("fast_forward")
    assert manager._pace(game, 5) < normal / 5


def test_cannot_speed_up_while_a_person_still_has_dice(manager):  # noqa: F811
    game, ws = seat(manager, {"yo": [], "otra": [2, 3], "c": [4, 5]}, current="c")
    bots(game, "c")
    run(manager.handle_message("test", "yo", {"type": "fast_forward"}))
    assert not game.fast_forward and ws["yo"].of_type("error")


def test_speed_goes_back_to_normal_if_a_person_returns(manager):  # noqa: F811
    game, _ = seat(manager, {"yo": [], "b": [2, 3], "c": [4, 5]}, current="b")
    bots(game, "b", "c")
    game.fast_forward = True
    game.players["yo"].dice_count = 1  # revivió con gavilán fantasma
    assert not game.is_fast() and manager._pace(game, 5) == 5


def test_disconnected_player_never_keeps_dice_from_another_round(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 1]}, current="a")
    game.players["b"].connected = False
    game.players["b"].dice_count = 1  # perdió uno estando fuera
    game.roll_all_dice()
    assert len(game.players["b"].dice) == 1


def test_records_are_personal_and_skip_bots(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 2], "b": [4, 4], "c": [5, 5]}, current="c")
    give_ids(game)
    bots(game, "b")
    game.round_number = 4
    lie, last = bid(3, 6, "a"), bid(4, 6, "b")
    game.bid_history, game.current_bid = [lie, last], last
    record_challenge(game, DudoAction(game, "c", RuleEngine.from_config(game.rules)).resolve())
    records = build_records(game, "c", 2)
    assert set(records) == {"secreto-a", "secreto-c"}
    assert records["secreto-a"]["bluff"]["detail"].startswith("Apostaste 3 cenas")
    assert records["secreto-c"]["fastest"]["detail"] == "Ganaste en 4 rondas contra 2 rivales"


def test_merge_keeps_the_best_record_and_its_date():
    old = {"streak": {"score": 4, "detail": "4", "date": "2026-01-01"},
           "fastest": {"score": -9, "detail": "9", "date": "2026-01-01"}}
    new = {"streak": {"score": 4, "detail": "otro"}, "fastest": {"score": -6, "detail": "6"},
           "inventado": {"score": 1, "detail": "x"}}
    merged = merge_records(old, new, "2026-02-02")
    assert merged["streak"] == old["streak"]
    assert merged["fastest"] == {"score": -6, "detail": "6", "date": "2026-02-02"}
    assert "inventado" not in merged


def test_seat_in_progress_only_for_its_owner_and_during_a_game(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4]}, current="a")
    give_ids(game)
    assert manager.seat_in_progress("test", "secreto-b")["dice"] == 1
    assert manager.seat_in_progress("test", "otra-persona") is None
    assert manager.seat_in_progress("nada", "secreto-b") is None
    game.phase = "lobby"
    assert manager.seat_in_progress("test", "secreto-b") is None


def test_reconnecting_shows_the_time_actually_left(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    give_ids(game)
    game.rules.turn_timeout_seconds = 60
    manager.turn_started_at["test"] = time.monotonic() - 45
    ws, join = join_as(manager, "nuevo", reconnect_id="b", anon_id="secreto-b")
    run(join)
    assert 13 <= ws.of_type("turn")[-1]["turn_timeout_seconds"] <= 16


def test_automatic_pass_counts_and_leaves_the_next_clock_running(manager, monkeypatch):  # noqa: F811
    import asyncio
    import game.manager as module
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="b")
    game.current_bid = bid(1, 2, "a")
    game.rules.turn_timeout_seconds = 1
    real_sleep = asyncio.sleep
    saved = []

    async def persist(self, room_id):
        saved.append(room_id)
    monkeypatch.setattr(module.GameManager, "_persist_room_state", persist)

    async def play():
        manager._schedule_turn_timeout("test", game)
        await real_sleep(1.2)
        assert game.pasos_count == {"b": 1}
        assert saved, "la jugada automática también se guarda"
        assert not manager.turn_timeout_tasks["test"].done(), "corre el reloj del siguiente"
    run(play())
    assert ws["a"].of_type("turn")[-1]["player_id"] == "a"
