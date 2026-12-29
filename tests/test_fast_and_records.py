"""Partida acelerada, récords personales, asiento en curso y reloj al reconectar."""
import time

from game.highlights import build_records, merge_records, record_challenge
from game.looks import normalize_look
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


def reveal_length(manager, monkeypatch, game, seen, wait=0.6):  # noqa: F811
    """Cuánto dura el resultado si los de `seen` tocan «Seguir»."""
    import asyncio
    import game.manager as module
    monkeypatch.setattr(module, "REVEAL_SECONDS", wait)

    async def play():
        start = time.monotonic()
        task = asyncio.create_task(manager._new_round("test", game, next(iter(game.players))))
        await asyncio.sleep(0.05)
        for pid in seen:
            await manager.handle_message("test", pid, {"type": "reveal_seen"})
        await task
        return time.monotonic() - start
    return run(play())


def test_result_ends_when_every_person_has_seen_it(manager, monkeypatch):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "bot": [1, 1]}, current="a")
    bots(game, "bot")
    assert reveal_length(manager, monkeypatch, game, ["a", "b"]) < 0.4
    assert ws["b"].of_type("reveal_seen")[0]["missing"] == 1
    assert game.phase == "playing" and not manager.reveal_waits


def test_one_person_cannot_rush_the_others(manager, monkeypatch):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5], "fuera": []}, current="a")
    assert reveal_length(manager, monkeypatch, game, ["a", "a", "fuera"]) >= 0.6


def test_absent_and_eliminated_people_do_not_hold_the_table(manager, monkeypatch):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5], "fuera": []}, current="a")
    game.players["b"].connected = False
    assert reveal_length(manager, monkeypatch, game, ["a"]) < 0.4


def test_seen_outside_a_result_does_nothing(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    run(manager.handle_message("test", "a", {"type": "reveal_seen"}))
    assert game.phase == "playing" and game.round_number == 0


def test_turn_tells_what_each_one_last_did(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [1, 1]}, current="a")
    order = list(game.player_order)
    run(manager.handle_message("test", "a", {"type": "bid", "quantity": 1, "face": 4}))
    nxt = game.current_player_id()
    run(manager.handle_message("test", nxt, {"type": "paso"}))
    moves = ws["a"].of_type("turn")[-1]["last_moves"]
    assert moves == {"a": {"quantity": 1, "face": 4}, nxt: None}
    assert set(moves) < set(order)


def test_dice_set_is_seen_by_the_table_and_survives_a_restart(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    run(manager.handle_message("test", "a", {"type": "dice_set", "dice_set": "noche"}))
    assert ws["b"].of_type("player_dice_set") == [{"type": "player_dice_set", "player_id": "a", "dice_set": "noche", "look": None}]
    assert game.players["a"].to_public_dict()["dice_set"] == "noche"
    saved = manager._serialize_room_state("test")
    del saved["game"]["players"]["b"]["dice_set"]  # sala guardada por una versión anterior
    manager._restore_room_from_state("test", saved)
    restored = manager.games["test"].players
    assert (restored["a"].dice_set, restored["b"].dice_set) == ("noche", "clasico")


def test_unknown_dice_set_falls_back_to_classic(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    for bad in ("<script>", None, 5, ["noche"]):
        run(manager.handle_message("test", "a", {"type": "dice_set", "dice_set": bad}))
        assert game.players["a"].dice_set == "clasico"


def test_look_keeps_only_known_values():
    look = normalize_look({
        "die": {"color": "#D8433B", "pip": "red", "shape": "gema", "one": "joker", "mark": "<b>"},
        "cup": {"color": None, "pattern": "rayas",
                "stickers": [{"e": "<img>"}, {"e": "🔥", "x": 9, "y": float("nan")}] + [{"e": "👑"}] * 9},
        "table": {"color": "#000000"},
    })
    assert look["die"] == {"color": "#d8433b", "pip": "#1c2b3a", "shape": "gema", "one": "joker", "mark": "punto"}
    assert look["cup"]["color"] == "#68391d" and look["cup"]["pattern"] == "rayas"
    assert [s["e"] for s in look["cup"]["stickers"]] == ["🔥", "👑", "👑", "👑"]
    assert look["cup"]["stickers"][0] == {"e": "🔥", "x": 1.0, "y": 0.5}
    assert "table" not in look  # la mesa es solo de quien la armó
    assert normalize_look(None) is None and normalize_look("x") is None
    assert normalize_look({"die": 3, "cup": {"stickers": 3}})["cup"]["stickers"] == []


def test_look_is_seen_by_the_table_and_survives_a_restart(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    run(manager.handle_message("test", "a", {"type": "dice_set", "look": {"die": {"one": "gato"}}}))
    sent = ws["b"].of_type("player_dice_set")[-1]["look"]
    assert sent["die"]["one"] == "gato"
    assert game.players["a"].to_public_dict()["look"] == sent
    manager._restore_room_from_state("test", manager._serialize_room_state("test"))
    restored = manager.games["test"].players
    assert (restored["a"].look, restored["b"].look) == (sent, None)
