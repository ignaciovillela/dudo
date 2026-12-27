"""La memoria de los bots: no crece con las partidas ni cuenta dos veces lo mismo."""
import pytest

import game.bot as bots
from game.models import Game, Player
from tests.helpers import bid
from tests.test_manager import manager, run, seat  # noqa: F401


@pytest.fixture(autouse=True)
def clean_registry():
    def wipe():
        for name in ("very_hard", "expert"):
            strategy = bots._REGISTRY[name]
            for bot_id in list(strategy._memory):
                strategy.forget(bot_id)
    wipe()
    yield
    wipe()


def match(bot_id="bot", difficulty="expert"):
    game = Game(room_id="r", phase="playing", round_number=1)
    game.players = {
        "ana": Player(id="ana", name="Ana", anon_id="anon-ana", dice=[2, 2], dice_count=2),
        bot_id: Player(id=bot_id, name="Bot", is_bot=True, bot_difficulty=difficulty,
                       dice=[3, 4], dice_count=2),
    }
    game.player_order = list(game.players)
    return game


def play_round(game, bot_id="bot"):
    """Ana miente (5 cenas) y el bot duda."""
    lie = bid(5, 6, "ana")
    lie.elapsed_seconds = 4.0
    game.bid_history = [lie]
    game.current_bid = lie
    game.set_current_player(bot_id)
    bots.decide(game, bot_id)  # al decidir, el bot anota las apuestas de la ronda
    bots.notify_reveal(game, {
        "action": "dudo", "challenger_id": bot_id, "loser_id": "ana", "bid": lie.to_dict(),
        "bid_holds": False, "actual_count": 0,
        "all_dice": {pid: p.dice for pid, p in game.players.items()},
    })
    game.round_number += 1


def leftovers():
    keep = {"__global__"}
    found = set()
    for name in ("very_hard", "expert"):
        strategy = bots._REGISTRY[name]
        found |= set(strategy._memory) - keep
        for attr in ("_igps", "_nash", "_igps_watermark"):
            found |= set(getattr(strategy, attr, {}))
    return found


@pytest.mark.parametrize("difficulty", ["very_hard", "expert"])
def test_nothing_is_left_behind_after_many_matches(difficulty):
    for i in range(50):
        game = match(f"bot-{i}", difficulty)
        play_round(game, f"bot-{i}")
        assert leftovers(), "durante la partida el bot sí recuerda"
        bots.finish_match(game)
    assert leftovers() == set()


def test_rematch_does_not_count_the_previous_match_again():
    game = match()
    play_round(game)
    first = bots.finish_match(game)["anon-ana"]
    play_round(game)
    play_round(game)
    second = bots.finish_match(game)["anon-ana"]
    assert (first.bids_total, second.bids_total) == (1, 2)
    assert (first.bid_time_bluff_n, second.bid_time_bluff_n) == (1, 2)


def test_what_was_learned_reaches_the_next_bot():
    game = match("uno")
    play_round(game, "uno")
    bots.finish_match(game)
    nuevo = match("dos", "very_hard")
    mem = bots._REGISTRY["very_hard"]._get_mem("dos", nuevo)
    assert mem.player_stats["anon-ana"].bids_bluff == 1


def test_removing_a_bot_frees_its_memory(manager):  # noqa: F811
    game, _ = seat(manager, {"a": [], "bot": []}, current="a")
    game.phase = "lobby"
    game.players["bot"].is_bot = True
    game.players["bot"].bot_difficulty = "expert"
    bots._REGISTRY["expert"]._memory["bot"]
    run(manager.handle_message("test", "a", {"type": "remove_bot", "target_id": "bot"}))
    assert leftovers() == set()
