"""
Per-game analysis pipeline.

Given a game ID:
1. Fetch the PGN from the database
2. Parse it with python-chess
3. Create an analysis_runs row
4. For each move, run Stockfish and write moves + move_evals
5. Classify mistakes and write mistakes rows
6. Update game analysis_status to 'done'

All eval values are from the mover's perspective (positive = good for the
side that is about to move or just moved).
"""

import logging
from typing import Any

import chess
import chess.pgn

from worker import db, winprob
from worker.classify import CLASSIFIER_VERSION
from worker.config import settings
from worker.derive import derive_ply
from worker.engine import EngineWrapper

log = logging.getLogger(__name__)


def analyze_game(job: dict[str, Any], engine: EngineWrapper) -> None:
    """
    Analyze a single game. Called by the main loop when an analyze_game job is claimed.

    The job contains:
    - game_id: UUID of the game to analyze
    - payload {"first_pass": true}: a new player's fast first pass at settings.first_pass_depth
      (ADR 0021). Otherwise the game is analyzed at settings.analysis_depth.

    Raises an exception on failure; the main loop handles retry logic.
    """
    game_id = str(job["game_id"])
    user_id = db.get_game_user_id(game_id)
    if user_id is None:
        raise ValueError(f"Game {game_id} not found or has no user")

    pgn_text = db.get_game_pgn(game_id)
    if not pgn_text:
        raise ValueError(f"No PGN found for game {game_id}")

    # Parse the PGN
    import io
    pgn_io = io.StringIO(pgn_text)
    game = chess.pgn.read_game(pgn_io)
    if game is None:
        raise ValueError(f"Failed to parse PGN for game {game_id}")

    first_pass = (job.get("payload") or {}).get("first_pass") is True
    depth = settings.first_pass_depth if first_pass else settings.analysis_depth
    current = db.get_current_run(game_id)

    # A first pass never replaces a finished analysis with a shallower one (ADR 0021).
    if first_pass and current is not None:
        log.info("Game %s already has an analysis; skipping the first pass", game_id)
        _enqueue_follow_ups(user_id, game_id)
        return

    # Idempotency: a current run with the same engine and classifier settings is the same work.
    # Skip it, but make sure the follow-up jobs exist (a previous attempt may have crashed after
    # completing the run and before enqueueing them).
    if _current_run_matches(current, engine, depth):
        log.info("Game %s already analyzed with these settings; skipping", game_id)
        _enqueue_follow_ups(user_id, game_id)
        return

    # Whose moves are the user's (plan decision 11). Unknown colour: moves and evals are still
    # stored, but no mistakes are recorded, because ownership cannot be established.
    meta = db.get_game_metadata(game_id) or {}
    user_color = meta.get("user_color")
    # Severity band (ADR 0018): the rating in this game, else the player's cached rating.
    band = winprob.band_for_game(meta.get("user_rating"), meta.get("player_rating_band"))
    if user_color is None:
        log.warning("Game %s has no user_color; no mistakes will be recorded", game_id)

    # Crash recovery: runs a previous attempt left 'running' are marked failed and kept (F20).
    # Nothing is deleted; readers only ever use games.current_run_id.
    if db.fail_unfinished_runs(game_id):
        log.info("Game %s: marked unfinished run(s) from an earlier attempt as failed", game_id)

    run_id = db.create_analysis_run(
        game_id=game_id,
        engine_name=engine.name,
        engine_version=engine.version or "",
        depth=depth,
        multipv=settings.analysis_multipv,
        classifier_version=CLASSIFIER_VERSION,
        rating_band=band,
    )

    # A game that already has an analysis keeps showing it while it is re-analyzed, and after a
    # failed re-analysis: its status stays 'done' (ADR 0021).
    reanalysis = current is not None
    if not reanalysis:
        db.update_game_analysis_status(game_id, "running")
    try:
        _analyze_into_run(
            game, game_id, user_id, user_color, run_id, engine, winprob.thresholds_for_band(band), depth=depth
        )
    except Exception:
        # F20: the run (and a first analysis's game) is marked failed; the main loop retries.
        db.fail_analysis_run(run_id, game_id, mark_game_failed=not reanalysis)
        raise

    db.complete_analysis_run(run_id, game_id)
    log.info("Analysis complete for game %s (depth %d)", game_id, depth)
    _enqueue_follow_ups(user_id, game_id)
    # The full-depth run replaced a first pass: look for puzzles the first pass missed (ADR 0021).
    if not first_pass and _was_first_pass(current):
        db.requeue_puzzles(user_id, game_id)


def _was_first_pass(run: dict[str, Any] | None) -> bool:
    """True if the run was a first pass: shallower than a full analysis (ADR 0021)."""
    return run is not None and run.get("depth") == settings.first_pass_depth < settings.analysis_depth


def _current_run_matches(current: dict[str, Any] | None, engine: EngineWrapper, depth: int) -> bool:
    """True if the current run used the same engine, depth, multi-PV, and classifier version."""
    if current is None:
        return False
    return (
        current.get("engine_name") == engine.name
        and (current.get("engine_version") or "") == (engine.version or "")
        and current.get("depth") == depth
        and current.get("multipv") == settings.analysis_multipv
        and current.get("classifier_version") == CLASSIFIER_VERSION
    )


# Games of this source get no automatic puzzles: a practice mistake becomes a puzzle through
# Drill this (ADR 0039 §1).
PRACTICE_SOURCE = "practice"


def _enqueue_follow_ups(user_id: str, game_id: str) -> None:
    """
    Enqueue puzzle generation for the game (enqueue_job is idempotent), except for practice games.
    Reviews are not queued here: they are generated on demand when the user opens the game
    (ADR 0014).
    """
    if (db.get_game_metadata(game_id) or {}).get("source") == PRACTICE_SOURCE:
        return
    db.enqueue_job(user_id, game_id, "generate_puzzles")


def _analyze_into_run(
    game: chess.pgn.Game,
    game_id: str,
    user_id: str,
    user_color: str | None,
    run_id: str,
    engine: EngineWrapper,
    thresholds: winprob.Thresholds = winprob.STANDARD_THRESHOLDS,
    depth: int | None = None,
) -> None:
    """
    Evaluate every ply into the given run and write moves, evals, and mistakes. `depth` is the
    run's recorded depth (a first pass is shallower, ADR 0021); default settings.analysis_depth.
    """
    depth = settings.analysis_depth if depth is None else depth

    # A new token per analysis: python-chess sends ucinewgame whenever the token differs from the
    # previous call, so the engine starts clean for every analysis, including a retry of the same
    # game, and results never depend on earlier searches (F25). A fresh object() is distinct by
    # construction, unlike an id that a caller or fake could reuse.
    engine_game = object()

    board = game.board()
    prev_clocks: dict[str, int | None] = {"white": None, "black": None}
    prev_classification: str | None = None  # classification of the previous ply (the other side)

    log.info(
        "Analyzing game %s with %s depth=%d multipv=%d",
        game_id, engine.name, depth, settings.analysis_multipv,
    )

    # Iterate through mainline nodes to get moves AND clock data
    for ply, node in enumerate(game.mainline(), start=1):
        move = node.move
        color = "white" if board.turn == chess.WHITE else "black"

        # Extract clock time from PGN [%clk ...] comments
        # clock_ms_remaining is the clock after the move (including increment).
        # time_spent_ms is left null — deriving it requires parsing the increment
        # from [TimeControl] headers, which is a refinement for a later phase.
        clock_seconds = node.clock()
        clock_ms = int(clock_seconds * 1000) if clock_seconds is not None else None
        prev_clocks[color] = clock_ms

        # --- Evaluate position BEFORE the move (mover's perspective) ---
        before_infos = engine.analyse(
            board, depth=depth, multipv=settings.analysis_multipv, game=engine_game
        )
        before_score = before_infos[0]["score"].relative

        eval_before_cp = before_score.score()
        mate_before = before_score.mate()

        best_uci = before_infos[0]["pv"][0].uci() if before_infos[0].get("pv") else None
        best_eval_cp = eval_before_cp
        second_best_eval_cp = None
        if len(before_infos) > 1:
            second_best_eval_cp = before_infos[1]["score"].relative.score()

        # PV lines as JSON
        pv_json = []
        for info in before_infos:
            pv_json.append({
                "moves": [m.uci() for m in info.get("pv", [])[:10]],
                "score_cp": info["score"].relative.score(),
                "mate": info["score"].relative.mate(),
            })

        # --- Apply the move ---
        san = board.san(move)
        uci = move.uci()
        fen_before = board.fen()

        board.push(move)
        fen_after = board.fen()

        # --- Evaluate position AFTER the move (new mover's perspective) ---
        after_infos = engine.analyse(board, depth=depth, multipv=1, game=engine_game)
        after_score = after_infos[0]["score"].relative

        # Convert to original mover's perspective by negating
        eval_after_cp = -after_score.score() if after_score.score() is not None else None
        mate_after = -after_score.mate() if after_score.mate() is not None else None

        # --- Classify at the game's band, and decide whether it is a user mistake (derive.py) ---
        derived = derive_ply(
            ply=ply,
            color=color,
            user_color=user_color,
            fen_before=fen_before,
            fen_after=fen_after,
            uci=uci,
            eval_before_cp=eval_before_cp,
            eval_after_cp=eval_after_cp,
            mate_before=mate_before,
            mate_after=mate_after,
            best_uci=best_uci,
            clock_ms=clock_ms,
            time_control=game.headers.get("TimeControl"),
            prev_classification=prev_classification,
            thresholds=thresholds,
        )
        classification = derived.classification

        # --- Clock data extracted above from PGN comments ---
        clock_ms_remaining = clock_ms

        # --- Write move row ---
        move_id = db.insert_move(
            game_id=game_id,
            ply=ply,
            color=color,
            san=san,
            uci=uci,
            fen_before=fen_before,
            fen_after=fen_after,
            clock_ms=clock_ms_remaining,
            time_spent_ms=None,
        )

        # --- Write move eval row ---
        db.insert_move_eval(
            run_id=run_id,
            move_id=move_id,
            eval_before_cp=eval_before_cp,
            eval_after_cp=eval_after_cp,
            mate_before=mate_before,
            mate_after=mate_after,
            best_uci=best_uci,
            best_eval_cp=best_eval_cp,
            second_best_eval_cp=second_best_eval_cp,
            pv_json=pv_json,
            win_pct_before=round(classification.win_pct_before, 2),
            win_pct_after=round(classification.win_pct_after, 2),
            win_pct_loss=round(classification.win_pct_loss, 2),
            classification=classification.classification,
        )

        # --- Write mistake: user's own errors only (derive.py) ---
        prev_classification = classification.classification
        spec = derived.mistake
        if spec is not None:
            move_eval_id = db.get_move_eval_id(run_id, move_id)
            if move_eval_id:
                db.insert_mistake(
                    game_id=game_id,
                    user_id=user_id,
                    move_eval_id=move_eval_id,
                    kind=spec.kind,
                    mistake_type=spec.type,
                    tags=spec.tags,
                    phase=spec.phase,
                    severity=spec.severity,
                    material_swing_cp=spec.material_swing_cp,
                )

        log.debug(
            "Game %s ply %d: %s %s | eval_before=%s eval_after=%s | %s (loss=%.1f)",
            game_id, ply, color, san,
            eval_before_cp, eval_after_cp,
            classification.classification, classification.win_pct_loss,
        )

    # Reclassify this run's mistakes with the full heuristics before the run completes
    from worker.reclassify import reclassify_game
    reclassify_game(game_id, run_id)
