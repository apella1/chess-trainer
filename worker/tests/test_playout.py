"""
ADR 0037 §1: the engine service answers play-out moves with chess facts. Pure tests use a fake
engine; the last test plays against Stockfish (`@pytest.mark.engine`).
"""

import json
import threading
import urllib.request
from http.server import ThreadingHTTPServer

import chess
import chess.engine
import pytest

from worker import playout
from worker.engine import EngineWrapper
from worker.engine_server import EnginePool, handle_move, make_handler

KQK = "8/8/8/4k3/8/8/8/3QK3 w - - 0 1"


class FakeEngine:
    """Replies with a fixed move (or the first legal one) and a fixed score for the side to move."""

    name = "Fake 1"

    def __init__(self, move: str | None = None, cp: int | None = -500, mate: int | None = None):
        self.move, self.cp, self.mate = move, cp, mate
        self.calls = 0

    def reply(self, board, depth, movetime_ms):
        self.calls += 1
        move = chess.Move.from_uci(self.move) if self.move else next(iter(board.legal_moves))
        score = chess.engine.Mate(self.mate) if self.mate is not None else chess.engine.Cp(self.cp)
        return {"score": chess.engine.PovScore(score, board.turn), "pv": [move]}


def test_a_legal_move_gets_the_engine_reply_and_the_players_score():
    engine = FakeEngine(move="e5f5", cp=-500)
    r = playout.play(engine, KQK, [], "e1d2", 20, 700)
    assert r["legal"] and r["playerMove"] == {"uci": "e1d2", "san": "Kd2"}
    assert r["engineMove"] == {"uci": "e5f5", "san": "Kf5"}
    # The engine's -500 for Black is +500 for the player.
    assert r["playerScore"] == {"cp": 500, "mate": None}
    assert r["playerWinPct"] > 85
    assert r["gameOverAfterPlayer"] is None and r["gameOverAfterEngine"] is None
    assert r["defenderBareKing"] and r["playerCanMate"]
    assert r["fen"].startswith("8/8/8/5k2/8/8/3K4/3Q4 w")


def test_an_illegal_move_is_refused_without_asking_the_engine():
    engine = FakeEngine()
    r = playout.play(engine, KQK, [], "e1e3", 20, 700)
    assert r["legal"] is False and "illegal" in r["error"]
    r = playout.play(engine, KQK, [], "zz", 20, 700)
    assert r["legal"] is False


def test_a_mating_move_ends_the_game_before_the_engine_replies():
    # Qg7 is mate: the king on h6 guards the queen.
    fen = "7k/8/7K/8/8/8/8/6Q1 w - - 0 1"
    engine = FakeEngine()
    r = playout.play(engine, fen, [], "g1g7", 20, 700)
    assert r["gameOverAfterPlayer"] == "checkmate"
    assert r["engineMove"] is None and engine.calls == 0


def test_stalemate_and_repetition_are_reported():
    fen = "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1"
    assert playout.play(FakeEngine(), fen, [], "f1f7", 20, 700)["gameOverAfterPlayer"] == "stalemate"
    # Rook and king shuffling: the start position comes back a third time after the engine's reply.
    start = "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"
    history = ["a1a2", "e8d8", "a2a1", "d8e8", "a1a2", "e8d8"]
    r = playout.play(FakeEngine(move="d8e8"), start, history, "a2a1", 20, 700)
    assert r["gameOverAfterPlayer"] is None
    assert r["gameOverAfterEngine"] == "threefold_repetition"


def test_material_facts_follow_the_players_move():
    # Rook against pawn: capturing the pawn leaves a bare king, and the rook can still mate.
    fen = "8/8/8/8/8/4k3/4p3/K3R3 w - - 0 1"
    r = playout.play(FakeEngine(move="e3d3"), fen, [], "e1e2", 20, 700)
    assert r["defenderBareKing"] and r["playerCanMate"]
    r = playout.play(FakeEngine(move="e3d3"), fen, [], "a1b2", 20, 700)
    assert not r["defenderBareKing"]


def test_a_bad_history_or_position_is_an_error():
    with pytest.raises(playout.PlayoutError):
        playout.play(FakeEngine(), "not a fen", [], "e2e4", 20, 700)
    with pytest.raises(playout.PlayoutError):
        playout.play(FakeEngine(), KQK, ["e1e3"], "d1d2", 20, 700)
    with pytest.raises(playout.PlayoutError):
        playout.play(FakeEngine(), KQK, ["e1d2"] * (playout.MAX_HISTORY_PLIES + 1), "d1d2", 20, 700)


def test_the_handler_validates_the_body():
    pool = EnginePool([FakeEngine()])
    assert handle_move(pool, {"startFen": KQK, "move": 5})[0] == 400
    assert handle_move(pool, {"startFen": KQK, "moves": [1], "move": "e1d2"})[0] == 400
    assert handle_move(pool, {"startFen": "x", "moves": [], "move": "e1d2"})[0] == 400
    status, body = handle_move(pool, {"startFen": KQK, "moves": [], "move": "e1d2"})
    assert status == 200 and body["legal"]


def test_the_http_server_answers_health_and_moves():
    pool = EnginePool([FakeEngine(move="e5f5")])
    server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(pool))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    try:
        with urllib.request.urlopen(base + "/health") as r:
            assert json.loads(r.read())["status"] == "ok"
        req = urllib.request.Request(
            base + "/playout/move",
            data=json.dumps({"startFen": KQK, "moves": [], "move": "e1d2"}).encode(),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req) as r:
            assert json.loads(r.read())["engineMove"]["san"] == "Kf5"
    finally:
        server.shutdown()


@pytest.mark.engine
def test_stockfish_defends_and_scores_a_won_position():
    engine = EngineWrapper()
    engine.start()
    try:
        r = playout.play(engine, KQK, [], "e1d2", 12, 300)
        assert r["legal"] and r["engineMove"] is not None
        # Stockfish may score K+Q v K as about +5 before it sees the mate: winning, not yet mate.
        assert r["playerWinPct"] > 85, r["playerScore"]
        assert r["defenderBareKing"] and r["playerCanMate"]
        assert chess.Move.from_uci(r["engineMove"]["uci"]) in chess.Board(r["fenAfterPlayer"]).legal_moves
    finally:
        engine.stop()
