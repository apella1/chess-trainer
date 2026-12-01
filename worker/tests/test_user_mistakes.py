"""
F14: only the user's own moves are mistakes; opponent errors the user failed to punish are
missed opportunities (plan decision 11, chess_analysis.md "Whose moves count").

Pure tests: db functions are monkeypatched; no database, no engine, no network.
"""

import pytest

from worker import facts, puzzles
from worker.classify import mistake_kind

START_FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"


class TestMistakeKind:
    @pytest.mark.parametrize("classification", ["inaccuracy", "mistake", "blunder"])
    def test_user_error_is_mistake(self, classification):
        assert mistake_kind("white", "white", classification, prev_classification="good") == "mistake"

    @pytest.mark.parametrize("classification", ["inaccuracy", "mistake", "blunder"])
    def test_opponent_error_is_never_recorded(self, classification):
        assert mistake_kind("black", "white", classification, prev_classification="good") is None

    @pytest.mark.parametrize("classification", ["book", "best", "good"])
    def test_non_error_is_not_recorded(self, classification):
        assert mistake_kind("white", "white", classification, prev_classification="blunder") is None

    @pytest.mark.parametrize("prev", ["mistake", "blunder"])
    def test_failing_to_punish_opponent_error_is_missed_opportunity(self, prev):
        assert mistake_kind("black", "black", "mistake", prev_classification=prev) == "missed_opportunity"

    @pytest.mark.parametrize("prev", [None, "book", "best", "good", "inaccuracy"])
    def test_ordinary_previous_move_keeps_kind_mistake(self, prev):
        assert mistake_kind("black", "black", "blunder", prev_classification=prev) == "mistake"

    def test_unknown_user_color_records_nothing(self):
        assert mistake_kind("white", None, "blunder", prev_classification=None) is None


def _mistake(mid: str, color: str, ply: int) -> dict:
    """A mistake row that passes every puzzle quality filter."""
    return {
        "id": mid,
        "kind": "mistake",
        "type": "hanging_piece",
        "tags": [],
        "phase": "middlegame",
        "classification": "blunder",
        "win_pct_before": 50.0,
        "win_pct_loss": 20.0,
        "best_uci": "e7e5",
        "best_eval_cp": 300,
        "second_best_eval_cp": 0,
        "fen_before": START_FEN.replace(" 0 1", f" 0 {ply}"),  # unique FEN per row
        "color": color,
        "ply": ply,
        "san": "Qh5",
        "clock_ms_remaining": None,
    }


@pytest.fixture
def game_as_black(monkeypatch):
    """A game where the user played Black, with one user and one opponent mistake stored."""
    rows = [_mistake("m-opp", "white", 11), _mistake("m-user", "black", 12)]
    meta = {
        "result": "loss", "user_color": "black", "user_rating": 1100, "opp_rating": 1120,
        "opp_username": "opp", "eco": "C50", "opening_name": "Italian Game",
        "time_class": "rapid", "time_control": "600",
    }
    monkeypatch.setattr(puzzles.db, "get_game_user_id", lambda gid: "user-1")
    monkeypatch.setattr(puzzles.db, "retire_stale_puzzles", lambda version, game_id=None: 0)
    monkeypatch.setattr(puzzles.db, "get_game_metadata", lambda gid: meta)
    monkeypatch.setattr(puzzles.db, "fetch_mistakes_with_evals", lambda gid: rows)
    monkeypatch.setattr(puzzles.db, "fetch_moves_with_evals", lambda gid: [{"ply": 1}] * 30)
    monkeypatch.setattr(puzzles.db, "puzzle_exists_by_fen", lambda uid, fen: False)
    inserted: list[dict] = []
    monkeypatch.setattr(puzzles.db, "insert_puzzle", lambda **kw: inserted.append(kw))
    return inserted


def test_puzzles_only_from_users_own_mistakes(game_as_black):
    puzzles.generate_puzzles({"game_id": "g-1"})

    assert [p["source_mistake_id"] for p in game_as_black] == ["m-user"]
    assert game_as_black[0]["side_to_move"] == "black"


def test_review_facts_only_include_users_own_mistakes(game_as_black):
    result = facts.build_facts("g-1")

    assert result is not None
    assert [m["ply"] for m in result["top_mistakes"]] == [12]
    assert sum(result["phase_mistake_counts"].values()) == 1


class _BlunderEngine:
    """Fake engine: positions up to ply 11 are equal, so the book moves lose nothing; after that
    every position scores +500 for the side to move, so every move (both colours) is a blunder from
    the mover's perspective. (Book moves are only forgiven below the mistake threshold, ADR 0019.)"""

    name = "FakeFish"
    version = "0"

    def analyse(self, board, depth, multipv, game=None):
        import chess.engine

        cp = 0 if board.ply() <= 11 else 500
        return [{"score": chess.engine.PovScore(chess.engine.Cp(cp), board.turn), "pv": []}]


PGN_14_PLIES = (
    '[Event "t"]\n[White "opp"]\n[Black "me"]\n[Result "*"]\n\n'
    "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ *\n"
)


def test_analysis_records_only_users_moves_with_kind(monkeypatch):
    from worker import analysis, db, reclassify

    calls: dict[str, list] = {"mistakes": []}
    monkeypatch.setattr(db, "get_game_user_id", lambda gid: "user-1")
    monkeypatch.setattr(db, "get_game_pgn", lambda gid: PGN_14_PLIES)
    monkeypatch.setattr(db, "get_game_metadata", lambda gid: {"user_color": "black"})
    monkeypatch.setattr(db, "get_current_run", lambda gid: None)
    monkeypatch.setattr(db, "fail_unfinished_runs", lambda gid: 0)
    monkeypatch.setattr(db, "create_analysis_run", lambda **kw: "run-1")
    monkeypatch.setattr(db, "update_game_analysis_status", lambda gid, s: None)
    monkeypatch.setattr(db, "insert_move", lambda **kw: f"move-{kw['ply']}")
    monkeypatch.setattr(db, "insert_move_eval", lambda **kw: None)
    monkeypatch.setattr(db, "get_move_eval_id", lambda run_id, move_id: f"eval-{move_id}")
    monkeypatch.setattr(db, "insert_mistake", lambda **kw: calls["mistakes"].append(kw))
    monkeypatch.setattr(db, "complete_analysis_run", lambda run_id, gid: None)
    monkeypatch.setattr(db, "enqueue_job", lambda uid, gid, kind: None)
    monkeypatch.setattr(reclassify, "reclassify_game", lambda gid, run_id: None)

    analysis.analyze_game({"game_id": "g-1"}, _BlunderEngine())

    recorded = [(m["move_eval_id"], m["kind"]) for m in calls["mistakes"]]
    # Plies 1-11 are book (ply 11, 6.cxd4, is in the ECO data). Plies 12-14 are blunders by both
    # sides; only Black's (the user's) 12 and 14 are recorded. Ply 12 follows a book move, so it is
    # a plain mistake; ply 14 follows White's blunder at 13, so it is a missed opportunity.
    assert recorded == [
        ("eval-move-12", "mistake"),
        ("eval-move-14", "missed_opportunity"),
    ]
