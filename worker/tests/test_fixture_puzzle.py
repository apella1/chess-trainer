"""
A12: fixtures/pgn/missed_recapture.pgn gives a fresh stack a real puzzle. After 11...Qxe2+ White
must recapture with the knight; 12.Bxe2? drops the f4 bishop to 12...Bxf4. Checked at the depth
and multi-PV the worker analyses with, against the puzzle filters in puzzles.py.
"""

import chess
import chess.engine
import chess.pgn
import pytest

from tests.fixture_analysis import fixtures_dir
from worker import winprob
from worker.config import settings
from worker.puzzles import UNIQUENESS_THRESHOLD, WIN_PCT_MAX, WIN_PCT_MIN

pytestmark = pytest.mark.engine

PUZZLE_PLY = 22  # positions before White's 12th move
SOLUTION = "c3e2"
PLAYED = "f1e2"


def _position():
    with open(fixtures_dir() / "pgn" / "missed_recapture.pgn") as f:
        game = chess.pgn.read_game(f)
    board = game.board()
    moves = list(game.mainline_moves())
    for move in moves[:PUZZLE_PLY]:
        board.push(move)
    return board, moves[PUZZLE_PLY], int(game.headers["WhiteElo"])


def _win(info, turn) -> float:
    return winprob.centipawns_to_win_pct(info["score"].pov(turn).score(mate_score=10_000))


def test_the_missed_recapture_passes_the_puzzle_filters():
    board, played, rating = _position()
    assert played.uci() == PLAYED
    with chess.engine.SimpleEngine.popen_uci(settings.stockfish_path) as engine:
        limit = chess.engine.Limit(depth=settings.analysis_depth)
        best, second = engine.analyse(board, limit, multipv=2)
        after = engine.analyse(board, limit, root_moves=[played])

    win_before = _win(best, board.turn)
    assert best["pv"][0].uci() == SOLUTION
    assert WIN_PCT_MIN <= win_before <= WIN_PCT_MAX
    assert win_before - _win(second, board.turn) >= UNIQUENESS_THRESHOLD
    # The move played is a real mistake at the game's rating band, so it reaches the puzzle step.
    loss = win_before - _win(after, board.turn)
    assert loss >= winprob.thresholds_for_band(winprob.rating_band(rating)).mistake
