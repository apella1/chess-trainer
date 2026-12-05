"""
Play-out facts for the engine service (ADR 0037 §1).

Given a start position, the moves played so far and the player's next move, this module returns
chess facts only: legality, the game-over state, the engine's evaluation for the player, and the
engine's reply. It stores nothing and judges nothing: the API's play-out rules decide whether the
goal was reached or became impossible.
"""

from typing import Any, Protocol

import chess

from worker import winprob

# A play-out never gets longer than this many half-moves (both sides), to bound the work.
MAX_HISTORY_PLIES = 400


class PlayoutError(ValueError):
    """The request cannot be answered: a bad FEN, an illegal history, or an over-long game."""


class Engine(Protocol):
    name: str

    def reply(self, board: chess.Board, depth: int, movetime_ms: int) -> dict[str, Any]: ...


def game_over(board: chess.Board) -> str | None:
    """
    The reason the game is over, lowercase, or None. Draws count when they have happened: a
    position that occurred three times, or 50 moves by each side without a capture or pawn move.
    (python-chess's claim_draw also counts a repetition the side to move could make next.)
    """
    outcome = board.outcome(claim_draw=False)
    if outcome:
        return outcome.termination.name.lower()
    if board.is_repetition(3):
        return "threefold_repetition"
    if board.halfmove_clock >= 100:
        return "fifty_moves"
    return None


def _board(start_fen: str, moves: list[str]) -> chess.Board:
    try:
        board = chess.Board(start_fen)
    except ValueError as e:
        raise PlayoutError(f"bad start position: {e}") from e
    if not board.is_valid():
        raise PlayoutError("the start position is not legal")
    if len(moves) > MAX_HISTORY_PLIES:
        raise PlayoutError("the game is too long")
    for i, uci in enumerate(moves):
        try:
            move = chess.Move.from_uci(uci)
        except ValueError as e:
            raise PlayoutError(f"move {i + 1} is not UCI: {uci}") from e
        if move not in board.legal_moves:
            raise PlayoutError(f"move {i + 1} ({uci}) is illegal")
        board.push(move)
    return board


def board_after(start_fen: str, moves: list[str]) -> chess.Board:
    """The board after UCI [moves] from [start_fen]; PlayoutError when anything is not legal."""
    return _board(start_fen, moves)


def play(engine: Engine, start_fen: str, moves: list[str], move_uci: str, depth: int, movetime_ms: int) -> dict[str, Any]:
    """
    Applies the player's [move_uci] after [moves] from [start_fen] and, unless the game ended,
    the engine's reply. Scores are from the player's perspective (ADR 0004: the mover's).
    """
    board = _board(start_fen, moves)
    if game_over(board):
        raise PlayoutError("the game is already over")
    player = board.turn
    try:
        move = chess.Move.from_uci(move_uci)
    except ValueError:
        return {"legal": False, "error": f"not a UCI move: {move_uci}"}
    if move not in board.legal_moves:
        return {"legal": False, "error": f"illegal move: {move_uci}"}

    san = board.san(move)
    promoted = move.promotion is not None
    board.push(move)
    result: dict[str, Any] = {
        "legal": True,
        "playerMove": {"uci": move_uci, "san": san},
        "promoted": promoted,
        "fenAfterPlayer": board.fen(),
        "gameOverAfterPlayer": game_over(board),
        # Material facts after the player's move: the defender has only its king left, and the
        # player still has enough to mate (ADR 0037 §4, the `win` goal).
        "defenderBareKing": chess.popcount(board.occupied_co[not player]) == 1,
        "playerCanMate": not board.has_insufficient_material(player),
        "playerScore": None,
        "playerWinPct": None,
        "engineMove": None,
        "fen": board.fen(),
        "gameOverAfterEngine": None,
        "engine": {"name": engine.name, "depth": depth},
    }
    if result["gameOverAfterPlayer"]:
        return result

    info = engine.reply(board, depth, movetime_ms)
    score = info["score"].pov(player)
    cp, mate = score.score(), score.mate()
    result["playerScore"] = {"cp": cp, "mate": mate}
    result["playerWinPct"] = round(winprob.centipawns_to_win_pct(cp, mate), 2)
    pv = info.get("pv") or []
    if not pv:
        raise PlayoutError("the engine returned no move")
    reply = pv[0]
    result["engineMove"] = {"uci": reply.uci(), "san": board.san(reply)}
    board.push(reply)
    result["fen"] = board.fen()
    result["gameOverAfterEngine"] = game_over(board)
    return result
