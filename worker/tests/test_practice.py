"""
ADR 0039 §2, §4: the practice opponent and the blunder check. Pure tests use a fake engine; the
engine tests play against Stockfish (`@pytest.mark.engine`).
"""

import random

import chess
import chess.engine
import pytest

from worker import analysis, db, practice
from worker.engine import EngineWrapper
from worker.engine_server import EnginePool, handle_practice
from worker.playout import PlayoutError

START = chess.STARTING_FEN


def _info(board: chess.Board, uci: str, cp: int) -> dict:
    """A candidate line: [uci] scoring [cp] for the side to move in [board]."""
    return {"score": chess.engine.PovScore(chess.engine.Cp(cp), board.turn), "pv": [chess.Move.from_uci(uci)]}


class FakeEngine:
    """Candidate lines from a table by FEN (else every legal move at 0); limited moves recorded."""

    name = "Fake 1"

    def __init__(self, lines: dict[str, list[tuple[str, int]]] | None = None):
        self.lines = lines or {}
        self.limited: list[tuple[int, int]] = []
        self.candidate_calls = 0

    def candidates(self, board, multipv, depth, movetime_ms):
        self.candidate_calls += 1
        table = self.lines.get(board.fen())
        if table is None:
            return [_info(board, m.uci(), 0) for m in list(board.legal_moves)[:multipv]]
        return [_info(board, uci, cp) for uci, cp in table[:multipv]]

    def limited_move(self, board, elo, movetime_ms):
        self.limited.append((elo, movetime_ms))
        return next(iter(board.legal_moves))


def test_the_level_is_played_with_its_calibrated_strength_limit():
    engine = FakeEngine()
    r = practice.play(engine, START, ["e2e4"], None, 1500, False, 12, 600, 10, 300)
    assert engine.limited == [(1500 + practice.CALIBRATION_OFFSET_ABOVE, 600)]
    assert r["engineKind"] == practice.ENGINE_LIMITED and r["engineName"] == "Fake 1 (level 1500)"
    assert r["playerMove"] is None and r["engineMove"]["uci"]
    assert engine.candidate_calls == 0


def test_at_the_lowest_level_stockfish_plays_at_its_floor_with_extra_mistakes():
    board = chess.Board()
    board.push_uci("e2e4")
    # d5 and e5 are near-equal; h5 and g5 are mistakes.
    lines = {board.fen(): [("e7e5", 30), ("d7d5", 10), ("h7h5", -300), ("g7g5", -400)]}
    engine = FakeEngine(lines)
    kinds, mistakes = [], set()
    for i in range(300):
        r = practice.play(engine, START, ["e2e4"], None, 800, False, 12, 600, 10, 300, rng=random.Random(i))
        kinds.append(r["engineKind"])
        if r["engineKind"] == practice.ENGINE_SAMPLED:
            mistakes.add(r["engineMove"]["san"])
    # The other moves are Stockfish at its floor.
    assert {elo for elo, _ in engine.limited} == {practice.STOCKFISH_MIN_ELO}
    share = kinds.count(practice.ENGINE_SAMPLED) / len(kinds)
    assert abs(share - practice.CALIBRATION[0][2]) < 0.07
    assert mistakes <= {"h5", "g5"} and mistakes


def test_the_calibration_rises_with_the_level_and_stays_within_stockfishs_range():
    settings = [practice.setting(level) for level in range(practice.MIN_LEVEL, practice.MAX_LEVEL + 1, 100)]
    elos = [elo for elo, _ in settings]
    rates = [rate for _, rate in settings]
    assert elos == sorted(elos) and rates == sorted(rates, reverse=True)
    assert all(practice.STOCKFISH_MIN_ELO <= e <= practice.STOCKFISH_MAX_ELO for e in elos)
    # The measured anchors are hit exactly; between them it is linear; above, the last offset.
    for level, elo, rate in practice.CALIBRATION:
        assert practice.setting(level) == (elo, pytest.approx(rate))
    assert practice.setting(1000) == (1380, pytest.approx(0.10))
    assert practice.setting(1200) == (1655, 0.0)
    assert practice.setting(2400) == (2970, 0.0)
    assert practice.error_rate(1100) == 0.0


def test_a_mistake_is_never_a_near_equal_move_and_needs_a_worse_candidate():
    board = chess.Board()
    infos = [_info(board, "e2e4", 40), _info(board, "d2d4", 38), _info(board, "a2a4", -200)]
    for seed in range(50):
        assert practice.mistake_move(infos, chess.WHITE, random.Random(seed)).uci() == "a2a4"
    assert practice.mistake_move(infos[:2], chess.WHITE, random.Random(1)) is None
    # With only near-equal candidates, the floor's limited move is played.
    engine = FakeEngine({chess.Board().fen(): [("e2e4", 40), ("d2d4", 38)]})
    r = practice.play(engine, START, [], None, 800, False, 12, 600, 10, 300, rng=random.Random(0))
    assert r["engineKind"] == practice.ENGINE_LIMITED


def test_maia_plays_at_its_band_only_and_falls_back_when_missing():
    engine = FakeEngine()
    r = practice.play(engine, START, [], None, 1100, False, 12, 600, 10, 300, maia_move=lambda b: "e2e4")
    assert r["engineKind"] == practice.ENGINE_MAIA and r["engineMove"]["san"] == "e4"
    # Outside the band, or when Maia gives nothing, Stockfish plays.
    r = practice.play(engine, START, [], None, 1600, False, 12, 600, 10, 300, maia_move=lambda b: "e2e4")
    assert r["engineKind"] == practice.ENGINE_LIMITED
    r = practice.play(engine, START, [], None, 1100, False, 12, 600, 10, 300, maia_move=lambda b: None)
    assert r["engineKind"] in (practice.ENGINE_LIMITED, practice.ENGINE_SAMPLED)


def test_the_players_move_is_checked_and_a_mate_ends_the_game_before_the_engine():
    engine = FakeEngine()
    r = practice.play(engine, START, [], "e2e5", 1500, False, 12, 600, 10, 300)
    assert r["legal"] is False
    # Fool's mate: 1.f3 e5 2.g4 Qh4#, the player is Black.
    r = practice.play(engine, START, ["f2f3", "e7e5", "g2g4"], "d8h4", 1500, False, 12, 600, 10, 300)
    assert r["playerMove"]["san"] == "Qh4#" and r["gameOverAfterPlayer"] == "checkmate"
    assert r["engineMove"] is None and engine.limited == []
    with pytest.raises(PlayoutError):
        practice.play(engine, START, [], None, 700, False, 12, 600, 10, 300)


def test_the_threat_is_the_opponents_best_move_if_it_could_move_again():
    # After 1.e4 e5 2.Qh5 Nc6 3.Bc4, Black to move: Qxf7# is threatened.
    board = chess.Board()
    for san in ["e4", "e5", "Qh5", "Nc6", "Bc4"]:
        board.push_san(san)
    passed = board.copy(stack=False)
    passed.push(chess.Move.null())
    engine = FakeEngine({board.fen(): [("g8f6", 0)], passed.fen(): [("h5f7", 2000)]})
    t = practice.threat(engine, board, 10, 300)
    assert t == {"uci": "h5f7", "san": "Qxf7#", "gainPct": pytest.approx(t["gainPct"])}
    assert t["gainPct"] >= practice.THREAT_MIN_GAIN_PCT
    # A quiet position has no threat; in check there is no question.
    assert practice.threat(FakeEngine(), chess.Board(), 10, 300) is None
    assert practice.threat(FakeEngine(), chess.Board("4k3/4R3/8/8/8/8/8/4K3 b - - 0 1"), 10, 300) is None


def test_the_engine_service_validates_practice_requests():
    pool = EnginePool([FakeEngine()])
    assert handle_practice(pool, {"startFen": START, "moves": [], "move": None, "level": "1500"})[0] == 400
    assert handle_practice(pool, {"startFen": START, "moves": [], "move": None, "level": 1500, "threat": "yes"})[0] == 400
    assert handle_practice(pool, {"startFen": START, "moves": ["e2e5"], "move": None, "level": 1500})[0] == 400
    status, body = handle_practice(pool, {"startFen": START, "moves": [], "move": "e2e4", "level": 1500, "threat": True})
    assert status == 200 and body["playerMove"]["san"] == "e4" and body["threatChecked"] is True


def test_practice_games_get_no_automatic_puzzles(monkeypatch):
    queued = []
    monkeypatch.setattr(db, "enqueue_job", lambda uid, gid, kind: queued.append(kind))
    monkeypatch.setattr(db, "get_game_metadata", lambda gid: {"source": analysis.PRACTICE_SOURCE})
    analysis._enqueue_follow_ups("u", "g")
    assert queued == []
    monkeypatch.setattr(db, "get_game_metadata", lambda gid: {"source": "chesscom"})
    analysis._enqueue_follow_ups("u", "g")
    assert queued == ["generate_puzzles"]


@pytest.mark.engine
def test_stockfish_limited_moves_leave_the_pooled_engine_at_full_strength():
    engine = EngineWrapper()
    engine.start()
    try:
        board = chess.Board()
        move = engine.limited_move(board, 1400, 200)
        assert move in board.legal_moves
        # python-chess restores the options when the next command starts.
        config = engine._engine.protocol.config  # noqa: SLF001
        assert config.get("UCI_LimitStrength") is True
        engine.candidates(board, 1, 4, 100)
        assert config.get("UCI_LimitStrength") is False
        # Every start point plays legal moves at every mechanism.
        for fen in [chess.STARTING_FEN, "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1", "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3"]:
            for level in (800, 1200, 1320, 2000):
                r = practice.play(engine, fen, [], None, level, True, 8, 200, 6, 100, rng=random.Random(level))
                assert chess.Move.from_uci(r["engineMove"]["uci"]) in chess.Board(fen).legal_moves
        # The scholar's-mate threat is found.
        board = chess.Board("r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3")
        assert practice.threat(engine, board, 10, 300)["uci"] == "h5f7"
    finally:
        engine.stop()
