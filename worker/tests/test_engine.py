"""
F25: each analysis tells the engine a new game started (python-chess `game=` -> ucinewgame), so
results do not depend on the previous game. Also: engine_version comes from the UCI name.

Pure tests: no Stockfish process (the python-chess engine object is faked).
"""

import chess
import chess.engine

from worker import analysis, db, reclassify
from worker.engine import EngineWrapper, version_from_name


def test_version_is_parsed_from_the_uci_name():
    assert version_from_name("Stockfish 17.1") == "17.1"
    assert version_from_name("Stockfish 16") == "16"
    assert version_from_name("Stockfish dev-20240101-abc") == ""
    assert version_from_name("unknown") == ""


def test_analyse_forwards_the_game_token():
    seen = {}

    class _Fake:
        def analyse(self, board, limit, multipv=None, game=None):
            seen["game"] = game
            return [{"score": chess.engine.PovScore(chess.engine.Cp(0), board.turn), "pv": []}]

    wrapper = EngineWrapper()
    wrapper._engine = _Fake()
    wrapper.analyse(chess.Board(), depth=1, multipv=1, game="token-1")
    assert seen["game"] == "token-1"


class _RecordingEngine:
    name = "FakeFish 1"
    version = "1"

    def __init__(self):
        self.games = []

    def analyse(self, board, depth, multipv, game=None):
        self.games.append(game)
        return [{"score": chess.engine.PovScore(chess.engine.Cp(0), board.turn), "pv": []}]


def test_each_analysis_uses_one_new_game_token(monkeypatch):
    pgn = '[Event "t"]\n[White "me"]\n[Black "opp"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 *\n'
    runs = iter(["run-1", "run-2"])
    monkeypatch.setattr(db, "get_game_user_id", lambda gid: "u")
    monkeypatch.setattr(db, "get_game_pgn", lambda gid: pgn)
    monkeypatch.setattr(db, "get_game_metadata", lambda gid: {"user_color": "white"})
    monkeypatch.setattr(db, "get_current_run", lambda gid: None)
    monkeypatch.setattr(db, "fail_unfinished_runs", lambda gid: 0)
    monkeypatch.setattr(db, "create_analysis_run", lambda **kw: next(runs))
    monkeypatch.setattr(db, "update_game_analysis_status", lambda gid, s: None)
    monkeypatch.setattr(db, "insert_move", lambda **kw: f"m{kw['ply']}")
    monkeypatch.setattr(db, "insert_move_eval", lambda **kw: None)
    monkeypatch.setattr(db, "get_move_eval_id", lambda run_id, move_id: "e")
    monkeypatch.setattr(db, "insert_mistake", lambda **kw: None)
    monkeypatch.setattr(db, "complete_analysis_run", lambda run_id, gid: None)
    monkeypatch.setattr(db, "enqueue_job", lambda uid, gid, kind: None)
    monkeypatch.setattr(reclassify, "reclassify_game", lambda gid, run_id: None)
    engine = _RecordingEngine()

    analysis.analyze_game({"game_id": "g-1"}, engine)
    first = set(engine.games)
    engine.games.clear()
    analysis.analyze_game({"game_id": "g-1"}, engine)  # a retry of the same game
    second = set(engine.games)

    assert len(first) == 1 and None not in first
    assert len(second) == 1 and first != second  # a retry also starts from a clean engine
