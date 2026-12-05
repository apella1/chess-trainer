"""
Practice play facts for the engine service (ADR 0039 §2, §4).

Given a start position, the moves so far, the player's move (or none when the engine moves
first) and a level, this module applies the player's move, chooses the engine's reply the way a
person at that level might, and, when asked, finds the threat in the position after the reply.
It stores nothing: the API keeps the game, the clocks and the blunder-check score.

The engine plays one of three ways:
- Maia, at its band, when lc0 and the weights are installed (maia.py, ADR 0012);
- Stockfish with UCI_LimitStrength / UCI_Elo from Stockfish's floor (1320) up;
- below the floor, Stockfish at the floor, plus a rating-shaped chance of a mistake: a move chosen
  among Stockfish's worse candidates. Below the floor is then never stronger than the floor (a
  first design that sampled near-equal moves from a depth-12 search beat Stockfish at 1400 by
  9-1 in a measured match, ADR 0039 §7).
"""

import random
import time
from collections.abc import Callable
from typing import Any, Protocol

import chess

from worker import maia, winprob
from worker.playout import PlayoutError, board_after, game_over

# Levels the API offers (ADR 0039 §2).
MIN_LEVEL = 800
MAX_LEVEL = 2400
# Stockfish 17.1 reports UCI_Elo min 1320 (verified with `uci`, ADR 0039).
STOCKFISH_MIN_ELO = 1320
# Below the floor: candidates searched for a mistake, and what does not count as one (a move
# within this many win-percentage points of the best is near-equal, not a mistake).
PRACTICE_MULTIPV = 5
NEAR_EQUAL_PCT = 3.0
# The chance of a mistake, linear from MIN_LEVEL to the floor.
ERROR_RATE_AT_MIN = 0.30
ERROR_RATE_AT_FLOOR = 0.08
# Maia's weights are named for this band (maia.py); it plays levels within the window.
MAIA_LEVEL = 1100
MAIA_LEVEL_WINDOW = 150
# A threat: the engine side's best move, if it could move twice, gains at least this much.
THREAT_MIN_GAIN_PCT = 15.0

ENGINE_MAIA = "maia"
ENGINE_LIMITED = "stockfish_limited"
# A deliberate mistake below the floor.
ENGINE_SAMPLED = "stockfish_mistake"


class Engine(Protocol):
    name: str

    def candidates(self, board: chess.Board, multipv: int, depth: int, movetime_ms: int) -> list[dict[str, Any]]: ...

    def limited_move(self, board: chess.Board, elo: int, movetime_ms: int) -> chess.Move: ...


def error_rate(level: int) -> float:
    """The chance of choosing a worse move below Stockfish's floor; 0 from the floor up."""
    if level >= STOCKFISH_MIN_ELO:
        return 0.0
    level = max(level, MIN_LEVEL)
    share = (STOCKFISH_MIN_ELO - level) / (STOCKFISH_MIN_ELO - MIN_LEVEL)
    return ERROR_RATE_AT_FLOOR + share * (ERROR_RATE_AT_MIN - ERROR_RATE_AT_FLOOR)


def _win_pct(info: dict[str, Any], color: chess.Color) -> float:
    score = info["score"].pov(color)
    return winprob.centipawns_to_win_pct(score.score(), score.mate())


def mistake_move(infos: list[dict[str, Any]], mover: chess.Color, rng: random.Random) -> chess.Move | None:
    """
    A mistake among the engine's candidate lines: one of the moves more than NEAR_EQUAL_PCT worse
    than the best, weighted towards smaller losses; None when every candidate is near-equal.
    """
    scored = [(info["pv"][0], _win_pct(info, mover)) for info in infos if info.get("pv")]
    if not scored:
        return None
    best = max(pct for _, pct in scored)
    worse = [(m, best - pct) for m, pct in scored if best - pct > NEAR_EQUAL_PCT]
    if not worse:
        return None
    weights = [1.0 / (1.0 + loss / 10.0) for _, loss in worse]
    return rng.choices([m for m, _ in worse], weights=weights, k=1)[0]


def choose(
    engine: Engine,
    board: chess.Board,
    level: int,
    depth: int,
    movetime_ms: int,
    rng: random.Random,
    maia_move: Callable[[chess.Board], str | None] | None = None,
) -> tuple[chess.Move, str, str]:
    """The engine's move at [level]: (move, engine kind, engine name)."""
    if maia_move is not None and abs(level - MAIA_LEVEL) <= MAIA_LEVEL_WINDOW:
        uci = maia_move(board)
        if uci:
            move = chess.Move.from_uci(uci)
            if move in board.legal_moves:
                return move, ENGINE_MAIA, f"Maia {MAIA_LEVEL}"
    name = f"{engine.name} at {level}"
    if level < STOCKFISH_MIN_ELO and rng.random() < error_rate(level):
        # One search either way: the mistake's candidates replace the limited move.
        move = mistake_move(engine.candidates(board, PRACTICE_MULTIPV, depth, movetime_ms), board.turn, rng)
        if move is not None:
            return move, ENGINE_SAMPLED, name
    return engine.limited_move(board, max(level, STOCKFISH_MIN_ELO), movetime_ms), ENGINE_LIMITED, name


def threat(engine: Engine, board: chess.Board, depth: int, movetime_ms: int) -> dict[str, Any] | None:
    """
    The threat against the side to move: the opponent's best move if it could move again (a null
    move), when it would gain at least THREAT_MIN_GAIN_PCT. None in check or without a threat.
    """
    if board.is_check():
        return None
    player = board.turn
    now = engine.candidates(board, 1, depth, movetime_ms)[0]
    player_pct = _win_pct(now, player)
    passed = board.copy(stack=False)
    passed.push(chess.Move.null())
    info = engine.candidates(passed, 1, depth, movetime_ms)[0]
    pv = info.get("pv") or []
    if not pv:
        return None
    player_pct_if_passed = 100.0 - _win_pct(info, not player)
    gain = player_pct - player_pct_if_passed
    if gain < THREAT_MIN_GAIN_PCT:
        return None
    return {"uci": pv[0].uci(), "san": passed.san(pv[0]), "gainPct": round(gain, 2)}


def play(
    engine: Engine,
    start_fen: str,
    moves: list[str],
    move_uci: str | None,
    level: int,
    want_threat: bool,
    depth: int,
    movetime_ms: int,
    threat_depth: int,
    threat_movetime_ms: int,
    rng: random.Random | None = None,
    maia_move: Callable[[chess.Board], str | None] | None = None,
) -> dict[str, Any]:
    """Applies the player's [move_uci] (if any) after [moves] and, unless the game ended, the engine's reply."""
    if not MIN_LEVEL <= level <= MAX_LEVEL:
        raise PlayoutError(f"level is {MIN_LEVEL} to {MAX_LEVEL}")
    rng = rng or random.Random()
    board = board_after(start_fen, moves)
    if game_over(board):
        raise PlayoutError("the game is already over")
    result: dict[str, Any] = {
        "legal": True,
        "playerMove": None,
        "gameOverAfterPlayer": None,
        "engineMove": None,
        "engineKind": None,
        "engineName": None,
        "thinkMs": None,
        "fen": board.fen(),
        "gameOverAfterEngine": None,
        "threat": None,
        "threatChecked": False,
    }
    if move_uci is not None:
        try:
            move = chess.Move.from_uci(move_uci)
        except ValueError:
            return {"legal": False, "error": f"not a UCI move: {move_uci}"}
        if move not in board.legal_moves:
            return {"legal": False, "error": f"illegal move: {move_uci}"}
        result["playerMove"] = {"uci": move_uci, "san": board.san(move)}
        board.push(move)
        result["fen"] = board.fen()
        result["gameOverAfterPlayer"] = game_over(board)
        if result["gameOverAfterPlayer"]:
            return result

    started = time.monotonic()
    reply, kind, name = choose(engine, board, level, depth, movetime_ms, rng, maia_move)
    result["thinkMs"] = int((time.monotonic() - started) * 1000)
    result["engineMove"] = {"uci": reply.uci(), "san": board.san(reply)}
    result["engineKind"] = kind
    result["engineName"] = name
    board.push(reply)
    result["fen"] = board.fen()
    result["gameOverAfterEngine"] = game_over(board)
    if want_threat and not result["gameOverAfterEngine"]:
        result["threat"] = threat(engine, board, threat_depth, threat_movetime_ms)
        result["threatChecked"] = True
    return result


def installed_maia() -> Callable[[chess.Board], str | None] | None:
    """Maia's move function when lc0 and the weights are installed, else None (the fallback)."""
    return maia.get_maia_prediction if maia.is_maia_available() else None
