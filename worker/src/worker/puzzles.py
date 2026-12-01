"""
Puzzle generation from analyzed game mistakes.

Quality filters (from the plan):
1. Best move beats second-best by at least 15 win-percentage points (unique solution)
2. Skip positions already decided: win_pct_before outside 20-90 range
3. Default solution length is 1-3 user moves (we use 1 for now)
4. Include missed opportunities (opponent blundered, user didn't punish)
5. Deduplicate by FEN
6. Store the full engine line so the UI can show the refutation
"""

import logging
from typing import Any

import chess

from worker import db, winprob
from worker.classify import CLASSIFIER_VERSION, users_own_mistakes

log = logging.getLogger(__name__)

# --- Quality filter thresholds ---
UNIQUENESS_THRESHOLD = 15.0  # win% points — best must beat second-best by this
WIN_PCT_MIN = 20.0           # skip positions where mover is already winning/losing
WIN_PCT_MAX = 90.0
BLUNDER_THRESHOLD = 15.0     # for difficulty estimation

# --- Difficulty prior (ADR 0015) ---
# Bump DIFFICULTY_VERSION whenever the priors or adjustments change. The worker then re-derives
# difficulty_prior for every puzzle on its next start (backfill_difficulty_priors).
DIFFICULTY_VERSION = "1"

# Base difficulty per mistake type (0 = trivial, 1 = very hard), for a club player around 1100.
# Unvalidated heuristic: simple captures and loose pieces are the easiest motifs to spot, and
# geometric motifs (pins, skewers, forks) are the hardest. The user's own results replace this
# prior as attempts accumulate (blended in the API).
TYPE_DIFFICULTY_PRIOR: dict[str, float] = {
    "hanging_piece": 0.30,
    "missed_capture": 0.30,
    "missed_mate": 0.40,
    "missed_check": 0.40,
    "ignored_threat": 0.45,
    "opening_error": 0.50,
    "other": 0.50,
    "back_rank": 0.55,
    "conversion": 0.55,
    "missed_fork": 0.60,
    "missed_pin": 0.65,
    "missed_skewer": 0.65,
}
DEFAULT_PRIOR = 0.50          # unknown type
CAPTURE_ADJUST = -0.10        # solution captures: forcing moves are looked at first
CHECK_ADJUST = -0.05          # solution gives check (stacks with a capture)
QUIET_ADJUST = 0.10           # solution is neither a capture nor a check
PRIOR_MIN = 0.05
PRIOR_MAX = 0.95


def generate_puzzles(job: dict[str, Any]) -> None:
    """
    Generate puzzles from the mistakes in an analyzed game.

    Called by the main loop when a generate_puzzles job is claimed.
    Reads mistakes + move_evals from the database, applies quality filters,
    and inserts puzzle rows.

    The job payload contains:
    - game_id: UUID of the analyzed game
    """
    game_id = str(job["game_id"])
    user_id = db.get_game_user_id(game_id)
    if user_id is None:
        raise ValueError(f"Game {game_id} not found")

    # A new analysis may have changed the game's current run: retire puzzles whose move is no
    # longer an error before adding new ones (ADR 0025).
    retired = db.retire_stale_puzzles(CLASSIFIER_VERSION, game_id)
    if retired:
        log.info("Retired %d puzzle(s) of game %s that are no longer errors", retired, game_id)

    # Fetch the user's own mistakes (never the opponent's; F14) with evals and move data
    game = db.get_game_metadata(game_id) or {}
    user_color = game.get("user_color")
    if user_color is None:
        log.warning("Game %s has no user_color; cannot tell whose mistakes are whose. Skipping.", game_id)
        return
    mistakes = users_own_mistakes(db.fetch_mistakes_with_evals(game_id), user_color)
    if not mistakes:
        log.info("No mistakes found for game %s, skipping puzzle generation", game_id)
        return

    log.info("Generating puzzles from %d mistakes in game %s", len(mistakes), game_id)

    created = 0
    skipped = 0

    for mistake in mistakes:
        # Quality filter 1: win_pct_before must be in [20, 90] (not decided)
        win_pct_before = mistake.get("win_pct_before")
        if win_pct_before is None:
            skipped += 1
            continue
        if win_pct_before < WIN_PCT_MIN or win_pct_before > WIN_PCT_MAX:
            skipped += 1
            continue

        # Quality filter 2: best move must beat second-best by 15+ win% points
        best_eval_cp = mistake.get("best_eval_cp")
        second_best_eval_cp = mistake.get("second_best_eval_cp")
        if best_eval_cp is None or second_best_eval_cp is None:
            # Can't determine uniqueness without multi-PV — skip
            skipped += 1
            continue

        best_win_pct = winprob.centipawns_to_win_pct(best_eval_cp)
        second_win_pct = winprob.centipawns_to_win_pct(second_best_eval_cp)
        uniqueness = best_win_pct - second_win_pct
        if uniqueness < UNIQUENESS_THRESHOLD:
            skipped += 1
            continue

        # Quality filter 3: deduplicate by FEN
        fen_before = mistake.get("fen_before")
        if fen_before is None:
            skipped += 1
            continue
        if db.puzzle_exists_by_fen(user_id, fen_before):
            skipped += 1
            continue

        # Build the puzzle
        best_uci = mistake.get("best_uci")
        if not best_uci:
            skipped += 1
            continue

        # Solution: the best move (1-move solution for now)
        solution_uci = [best_uci]

        # Themes: use the mistake type if available, otherwise classification
        mistake_type = mistake.get("type") or "other"
        classification = mistake.get("classification") or "mistake"
        themes = [mistake_type, classification]

        # Side to move: the user (only the user's own moves reach this point)
        color = user_color

        # Legacy estimate: caps at 1.0 for nearly every puzzle (kept, not used for selection).
        win_pct_loss = mistake.get("win_pct_loss") or 0.0
        difficulty_est = min(win_pct_loss / BLUNDER_THRESHOLD, 1.0)
        difficulty_prior = difficulty_prior_for(fen_before, best_uci, mistake_type)

        # Insert the puzzle
        db.insert_puzzle(
            user_id=user_id,
            source="own_game",
            source_mistake_id=str(mistake["id"]),
            fen=fen_before,
            side_to_move=color,
            solution_uci=solution_uci,
            themes=themes,
            difficulty_est=difficulty_est,
            difficulty_prior=difficulty_prior,
            difficulty_version=DIFFICULTY_VERSION,
        )
        created += 1

    log.info("Puzzle generation for game %s: created=%d, skipped=%d", game_id, created, skipped)


def difficulty_prior_for(fen: str, solution_uci: str | None, mistake_type: str | None) -> float:
    """
    Engine difficulty prior for a puzzle (ADR 0015): the mistake type's base value, adjusted by
    whether the first solution move is forcing (capture, check) or quiet. Clamped to
    [PRIOR_MIN, PRIOR_MAX]. A position or move that cannot be parsed gets the type's base value.
    """
    prior = TYPE_DIFFICULTY_PRIOR.get(mistake_type or "other", DEFAULT_PRIOR)
    try:
        board = chess.Board(fen)
        move = chess.Move.from_uci(solution_uci or "")
        if move not in board.legal_moves:
            raise ValueError("illegal solution move")
        is_capture = board.is_capture(move)
        is_check = board.gives_check(move)
    except ValueError:
        return round(min(max(prior, PRIOR_MIN), PRIOR_MAX), 4)

    if is_capture:
        prior += CAPTURE_ADJUST
    if is_check:
        prior += CHECK_ADJUST
    if not is_capture and not is_check:
        prior += QUIET_ADJUST
    return round(min(max(prior, PRIOR_MIN), PRIOR_MAX), 4)


BACKFILL_BATCH_SIZE = 500


def backfill_difficulty_priors() -> int:
    """
    Compute difficulty_prior for puzzles whose difficulty_version is not DIFFICULTY_VERSION.
    Idempotent and safe to rerun: each batch records the version, so finished rows are never
    selected again. Returns the number of puzzles updated.
    """
    total = 0
    while True:
        rows = db.fetch_puzzles_needing_difficulty(DIFFICULTY_VERSION, BACKFILL_BATCH_SIZE)
        if not rows:
            return total
        updates = [
            (str(r["id"]), difficulty_prior_for(r["fen"], r["first_move"], r["mistake_type"]))
            for r in rows
        ]
        db.set_difficulty_priors(updates, DIFFICULTY_VERSION)
        total += len(updates)

