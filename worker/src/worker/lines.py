"""
Line facts for the engine service (ADR 0038 §1): legality, SAN and positions of a line of moves,
and an engine check of one colour's moves. Chess facts only; the API judges them.
"""

import re
from typing import Any, Protocol

import chess

from worker import winprob

# A line is never longer than this many half-moves.
MAX_LINE_PLIES = 60
MOVE_NUMBER = re.compile(r"^\d+\.(?:\.\.)?")
COLORS = {"white": chess.WHITE, "black": chess.BLACK}


class LineError(ValueError):
    """The request cannot be answered: a bad start position or an over-long line."""


class Engine(Protocol):
    name: str

    def reply(self, board: chess.Board, depth: int, movetime_ms: int) -> dict[str, Any]: ...


def tokens(moves: list[str]) -> list[str]:
    """Move tokens without move numbers or `?`/`!` marks ("1.e4" -> "e4", "Nf3?!" -> "Nf3")."""
    out = []
    for raw in moves:
        for token in raw.split():
            token = MOVE_NUMBER.sub("", token).rstrip("?!")
            if token and token not in ("*", "1-0", "0-1", "1/2-1/2"):
                out.append(token)
    return out


def _parse(board: chess.Board, token: str) -> chess.Move | None:
    try:
        move = chess.Move.from_uci(token)
        if move in board.legal_moves:
            return move
    except ValueError:
        pass
    try:
        return board.parse_san(token)
    except ValueError:
        return None


def _win_pct(info: dict[str, Any], color: chess.Color) -> float:
    score = info["score"].pov(color)
    return winprob.centipawns_to_win_pct(score.score(), score.mate())


def line(engine: Engine | None, start_fen: str | None, moves: list[str], check_color: str | None, depth: int, movetime_ms: int) -> dict[str, Any]:
    """Each move's UCI, SAN, colour and positions; for [check_color]'s moves the mover's win% before and after and the best move."""
    try:
        board = chess.Board(start_fen) if start_fen else chess.Board()
    except ValueError as e:
        raise LineError(f"bad start position: {e}") from e
    if not board.is_valid():
        raise LineError("the start position is not legal")
    toks = tokens(moves)
    if len(toks) > MAX_LINE_PLIES:
        raise LineError("the line is too long")
    if check_color is not None and check_color not in COLORS:
        raise LineError(f"unknown colour {check_color}")
    checked = COLORS.get(check_color) if check_color else None
    if checked is not None and engine is None:
        raise LineError("no engine to check with")

    out: list[dict[str, Any]] = []
    for i, token in enumerate(toks):
        move = _parse(board, token)
        if move is None:
            return {"legal": False, "illegalAt": i, "error": f"move {i + 1} ({token}) is illegal", "moves": out, "engine": _engine_info(engine, depth)}
        mover = board.turn
        entry: dict[str, Any] = {
            "uci": move.uci(),
            "san": board.san(move),
            "color": "white" if mover == chess.WHITE else "black",
            "fenBefore": board.fen(),
            "check": None,
        }
        if checked is not None and mover == checked:
            best_info = engine.reply(board, depth, movetime_ms)
            best = (best_info.get("pv") or [None])[0]
            before = _win_pct(best_info, mover)
            board.push(move)
            if best == move:
                after = before
            else:
                after = _win_pct(engine.reply(board, depth, movetime_ms), mover)
            board.pop()
            entry["check"] = {
                "bestUci": best.uci() if best else None,
                "bestSan": board.san(best) if best else None,
                "winPctBest": round(before, 2),
                "winPctPlayed": round(after, 2),
                "loss": round(max(0.0, before - after), 2),
            }
        board.push(move)
        entry["fenAfter"] = board.fen()
        out.append(entry)
    return {"legal": True, "illegalAt": None, "error": None, "moves": out, "engine": _engine_info(engine, depth)}


def _engine_info(engine: Engine | None, depth: int) -> dict[str, Any] | None:
    return {"name": engine.name, "depth": depth} if engine is not None else None
