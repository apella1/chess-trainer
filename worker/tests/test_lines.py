"""
ADR 0038 §1: the engine service's line facts. Pure tests use a fake engine; the last test
checks real moves with Stockfish (`@pytest.mark.engine`).
"""

import chess
import chess.engine
import pytest

from worker import lines
from worker.engine import EngineWrapper
from worker.engine_server import EnginePool, handle_line


class FakeEngine:
    """Best move: the first legal move. Score for the side to move: +cp, or [after_cp] once [bad] was played."""

    name = "Fake 1"

    def __init__(self, cp: int = 30, bad: str | None = None, after_cp: int = 0):
        self.cp, self.bad, self.after_cp = cp, bad, after_cp
        self.calls = 0

    def reply(self, board, depth, movetime_ms):
        self.calls += 1
        played_bad = bool(board.move_stack) and board.peek().uci() == self.bad
        cp = self.after_cp if played_bad else self.cp
        return {"score": chess.engine.PovScore(chess.engine.Cp(cp), board.turn), "pv": [next(iter(board.legal_moves))]}


def test_tokens_drop_numbers_marks_and_results():
    assert lines.tokens(["1.e4 e5 2.Nf3?! Nc6 3...a6 *"]) == ["e4", "e5", "Nf3", "Nc6", "a6"]


def test_a_line_gives_uci_san_and_positions_in_san_or_uci():
    r = lines.line(None, None, ["1.e4 e5", "g1f3"], None, 16, 1000)
    assert r["legal"]
    assert [(m["uci"], m["san"], m["color"]) for m in r["moves"]] == [("e2e4", "e4", "white"), ("e7e5", "e5", "black"), ("g1f3", "Nf3", "white")]
    assert r["moves"][0]["fenBefore"] == chess.STARTING_FEN
    assert r["moves"][2]["fenAfter"].startswith("rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b")
    assert all(m["check"] is None for m in r["moves"]) and r["engine"] is None


def test_an_illegal_move_stops_the_line():
    r = lines.line(None, None, ["e4", "e5", "Ke3"], None, 16, 1000)
    assert not r["legal"] and r["illegalAt"] == 2 and len(r["moves"]) == 2


def test_only_the_checked_colour_is_analysed_and_the_loss_is_the_movers():
    # After 2.Qh5 the fake scores the position -200 for the side to move (Black): +200 for White,
    # so White's move gains; the loss is never negative.
    engine = FakeEngine(cp=30, bad="d8h4", after_cp=400)
    r = lines.line(engine, None, ["e4", "e5", "Qh5", "Qh4"], "black", 16, 1000)
    white = [m for m in r["moves"] if m["color"] == "white"]
    black = [m for m in r["moves"] if m["color"] == "black"]
    assert all(m["check"] is None for m in white)
    assert all(m["check"] is not None for m in black)
    # Qh4: the engine (as White, to move) then scores +400 → Black's win% drops.
    qh4 = black[1]["check"]
    assert qh4["loss"] > 20 and qh4["winPctBest"] > qh4["winPctPlayed"]
    assert r["engine"] == {"name": "Fake 1", "depth": 16}


def test_bad_requests_are_errors():
    with pytest.raises(lines.LineError):
        lines.line(None, "not a fen", ["e4"], None, 16, 1000)
    with pytest.raises(lines.LineError):
        lines.line(None, None, ["e4"] * (lines.MAX_LINE_PLIES + 1), None, 16, 1000)
    with pytest.raises(lines.LineError):
        lines.line(None, None, ["e4"], "green", 16, 1000)
    pool = EnginePool([FakeEngine()])
    assert handle_line(pool, {"moves": "e4"})[0] == 400
    assert handle_line(pool, {"moves": ["e4"], "checkColor": 1})[0] == 400
    status, body = handle_line(pool, {"moves": ["e4", "e5"], "checkColor": "white"})
    assert status == 200 and body["moves"][0]["check"] is not None


@pytest.mark.engine
def test_stockfish_flags_a_blunder_and_passes_a_sound_move():
    engine = EngineWrapper()
    engine.start()
    try:
        # 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#: Nf6 loses at once.
        r = lines.line(engine, None, ["1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6"], "black", 12, 1000)
        nc6, nf6 = [m["check"] for m in r["moves"] if m["color"] == "black"][1:]
        assert nc6["loss"] < 6
        assert nf6["loss"] > 40 and nf6["bestSan"] in {"g6", "Qe7", "Qf6"}
    finally:
        engine.stop()
