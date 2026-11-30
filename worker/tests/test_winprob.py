"""
Unit tests for winprob.py — centipawn to win probability and move classification.

These tests are pure: no database, no engine, no network.
"""

import chess
import pytest

from worker.winprob import (
    MISTAKE_THRESHOLD,
    OPENING_FORGIVE_BELOW,
    OPENING_PLY_LIMIT,
    centipawns_to_win_pct,
    classify_move,
    determine_phase,
    is_mistake,
)


class TestCentipawnsToWinPct:
    def test_equal_position(self):
        """0 centipawns = 50% win probability."""
        assert centipawns_to_win_pct(0) == 50.0

    def test_white_winning(self):
        """+100cp should be above 50%."""
        assert centipawns_to_win_pct(100) > 50.0
        assert round(centipawns_to_win_pct(100), 1) == 59.1

    def test_black_winning(self):
        """-100cp should be below 50%."""
        assert centipawns_to_win_pct(-100) < 50.0
        assert round(centipawns_to_win_pct(-100), 1) == 40.9

    def test_extreme_values(self):
        """Very large cp should approach 100 or 0."""
        assert centipawns_to_win_pct(10000) > 99.0
        assert centipawns_to_win_pct(-10000) < 1.0

    def test_none_returns_50(self):
        """None cp returns 50.0 (unknown / equal)."""
        assert centipawns_to_win_pct(None) == 50.0

    def test_mate_win(self):
        """Positive mate = forced win = 100%."""
        assert centipawns_to_win_pct(None, mate=3) == 100.0

    def test_mate_loss(self):
        """Negative mate = forced loss = 0%."""
        assert centipawns_to_win_pct(None, mate=-3) == 0.0


class TestClassifyMove:
    def test_best_move(self):
        """Playing the engine's best move should classify as 'best'."""
        result = classify_move(
            eval_before_cp=100, eval_after_cp=100,
            mate_before=None, mate_after=None,
            played_is_best=True, ply=15,
        )
        assert result.classification == "best"
        assert result.win_pct_loss == 0.0

    def test_blunder(self):
        """A move losing 15+ win% points should be a blunder."""
        result = classify_move(
            eval_before_cp=100, eval_after_cp=-200,
            mate_before=None, mate_after=None,
            played_is_best=False, ply=15,
        )
        assert result.classification == "blunder"
        assert result.win_pct_loss >= 15.0

    def test_mistake(self):
        """A move losing 10-15 win% points should be a mistake."""
        # Find values that produce 10-15 loss
        result = classify_move(
            eval_before_cp=200, eval_after_cp=0,
            mate_before=None, mate_after=None,
            played_is_best=False, ply=15,
        )
        assert result.classification in ("mistake", "blunder")
        assert result.win_pct_loss >= 10.0

    def test_inaccuracy(self):
        """A move losing 5-10 win% points should be an inaccuracy."""
        result = classify_move(
            eval_before_cp=50, eval_after_cp=-20,
            mate_before=None, mate_after=None,
            played_is_best=False, ply=15,
        )
        assert result.classification in ("inaccuracy", "mistake", "blunder")
        assert result.win_pct_loss >= 5.0

    def test_good_move(self):
        """A move losing less than 5 win% points should be 'good'."""
        result = classify_move(
            eval_before_cp=10, eval_after_cp=5,
            mate_before=None, mate_after=None,
            played_is_best=False, ply=15,
        )
        assert result.classification == "good"
        assert result.win_pct_loss < 5.0

    # F24 / ADR 0013: inside the opening window a non-ECO move is forgiven (book) only while it
    # loses less than OPENING_FORGIVE_BELOW; real mistakes and blunders are classified normally.
    def test_small_opening_loss_is_book(self):
        result = classify_move(0, -20, None, None, False, 5)  # about 1.8 win% points
        assert result.win_pct_loss < OPENING_FORGIVE_BELOW
        assert result.classification == "book"

    def test_opening_blunder_is_flagged(self):
        result = classify_move(100, -500, None, None, False, 5)
        assert result.classification == "blunder"

    def test_allowing_mate_in_the_opening_is_a_blunder(self):
        """simple_game.pgn 3...Nf6?? allows mate in one: it must not be book."""
        result = classify_move(30, None, None, -1, False, 6)
        assert result.classification == "blunder"

    @pytest.mark.parametrize("ply", [1, OPENING_PLY_LIMIT])
    def test_window_edges_forgive_small_losses(self, ply):
        assert classify_move(0, -20, None, None, False, ply).classification == "book"

    def test_loss_at_the_forgiveness_threshold_is_classified(self):
        cp = next(c for c in range(0, 2000) if 50.0 - centipawns_to_win_pct(-c) >= OPENING_FORGIVE_BELOW)
        result = classify_move(0, -cp, None, None, False, 5)
        assert result.classification == "mistake"

    def test_after_the_window_small_losses_are_good_not_book(self):
        assert classify_move(0, -20, None, None, False, OPENING_PLY_LIMIT + 1).classification == "good"

    def test_eco_book_move_is_book_only_below_the_mistake_threshold(self):
        """ADR 0019 amends ADR 0013: a book move that really loses is classified."""
        board = chess.Board()
        assert classify_move(0, -20, None, None, False, 1, board, chess.Move.from_uci("e2e4")).classification == "book"
        assert classify_move(0, -500, None, None, False, 1, board, chess.Move.from_uci("e2e4")).classification == "blunder"

    def test_opening_window_is_forgiving_only_below_mistake(self):
        assert OPENING_FORGIVE_BELOW == MISTAKE_THRESHOLD


class TestIsMistake:
    def test_blunder_is_mistake(self):
        assert is_mistake("blunder") is True

    def test_mistake_is_mistake(self):
        assert is_mistake("mistake") is True

    def test_inaccuracy_is_mistake(self):
        assert is_mistake("inaccuracy") is True

    def test_good_is_not_mistake(self):
        assert is_mistake("good") is False

    def test_best_is_not_mistake(self):
        assert is_mistake("best") is False

    def test_book_is_not_mistake(self):
        assert is_mistake("book") is False


class TestDeterminePhase:
    def test_opening(self):
        assert determine_phase(5, "") == "opening"

    def test_middlegame(self):
        assert determine_phase(20, "") == "middlegame"

    def test_endgame(self):
        assert determine_phase(50, "") == "endgame"
