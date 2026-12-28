"""Gestos sobre la mesa: quién puede hacer cada uno, a quién y cada cuánto."""
import pytest

from tests.test_manager import manager, run, seat  # noqa: F401


def send(manager, pid, **msg):  # noqa: F811
    manager.last_message_at.clear()
    run(manager.handle_message("test", pid, {"type": "gesture", **msg}))


def table(manager):  # noqa: F811
    return seat(manager, {"yo": [], "b": [2, 3], "c": [4, 5]}, current="b")


@pytest.mark.parametrize("pid, msg, allowed", [
    ("b", {"kind": "knock"}, True),
    ("yo", {"kind": "knock"}, True),
    ("b", {"kind": "rattle"}, True),
    ("yo", {"kind": "rattle"}, False),                      # ya no tiene cacho
    ("b", {"kind": "stare", "target_id": "c"}, True),
    ("b", {"kind": "stare", "target_id": "b"}, False),
    ("b", {"kind": "stare", "target_id": "nadie"}, False),
    ("b", {"kind": "stare"}, False),
    ("yo", {"kind": "scare", "target_id": "b"}, True),
    ("b", {"kind": "scare", "target_id": "c"}, False),      # asustar es de fantasmas
    ("b", {"kind": "otro"}, False),
    ("b", {"kind": ["knock"]}, False),
])
def test_who_can_do_each_gesture(manager, pid, msg, allowed):  # noqa: F811
    _, ws = table(manager)
    send(manager, pid, **msg)
    for player in ("yo", "b", "c"):
        assert bool(ws[player].of_type("gesture")) is allowed


def test_gestures_have_their_own_cooldown(manager):  # noqa: F811
    _, ws = table(manager)
    for _ in range(3):
        run(manager.handle_message("test", "b", {"type": "gesture", "kind": "knock"}))
    assert len(ws["c"].of_type("gesture")) == 1


def test_gestures_follow_the_room_rule_and_phase(manager):  # noqa: F811
    game, ws = table(manager)
    game.rules.allow_throwable_emojis = False
    send(manager, "b", kind="knock")
    game.rules.allow_throwable_emojis = True
    game.phase = "lobby"
    send(manager, "b", kind="knock")
    assert not ws["c"].of_type("gesture")


def test_gesture_changes_nothing_in_the_game(manager):  # noqa: F811
    game, _ = table(manager)
    before = (game.current_player_id(), game.current_bid, game.phase, {p: list(v.dice) for p, v in game.players.items()})
    send(manager, "yo", kind="scare", target_id="b")
    assert before == (game.current_player_id(), game.current_bid, game.phase, {p: list(v.dice) for p, v in game.players.items()})
