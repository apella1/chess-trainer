"""
Per-move derivation shared by engine analysis and re-derivation from stored evals (ADR 0018).

Given one move's evals (mover's perspective, ADR 0004) it decides the move's classification at the
game's rating band and whether the move is one of the user's mistakes, with its type, tags, and
phase. Both paths call this, so a re-derived run follows exactly the rules of a fresh analysis.
"""

import logging
from typing import NamedTuple

import chess
import psycopg

from worker import db, winprob
from worker.classify import (
    CLASSIFIER_VERSION,
    classify_mistake,
    determine_phase_from_fen,
    mistake_kind,
)

log = logging.getLogger(__name__)


class MistakeSpec(NamedTuple):
    kind: str
    type: str | None
    tags: list[str]
    phase: str
    severity: float
    material_swing_cp: int


class PlyResult(NamedTuple):
    classification: winprob.MoveClassification
    mistake: MistakeSpec | None


def derive_ply(
    *,
    ply: int,
    color: str,
    user_color: str | None,
    fen_before: str,
    fen_after: str,
    uci: str,
    eval_before_cp: int | None,
    eval_after_cp: int | None,
    mate_before: int | None,
    mate_after: int | None,
    best_uci: str | None,
    clock_ms: int | None,
    time_control: str | None,
    prev_classification: str | None,
    thresholds: winprob.Thresholds,
) -> PlyResult:
    board_before = chess.Board(fen_before)
    classification = winprob.classify_move(
        eval_before_cp=eval_before_cp,
        eval_after_cp=eval_after_cp,
        mate_before=mate_before,
        mate_after=mate_after,
        played_is_best=(uci == best_uci),
        ply=ply,
        board_before=board_before,
        played_move=chess.Move.from_uci(uci),
        thresholds=thresholds,
    )
    kind = mistake_kind(color, user_color, classification.classification, prev_classification)
    if kind is None:
        return PlyResult(classification, None)

    mistake_type, tags = classify_mistake(
        fen_before=fen_before,
        fen_after=fen_after,
        played_uci=uci,
        best_uci=best_uci or "",
        win_pct_before=float(classification.win_pct_before),
        win_pct_after=float(classification.win_pct_after),
        ply=ply,
        clock_ms=clock_ms,
        time_control=time_control,
        eval_before_cp=eval_before_cp,
    )
    return PlyResult(
        classification,
        MistakeSpec(
            kind=kind,
            type=mistake_type,
            tags=tags,
            phase=determine_phase_from_fen(fen_before, ply),
            severity=round(classification.win_pct_loss, 2),
            material_swing_cp=abs((eval_before_cp or 0) - (eval_after_cp or 0)),
        ),
    )


# --- Re-derivation from stored evals (ADR 0018) ---

# Games re-derived per pass of the claim loop, so job claims are never held up for long.
REDERIVE_BATCH_SIZE = 25


def rederive_game(game_id: str) -> str | None:
    """
    Build a new run for the game from its current run's stored evals, at the current
    CLASSIFIER_VERSION and the game's rating band, and make it current. The source run is never
    changed. Returns the new run ID, or None when there is nothing to do (no current run, already
    current version, or a newer analysis replaced the source meanwhile). Idempotent.
    """
    source = db.fetch_rederive_source(game_id)
    if source is None or source["classifier_version"] == CLASSIFIER_VERSION:
        return None

    band = winprob.band_for_game(source["user_rating"], source["player_rating_band"])
    thresholds = winprob.thresholds_for_band(band)
    evals: list[dict] = []
    mistakes: list[dict] = []
    prev_classification: str | None = None
    for p in source["plies"]:
        result = derive_ply(
            ply=p["ply"],
            color=p["color"],
            user_color=source["user_color"],
            fen_before=p["fen_before"],
            fen_after=p["fen_after"],
            uci=p["uci"],
            eval_before_cp=p["eval_before_cp"],
            eval_after_cp=p["eval_after_cp"],
            mate_before=p["mate_before"],
            mate_after=p["mate_after"],
            best_uci=p["best_uci"],
            clock_ms=p["clock_ms_remaining"],
            time_control=source["time_control"],
            prev_classification=prev_classification,
            thresholds=thresholds,
        )
        c = result.classification
        prev_classification = c.classification
        evals.append({
            "key": p["move_id"],
            "move_id": p["move_id"],
            "eval_before_cp": p["eval_before_cp"],
            "eval_after_cp": p["eval_after_cp"],
            "mate_before": p["mate_before"],
            "mate_after": p["mate_after"],
            "best_uci": p["best_uci"],
            "best_eval_cp": p["best_eval_cp"],
            "second_best_eval_cp": p["second_best_eval_cp"],
            "pv_json": p["pv_json"],
            "win_pct_before": round(c.win_pct_before, 2),
            "win_pct_after": round(c.win_pct_after, 2),
            "win_pct_loss": round(c.win_pct_loss, 2),
            "classification": c.classification,
        })
        if result.mistake is not None:
            mistakes.append({"eval_key": p["move_id"], "user_id": str(source["user_id"]), **result.mistake._asdict()})

    run = {
        "engine_name": source["engine_name"],
        "engine_version": source["engine_version"],
        "depth": source["depth"],
        "multipv": source["multipv"],
        "classifier_version": CLASSIFIER_VERSION,
        "rating_band": band,
    }
    return db.write_derived_run(game_id, str(source["id"]), run, evals, mistakes)


def _is_schema_error(exc: Exception) -> bool:
    """SQLSTATE class 42 (undefined column or table, ...). psycopg 3 maps each SQLSTATE to its own
    class under ProgrammingError, not under the class-42 exception, so the code is checked."""
    return isinstance(exc, psycopg.Error) and (exc.sqlstate or "").startswith("42")


def rederive_batch(limit: int = REDERIVE_BATCH_SIZE, skip: set[str] | None = None) -> tuple[int, int]:
    """
    Re-derive up to `limit` games not on the current classifier version, leaving out `skip`.
    A game that fails is logged and added to `skip`, so it cannot block later batches (it is tried
    again after a restart). A schema error (SQLSTATE class 42, for example a worker that started
    before Flyway applied V16) is not about one game: it is raised, so the caller retries the batch
    later. Returns (games fetched, runs created).
    """
    skip = skip if skip is not None else set()
    game_ids = db.fetch_games_to_rederive(CLASSIFIER_VERSION, limit, sorted(skip))
    created = 0
    for game_id in game_ids:
        try:
            if rederive_game(game_id):
                created += 1
        except Exception as exc:
            if _is_schema_error(exc):
                raise
            skip.add(game_id)
            log.warning("Re-derivation failed for game %s: %s", game_id, exc)
    return len(game_ids), created
