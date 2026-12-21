import pytest

import game.bot as bot_engine
from game import obligado
from game.models import RuleConfig
from tests.helpers import bid, make_game
from tests.test_manager import FakeWebSocket, manager, run, seat  # noqa: F401


# ---------------------------------------------------------------- reglas

def test_trigger_only_first_time_with_one_die():
    game = make_game({"a": [3], "b": [2, 4]})
    assert obligado.should_trigger(game, "a")
    assert not obligado.should_trigger(game, "b")
    obligado.start(game, "a")
    game.obligado = None
    assert not obligado.should_trigger(game, "a"), "solo la primera vez que queda con un dado"


def test_no_trigger_when_all_modes_disabled():
    game = make_game({"a": [3], "b": [2, 4]})
    game.rules = RuleConfig.from_payload({"obligado_modes": []})
    assert not obligado.should_trigger(game, "a")


def test_rules_payload_keeps_only_known_modes():
    rules = RuleConfig.from_payload({"obligado_modes": ["indio", "otro", "ciego"]})
    assert rules.obligado_modes == ["ciego", "indio"]
    assert RuleConfig().obligado_modes == ["ciego", "indio"]
    assert RuleConfig.from_payload({}).obligado_modes == ["ciego", "indio"]


def test_face_cannot_change_except_one_die_player():
    game = make_game({"a": [3], "b": [2, 4], "c": [5, 6, 1]})
    obligado.start(game, "a")
    assert game.is_valid_bid(bid(2, 4, "b")), "la primera apuesta fija la pinta"
    game.current_bid = bid(2, 4, "b")
    assert not game.is_valid_bid(bid(2, 5, "c")), "con más de un dado no se cambia la pinta"
    assert not game.is_valid_bid(bid(3, 5, "b"))
    assert game.is_valid_bid(bid(3, 4, "c")), "subir la cantidad en la misma pinta sí"
    assert game.is_valid_bid(bid(2, 5, "a")), "el jugador con un dado puede cambiarla"
    assert not game.is_valid_bid(bid(2, 3, "a")), "pero respetando la escala normal"


def test_face_change_free_outside_obligado():
    game = make_game({"a": [3], "b": [2, 4]})
    game.current_bid = bid(2, 4, "a")
    assert game.is_valid_bid(bid(2, 5, "b"))


def test_aces_are_not_wild_in_obligado():
    game = make_game({"a": [1], "b": [5, 1], "c": [5, 3, 1]})
    assert game.count_dice(5) == 5, "fuera del obligado los ases son comodines"
    obligado.start(game, "a")
    assert game.count_dice(5) == 2, "en el obligado solo cuentan las quinas"
    assert game.count_dice(1) == 3


def test_aces_rank_as_one_in_obligado():
    game = make_game({"a": [1], "b": [2, 4], "c": [5, 6, 1]})
    obligado.start(game, "a")
    game.current_bid = bid(5, 5, "b")
    assert not game.is_valid_bid(bid(3, 1, "a")), "sin la regla de la mitad"
    assert not game.is_valid_bid(bid(5, 1, "a")), "el as vale 1, la pinta más baja"
    assert game.is_valid_bid(bid(6, 1, "a")), "de 5 quinas a 6 ases"
    game.current_bid = bid(6, 1, "a")
    assert game.is_valid_bid(bid(6, 2, "a")), "de ases se sube como cualquier pinta"
    assert not game.is_valid_bid(bid(13, 2, "c")), "con más de un dado no se cambia la pinta"


def test_no_ghost_gavilan_in_indio_round():
    game = make_game({"a": [3], "b": [2, 4], "c": [5, 6, 1], "z": []})
    game.rules = RuleConfig.from_payload({"allow_gavilan": True, "allow_ghost_gavilan": True})
    game.initial_total_dice = 6
    assert game.can_ghost_gavilan("z")
    obligado.start(game, "a")
    obligado.choose(game, "a", "ciego")
    assert game.can_ghost_gavilan("z"), "en ciego el fantasma sigue participando"
    game.obligado = None
    obligado.start(game, "b")
    obligado.choose(game, "b", "indio")
    assert not game.can_ghost_gavilan("z"), "en póker indio el fantasma no participa"


def test_visibility_ciego():
    game = make_game({"a": [3], "b": [2, 4], "z": []})
    obligado.start(game, "a")
    assert not obligado.sees_own_dice(game, "a"), "sin modalidad elegida nadie ve"
    obligado.choose(game, "a", "ciego", see_own=False)
    assert not obligado.sees_own_dice(game, "a")
    assert not obligado.sees_own_dice(game, "b")
    assert obligado.visible_dice(game, "b") == {}

    game.obligado.see_own = True
    assert obligado.sees_own_dice(game, "a")
    assert not obligado.sees_own_dice(game, "b")


def test_visibility_indio():
    game = make_game({"a": [3], "b": [2, 4], "c": [6, 6, 1], "z": []})
    obligado.start(game, "a")
    obligado.choose(game, "a", "indio", see_own=True)
    assert not game.obligado.see_own, "ver el propio solo aplica al modo ciego"
    for pid in ("a", "b", "c"):
        assert not obligado.sees_own_dice(game, pid)
    assert obligado.visible_dice(game, "b") == {"a": [3], "c": [6, 6, 1]}
    assert obligado.visible_dice(game, "z") == {}, "los eliminados (fantasmas) no ven dados"


def test_choose_validations():
    game = make_game({"a": [3], "b": [2, 4]})
    game.rules = RuleConfig.from_payload({"obligado_modes": ["indio"]})
    obligado.start(game, "a")
    assert obligado.choose(game, "b", "indio")
    assert obligado.choose(game, "a", "ciego"), "modalidad deshabilitada"
    assert obligado.choose(game, "a", "indio") is None
    assert obligado.choose(game, "a", "indio"), "ya elegida"


def test_bot_sees_only_what_the_mode_allows():
    game = make_game({"a": [3], "b": [2, 4], "c": [6, 6, 5]})
    game.players["b"].is_bot = True
    obligado.start(game, "a")
    obligado.choose(game, "a", "indio")
    view = bot_engine._view_for(game, "b")
    assert sorted(view.players["b"].dice) == [3, 5, 6, 6], "en póker indio conoce los ajenos, no los suyos"
    assert view.players["b"].dice_count == 2
    assert game.players["b"].dice == [2, 4], "el juego real no se toca"
    for difficulty in ("easy", "medium", "hard", "very_hard", "expert"):
        game.players["b"].bot_difficulty = difficulty
        game.set_current_player("b")
        decision = bot_engine.decide(game, "b")
        assert decision.get("action") in {"bid", "dudo", "calzo"}, "sin ver sus dados no pasa"

    game.obligado = None
    obligado.start(game, "c")
    obligado.choose(game, "c", "ciego", see_own=True)
    assert bot_engine._view_for(game, "b").players["b"].dice == [], "en ciego no ve nada"
    game.players["c"].is_bot = True
    assert bot_engine._view_for(game, "c").players["c"].dice == [6, 6, 5]


def test_bot_counts_without_wild_aces_in_obligado():
    game = make_game({"a": [1], "b": [5, 1, 1, 1, 1]})
    strategy = bot_engine._REGISTRY["hard"]
    assert strategy.own_matching(game, "b", 5) == 5
    assert strategy.prob_bid_holds_bayesian(game, bid(5, 5, "a"), "b") == 1.0
    obligado.start(game, "a")
    obligado.choose(game, "a", "ciego", see_own=True)
    assert strategy.own_matching(game, "b", 5) == 1, "los ases no cuentan como quinas"
    assert strategy.prob_bid_holds_bayesian(game, bid(5, 5, "a"), "b") == 0.0
    assert strategy._strong_faces([1, 1, 5], wild=False)[0] == 1


def test_bot_doubts_instead_of_a_worse_raise_in_obligado():
    game = make_game({"a": [5], "b": [5, 3, 6]})
    obligado.start(game, "a")
    obligado.choose(game, "a", "ciego", see_own=True)
    game.current_bid = bid(2, 5, "b")
    game.set_current_player("a")
    strategy = bot_engine._REGISTRY["hard"]
    view = bot_engine._view_for(game, "a")
    raise_decision = {"action": "bid", "quantity": 3, "face": 5}
    assert bot_engine._obligado_prefer_dudo(view, "a", strategy, raise_decision) == {"action": "dudo"}
    game.obligado = None
    assert bot_engine._obligado_prefer_dudo(game, "a", strategy, raise_decision) == raise_decision, \
        "fuera del obligado no cambia nada"


def test_bot_obligado_choice_varies():
    game = make_game({"a": [3], "b": [2, 4, 5, 6, 1]})
    obligado.start(game, "a")
    picks = [bot_engine.choose_obligado_mode(game, "a") for _ in range(400)]
    indio = sum(1 for mode, _ in picks if mode == "indio")
    assert 120 < indio < 280, "no elige siempre la misma modalidad"
    assert all(see_own for mode, see_own in picks if mode == "ciego"), "en ciego mira su dado"

    game.rules = RuleConfig.from_payload({"obligado_modes": ["indio"]})
    assert bot_engine.choose_obligado_mode(game, "a") == ("indio", False)
    game.rules = RuleConfig.from_payload({"obligado_modes": ["ciego"]})
    assert bot_engine.choose_obligado_mode(game, "a") == ("ciego", True)


# ---------------------------------------------------------------- flujo en el manager

@pytest.fixture
def fast(monkeypatch):
    monkeypatch.setattr("game.manager.REVEAL_SECONDS", 0)


def test_loss_to_one_die_starts_obligado(manager, fast):
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 1]}, current="a")
    run(manager._apply_loss("test", game, "a"))

    assert game.obligado is not None and game.obligado.player_id == "a"
    assert ws["b"].of_type("obligado_choose")[-1]["modes"] == ["ciego", "indio"]
    assert not ws["b"].of_type("turn"), "nadie juega hasta elegir la modalidad"
    dice_msg = ws["b"].of_type("your_dice")[-1]
    assert dice_msg["dice"] == [] and dice_msg["dice_hidden"]

    manager.last_message_at.clear()
    run(manager.handle_message("test", "a", {"type": "bid", "quantity": 1, "face": 3}))
    assert game.current_bid is None, "no se apuesta antes de elegir"

    manager.last_message_at.clear()
    run(manager.handle_message("test", "b", {"type": "obligado_mode", "mode": "ciego"}))
    assert game.obligado.mode is None, "solo el que obliga elige"

    manager.last_message_at.clear()
    run(manager.handle_message("test", "a", {"type": "obligado_mode", "mode": "ciego", "see_own": True}))
    assert game.obligado.mode == "ciego" and game.obligado.see_own
    assert ws["a"].of_type("your_dice")[-1]["dice"] == game.players["a"].dice
    assert ws["b"].of_type("your_dice")[-1]["dice"] == []
    assert ws["c"].of_type("turn")[-1]["obligado"]["mode"] == "ciego"


def test_indio_sends_others_dice(manager, fast):
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 1]}, current="a")
    run(manager._apply_loss("test", game, "a"))
    manager.last_message_at.clear()
    run(manager.handle_message("test", "a", {"type": "obligado_mode", "mode": "indio"}))
    msg = ws["b"].of_type("your_dice")[-1]
    assert msg["dice"] == []
    assert msg["visible_dice"] == {"a": game.players["a"].dice, "c": game.players["c"].dice}


def test_obligado_ends_with_the_round(manager, fast):
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 1]}, current="a")
    run(manager._apply_loss("test", game, "a"))
    manager.last_message_at.clear()
    run(manager.handle_message("test", "a", {"type": "obligado_mode", "mode": "ciego"}))
    run(manager._apply_loss("test", game, "c"))  # c queda con un dado: su propio obligado
    assert game.obligado.player_id == "c"
    manager.last_message_at.clear()
    run(manager.handle_message("test", "c", {"type": "obligado_mode", "mode": "indio"}))
    run(manager._apply_loss("test", game, "b"))  # b pasa de 2 a 1 -> obligado de b
    assert game.obligado.player_id == "b"
    manager.last_message_at.clear()
    run(manager.handle_message("test", "b", {"type": "obligado_mode", "mode": "indio"}))

    # a recupera un dado y vuelve a perderlo: no obliga de nuevo
    game.players["a"].dice_count = 2
    run(manager._apply_loss("test", game, "a"))
    assert game.obligado is None
    assert ws["a"].of_type("your_dice")[-1]["dice"] == game.players["a"].dice


def test_obligador_disconnect_picks_default_mode(manager, fast):
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 1]}, current="a")
    run(manager._apply_loss("test", game, "a"))
    run(manager.disconnect("test", "a"))
    assert game.obligado.mode == "ciego"
    assert ws["b"].of_type("turn"), "la ronda sigue sin el que obliga"


def test_bot_obligador_chooses_by_itself(manager, fast, monkeypatch):
    monkeypatch.setattr("game.manager.random.uniform", lambda a, b: 0)
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 1]}, current="a")
    game.players["a"].is_bot = True

    async def scenario():
        import asyncio
        await manager._apply_loss("test", game, "a")
        await asyncio.sleep(0.05)

    run(scenario())
    assert game.obligado.mode in {"ciego", "indio"}


def test_bot_obligador_does_not_get_stuck(manager, fast, monkeypatch):
    monkeypatch.setattr("game.manager.random.uniform", lambda a, b: 0)
    game, ws = seat(manager, {"a": [2, 3], "b": [4, 5], "c": [6, 1]}, current="a")
    game.players["a"].is_bot = True

    async def scenario():
        import asyncio
        manager.paused_rooms.add("test")
        await manager._apply_loss("test", game, "a")
        await asyncio.sleep(0.05)
        assert game.obligado.mode is None, "con la sala pausada el bot espera"
        manager.paused_rooms.discard("test")
        # Como al reanudar la sala o reconectarse alguien tras reiniciar el servidor:
        # la elección pendiente se perdió y se vuelve a anunciar el turno.
        manager._cancel_turn_timeout("test")
        await manager._announce_turn("test", game)
        await asyncio.sleep(0.05)

    run(scenario())
    assert game.obligado.mode in {"ciego", "indio"}
    assert ws["b"].of_type("turn"), "la ronda sigue"
