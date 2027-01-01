from itertools import product

import pytest

from game.actions import CalzoAction, DudoAction
from game.highlights import build_highlights, build_titles, hand_luck, prob_at_least, prob_exact, record_challenge
from game.models import ObligadoState
from game.rules import RuleEngine
from tests.helpers import bid, make_game


def challenge(game, cls, pid):
    result = cls(game, pid, RuleEngine.from_config(game.rules)).resolve()
    record_challenge(game, result)
    return result


def by_kind(game):
    return {h["kind"]: h for h in build_highlights(game)}


def test_probabilities_use_what_the_player_knows():
    game = make_game({"a": [3, 1], "b": [5]})
    assert prob_at_least(game, "a", bid(2, 3)) == 1            # sus dos dados ya calzan
    assert prob_at_least(game, "a", bid(3, 3)) == pytest.approx(1 / 3)
    assert prob_exact(game, "a", bid(2, 3)) == pytest.approx(2 / 3)
    assert prob_at_least(game, "a", bid(4, 3)) == 0            # imposible


def test_survived_lie_counts_only_bids_nobody_challenged():
    game = make_game({"a": [2, 2], "b": [4, 4], "c": [5, 5]})
    lie, last = bid(3, 6, "a"), bid(4, 6, "b")
    game.bid_history, game.current_bid = [lie, last], last
    challenge(game, DudoAction, "c")
    assert game.lies_survived == {"a": 1}
    assert by_kind(game)["bluff"]["player_id"] == "a"


def test_a_likely_false_bid_is_not_a_great_lie():
    game = make_game({"a": [2, 3], "b": [4, 5], "c": [4, 5]})
    game.bid_history = [bid(1, 6, "a"), bid(2, 4, "b")]  # 80% de que hubiera un seis o un as
    game.current_bid = game.bid_history[-1]
    challenge(game, DudoAction, "c")
    assert game.lies_survived == {"a": 1}
    assert "bluff" not in by_kind(game)


def test_true_bids_are_not_lies():
    game = make_game({"a": [2, 2], "b": [4, 4]})
    game.bid_history = [bid(2, 2, "a"), bid(3, 4, "b")]
    game.current_bid = game.bid_history[-1]
    challenge(game, DudoAction, "a")
    assert game.lies_survived == {}


def test_most_heroic_dudo_keeps_the_most_likely_bid():
    game = make_game({"a": [2, 3], "b": [4, 5]})
    game.current_bid = bid(4, 6, "a")
    challenge(game, DudoAction, "b")
    assert "dudo" not in game.highlights, "dudar algo imposible no es heroico"
    game.current_bid = bid(1, 1, "a")
    challenge(game, DudoAction, "b")
    easy = game.highlights["dudo"]["score"]
    game.current_bid = bid(1, 6, "a")
    challenge(game, DudoAction, "b")
    assert game.highlights["dudo"]["score"] > easy
    assert "1 cena" in by_kind(game)["dudo"]["detail"]


def test_failed_challenges_leave_no_moments():
    game = make_game({"a": [2, 2], "b": [4, 5]})
    game.current_bid = bid(1, 2, "a")
    challenge(game, DudoAction, "b")
    game.current_bid = bid(1, 2, "a")
    challenge(game, CalzoAction, "b")
    assert build_highlights(game) == []


def test_exact_calzo_and_ghost_revival():
    game = make_game({"a": [2, 2], "b": [4, 5], "g": []})
    game.rules.allow_ghost_gavilan = True
    game.round_number = 7
    game.elimination_order = [{"id": "g", "name": "G", "avatar": "", "round": 3}]
    game.current_bid = bid(2, 2, "a")
    game.set_current_player("b")
    result = challenge(game, CalzoAction, "g")
    assert result.exact and result.is_ghost
    moments = by_kind(game)
    assert moments["calzo"]["player_id"] == "g"
    assert "4 rondas" in moments["ghost"]["detail"]


def test_titles_are_shared_out_on_ties():
    game = make_game({"a": [1], "b": [1]})
    game.lies_survived = {"a": 3}
    game.dudos_won = {"a": 2, "b": 2}
    titles = {t["title"]: t["player_id"] for t in build_titles(game)}
    assert titles["Mentiroso profesional"] == "a"
    assert titles["Detector de mentiras"] == "b"


def test_no_titles_without_merit():
    assert build_titles(make_game({"a": [1], "b": [1]})) == []


def test_stats_reset_between_games():
    game = make_game({"a": [1], "b": [1]})
    game.calzo_gains = {"a": 1}
    game.highlights = {"dudo": {}}
    game.reset_match_stats()
    assert game.calzo_gains == {} and game.highlights == {}


def test_probabilities_in_obligado_follow_what_each_mode_shows():
    game = make_game({"a": [3], "b": [3, 1]})
    game.obligado = ObligadoState(player_id="a", mode="ciego")
    assert prob_at_least(game, "a", bid(1, 3)) == pytest.approx(1 - (5 / 6) ** 3)  # no ve nada
    game.obligado.see_own = True
    assert prob_at_least(game, "a", bid(1, 3)) == 1
    game.obligado = ObligadoState(player_id="a", mode="indio")
    assert prob_at_least(game, "a", bid(2, 3)) == pytest.approx(1 / 6)  # ve [3, 1]; el as no es comodín


def test_hand_luck_is_fair_for_any_number_of_dice():
    for n in range(1, 7):
        hands = list(product(range(1, 7), repeat=n))
        assert sum(map(hand_luck, hands)) / len(hands) == pytest.approx(0.5)
    assert hand_luck([1, 1, 1, 1, 1]) > 0.98 > 0.5 > hand_luck([2, 3, 4, 5, 6])


def test_luck_title_needs_several_good_hands():
    game = make_game({"a": [5, 5, 5, 1, 1], "b": [2, 3, 4, 5, 6]})
    game.current_bid = bid(3, 5, "a")
    for _ in range(3):
        challenge(game, DudoAction, "b")
    assert "La mejor suerte" not in [t["title"] for t in build_titles(game)]
    challenge(game, DudoAction, "b")
    luckiest = next(t for t in build_titles(game) if t["title"] == "La mejor suerte")
    assert luckiest["player_id"] == "a"
    assert "4 rondas" in luckiest["detail"]
