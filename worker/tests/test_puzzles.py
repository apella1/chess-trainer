"""
Phase 3 acceptance: puzzle quality filters (chess_analysis.md "Puzzle quality filters").
- Unique solution: best beats second-best by >= UNIQUENESS_THRESHOLD win% points.
- Not decided: WIN_PCT_MIN <= win_pct_before <= WIN_PCT_MAX.
- Deduplicated by FEN per user, including twice in the same game.

Pure tests: db functions are monkeypatched with an in-memory store; no database.
"""

import pytest

from worker import puzzles, winprob
from worker.puzzles import (
    BLUNDER_THRESHOLD,
    CAPTURE_ADJUST,
    CHECK_ADJUST,
    DEFAULT_PRIOR,
    DIFFICULTY_VERSION,
    PRIOR_MAX,
    PRIOR_MIN,
    QUIET_ADJUST,
    TYPE_DIFFICULTY_PRIOR,
    UNIQUENESS_THRESHOLD,
    WIN_PCT_MAX,
    WIN_PCT_MIN,
    difficulty_prior_for,
)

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
    monkeypatch.setattr(puzzles.db, "retire_stale_puzzles", lambda version, game_id=None: 0)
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
    # f1b5 (Bb5) is quiet, so the prior is the type's base value plus QUIET_ADJUST (ADR 0015).
    assert p["difficulty_prior"] == pytest.approx(TYPE_DIFFICULTY_PRIOR["hanging_piece"] + QUIET_ADJUST)
    assert p["difficulty_version"] == DIFFICULTY_VERSION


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


class TestDifficultyPrior:
    """ADR 0015: type base value plus a forcing-move adjustment."""

    OPENING = BASE_FEN.format(n=3)  # 1.e4 e5 2.Nf3 Nc6, white to move
    ROOK_CHECK = "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"  # a1a8 is check, not a capture
    ROOK_TAKES_WITH_CHECK = "4k3/4r3/8/8/8/8/8/4R1K1 w - - 0 1"  # e1e7 captures and checks

    def test_quiet_solution_is_harder_than_the_base(self):
        assert difficulty_prior_for(self.OPENING, "f1b5", "missed_pin") == pytest.approx(
            TYPE_DIFFICULTY_PRIOR["missed_pin"] + QUIET_ADJUST
        )

    def test_capture_is_easier(self):
        assert difficulty_prior_for(self.OPENING, "f3e5", "missed_capture") == pytest.approx(
            TYPE_DIFFICULTY_PRIOR["missed_capture"] + CAPTURE_ADJUST
        )

    def test_check_is_easier(self):
        assert difficulty_prior_for(self.ROOK_CHECK, "a1a8", "missed_check") == pytest.approx(
            TYPE_DIFFICULTY_PRIOR["missed_check"] + CHECK_ADJUST
        )

    def test_capture_with_check_stacks_both_adjustments(self):
        assert difficulty_prior_for(self.ROOK_TAKES_WITH_CHECK, "e1e7", "missed_fork") == pytest.approx(
            TYPE_DIFFICULTY_PRIOR["missed_fork"] + CAPTURE_ADJUST + CHECK_ADJUST
        )

    def test_forcing_moves_rank_easier_than_quiet_ones_for_the_same_type(self):
        quiet = difficulty_prior_for(self.OPENING, "f1b5", "hanging_piece")
        capture = difficulty_prior_for(self.OPENING, "f3e5", "hanging_piece")
        assert capture < quiet

    def test_unknown_type_uses_the_default(self):
        assert difficulty_prior_for(self.OPENING, "f1b5", "brand_new_type") == pytest.approx(DEFAULT_PRIOR + QUIET_ADJUST)
        assert difficulty_prior_for(self.OPENING, "f1b5", None) == pytest.approx(
            TYPE_DIFFICULTY_PRIOR["other"] + QUIET_ADJUST
        )

    @pytest.mark.parametrize("move", [None, "", "zz99", "e2e5"])
    def test_unparseable_or_illegal_move_falls_back_to_the_base(self, move):
        assert difficulty_prior_for(self.OPENING, move, "missed_fork") == pytest.approx(TYPE_DIFFICULTY_PRIOR["missed_fork"])

    def test_result_is_clamped(self, monkeypatch):
        monkeypatch.setitem(TYPE_DIFFICULTY_PRIOR, "missed_fork", 0.99)
        assert difficulty_prior_for(self.OPENING, "f1b5", "missed_fork") == PRIOR_MAX
        monkeypatch.setitem(TYPE_DIFFICULTY_PRIOR, "missed_capture", 0.0)
        assert difficulty_prior_for(self.OPENING, "f3e5", "missed_capture") == PRIOR_MIN


def test_backfill_updates_every_stale_puzzle_in_batches_with_the_version(monkeypatch):
    stale = [
        {"id": f"p-{i}", "fen": BASE_FEN.format(n=3), "first_move": "f3e5", "mistake_type": "missed_capture"}
        for i in range(5)
    ]
    writes: list = []

    def fetch(version, limit):
        assert version == DIFFICULTY_VERSION
        batch = stale[:limit]
        del stale[:limit]
        return batch

    monkeypatch.setattr(puzzles, "BACKFILL_BATCH_SIZE", 2)
    monkeypatch.setattr(puzzles.db, "fetch_puzzles_needing_difficulty", fetch)
    monkeypatch.setattr(puzzles.db, "set_difficulty_priors", lambda updates, version: writes.append((updates, version)))

    assert puzzles.backfill_difficulty_priors() == 5
    assert [len(u) for u, _ in writes] == [2, 2, 1]
    assert all(v == DIFFICULTY_VERSION for _, v in writes)
    expected = TYPE_DIFFICULTY_PRIOR["missed_capture"] + CAPTURE_ADJUST
    assert all(prior == pytest.approx(expected) for u, _ in writes for _, prior in u)

