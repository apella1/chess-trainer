"""
ADR 0037 §2: the endgame library (content/endgames.json) is checked like the courses. Every
position is legal with the player to move, its key move is legal and named correctly, and the
engine confirms the goal before and after the key move.

The content lives with the API; `make test-worker` mounts it at CONTENT_DIR.
"""

import json
import os
from pathlib import Path

import chess
import pytest

from worker.engine import EngineWrapper


def _content_dir() -> Path:
    env = os.environ.get("CONTENT_DIR")
    return Path(env) if env else Path(__file__).resolve().parents[2] / "api" / "src" / "main" / "resources" / "content"


CONTENT = _content_dir()
pytestmark = pytest.mark.skipif(not (CONTENT / "endgames.json").is_file(), reason=f"endgames not mounted at {CONTENT}")

GOALS = {"mate", "promote", "win", "draw"}
WIN_GOALS = {"mate", "promote", "win"}
# ADR 0037 §2: a win is a mate score or at least +300 for the player; a draw is within ±100.
CHECK_DEPTH = 22
WIN_MIN_CP = 300
DRAW_MAX_CP = 100
# Every library position has at most this many pieces (no tablebases needed).
MAX_PIECES = 5


def _library() -> dict:
    return json.loads((CONTENT / "endgames.json").read_text())


def _positions():
    for lesson in _library()["lessons"]:
        for position in lesson["positions"]:
            yield lesson, position


def test_lessons_and_positions_are_complete_and_unique():
    library = _library()
    assert library["license"] == "GPL-3.0-or-later"
    lessons = library["lessons"]
    assert len({lesson["id"] for lesson in lessons}) == len(lessons)
    for lesson in lessons:
        assert lesson["title"] and lesson["summary"] and lesson["paragraphs"] and lesson["positions"], lesson["id"]
        ids = [p["id"] for p in lesson["positions"]]
        assert len(ids) == len(set(ids)), lesson["id"]
        for p in lesson["positions"]:
            assert p["goal"] in GOALS, p["id"]
            assert 1 <= p["moveLimit"] <= 60, p["id"]
            assert p["title"] and p["prompt"], p["id"]


def test_positions_are_legal_small_and_name_their_key_move():
    for lesson, p in _positions():
        where = f"{lesson['id']}/{p['id']}"
        board = chess.Board(p["fen"])
        assert board.is_valid(), where
        assert not board.is_game_over(), where
        assert len(board.piece_map()) <= MAX_PIECES, where
        move = chess.Move.from_uci(p["keyMove"])
        assert move in board.legal_moves, where
        assert board.san(move) == p["keyMoveSan"], where
        # The prompt names the side to move.
        side = "White" if board.turn == chess.WHITE else "Black"
        assert p["prompt"].startswith(side), where


def _player_cp(engine: EngineWrapper, board: chess.Board, player: chess.Color) -> tuple[int | None, int | None]:
    """(centipawns, mate) for [player] at depth CHECK_DEPTH."""
    info = engine.analyse(board, depth=CHECK_DEPTH, multipv=1, game=object())[0]
    score = info["score"].pov(player)
    return score.score(), score.mate()


def _meets(goal: str, cp: int | None, mate: int | None) -> bool:
    if goal in WIN_GOALS:
        return (mate is not None and mate > 0) or (cp is not None and cp >= WIN_MIN_CP)
    return mate is None and cp is not None and abs(cp) <= DRAW_MAX_CP


@pytest.mark.engine
def test_the_engine_confirms_each_goal_before_and_after_the_key_move():
    engine = EngineWrapper()
    engine.start()
    problems = []
    try:
        for lesson, p in _positions():
            board = chess.Board(p["fen"])
            player = board.turn
            cp, mate = _player_cp(engine, board, player)
            if not _meets(p["goal"], cp, mate):
                problems.append(f"{lesson['id']}/{p['id']}: goal {p['goal']} but the engine says cp={cp} mate={mate}")
            board.push(chess.Move.from_uci(p["keyMove"]))
            cp, mate = _player_cp(engine, board, player)
            if not _meets(p["goal"], cp, mate):
                problems.append(f"{lesson['id']}/{p['id']}: {p['keyMoveSan']} gives up the goal (cp={cp} mate={mate})")
    finally:
        engine.stop()
    assert not problems, "\n".join(problems)


def test_the_goal_check_rejects_a_wrong_goal():
    assert _meets("win", 450, None)
    assert not _meets("win", 40, None)
    assert _meets("draw", -41, None)
    assert not _meets("draw", None, 5)
    assert not _meets("mate", None, -3)
