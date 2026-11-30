"""
Win probability conversion and move classification.

Converts centipawns evaluations to win probability using the Lichess formula:
    win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)

Mate scores map to 100 (forced win) or 0 (forced loss).
All values are from the mover's perspective (positive = good for the side to move).

Classification thresholds depend on the player's rating band (ADR 0018, RATING_BANDS below).
The standard thresholds (inaccuracy 5, mistake 10, blunder 15 win% points) are the 1600-1999 band
and the fallback when no rating is known.
"""

import math
from typing import NamedTuple

import chess

from worker.eco import is_book_move

# --- Thresholds (tunable in one place) ---
# Standard thresholds: the 1600-1999 band, and the fallback when no rating is known.
INACCURACY_THRESHOLD = 5.0
MISTAKE_THRESHOLD = 10.0
BLUNDER_THRESHOLD = 15.0


class Thresholds(NamedTuple):
    """Win% points a move must lose to count as each error (lower bounds)."""

    inaccuracy: float
    mistake: float
    blunder: float


STANDARD_THRESHOLDS = Thresholds(INACCURACY_THRESHOLD, MISTAKE_THRESHOLD, BLUNDER_THRESHOLD)

# Rating bands (ADR 0018): (lowest rating in the band, thresholds), ascending. A lower-rated player
# is judged more leniently, so the profile shows the habits that matter at their level.
RATING_BANDS: tuple[tuple[int, Thresholds], ...] = (
    (0, Thresholds(8.0, 16.0, 24.0)),
    (800, Thresholds(7.0, 13.0, 20.0)),
    (1200, Thresholds(6.0, 11.0, 17.0)),
    (1600, STANDARD_THRESHOLDS),
    (2000, Thresholds(4.0, 8.0, 12.0)),
)


def rating_band(rating: int | None) -> int | None:
    """The lowest rating of the band `rating` falls in, or None when the rating is unknown."""
    if rating is None:
        return None
    band = RATING_BANDS[0][0]
    for low, _ in RATING_BANDS:
        if rating >= low:
            band = low
    return band


def thresholds_for_band(band: int | None) -> Thresholds:
    """Thresholds of a band from rating_band(); the standard ones for None."""
    if band is None:
        return STANDARD_THRESHOLDS
    for low, thresholds in RATING_BANDS:
        if low == band:
            return thresholds
    raise ValueError(f"Unknown rating band {band}")


def band_for_game(game_rating: int | None, player_rating: int | None) -> int | None:
    """The band a game is judged at: the rating in that game, else the player's cached rating."""
    return rating_band(game_rating if game_rating is not None else player_rating)

# Opening window (ADR 0013, F24). A move in the ECO book is always `book`. Any other move in the
# first OPENING_PLY_LIMIT plies is `book` only while it loses less than the band's mistake
# threshold (OPENING_FORGIVE_BELOW for the standard band); a real mistake or blunder (for example,
# allowing mate) is classified normally.
OPENING_PLY_LIMIT = 10
OPENING_FORGIVE_BELOW = MISTAKE_THRESHOLD

# Coefficient for the Lichess win-probability formula
_CP_COEFF = 0.00368208


class MoveClassification(NamedTuple):
    classification: str  # book | best | good | inaccuracy | mistake | blunder
    win_pct_before: float
    win_pct_after: float
    win_pct_loss: float


def centipawns_to_win_pct(cp: float | None, mate: int | None = None) -> float:
    """
    Convert centipawns (mover's perspective) to win probability (0-100).
    Mate scores map to 100 (forced win) or 0 (forced loss).
    None cp returns 50.0 (unknown / equal).
    """
    if mate is not None:
        return 100.0 if mate > 0 else 0.0
    if cp is None:
        return 50.0
    return 50.0 + 50.0 * (2.0 / (1.0 + math.exp(-_CP_COEFF * cp)) - 1.0)


def classify_move(
    eval_before_cp: float | None,
    eval_after_cp: float | None,
    mate_before: int | None,
    mate_after: int | None,
    played_is_best: bool,
    ply: int,
    board_before: chess.Board | None = None,
    played_move: chess.Move | None = None,
    thresholds: Thresholds = STANDARD_THRESHOLDS,
) -> MoveClassification:
    """
    Classify a move based on win-probability loss and ECO opening book conformity.

    All eval values are from the mover's perspective (positive = good for the
    side that is about to move or just moved).

    Args:
        eval_before_cp: centipawns before the move (mover's perspective)
        eval_after_cp: centipawns after the move (mover's perspective, negated)
        mate_before: moves to mate before (None if no mate)
        mate_after: moves to mate after (None if no mate)
        played_is_best: whether the played move matches the engine's best move
        ply: 1-based ply number (odd = White, even = Black)
        board_before: optional chess.Board before the move for ECO book verification
        played_move: optional chess.Move played for ECO book verification
        thresholds: the band's thresholds (ADR 0018); standard when omitted

    Returns:
        MoveClassification with classification string and win% values.
    """
    win_pct_before = centipawns_to_win_pct(eval_before_cp, mate_before)
    win_pct_after = centipawns_to_win_pct(eval_after_cp, mate_after)
    win_pct_loss = win_pct_before - win_pct_after

    # Opening theory (ADR 0013):
    # A move is book while it loses less than the band's mistake threshold and it is either
    # 1. in the ECO book (the Lichess dataset names trap lines too, so a theory move that really
    #    loses is still flagged; ADR 0019), or
    # 2. within the first OPENING_PLY_LIMIT plies (move-order freedom; ADR 0013).
    # A real mistake or blunder falls through and is classified.
    in_eco_book = (
        board_before is not None
        and played_move is not None
        and is_book_move(board_before, played_move)
    )
    if (in_eco_book or ply <= OPENING_PLY_LIMIT) and win_pct_loss < thresholds.mistake:
        return MoveClassification("book", win_pct_before, win_pct_after, win_pct_loss)

    if played_is_best:
        return MoveClassification("best", win_pct_before, win_pct_after, win_pct_loss)

    if win_pct_loss < thresholds.inaccuracy:
        return MoveClassification("good", win_pct_before, win_pct_after, win_pct_loss)
    elif win_pct_loss < thresholds.mistake:
        return MoveClassification("inaccuracy", win_pct_before, win_pct_after, win_pct_loss)
    elif win_pct_loss < thresholds.blunder:
        return MoveClassification("mistake", win_pct_before, win_pct_after, win_pct_loss)
    else:
        return MoveClassification("blunder", win_pct_before, win_pct_after, win_pct_loss)


def is_mistake(classification: str) -> bool:
    """Check if a classification indicates a meaningful mistake."""
    return classification in ("inaccuracy", "mistake", "blunder")


def determine_phase(ply: int, fen: str) -> str:
    """
    Determine the game phase from piece count, material, and development.
    Delegates to classify.determine_phase_from_fen.
    """
    from worker.classify import determine_phase_from_fen

    return determine_phase_from_fen(fen, ply)
