"""
The board in words for the model (ADR 0043 §4): each side's pieces by square, so a model is told
where every piece stands and whose it is instead of reading a FEN. Pure python-chess.
"""

import chess

_ORDER = [chess.KING, chess.QUEEN, chess.ROOK, chess.BISHOP, chess.KNIGHT, chess.PAWN]
_COLOR = {chess.WHITE: "white", chess.BLACK: "black"}


def side_pieces(board: chess.Board, color: chess.Color) -> str:
    """"king g1; queen d1; rooks a1, f1; pawns a2, b2" for one side, kings first."""
    parts = []
    for piece_type in _ORDER:
        squares = sorted(chess.square_name(s) for s in board.pieces(piece_type, color))
        if squares:
            name = chess.piece_name(piece_type) + ("s" if len(squares) > 1 else "")
            parts.append(f"{name} {', '.join(squares)}")
    return "; ".join(parts) or "no pieces"


def position_in_words(board: chess.Board) -> dict[str, str]:
    """{"white": ..., "black": ..., "to_move": "white"}: the position as the facts give it."""
    return {
        "white": side_pieces(board, chess.WHITE),
        "black": side_pieces(board, chess.BLACK),
        "to_move": _COLOR[board.turn],
    }


def line_by_side(fen: str, sans: list[str]) -> str:
    """"black Nxd5, white Bxd8, black Bb4+": who plays each move of a line (SAN) from `fen`."""
    board = chess.Board(fen)
    parts = []
    for san in sans:
        try:
            move = board.parse_san(san)
        except ValueError:
            break
        parts.append(f"{_COLOR[board.turn]} {san}")
        board.push(move)
    return ", ".join(parts)
