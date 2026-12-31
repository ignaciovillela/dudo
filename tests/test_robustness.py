"""Regresiones: suplantación, partidas trabadas, relojes de turno y reinicios."""
import asyncio
import json

import pytest

import game.manager as manager_module
from game import obligado
from game.manager import GameManager
from game.models import public_anon_id
from tests.helpers import bid
from tests.test_manager import FakeWebSocket, manager, run, seat  # noqa: F401


@pytest.fixture(autouse=True)
def fast(monkeypatch, manager):  # noqa: F811
    async def no_db(self, *args):
        return None
    monkeypatch.setattr(GameManager, "_persist_game_result", no_db)
    monkeypatch.setattr(GameManager, "_delete_room_state", no_db)
    monkeypatch.setattr(manager_module, "RATE_LIMIT_MS", 0)
    monkeypatch.setattr(manager_module, "REVEAL_SECONDS", 0)


def give_ids(game):
    for pid, player in game.players.items():
        player.anon_id = f"secreto-{pid}"


def join_as(manager, conn_id, **msg):  # noqa: F811
    ws = FakeWebSocket()
    manager.connections["test"][conn_id] = ws
    return ws, manager.handle_message("test", conn_id, {"type": "join", "name": "X", **msg})


# ── Identidad ────────────────────────────────────────────────────────────────

def test_other_players_never_see_the_real_anon_id(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    give_ids(game)
    public = json.dumps(manager._spectator_state_payload(game))
    assert "secreto-" not in public
    assert public_anon_id("secreto-a") in public


def test_cannot_take_over_someone_elses_seat(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    give_ids(game)
    for fake in ("otro", public_anon_id("secreto-a"), None):
        ws, join = join_as(manager, "intruso", reconnect_id="a", anon_id=fake)
        run(join)
        assert not ws.of_type("reconnected")
        assert not ws.of_type("your_dice"), "no puede ver los dados ajenos"


def test_owner_reconnects_and_gets_their_dice(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    give_ids(game)
    ws, join = join_as(manager, "nuevo", reconnect_id="a", anon_id="secreto-a")
    run(join)
    assert ws.of_type("your_dice")[-1]["dice"] == [2, 3]


def test_owner_recovers_seat_even_without_a_saved_session(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [1, 1]}, current="b")
    give_ids(game)
    # Aún figura conectado: si era el único en la sala, su salida no llega a marcarse.
    del manager.connections["test"]["a"]
    ws, join = join_as(manager, "nuevo", anon_id="secreto-a")
    run(join)
    assert ws.of_type("reconnected")
    assert game.players["a"].connected


def test_public_id_resolves_only_for_people_in_the_room(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2], "b": [4]}, current="a")
    give_ids(game)
    assert manager.resolve_anon_id("test", public_anon_id("secreto-a")) == "secreto-a"
    outsider = public_anon_id("secreto-z")
    assert manager.resolve_anon_id("test", outsider) == outsider


# ── Relojes ──────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("sender,msg", [
    ("b", {"type": "dudo"}),                          # nada que dudar
    ("b", {"type": "calzo"}),
    ("a", {"type": "bid", "quantity": 0, "face": 9}),  # apuesta inválida
])
def test_rejected_action_does_not_stop_the_turn_clock(manager, sender, msg):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    game.rules.turn_timeout_seconds = 30

    async def scenario():
        await manager._announce_turn("test", game)
        await manager.handle_message("test", sender, msg)
        await asyncio.sleep(0)
        return manager.turn_timeout_tasks["test"].cancelled(), "test" in manager.turn_timeout_tasks

    assert run(scenario()) == (False, True)


def test_reconnecting_does_not_restart_the_clock_for_everyone(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 6]}, current="a")
    give_ids(game)

    async def scenario():
        await manager._announce_turn("test", game)
        _, join = join_as(manager, "nuevo", reconnect_id="b", anon_id="secreto-b")
        await join
    run(scenario())
    assert len(ws["c"].of_type("turn")) == 1


# ── Partidas que quedaban trabadas ───────────────────────────────────────────

def test_kicking_someone_keeps_the_turn(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2], "b": [4], "c": [5], "d": [6]}, current="c")
    run(manager.handle_message("test", "a", {"type": "kick_player", "target_id": "b"}))
    assert game.current_player_id() == "c"


def test_kicking_the_player_on_turn_passes_it_to_the_next(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2], "b": [4], "c": [5]}, current="b")
    run(manager.handle_message("test", "a", {"type": "kick_player", "target_id": "b"}))
    assert game.current_player_id() == "c"


@pytest.mark.parametrize("mode", ["winner", "loser"])
@pytest.mark.parametrize("phase", ["playing", "reveal"])
def test_kicking_the_only_rival_ends_the_game(manager, mode, phase):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="b")
    game.rules.elimination_mode = mode
    game.phase = phase
    run(manager.handle_message("test", "a", {"type": "kick_player", "target_id": "b"}))
    over = ws["a"].of_type("game_over")
    assert len(over) == 1
    assert over[0].get("winner_id" if mode == "winner" else "loser_id") == ("a" if mode == "winner" else "b")


def test_leaving_during_the_reveal_still_resolves_the_game(manager, monkeypatch):  # noqa: F811
    monkeypatch.setattr(manager_module, "DISCONNECT_GRACE_SECONDS", 0)
    monkeypatch.setattr(manager_module, "REVEAL_SECONDS", 0.05)
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="b")
    game.current_bid = bid(1, 2, "a")

    async def scenario():
        challenge = asyncio.create_task(manager.handle_message("test", "b", {"type": "dudo"}))
        await asyncio.sleep(0.01)
        assert game.phase == "reveal"
        await manager.disconnect("test", "b")
        await challenge
        await asyncio.sleep(1.2)
    run(scenario())
    assert ws["a"].of_type("game_over")


class ClosableSocket(FakeWebSocket):
    async def close(self, code=1000):
        pass


def test_leaving_mid_game_ends_a_two_player_match(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="b")
    manager.connections["test"]["b"] = ClosableSocket()
    run(manager.handle_message("test", "b", {"type": "leave"}))
    assert ws["a"].of_type("game_over")[-1]["winner_id"] == "a"


def test_leaving_mid_game_lets_the_rest_continue(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6]}, current="b")
    manager.connections["test"]["b"] = ClosableSocket()
    run(manager.handle_message("test", "b", {"type": "leave"}))
    assert not ws["a"].of_type("game_over")
    assert ws["a"].of_type("turn")[-1]["player_id"] == "c"


def test_next_round_opens_with_the_player_after_the_eliminated_one(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 2], "b": [3], "c": [4, 4]}, current="c")
    game.current_bid = bid(5, 6, "b")
    run(manager.handle_message("test", "c", {"type": "dudo"}))
    assert game.players["b"].dice_count == 0
    assert game.current_player_id() == "c"
    assert game.round_first_player == "c"


def test_host_leaving_hands_over_to_a_human(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [], "bot": [], "c": []}, current="a")
    game.phase = "lobby"
    game.players["bot"].is_bot = True

    manager.connections["test"]["a"] = ClosableSocket()
    run(manager.handle_message("test", "a", {"type": "leave"}))
    assert manager.hosts["test"] == "c"
    assert ws["c"].of_type("host_changed")[-1]["new_host_id"] == "c"


def test_players_without_connection_are_swept(manager, monkeypatch):  # noqa: F811
    """Tras un reinicio todos figuran conectados; quien no vuelve no puede retener el turno."""
    monkeypatch.setattr(manager_module, "_ABSENCE_SWEEP_SECONDS", 0)
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6]}, current="b")
    give_ids(game)
    manager.connections["test"] = {}

    async def scenario():
        _, join = join_as(manager, "nuevo", reconnect_id="a", anon_id="secreto-a")
        await join
        await asyncio.sleep(0.01)
    run(scenario())
    assert not game.players["b"].connected
    assert game.current_player_id() == "a"


def test_restart_during_the_reveal_opens_the_next_round(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    game.phase, game.round_number, game.next_first_player = "reveal", 4, "b"
    game.dudos_won = {"a": 2}
    state = json.loads(json.dumps(manager._serialize_room_state("test")))

    other = GameManager()
    other._restore_room_from_state("test", state)
    restored = other.games["test"]
    assert (restored.phase, restored.round_number) == ("playing", 5)
    assert restored.current_player_id() == restored.round_first_player == "b"
    assert restored.dudos_won == {"a": 2}


def test_ready_then_start_back_to_back_is_not_dropped(manager, monkeypatch):  # noqa: F811
    """La revancha envía ready y start seguidos; el límite de frecuencia se comía el start."""
    monkeypatch.setattr(manager_module, "RATE_LIMIT_MS", 200)
    game, ws = seat(manager, {"a": [], "b": []}, current="a")
    game.phase = "lobby"
    game.players["b"].is_bot = True

    async def scenario():
        await manager.handle_message("test", "a", {"type": "ready"})
        await manager.handle_message("test", "a", {"type": "start"})
    run(scenario())
    assert ws["a"].of_type("game_started")


def test_chat_does_not_swallow_the_next_play(manager, monkeypatch):  # noqa: F811
    monkeypatch.setattr(manager_module, "RATE_LIMIT_MS", 200)
    game, _ = seat(manager, {"a": [2], "b": [3]}, current="a")

    async def scenario():
        await manager.handle_message("test", "a", {"type": "quick_chat", "phrase": "x"})
        await manager.handle_message("test", "a", {"type": "bid", "quantity": 1, "face": 2})
    run(scenario())
    assert game.current_bid is not None


# ── Máximo de jugadores ──────────────────────────────────────────────────────

def lobby_with(manager, humans, gone=0):  # noqa: F811
    names = [f"p{i}" for i in range(humans + gone)]
    game, ws = seat(manager, {n: [] for n in names}, current=names[0])
    game.phase = "lobby"
    for name in names[humans:]:
        game.players[name].connected = False
    return game, ws["p0"]


def test_cannot_start_above_the_maximum(manager):  # noqa: F811
    game, host = lobby_with(manager, manager_module.MAX_PLAYERS + 1)
    run(manager.handle_message("test", "p0", {"type": "start"}))
    assert game.phase == "lobby"
    assert "Demasiados" in host.of_type("error")[-1]["message"]


def test_a_full_table_starts_without_those_who_left(manager):  # noqa: F811
    game, host = lobby_with(manager, manager_module.MAX_PLAYERS, gone=2)
    run(manager.handle_message("test", "p0", {"type": "start"}))
    assert host.of_type("game_started")
    assert len(game.players) == len(game.player_order) == manager_module.MAX_PLAYERS


def test_those_who_left_do_not_take_a_bot_slot(manager):  # noqa: F811
    game, host = lobby_with(manager, manager_module.MAX_PLAYERS - 1, gone=2)
    run(manager.handle_message("test", "p0", {"type": "add_bot"}))
    assert host.of_type("player_joined")
    run(manager.handle_message("test", "p0", {"type": "add_bot"}))
    assert "llena" in host.of_type("error")[-1]["message"]


# ── Dados iniciales ──────────────────────────────────────────────────────────

@pytest.mark.parametrize("asked,expected", [(3, 3), (6, 6), ("4", 4), (99, 5), (None, 5), ("x", 5)])
def test_initial_dice_rule(manager, asked, expected):  # noqa: F811
    game, _ = seat(manager, {"a": [], "b": []}, current="a")
    game.phase = "lobby"

    async def scenario():
        await manager.handle_message("test", "a", {"type": "set_rules", "rules": {"initial_dice": asked}})
        await manager._begin_game("test", game)
    run(scenario())
    assert [len(p.dice) for p in game.players.values()] == [expected, expected]


def test_recovering_dice_is_capped_at_the_initial_amount(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2, 2, 3], "b": [4, 4, 5], "c": [6, 6]}, current="b")
    game.rules.initial_dice = 3
    game.current_bid = bid(2, 6, "a")
    run(manager.handle_message("test", "c", {"type": "calzo"}))
    assert game.players["c"].dice_count == 3

    game.phase, game.current_bid = "playing", bid(1, 6, "a")
    game.players["c"].dice = [6, 2, 2]
    game.players["a"].dice = game.players["b"].dice = [2, 2, 2]
    game.set_current_player("b")
    run(manager.handle_message("test", "c", {"type": "calzo"}))
    assert game.players["c"].dice_count == 3


# ── Obligado ─────────────────────────────────────────────────────────────────

def test_restart_during_the_reveal_keeps_the_pending_obligado(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [2], "b": [4, 5]}, current="a")
    game.phase, game.next_first_player, game.next_obligador = "reveal", "a", "a"
    other = GameManager()
    other._restore_room_from_state("test", json.loads(json.dumps(manager._serialize_room_state("test"))))
    assert other.games["test"].obligado.player_id == "a"


def test_reconnecting_while_choosing_asks_again_only_to_that_player(manager):  # noqa: F811
    game, ws = seat(manager, {"a": [2], "b": [4, 5]}, current="a")
    give_ids(game)
    obligado.start(game, "a")
    manager.turn_started_at["test"] = 0
    back, join = join_as(manager, "nuevo", reconnect_id="a", anon_id="secreto-a")
    run(join)
    assert back.of_type("obligado_choose")
    assert not ws["b"].of_type("obligado_choose")


@pytest.mark.parametrize("saved, expected", [(True, True), (False, False), (None, False)])
def test_saved_rooms_keep_their_ghost_rule(manager, saved, expected):  # noqa: F811
    """Las salas nuevas traen el fantasma encendido; las guardadas, lo que tenían."""
    game, _ = seat(manager, {"a": [2, 3], "b": [4, 5]}, current="a")
    assert type(game.rules)().allow_ghost_gavilan is True
    state = json.loads(json.dumps(manager._serialize_room_state("test")))
    if saved is None:  # guardada antes de que existiera la regla
        del state["game"]["rules"]["allow_ghost_gavilan"]
    else:
        state["game"]["rules"]["allow_ghost_gavilan"] = saved
    other = GameManager()
    other._restore_room_from_state("test", state)
    assert other.games["test"].rules.allow_ghost_gavilan is expected


def test_failed_ghost_stays_secret_until_the_round_ends(manager):  # noqa: F811
    game, sockets = seat(manager, {"a": [3, 3], "b": [4, 5], "z": []}, current="b")
    game.rules.allow_ghost_gavilan = True
    game.initial_total_dice = 6
    game.current_bid = bid(2, 3)
    run(manager.handle_message("test", "z", {"type": "dudo"}))  # hay dos treses: falla

    assert sockets["z"].of_type("ghost_failed")
    assert not sockets["a"].of_type("reveal") and not sockets["b"].of_type("reveal")
    assert game.public_ghost_cooldown("z") == 0 and game.ghost_cooldown_for("z") > 0

    run(manager.handle_message("test", "b", {"type": "dudo"}))
    for pid in ("a", "b"):
        assert sockets[pid].of_type("reveal")[0]["ghost_fails"] == [{"player_id": "z", "name": game.players["z"].name}]
    assert game.ghost_round_fails == []
