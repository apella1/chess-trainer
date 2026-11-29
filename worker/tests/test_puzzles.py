"""
Phase 3 acceptance: puzzle quality filters (chess_analysis.md "Puzzle quality filters").
- Unique solution: best beats second-best by >= UNIQUENESS_THRESHOLD win% points.
- Not decided: WIN_PCT_MIN <= win_pct_before <= WIN_PCT_MAX.
- Deduplicated by FEN per user, including twice in the same game.

Pure tests: db functions are monkeypatched with an in-memory store; no database.
"""

import pytest

from worker import puzzles, winprob
from worker.puzzles import BLUNDER_THRESHOLD, UNIQUENESS_THRESHOLD, WIN_PCT_MAX, WIN_PCT_MIN

BASE_FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 {n}"


def _mistake(**overrides):
    """A user mistake that passes every filter unless overridden."""
    row = {
        "id": "m-1",
        "type": "hanging_piece",
        "classification": "blunder",
        "win_pct_before": 50.0,
        "win_pct_loss": 20.0,
        "best_uci": "f1b5",
        "best_eval_cp": 400,
        "second_best_eval_cp": 0,
        "fen_before": BASE_FEN.format(n=3),
        "color": "white",
        "ply": 5,
    }
    row.update(overrides)
    return row


@pytest.fixture
def run(monkeypatch):
    """Run generate_puzzles over the given mistake rows; return the inserted puzzles."""
    store: dict = {"fens": set(), "inserted": []}

    def insert_puzzle(**kw):
        store["inserted"].append(kw)
        store["fens"].add(kw["fen"])

    monkeypatch.setattr(puzzles.db, "get_game_user_id", lambda gid: "user-1")
    monkeypatch.setattr(puzzles.db, "get_game_metadata", lambda gid: {"user_color": "white"})
    monkeypatch.setattr(puzzles.db, "puzzle_exists_by_fen", lambda uid, fen: fen in store["fens"])
    monkeypatch.setattr(puzzles.db, "insert_puzzle", insert_puzzle)

    def _run(rows, existing_fens=()):
        store["fens"].update(existing_fens)
        monkeypatch.setattr(puzzles.db, "fetch_mistakes_with_evals", lambda gid: rows)
        puzzles.generate_puzzles({"game_id": "g-1"})
        return store["inserted"]

    return _run


def test_a_good_mistake_becomes_a_one_move_puzzle(run):
    [p] = run([_mistake()])
    assert p["solution_uci"] == ["f1b5"]
    assert p["side_to_move"] == "white"
    assert p["themes"] == ["hanging_piece", "blunder"]
    assert p["source_mistake_id"] == "m-1"
    assert p["difficulty_est"] == pytest.approx(min(20.0 / BLUNDER_THRESHOLD, 1.0))


class TestDecidedPositions:
    @pytest.mark.parametrize("win_pct", [WIN_PCT_MIN, 50.0, WIN_PCT_MAX])
    def test_open_positions_are_kept(self, run, win_pct):
        assert len(run([_mistake(win_pct_before=win_pct)])) == 1

    @pytest.mark.parametrize("win_pct", [0.0, WIN_PCT_MIN - 0.1, WIN_PCT_MAX + 0.1, 100.0, None])
    def test_decided_or_unknown_positions_are_skipped(self, run, win_pct):
        assert run([_mistake(win_pct_before=win_pct)]) == []


def _gap(best_cp: int, second_cp: int) -> float:
    return winprob.centipawns_to_win_pct(best_cp) - winprob.centipawns_to_win_pct(second_cp)


def _threshold_cp() -> int:
    """Smallest best_cp (second best = 0) whose win% gap reaches UNIQUENESS_THRESHOLD."""
    return next(cp for cp in range(0, 2000) if _gap(cp, 0) >= UNIQUENESS_THRESHOLD)


class TestUniqueSolution:
    def test_gap_at_threshold_is_kept(self, run):
        cp = _threshold_cp()
        assert _gap(cp, 0) >= UNIQUENESS_THRESHOLD
        assert len(run([_mistake(best_eval_cp=cp, second_best_eval_cp=0)])) == 1

    def test_gap_just_below_threshold_is_skipped(self, run):
        cp = _threshold_cp() - 1
        assert _gap(cp, 0) < UNIQUENESS_THRESHOLD
        assert run([_mistake(best_eval_cp=cp, second_best_eval_cp=0)]) == []

    def test_two_equally_good_moves_are_skipped(self, run):
        assert run([_mistake(best_eval_cp=300, second_best_eval_cp=290)]) == []

    @pytest.mark.parametrize("field", ["best_eval_cp", "second_best_eval_cp"])
    def test_missing_multipv_eval_is_skipped(self, run, field):
        assert run([_mistake(**{field: None})]) == []


class TestDeduplication:
    def test_existing_puzzle_with_same_fen_is_skipped(self, run):
        assert run([_mistake()], existing_fens={BASE_FEN.format(n=3)}) == []

    def test_same_fen_twice_in_one_game_makes_one_puzzle(self, run):
        rows = [_mistake(id="m-1"), _mistake(id="m-2")]
        assert [p["source_mistake_id"] for p in run(rows)] == ["m-1"]

    def test_different_fens_make_separate_puzzles(self, run):
        rows = [_mistake(id="m-1"), _mistake(id="m-2", fen_before=BASE_FEN.format(n=4))]
        assert len(run(rows)) == 2


@pytest.mark.parametrize("field", ["fen_before", "best_uci"])
def test_rows_without_position_or_solution_are_skipped(run, field):
    assert run([_mistake(**{field: None})]) == []


def test_opponent_rows_never_become_puzzles(run):
    assert run([_mistake(color="black")]) == []
