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
    ("b", {"kind": "toast", "target_id": "c"}, True),
    ("yo", {"kind": "five", "target_id": "b"}, True),
    ("b", {"kind": "toast"}, False),
    ("b", {"kind": "luck"}, True),
    ("yo", {"kind": "luck"}, False),                        # sin dados no hay suerte que pedir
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


def offer(manager, pid, kind, target):  # noqa: F811
    run(manager.handle_message("test", pid, {"type": "gesture", "kind": kind, "target_id": target}))


@pytest.mark.parametrize("kind", ["toast", "five", "stare"])
def test_returning_a_gesture_answers_it_once(manager, kind):  # noqa: F811
    _, ws = table(manager)
    offer(manager, "b", kind, "c")
    offer(manager, "c", kind, "b")
    first, second = ws["yo"].of_type("gesture")
    assert (first["reply"], second["reply"]) == (False, True)
    assert (second["loser_id"] in ("b", "c")) is (kind == "stare")
    manager.last_message_at.clear()
    offer(manager, "c", kind, "b")  # ya respondió: esto es un gesto nuevo
    assert ws["yo"].of_type("gesture")[-1]["reply"] is False


def test_only_who_was_offered_can_answer_and_in_time(manager):  # noqa: F811
    _, ws = table(manager)
    offer(manager, "b", "toast", "c")
    offer(manager, "yo", "toast", "b")
    offer(manager, "c", "five", "b")
    assert not any(m["reply"] for m in ws["c"].of_type("gesture"))
    manager.last_message_at.clear()
    manager.gesture_offers = {k: 0.0 for k in manager.gesture_offers}  # se pasó el tiempo
    offer(manager, "c", "toast", "b")
    assert ws["c"].of_type("gesture")[-1]["reply"] is False


def test_bots_answer(manager, monkeypatch):  # noqa: F811
    game, _ = table(manager)
    game.players["c"].is_bot = True
    monkeypatch.setattr("game.manager.random.random", lambda: 0.0)
    asked = []
    monkeypatch.setattr(manager, "_gesture_later", lambda room, g, bot, msg, *_: asked.append((bot, msg)))
    offer(manager, "b", "toast", "c")
    assert asked == [("c", {"kind": "toast", "target_id": "b"})]


def test_rock_paper_scissors_hides_the_choice_until_answered(manager):  # noqa: F811
    _, ws = table(manager)
    send(manager, "b", kind="rps", target_id="c", choice="rock")
    offered = ws["c"].of_type("gesture")[-1]
    assert offered["reply"] is False and "choices" not in offered
    send(manager, "c", kind="rps", target_id="b", choice="paper")
    result = ws["yo"].of_type("gesture")[-1]
    assert result["choices"] == {"c": "paper", "b": "rock"}
    assert result["winner_id"] == "c"


def test_rock_paper_scissors_needs_a_valid_choice(manager):  # noqa: F811
    _, ws = table(manager)
    send(manager, "b", kind="rps", target_id="c", choice="lagarto")
    send(manager, "b", kind="rps", target_id="c")
    assert not ws["c"].of_type("gesture")


def test_umbrella_returns_a_tomato_once_per_round(manager):  # noqa: F811
    game, ws = table(manager)
    for _ in range(2):
        run(manager.handle_message("test", "b", {"type": "emoji", "target_id": "c", "emoji": "🍅"}))
        run(manager.handle_message("test", "c", {"type": "umbrella"}))
    assert [(m["by_id"], m["from_id"]) for m in ws["b"].of_type("umbrella")] == [("c", "b")]


def test_umbrella_needs_something_in_the_air(manager):  # noqa: F811
    _, ws = table(manager)
    run(manager.handle_message("test", "c", {"type": "umbrella"}))
    run(manager.handle_message("test", "b", {"type": "emoji", "target_id": "c", "emoji": "👍"}))
    run(manager.handle_message("test", "c", {"type": "umbrella"}))
    assert not ws["b"].of_type("umbrella")


def test_only_who_is_out_bets_and_the_first_pick_counts(manager):  # noqa: F811
    game, ws = table(manager)
    run(manager.handle_message("test", "b", {"type": "ghost_bet", "target_id": "c"}))
    for target in ("c", "b"):
        run(manager.handle_message("test", "yo", {"type": "ghost_bet", "target_id": target}))
    assert game.round_bets == {"yo": "c"}
    assert [m["target_id"] for m in ws["yo"].of_type("ghost_bet_ok")] == ["c", "c"]
    assert not ws["b"].of_type("ghost_bet_ok")
    result = manager._settle_bets(game, "c")
    assert [(r["id"], r["hit"], r["hits"], r["total"]) for r in result] == [("yo", True, 1, 1)]
    assert game.round_bets == {}
