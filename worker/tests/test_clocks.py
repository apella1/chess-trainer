"""
Phase 1/2: clock comments ([%clk h:mm:ss]) reach the stored moves as clock_ms_remaining.
Uses fixtures/pgn/clock_game.pgn. Pure test: fake engine, db monkeypatched.
"""

import chess.engine

from worker import analysis, db, reclassify

from .fixture_analysis import fixtures_dir


class _Engine:
    name = "FakeFish"
    version = "1"

    def analyse(self, board, depth, multipv, game=None):
        return [{"score": chess.engine.PovScore(chess.engine.Cp(0), board.turn), "pv": []}]


def test_clock_comments_are_stored_on_moves(monkeypatch):
    pgn = (fixtures_dir() / "pgn" / "clock_game.pgn").read_text()
    moves: dict[int, dict] = {}
    monkeypatch.setattr(db, "get_game_user_id", lambda gid: "user-1")
    monkeypatch.setattr(db, "get_game_pgn", lambda gid: pgn)
    monkeypatch.setattr(db, "get_game_metadata", lambda gid: {"user_color": "black"})
    monkeypatch.setattr(db, "get_current_run", lambda gid: None)
    monkeypatch.setattr(db, "fail_unfinished_runs", lambda gid: 0)
    monkeypatch.setattr(db, "create_analysis_run", lambda **kw: "run-1")
    monkeypatch.setattr(db, "update_game_analysis_status", lambda gid, s: None)
    monkeypatch.setattr(db, "insert_move", lambda **kw: moves.update({kw["ply"]: kw}) or f"move-{kw['ply']}")
    monkeypatch.setattr(db, "insert_move_eval", lambda **kw: None)
    monkeypatch.setattr(db, "get_move_eval_id", lambda run_id, move_id: f"eval-{move_id}")
    monkeypatch.setattr(db, "insert_mistake", lambda **kw: None)
    monkeypatch.setattr(db, "complete_analysis_run", lambda run_id, gid: None)
    monkeypatch.setattr(db, "enqueue_job", lambda uid, gid, kind: None)
    monkeypatch.setattr(reclassify, "reclassify_game", lambda gid, run_id: None)

    analysis.analyze_game({"game_id": "g-clock"}, _Engine())

    # 1. e4 {0:10:00} c5 {0:10:00} 2. Nf3 {0:09:55} d6 {0:09:58} 3. d4 {0:09:50} ...
    assert moves[1]["clock_ms"] == 600_000
    assert moves[3]["clock_ms"] == 595_000
    assert moves[4]["clock_ms"] == 598_000
    assert moves[5]["clock_ms"] == 590_000
    assert all(m["clock_ms"] is not None for m in moves.values())
