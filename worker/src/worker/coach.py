"""
AI coach answers (ADR 0022): build the facts for one question's context from the engine pipeline,
ask the configured model (ADR 0043), validate, and store the answer.

The LLM never computes chess facts (AGENTS rule 5). Everything it may say about moves, lines,
threats, hanging pieces, material, and winning chances is in the facts built here: the game's
stored evaluations (current run) plus a short engine search for the opponent's threat.
"""

import logging
from typing import Any

import chess

from worker import db, providers, winprob
from worker.boardtext import line_by_side, position_in_words
from worker.engine import EngineWrapper
from worker.llm import COACH_PROMPT_VERSION, generate_coach_answer

log = logging.getLogger(__name__)

# Version of the facts built below; stored in every answer's facts_json. Bump it when they change.
# "f2": players_move is null on a master game (no player of this account; ADR 0024).
# "f3": the positions in words and their FENs (ADR 0043 §4).
# "f4": each line says who plays each move (best_line_by_side, reply_line_by_side, solution_by_side).
COACH_FACTS_VERSION = "f4"
# Depth of the threat search (the position with the move passed to the other side): about a second.
COACH_THREAT_DEPTH = 12
# How many earlier messages of the conversation the model sees.
HISTORY_MESSAGES = 6
# Moves shown per engine line.
LINE_MOVES = 6
# A threat is reported only if it would change the side's winning chances by at least this much.
THREAT_MIN_GAIN_PCT = 10.0

PIECE_VALUES = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
COLOR_NAMES = {chess.WHITE: "white", chess.BLACK: "black"}


def _color(name: str | None) -> chess.Color:
    return chess.BLACK if name == "black" else chess.WHITE


def line_san(fen: str, ucis: list[str] | None, limit: int = LINE_MOVES) -> tuple[list[str], chess.Board]:
    """An engine line in SAN from `fen`, and the position at its end. Stops at an illegal move."""
    board = chess.Board(fen)
    sans: list[str] = []
    for uci in (ucis or [])[:limit]:
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            break
        if move not in board.legal_moves:
            break
        sans.append(board.san(move))
        board.push(move)
    return sans, board


def material_balance(board: chess.Board, color: chess.Color) -> int:
    """Material of `color` minus the other side's, in pawns (P=1, N=B=3, R=5, Q=9)."""
    total = 0
    for piece in board.piece_map().values():
        value = PIECE_VALUES[piece.piece_type]
        total += value if piece.color == color else -value
    return total


def hanging_pieces(board: chess.Board, color: chess.Color) -> list[str]:
    """
    `color`'s pieces that the other side attacks and that are undefended, or attacked by a
    cheaper piece. Described with their colour, "black knight on e5", so the model cannot mix up
    whose piece it is. Kings are left out.
    """
    found = []
    for square, piece in sorted(board.piece_map().items()):
        if piece.color != color or piece.piece_type == chess.KING:
            continue
        attackers = board.attackers(not color, square)
        if not attackers:
            continue
        cheapest = min(PIECE_VALUES[board.piece_type_at(a) or chess.PAWN] or 100 for a in attackers)
        if not board.attackers(color, square) or cheapest < PIECE_VALUES[piece.piece_type]:
            found.append(f"{COLOR_NAMES[color]} {chess.piece_name(piece.piece_type)} on {chess.square_name(square)}")
    return found


def _win_pct(info: dict[str, Any], color: chess.Color) -> float:
    return winprob.centipawns_to_win_pct(info["score"].pov(color).score(mate_score=10_000))


def opponent_threat(board: chess.Board, engine: EngineWrapper) -> dict[str, Any] | None:
    """
    What the side not to move would play if it were its turn (a "null move" search, done by
    passing the move in the FEN). None when that is not a legal position, there is no move, or
    the threat would not change much.
    """
    if board.is_check():
        return None
    passed = board.copy(stack=False)
    passed.turn = not board.turn
    passed.ep_square = None
    if not passed.is_valid() or passed.is_game_over():
        return None
    threatener = passed.turn
    infos = engine.analyse(passed, depth=COACH_THREAT_DEPTH, multipv=1, game=object())
    if not infos or not infos[0].get("pv"):
        return None
    now = engine.analyse(board, depth=COACH_THREAT_DEPTH, multipv=1, game=object())
    gain = _win_pct(infos[0], threatener) - _win_pct(now[0], threatener)
    if gain < THREAT_MIN_GAIN_PCT:
        return None
    line, _ = line_san(passed.fen(), [m.uci() for m in infos[0]["pv"]], 3)
    if not line:
        return None
    return {"by": COLOR_NAMES[threatener], "move": line[0], "line": line}


def game_move_facts(ctx: dict[str, Any], engine: EngineWrapper) -> dict[str, Any]:
    """Facts for a move in a game (db.get_move_context): the move, the engine's view, and why."""
    move, nxt = ctx["move"], ctx.get("next")
    mover = _color(move["color"])
    before = chess.Board(move["fen_before"])
    after = chess.Board(move["fen_after"])
    pv = (move.get("pv_json") or [{}])[0].get("moves") or []
    best_line, best_end = line_san(move["fen_before"], pv)
    best_move = best_line[0] if best_line else None
    reply_line: list[str] = []
    reply_end = after
    if nxt and nxt.get("pv_json"):
        reply_line, reply_end = line_san(move["fen_after"], (nxt["pv_json"] or [{}])[0].get("moves") or [])

    def pct(value: Any) -> float | None:
        return round(float(value), 1) if value is not None else None

    return {
        "context": "game_move",
        "ply": move["ply"],
        # The board in words (ADR 0043 §4); the FENs let the validator check piece claims.
        "position_before_move": position_in_words(before),
        "position_after_move": position_in_words(after),
        "fen_before": move["fen_before"],
        "fen_after": move["fen_after"],
        "move_number": (move["ply"] + 1) // 2,
        "mover": COLOR_NAMES[mover],
        # True or False on the player's own games; None on a master game, which has no player.
        "players_move": move["color"] == move["user_color"] if move.get("user_color") else None,
        "move_played": move["san"],
        "classification": move.get("classification"),
        "win_pct_before": pct(move.get("win_pct_before")),
        "win_pct_after": pct(move.get("win_pct_after")),
        "win_pct_lost": pct(move.get("win_pct_loss")),
        "best_move": best_move,
        "best_move_was_played": bool(move.get("best_uci")) and move.get("uci") == move.get("best_uci"),
        "best_line": best_line,
        # Who plays each move (ADR 0043 §4): a bare SAN list let the model give a move to the wrong side.
        "best_line_by_side": line_by_side(move["fen_before"], best_line),
        "best_reply_to_move_played": reply_line[0] if reply_line else None,
        "reply_line": reply_line,
        "reply_line_by_side": line_by_side(move["fen_after"], reply_line),
        "mistake_type": move.get("mistake_type"),
        "mistake_tags": list(move.get("mistake_tags") or []),
        "mover_in_check_before_move": before.is_check(),
        "threat_before_move": opponent_threat(before, engine),
        "hanging_before_move": {
            "mover": hanging_pieces(before, mover),
            "opponent": hanging_pieces(before, not mover),
        },
        "hanging_after_move": {
            "mover": hanging_pieces(after, mover),
            "opponent": hanging_pieces(after, not mover),
        },
        "material_for_mover": {
            "before_move": material_balance(before, mover),
            "after_best_line": material_balance(best_end, mover),
            "after_reply_line": material_balance(reply_end, mover),
        },
    }


def puzzle_facts(ctx: dict[str, Any], engine: EngineWrapper) -> dict[str, Any]:
    """Facts for a puzzle (db.get_puzzle_context): the position, the solution, and the threat."""
    board = chess.Board(ctx["fen"])
    side = board.turn
    solution, end = line_san(ctx["fen"], list(ctx.get("solution_uci") or []))
    source = None
    if ctx.get("source_san"):
        loss = ctx.get("source_win_pct_loss")
        source = {
            "move_played_in_the_game": ctx["source_san"],
            "win_pct_lost": round(float(loss), 1) if loss is not None else None,
        }
    return {
        "context": "puzzle",
        "side_to_move": COLOR_NAMES[side],
        "position": position_in_words(board),
        "fen": ctx["fen"],
        "solution": solution,
        "solution_by_side": line_by_side(ctx["fen"], solution),
        "themes": [t for t in (ctx.get("themes") or []) if t != "other"],
        "source": source,
        "threat_by_opponent": opponent_threat(board, engine),
        "hanging": {"side_to_move": hanging_pieces(board, side), "opponent": hanging_pieces(board, not side)},
        "material_for_side_to_move": {
            "now": material_balance(board, side),
            "after_solution": material_balance(end, side),
        },
    }


def answer_question(job: dict[str, Any], engine: EngineWrapper) -> None:
    """
    The coach_answer job: payload {"message_id": ...}. Idempotent: a question that already has
    its answer is skipped. Raises when the context cannot be read, so the job is retried.
    """
    payload = job.get("payload") or {}
    message_id = str(payload.get("message_id") or "")
    job_id = str(job["id"]) if job.get("id") else None
    if not message_id:
        raise ValueError("coach_answer job has no message_id")
    if db.coach_answer_exists(message_id):
        log.info("Question %s already answered; skipping", message_id)
        return

    question = db.get_coach_question(message_id)
    if question is None:
        raise ValueError(f"Question {message_id} not found")

    if question.get("game_id"):
        ctx = db.get_move_context(str(question["game_id"]), int(question["ply"]))
        if ctx is None:
            raise ValueError(f"Game {question['game_id']} ply {question['ply']} has no analysis")
        facts = game_move_facts(ctx, engine)
    else:
        ctx = db.get_puzzle_context(str(question["puzzle_id"]))
        if ctx is None:
            raise ValueError(f"Puzzle {question['puzzle_id']} not found")
        facts = puzzle_facts(ctx, engine)
    facts["facts_version"] = COACH_FACTS_VERSION

    history = db.fetch_coach_history(str(question["thread_id"]), question["created_at"], HISTORY_MESSAGES)
    answer, status = generate_coach_answer(facts, history, question["body"])
    db.insert_coach_answer(
        question_id=message_id,
        thread_id=str(question["thread_id"]),
        body=answer,
        facts_json=facts,
        model=providers.resolve().coach_model,
        prompt_version=COACH_PROMPT_VERSION,
        validation_status=status,
        job_id=job_id,
    )
    log.info("Coach answered question %s: %s", message_id, status)
