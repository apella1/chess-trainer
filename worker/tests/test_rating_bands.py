"""
ADR 0018: severity thresholds depend on the rating band. Every band is checked at its rating
edges and at each of its win%-loss thresholds (pure tests, no engine, no database).
"""

import pytest

from worker.winprob import (
    OPENING_FORGIVE_BELOW,
    OPENING_PLY_LIMIT,
    RATING_BANDS,
    STANDARD_THRESHOLDS,
    band_for_game,
    centipawns_to_win_pct,
    classify_move,
    rating_band,
    thresholds_for_band,
)

MIDDLEGAME_PLY = OPENING_PLY_LIMIT + 5


def _cp_losing_at_least(loss: float) -> int:
    """Smallest centipawn drop from an equal position (50%) that loses at least `loss` win% points."""
    return next(c for c in range(0, 5000) if 50.0 - centipawns_to_win_pct(-c) >= loss)


def _classify(drop_cp: int, ply: int = MIDDLEGAME_PLY, thresholds=STANDARD_THRESHOLDS) -> str:
    return classify_move(0, -drop_cp, None, None, False, ply, thresholds=thresholds).classification


class TestBandOfARating:
    @pytest.mark.parametrize(
        ("rating", "band"),
        [(0, 0), (100, 0), (799, 0), (800, 800), (1199, 800), (1200, 1200), (1599, 1200),
         (1600, 1600), (1999, 1600), (2000, 2000), (3200, 2000)],
    )
    def test_band_edges(self, rating, band):
        assert rating_band(rating) == band

    def test_unknown_rating_has_no_band(self):
        assert rating_band(None) is None
        assert thresholds_for_band(None) == STANDARD_THRESHOLDS

    def test_the_game_rating_wins_over_the_players_cached_rating(self):
        assert band_for_game(450, 1700) == 0
        assert band_for_game(None, 1700) == 1600
        assert band_for_game(None, None) is None

    def test_bands_are_ascending_and_stricter_as_rating_rises(self):
        lows = [low for low, _ in RATING_BANDS]
        assert lows == sorted(lows) and lows[0] == 0
        for (_, lower), (_, higher) in zip(RATING_BANDS, RATING_BANDS[1:], strict=False):
            assert higher.inaccuracy < lower.inaccuracy
            assert higher.mistake < lower.mistake
            assert higher.blunder < lower.blunder

    def test_the_standard_thresholds_are_the_1600_band(self):
        assert thresholds_for_band(1600) == STANDARD_THRESHOLDS
        assert STANDARD_THRESHOLDS.mistake == OPENING_FORGIVE_BELOW

    def test_unknown_band_is_rejected(self):
        with pytest.raises(ValueError):
            thresholds_for_band(1234)


@pytest.mark.parametrize(("band", "t"), RATING_BANDS, ids=[f"band{low}" for low, _ in RATING_BANDS])
class TestThresholdEdgesPerBand:
    def test_inaccuracy_edge(self, band, t):
        cp = _cp_losing_at_least(t.inaccuracy)
        assert _classify(cp - 1, thresholds=t) == "good"
        assert _classify(cp, thresholds=t) == "inaccuracy"

    def test_mistake_edge(self, band, t):
        cp = _cp_losing_at_least(t.mistake)
        assert _classify(cp - 1, thresholds=t) == "inaccuracy"
        assert _classify(cp, thresholds=t) == "mistake"

    def test_blunder_edge(self, band, t):
        cp = _cp_losing_at_least(t.blunder)
        assert _classify(cp - 1, thresholds=t) == "mistake"
        assert _classify(cp, thresholds=t) == "blunder"

    def test_opening_window_forgives_below_the_bands_mistake_threshold(self, band, t):
        cp = _cp_losing_at_least(t.mistake)
        assert _classify(cp - 1, ply=OPENING_PLY_LIMIT, thresholds=t) == "book"
        assert _classify(cp, ply=OPENING_PLY_LIMIT, thresholds=t) == "mistake"


def test_the_same_move_is_judged_by_the_players_band():
    """A 12-point loss: a mistake for a 1600 player, only an inaccuracy for a 500 player."""
    cp = _cp_losing_at_least(12.0)
    assert _classify(cp, thresholds=thresholds_for_band(rating_band(1650))) == "mistake"
    assert _classify(cp, thresholds=thresholds_for_band(rating_band(500))) == "inaccuracy"
