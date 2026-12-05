"""
Database layer for the worker.

ALL SQL lives in this module. No other module constructs or executes SQL queries.
This keeps analysis, puzzle, and review logic testable without a real database —
they call functions from this module which can be mocked in tests.
"""

import json
import logging
from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from worker.config import settings

log = logging.getLogger(__name__)

_pool: ConnectionPool | None = None


def get_pool() -> ConnectionPool:
    global _pool
    if _pool is None:
        _pool = ConnectionPool(
            settings.db_url,
            min_size=1,
            max_size=5,
            kwargs={"row_factory": dict_row},
        )
    return _pool


@contextmanager
def get_conn() -> Generator[psycopg.Connection, None, None]:
    """Yield a connection from the pool. Commits on success, rolls back on error."""
    pool = get_pool()
    with pool.connection() as conn:
        yield conn


def upsert_heartbeat(instance: str, details: dict[str, Any]) -> None:
    """
    Write (or update) the worker heartbeat row.
    Called every WORKER_POLL_SECONDS by the heartbeat thread.
    """
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO service_heartbeats (service, instance, last_seen, details)
            VALUES ('worker', %s, now(), %s)
            ON CONFLICT (service, instance)
            DO UPDATE SET last_seen = now(), details = EXCLUDED.details
            """,
            (instance, json.dumps(details)),
        )


def heartbeat_age_seconds(instance: str) -> float | None:
    """Seconds since this worker instance last wrote its heartbeat, or None if it never did."""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT EXTRACT(EPOCH FROM now() - last_seen)::float8 AS age
            FROM service_heartbeats
            WHERE service = 'worker' AND instance = %s
            """,
            (instance,),
        ).fetchone()
    return None if row is None else row["age"]


def get_latest_heartbeat(service: str) -> dict[str, Any] | None:
    """Read the most recent heartbeat for a service (used in tests)."""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT service, instance, last_seen, details
            FROM service_heartbeats
            WHERE service = %s
            ORDER BY last_seen DESC
            LIMIT 1
            """,
            (service,),
        ).fetchone()
    return dict(row) if row else None


# Claim priority by job kind (job_queue.md "Claim order", ADR 0014).
# Reviews are on demand: a user is waiting on the game page, so requested reviews go first.
# Puzzles are cheap (no engine, no LLM), so they run as soon as their analysis is done; then
# analysis drains the backlog.
# Fair share looks back this far for when each player was last served (ADR 0017).
FAIR_SHARE_WINDOW_SECONDS = 24 * 60 * 60

# Coach answers go first (ADR 0022): a player is waiting on the panel, and it is the shortest LLM job.
CLAIM_KIND_ORDER: tuple[str, str, str, str] = ("coach_answer", "review_game", "generate_puzzles", "analyze_game")


def claim_job(instance_id: str) -> dict[str, Any] | None:
    """
    Claim the next pending job using SELECT ... FOR UPDATE SKIP LOCKED.
    Returns the job row or None if no job is available.

    Returns None (rather than raising) if the analysis_jobs table does not exist
    yet — this happens during early phases before the jobs migration has run.

    Kind priority comes from CLAIM_KIND_ORDER. Within a kind, a higher `priority` goes first (a new
    player's first-pass analysis, ADR 0021); then players take turns (ADR 0017): the
    player served least recently goes next, and each player's jobs run oldest first.
    Only review jobs requested on demand (payload "on_demand": true, ADR 0014) are claimed;
    review jobs queued automatically before ADR 0014 are ignored.
    """
    order = CLAIM_KIND_ORDER
    try:
        with get_conn() as conn:
            row = conn.execute(
                """
                UPDATE analysis_jobs
                SET    status     = 'running',
                       locked_by  = %s,
                       locked_at  = now(),
                       attempts   = attempts + 1,
                       started_at = now()
                WHERE  id = (
                    WITH pending AS (
                        SELECT id, user_id, created_at, priority,
                               CASE kind WHEN %s THEN 1 WHEN %s THEN 2 WHEN %s THEN 3 WHEN %s THEN 4 ELSE 5 END AS prio
                        FROM   analysis_jobs
                        WHERE  status = 'pending'
                          AND  attempts < max_attempts
                          AND  created_at <= now()  -- retry delay (fail_job) has passed (F18)
                          AND  (kind <> 'review_game' OR payload->>'on_demand' = 'true')  -- ADR 0014
                    ),
                    served AS (
                        -- When each player was last served at each priority (recent claims only).
                        SELECT user_id,
                               CASE kind WHEN %s THEN 1 WHEN %s THEN 2 WHEN %s THEN 3 WHEN %s THEN 4 ELSE 5 END AS prio,
                               max(started_at) AS last_served
                        FROM   analysis_jobs
                        WHERE  started_at > now() - make_interval(secs => %s)
                        GROUP BY 1, 2
                    )
                    -- Fair share (ADR 0017): within a priority, the least recently served
                    -- player goes next, so a bulk sync cannot starve another player's game.
                    -- A locked job falls through to the next one (SKIP LOCKED).
                    SELECT j.id
                    FROM   pending h
                    JOIN   analysis_jobs j ON j.id = h.id
                    LEFT JOIN served s ON s.user_id = h.user_id AND s.prio = h.prio
                    WHERE  j.status = 'pending'  -- rechecked after the row lock
                    -- Within a kind, first-pass jobs (priority 1, ADR 0021) go first.
                    ORDER BY h.prio, h.priority DESC, s.last_served NULLS FIRST, h.created_at
                    FOR UPDATE OF j SKIP LOCKED
                    LIMIT 1
                )
                RETURNING *
                """,
                (instance_id, *order, *order, FAIR_SHARE_WINDOW_SECONDS),
            ).fetchone()
        return dict(row) if row else None
    except psycopg.errors.UndefinedTable:
        log.debug("claim_job skipped: analysis_jobs table does not exist yet")
        return None


def complete_job(job_id: str) -> None:
    """Mark a job as done."""
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE analysis_jobs
            SET status = 'done', finished_at = now()
            WHERE id = %s
            """,
            (job_id,),
        )


def fail_job(job_id: str, error: str, retry_after_seconds: int | None = None) -> None:
    """
    Mark a job as failed. If retry_after_seconds is given, reset to pending
    with a future created_at so the claim query skips it until the delay passes.
    """
    with get_conn() as conn:
        if retry_after_seconds is not None:
            conn.execute(
                """
                UPDATE analysis_jobs
                SET    status     = 'pending',
                       locked_by  = null,
                       locked_at  = null,
                       last_error = %s,
                       created_at = now() + (%s || ' seconds')::interval
                WHERE  id = %s
                """,
                (error, retry_after_seconds, job_id),
            )
        else:
            conn.execute(
                """
                UPDATE analysis_jobs
                SET    status      = 'failed',
                       finished_at = now(),
                       last_error  = %s
                WHERE  id = %s
                """,
                (error, job_id),
            )


def delete_old_done_jobs(retention_days: int, batch_size: int) -> int:
    """
    Job retention (ADR 0016): delete up to batch_size jobs with status 'done' that finished more
    than retention_days ago. Never touches pending, running, or failed jobs, or any other table.
    Returns the number of rows deleted; the caller repeats until it returns less than batch_size.
    """
    if retention_days <= 0:
        return 0
    with get_conn() as conn:
        result = conn.execute(
            """
            DELETE FROM analysis_jobs
            WHERE id IN (
                SELECT id FROM analysis_jobs
                WHERE status = 'done'
                  AND finished_at < now() - make_interval(days => %s)
                ORDER BY finished_at
                LIMIT %s
            )
            """,
            (retention_days, batch_size),
        )
        return result.rowcount


def reset_stale_jobs(stale_after_minutes: int = 15) -> int:
    """
    Reaper: reset jobs that have been running for too long.
    Returns the number of jobs reset.

    Skips silently if the analysis_jobs table does not exist yet — this happens
    during early phases before the jobs migration has been applied. The reaper
    will become active once the table is created by Flyway.
    """
    try:
        with get_conn() as conn:
            result = conn.execute(
                """
                UPDATE analysis_jobs
                SET    status    = 'pending',
                       locked_by = null,
                       locked_at = null
                WHERE  status    = 'running'
                  AND  locked_at < now() - (%s || ' minutes')::interval
                """,
                (stale_after_minutes,),
            )
            count = result.rowcount
        if count:
            log.warning("Reaper reset %d stale job(s)", count)
        return count
    except psycopg.errors.UndefinedTable:
        log.debug("Reaper skipped: analysis_jobs table does not exist yet")
        return 0


# ---------------------------------------------------------------------------
# Analysis functions (Phase 2+)
# ---------------------------------------------------------------------------

def get_game_pgn(game_id: str) -> str | None:
    """Fetch the PGN text for a game."""
    try:
        with get_conn() as conn:
            row = conn.execute(
                "SELECT pgn FROM games WHERE id = %s",
                (game_id,),
            ).fetchone()
        return row["pgn"] if row else None
    except psycopg.errors.UndefinedTable:
        return None


def update_game_analysis_status(game_id: str, status: str) -> None:
    """Update the analysis_status column on the games table."""
    with get_conn() as conn:
        conn.execute(
            "UPDATE games SET analysis_status = %s WHERE id = %s",
            (status, game_id),
        )


def get_game_user_id(game_id: str) -> str | None:
    """Fetch the user_id for a game."""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT user_id FROM games WHERE id = %s",
            (game_id,),
        ).fetchone()
    return str(row["user_id"]) if row else None


def create_analysis_run(
    game_id: str,
    engine_name: str,
    engine_version: str,
    depth: int,
    multipv: int,
    classifier_version: str,
    rating_band: int | None = None,
) -> str:
    """Create an analysis_runs row (status 'running') and return its ID."""
    with get_conn() as conn:
        row = conn.execute(
            """
            INSERT INTO analysis_runs
                (game_id, engine_name, engine_version, depth, multipv, classifier_version, rating_band, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'running')
            RETURNING id
            """,
            (game_id, engine_name, engine_version, depth, multipv, classifier_version, rating_band),
        ).fetchone()
    return str(row["id"])


def get_current_run(game_id: str) -> dict[str, Any] | None:
    """The game's current analysis run (games.current_run_id) with its settings, or None."""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT r.id, r.engine_name, r.engine_version, r.depth, r.multipv, r.classifier_version
            FROM games g JOIN analysis_runs r ON r.id = g.current_run_id
            WHERE g.id = %s
            """,
            (game_id,),
        ).fetchone()
    return dict(row) if row else None


def fail_unfinished_runs(game_id: str) -> int:
    """
    Mark runs left 'running' by a crashed attempt as 'failed'. Their rows are kept as history and
    are never read, because readers use games.current_run_id. Returns the number of runs marked.
    """
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE analysis_runs SET status = 'failed' WHERE game_id = %s AND status = 'running'",
            (game_id,),
        )
        return cur.rowcount


def complete_analysis_run(run_id: str, game_id: str) -> None:
    """Mark a run done and make it the game's current run, in one transaction."""
    with get_conn() as conn:
        conn.execute("UPDATE analysis_runs SET status = 'done' WHERE id = %s", (run_id,))
        conn.execute(
            "UPDATE games SET current_run_id = %s, analysis_status = 'done' WHERE id = %s",
            (run_id, game_id),
        )


def fail_analysis_run(run_id: str, game_id: str, mark_game_failed: bool = True) -> None:
    """
    Mark a run failed (F20) and, for a game's first analysis, the game's analysis failed. The
    previous current run, if any, stays current, so readers keep showing the last good analysis;
    a re-analysis passes mark_game_failed=False so the game stays 'done' (ADR 0021).
    """
    with get_conn() as conn:
        conn.execute("UPDATE analysis_runs SET status = 'failed' WHERE id = %s", (run_id,))
        if mark_game_failed:
            conn.execute("UPDATE games SET analysis_status = 'failed' WHERE id = %s", (game_id,))


def insert_move(
    game_id: str,
    ply: int,
    color: str,
    san: str,
    uci: str,
    fen_before: str,
    fen_after: str,
    clock_ms: int | None,
    time_spent_ms: int | None,
) -> str:
    """
    Insert a move row, or reuse the existing one for (game_id, ply), and return its ID.
    Moves are facts of the game and are shared by every analysis run; evals are per run.
    """
    with get_conn() as conn:
        row = conn.execute(
            """
            INSERT INTO moves (game_id, ply, color, san, uci, fen_before, fen_after, clock_ms_remaining, time_spent_ms)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (game_id, ply) DO UPDATE SET game_id = EXCLUDED.game_id
            RETURNING id
            """,
            (game_id, ply, color, san, uci, fen_before, fen_after, clock_ms, time_spent_ms),
        ).fetchone()
    return str(row["id"])


def insert_move_eval(
    run_id: str,
    move_id: str,
    eval_before_cp: int | None,
    eval_after_cp: int | None,
    mate_before: int | None,
    mate_after: int | None,
    best_uci: str | None,
    best_eval_cp: int | None,
    second_best_eval_cp: int | None,
    pv_json: dict | None,
    win_pct_before: float | None,
    win_pct_after: float | None,
    win_pct_loss: float | None,
    classification: str | None,
) -> None:
    """Insert a move evaluation row."""
    import json
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO move_evals (
                run_id, move_id,
                eval_before_cp, eval_after_cp, mate_before, mate_after,
                best_uci, best_eval_cp, second_best_eval_cp,
                pv_json, win_pct_before, win_pct_after, win_pct_loss, classification
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (run_id, move_id, eval_before_cp, eval_after_cp, mate_before, mate_after,
             best_uci, best_eval_cp, second_best_eval_cp,
             json.dumps(pv_json) if pv_json else None,
             win_pct_before, win_pct_after, win_pct_loss, classification),
        )


def insert_mistake(
    game_id: str,
    user_id: str,
    move_eval_id: str,
    kind: str,
    mistake_type: str | None,
    tags: list[str] | None,
    phase: str | None,
    severity: float | None,
    material_swing_cp: int | None,
) -> None:
    """Insert a mistake row."""
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, tags, phase, severity, material_swing_cp)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (game_id, user_id, move_eval_id, kind, mistake_type, tags, phase, severity, material_swing_cp),
        )


def get_move_eval_id(run_id: str, move_id: str) -> str | None:
    """Get the move_eval ID for a given run and move."""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id FROM move_evals WHERE run_id = %s AND move_id = %s",
            (run_id, move_id),
        ).fetchone()
    return str(row["id"]) if row else None


# ---------------------------------------------------------------------------
# Puzzle functions (Phase 3+)
# ---------------------------------------------------------------------------

def fetch_mistakes_with_evals(game_id: str) -> list[dict[str, Any]]:
    """
    Fetch all mistakes for a game with their move evals and move data.
    Joins mistakes, move_evals, and moves tables.
    """
    try:
        with get_conn() as conn:
            rows = conn.execute(
                """
                SELECT m.id, m.kind, m.type, m.tags, m.phase,
                       me.classification, me.win_pct_before, me.win_pct_loss,
                       me.best_uci, me.best_eval_cp, me.second_best_eval_cp,
                       mo.fen_before, mo.color, mo.ply, mo.san
                FROM mistakes m
                JOIN move_evals me ON m.move_eval_id = me.id
                JOIN moves mo ON me.move_id = mo.id
                JOIN games g ON g.id = m.game_id
                WHERE m.game_id = %s
                  AND me.run_id = g.current_run_id
                ORDER BY mo.ply
                """,
                (game_id,),
            ).fetchall()
        return [dict(r) for r in rows]
    except psycopg.errors.UndefinedTable:
        log.debug("fetch_mistakes_with_evals: tables do not exist yet")
        return []


def insert_puzzle(
    user_id: str,
    source: str,
    source_mistake_id: str,
    fen: str,
    side_to_move: str,
    solution_uci: list[str],
    themes: list[str],
    difficulty_est: float,
    difficulty_prior: float | None = None,
    difficulty_version: str | None = None,
) -> None:
    """Insert a new puzzle. solution_uci and themes are stored as JSONB."""
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO puzzles (user_id, source, source_mistake_id, fen, side_to_move, solution_uci, themes,
                                 difficulty_est, difficulty_prior, difficulty_version)
            VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s, %s, %s)
            """,
            (user_id, source, source_mistake_id, fen, side_to_move,
             json.dumps(solution_uci), json.dumps(themes), difficulty_est,
             difficulty_prior, difficulty_version),
        )


def fetch_puzzles_needing_difficulty(version: str, limit: int) -> list[dict[str, Any]]:
    """Puzzles whose difficulty_prior was not produced by `version` (ADR 0015 backfill)."""
    with get_conn() as conn:
        return conn.execute(
            """
            SELECT id, fen, solution_uci->>0 AS first_move, themes->>0 AS mistake_type
            FROM puzzles
            WHERE difficulty_version IS DISTINCT FROM %s
            ORDER BY id
            LIMIT %s
            """,
            (version, limit),
        ).fetchall()


def set_difficulty_priors(updates: list[tuple[str, float]], version: str) -> None:
    """Store computed priors and the version that produced them. Touches only those columns."""
    with get_conn() as conn, conn.cursor() as cur:
        cur.executemany(
            "UPDATE puzzles SET difficulty_prior = %s, difficulty_version = %s WHERE id = %s",
            [(prior, version, puzzle_id) for puzzle_id, prior in updates],
        )


def retire_stale_puzzles(classifier_version: str, game_id: str | None = None) -> int:
    """
    ADR 0025: retire active puzzles from games whose source move has no mistake in the game's
    current run (the classifier no longer calls it an error). The row stays; it is marked
    inactive with the time and the classifier version. Limited to one game when `game_id` is
    given. Games with no current run are left alone. Returns the number retired.
    """
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE puzzles p
            SET    active = false, retired_at = now(), retired_classifier_version = %s
            FROM   mistakes m
            JOIN   move_evals me ON me.id = m.move_eval_id
            JOIN   games g ON g.id = m.game_id
            WHERE  p.source_mistake_id = m.id
              AND  p.active
              AND  p.source = 'own_game'
              AND  g.current_run_id IS NOT NULL
              AND  (%s::uuid IS NULL OR g.id = %s::uuid)
              AND  NOT EXISTS (
                       SELECT 1 FROM move_evals ce JOIN mistakes cm ON cm.move_eval_id = ce.id
                       WHERE ce.run_id = g.current_run_id AND ce.move_id = me.move_id
                   )
            """,
            (classifier_version, game_id, game_id),
        )
        return cur.rowcount


def puzzle_exists_by_fen(user_id: str, fen: str) -> bool:
    """Check if a puzzle already exists for this user with the same FEN."""
    try:
        with get_conn() as conn:
            row = conn.execute(
                # Bundled puzzles (course, lichess; ADR 0024) never stand in for one from a game.
                "SELECT 1 FROM puzzles WHERE (user_id = %s OR (user_id IS NULL AND source = 'own_game')) AND fen = %s LIMIT 1",
                (user_id, fen),
            ).fetchone()
        return row is not None
    except psycopg.errors.UndefinedTable:
        return False


def enqueue_job(user_id: str, game_id: str, kind: str) -> None:
    """
    Enqueue a job from the worker side (e.g., generate_puzzles after analysis).
    Idempotent: checks if a job of this kind already exists for the game.
    """
    try:
        with get_conn() as conn:
            existing = conn.execute(
                "SELECT 1 FROM analysis_jobs WHERE game_id = %s AND kind = %s LIMIT 1",
                (game_id, kind),
            ).fetchone()
            if existing:
                return
            conn.execute(
                "INSERT INTO analysis_jobs (user_id, game_id, kind, status) VALUES (%s, %s, %s, 'pending')",
                (user_id, game_id, kind),
            )
    except psycopg.errors.UndefinedTable:
        log.debug("enqueue_job: analysis_jobs table does not exist yet")

# ---------------------------------------------------------------------------
# Game metadata and move listing (used by facts.py)
# ---------------------------------------------------------------------------

def requeue_puzzles(user_id: str, game_id: str) -> None:
    """
    Queue generate_puzzles again after a full-depth run replaced a first-pass run (ADR 0021),
    unless one is already pending or running. Puzzles are deduplicated by FEN, so this only adds
    puzzles for mistakes the first pass did not find.
    """
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO analysis_jobs (user_id, game_id, kind, status)
            SELECT %s, %s, 'generate_puzzles', 'pending'
            WHERE NOT EXISTS (
                SELECT 1 FROM analysis_jobs
                WHERE game_id = %s AND kind = 'generate_puzzles' AND status IN ('pending', 'running')
            )
            """,
            (user_id, game_id, game_id),
        )


def get_game_metadata(game_id: str) -> dict[str, Any] | None:
    """Fetch game metadata for the facts package."""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT g.result, g.user_color, g.user_rating, g.opp_rating, g.opp_username,
                   g.eco, g.opening_name, g.time_class, g.time_control, g.source,
                   u.rating_band AS player_rating_band
            FROM games g JOIN users u ON u.id = g.user_id
            WHERE g.id = %s
            """,
            (game_id,),
        ).fetchone()
    return dict(row) if row else None


def fetch_moves_with_evals(game_id: str) -> list[dict[str, Any]]:
    """Fetch all moves with their evals for a game, ordered by ply."""
    try:
        with get_conn() as conn:
            rows = conn.execute(
                """
                SELECT mo.ply, mo.san, mo.color, mo.fen_before, mo.clock_ms_remaining,
                       me.classification, me.win_pct_before, me.win_pct_after, me.win_pct_loss,
                       me.best_uci, me.best_eval_cp
                FROM moves mo
                JOIN games g ON g.id = mo.game_id
                LEFT JOIN move_evals me ON me.move_id = mo.id AND me.run_id = g.current_run_id
                WHERE mo.game_id = %s
                ORDER BY mo.ply
                """,
                (game_id,),
            ).fetchall()
        return [dict(r) for r in rows]
    except psycopg.errors.UndefinedTable:
        return []


# ---------------------------------------------------------------------------
# Review functions (Phase 4+)
# ---------------------------------------------------------------------------

def get_latest_analysis_run_id(game_id: str) -> str | None:
    """The game's current analysis run (games.current_run_id), or None."""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT current_run_id FROM games WHERE id = %s AND current_run_id IS NOT NULL",
            (game_id,),
        ).fetchone()
    return str(row["current_run_id"]) if row else None


def review_exists(game_id: str, model: str, prompt_version: str) -> bool:
    """
    Check if a review with content exists for this (game, model, prompt_version).
    Rows with no review content (left by Ollama outages before F26) do not count, so the game
    still gets a real review; insert_review then replaces that empty row.
    """
    try:
        with get_conn() as conn:
            row = conn.execute(
                """
                SELECT 1 FROM game_reviews
                WHERE game_id=%s AND model=%s AND prompt_version=%s
                  AND review_json IS NOT NULL
                  AND review_json NOT IN ('null'::jsonb, '{}'::jsonb)
                LIMIT 1
                """,
                (game_id, model, prompt_version),
            ).fetchone()
        return row is not None
    except psycopg.errors.UndefinedTable:
        return False


def review_exists_for_job(job_id: str) -> bool:
    """True when this review_game job already stored its review (a retry must not write again)."""
    with get_conn() as conn:
        row = conn.execute("SELECT 1 FROM game_reviews WHERE job_id = %s", (job_id,)).fetchone()
    return row is not None


def insert_review(
    game_id: str,
    run_id: str | None,
    model: str,
    prompt_version: str,
    facts_json: dict,
    review_json: dict,
    review_text: str,
    validation_status: str,
    job_id: str | None = None,
) -> None:
    """
    Store a review as the next revision for (game, model, prompt version), so regenerating keeps
    the earlier review (ADR 0020, AGENTS rule 11). With job_id, a second insert by the same job
    (a retry) does nothing. The unique index on the revision guards against concurrent writers.
    """
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO game_reviews
                (game_id, run_id, model, prompt_version, facts_json, review_json, review_text,
                 validation_status, job_id, revision)
            SELECT %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s, %s, %s,
                   COALESCE(MAX(revision), 0) + 1
            FROM game_reviews
            WHERE game_id = %s AND model = %s AND prompt_version = %s
            ON CONFLICT (job_id) WHERE job_id IS NOT NULL DO NOTHING
            """,
            (game_id, run_id, model, prompt_version,
             json.dumps(facts_json), json.dumps(review_json), review_text, validation_status, job_id,
             game_id, model, prompt_version),
        )


def get_review(game_id: str) -> dict[str, Any] | None:
    """Fetch the most recent review for a game."""
    try:
        with get_conn() as conn:
            row = conn.execute(
                """
                SELECT id, game_id, model, prompt_version, facts_json, review_json,
                       review_text, validation_status, created_at
                FROM game_reviews
                WHERE game_id = %s
                ORDER BY created_at DESC, revision DESC LIMIT 1
                """,
                (game_id,),
            ).fetchone()
        return dict(row) if row else None
    except psycopg.errors.UndefinedTable:
        return None

# ---------------------------------------------------------------------------
# Reclassification (Phase 5+)
# ---------------------------------------------------------------------------

def fetch_mistakes_for_reclassify(game_id: str, run_id: str) -> list[dict[str, Any]]:
    """
    Fetch the mistakes of one analysis run (the run being built) with the data needed for
    classify.py.
    Includes fen_before, fen_after, played uci, best_uci, win_pct values,
    ply, clock, and time_control.
    """
    try:
        with get_conn() as conn:
            rows = conn.execute(
                """
                SELECT m.id as mistake_id,
                       mo.ply, mo.color, mo.uci as played_uci, mo.fen_before, mo.fen_after,
                       mo.clock_ms_remaining,
                       me.best_uci, me.win_pct_before, me.win_pct_after, me.win_pct_loss,
                       me.eval_before_cp,
                       g.time_control
                FROM mistakes m
                JOIN move_evals me ON m.move_eval_id = me.id
                JOIN moves mo ON me.move_id = mo.id
                JOIN games g ON m.game_id = g.id
                WHERE m.game_id = %s AND me.run_id = %s
                ORDER BY mo.ply
                """,
                (game_id, run_id),
            ).fetchall()
        return [dict(r) for r in rows]
    except psycopg.errors.UndefinedTable:
        return []


def update_mistake_type(mistake_id: str, mistake_type: str, tags: list[str], phase: str) -> None:
    """Update the type, tags, and phase columns on a mistake row."""
    with get_conn() as conn:
        conn.execute(
            "UPDATE mistakes SET type = %s, tags = %s, phase = %s WHERE id = %s",
            (mistake_type, tags, phase, mistake_id),
        )


def get_user_id_by_username(username: str) -> str | None:
    """Get a user's ID by chess.com username."""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id FROM users WHERE chesscom_username = %s",
            (username,),
        ).fetchone()
    return str(row["id"]) if row else None


# --- Rating bands and re-derivation from stored evals (ADR 0018) ---

# How many of a player's latest rated games feed users.rating_band.
RATING_BAND_SAMPLE_GAMES = 50


def refresh_rating_bands() -> int:
    """
    Refresh the users.rating_band cache: the median user_rating of the player's latest
    RATING_BAND_SAMPLE_GAMES rated rapid games, else of their latest rated games of any kind.
    Only rows whose value changes are written. Returns the number of players updated.
    """
    with get_conn() as conn:
        cur = conn.execute(
            """
            WITH ranked AS (
                SELECT user_id, user_rating, time_class = 'rapid' AS rapid,
                       row_number() OVER (PARTITION BY user_id ORDER BY played_at DESC NULLS LAST, id) AS rn_any,
                       row_number() OVER (PARTITION BY user_id, time_class = 'rapid'
                                          ORDER BY played_at DESC NULLS LAST, id) AS rn_kind
                FROM games
                WHERE user_rating IS NOT NULL
            ),
            medians AS (
                SELECT user_id,
                       percentile_disc(0.5) WITHIN GROUP (ORDER BY user_rating)
                           FILTER (WHERE rapid AND rn_kind <= %(n)s) AS rapid_median,
                       percentile_disc(0.5) WITHIN GROUP (ORDER BY user_rating)
                           FILTER (WHERE rn_any <= %(n)s) AS any_median
                FROM ranked
                GROUP BY user_id
            )
            UPDATE users u
            SET rating_band = coalesce(m.rapid_median, m.any_median)
            FROM medians m
            WHERE u.id = m.user_id
              AND u.rating_band IS DISTINCT FROM coalesce(m.rapid_median, m.any_median)
            """,
            {"n": RATING_BAND_SAMPLE_GAMES},
        )
        return cur.rowcount


def fetch_games_to_rederive(classifier_version: str, limit: int, exclude: list[str] | None = None) -> list[str]:
    """Games whose current run is done but was made by another classifier version, minus `exclude`."""
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT g.id
            FROM games g JOIN analysis_runs r ON r.id = g.current_run_id
            WHERE r.status = 'done' AND r.classifier_version IS DISTINCT FROM %s
              AND NOT (g.id = ANY(%s::uuid[]))
            ORDER BY g.played_at DESC NULLS LAST, g.id
            LIMIT %s
            """,
            (classifier_version, list(exclude or []), limit),
        ).fetchall()
    return [str(r["id"]) for r in rows]


def fetch_rederive_source(game_id: str) -> dict[str, Any] | None:
    """
    The game's current run with its stored evals and moves, in ply order, for re-derivation.
    None if the game has no current run.
    """
    with get_conn() as conn:
        run = conn.execute(
            """
            SELECT r.id, r.engine_name, r.engine_version, r.depth, r.multipv, r.classifier_version,
                   g.user_id, g.user_color, g.user_rating, g.time_control,
                   u.rating_band AS player_rating_band
            FROM games g
            JOIN analysis_runs r ON r.id = g.current_run_id
            JOIN users u ON u.id = g.user_id
            WHERE g.id = %s
            """,
            (game_id,),
        ).fetchone()
        if run is None:
            return None
        plies = conn.execute(
            """
            SELECT m.id AS move_id, m.ply, m.color, m.uci, m.fen_before, m.fen_after,
                   m.clock_ms_remaining,
                   e.eval_before_cp, e.eval_after_cp, e.mate_before, e.mate_after,
                   e.best_uci, e.best_eval_cp, e.second_best_eval_cp, e.pv_json
            FROM move_evals e JOIN moves m ON m.id = e.move_id
            WHERE e.run_id = %s
            ORDER BY m.ply
            """,
            (run["id"],),
        ).fetchall()
    return {**dict(run), "plies": [dict(p) for p in plies]}


def write_derived_run(
    game_id: str,
    source_run_id: str,
    run: dict[str, Any],
    evals: list[dict[str, Any]],
    mistakes: list[dict[str, Any]],
) -> str | None:
    """
    Write a re-derived run in one transaction: the run (done, derived_from_run_id = source), its
    evals, and its mistakes, then make it current. Nothing is written if the game's current run is
    no longer the source (a newer analysis won). Returns the new run's ID, or None.

    evals: dicts with the move_evals columns plus "key"; mistakes refer to an eval by "eval_key".
    """
    from psycopg.types.json import Jsonb

    with get_conn() as conn, conn.transaction():
        current = conn.execute(
            "SELECT current_run_id FROM games WHERE id = %s FOR UPDATE", (game_id,)
        ).fetchone()
        if current is None or str(current["current_run_id"]) != source_run_id:
            return None
        run_id = str(conn.execute(
            """
            INSERT INTO analysis_runs
                (game_id, engine_name, engine_version, depth, multipv, classifier_version,
                 rating_band, derived_from_run_id, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'running')
            RETURNING id
            """,
            (game_id, run["engine_name"], run["engine_version"], run["depth"], run["multipv"],
             run["classifier_version"], run["rating_band"], source_run_id),
        ).fetchone()["id"])
        eval_ids: dict[Any, str] = {}
        for e in evals:
            eval_ids[e["key"]] = str(conn.execute(
                """
                INSERT INTO move_evals (
                    run_id, move_id, eval_before_cp, eval_after_cp, mate_before, mate_after,
                    best_uci, best_eval_cp, second_best_eval_cp, pv_json,
                    win_pct_before, win_pct_after, win_pct_loss, classification
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id
                """,
                (run_id, e["move_id"], e["eval_before_cp"], e["eval_after_cp"], e["mate_before"],
                 e["mate_after"], e["best_uci"], e["best_eval_cp"], e["second_best_eval_cp"],
                 Jsonb(e["pv_json"]) if e["pv_json"] is not None else None,
                 e["win_pct_before"], e["win_pct_after"], e["win_pct_loss"], e["classification"]),
            ).fetchone()["id"])
        for m in mistakes:
            conn.execute(
                """
                INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, tags, phase, severity,
                                      material_swing_cp)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (game_id, m["user_id"], eval_ids[m["eval_key"]], m["kind"], m["type"], m["tags"],
                 m["phase"], m["severity"], m["material_swing_cp"]),
            )
        conn.execute("UPDATE analysis_runs SET status = 'done' WHERE id = %s", (run_id,))
        conn.execute("UPDATE games SET current_run_id = %s WHERE id = %s", (run_id, game_id))
    return run_id


# ---------------------------------------------------------------------------
# Coach (ADR 0022)
# ---------------------------------------------------------------------------

def get_coach_question(message_id: str) -> dict[str, Any] | None:
    """A player's question with its conversation's context (game and ply, or puzzle)."""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT m.id, m.thread_id, m.body, m.created_at, t.game_id, t.ply, t.puzzle_id
            FROM coach_messages m JOIN coach_threads t ON t.id = m.thread_id
            WHERE m.id = %s AND m.role = 'user'
            """,
            (message_id,),
        ).fetchone()
    return dict(row) if row else None


def coach_answer_exists(message_id: str) -> bool:
    """True once the question has its answer (a retried job then does nothing)."""
    with get_conn() as conn:
        row = conn.execute("SELECT 1 FROM coach_messages WHERE reply_to = %s", (message_id,)).fetchone()
    return row is not None


def fetch_coach_history(thread_id: str, before: Any, limit: int) -> list[dict[str, Any]]:
    """The conversation's last `limit` messages before `before`, oldest first."""
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT role, body FROM (
                SELECT role, body, created_at FROM coach_messages
                WHERE thread_id = %s AND created_at < %s
                ORDER BY created_at DESC LIMIT %s
            ) recent ORDER BY created_at
            """,
            (thread_id, before, limit),
        ).fetchall()
    return [dict(r) for r in rows]


def get_move_context(game_id: str, ply: int) -> dict[str, Any] | None:
    """
    The move at `ply` and the next one, with their evaluations from the game's current run, the
    mistake recorded for the move (if any), and the game's user colour. None if not analyzed.
    """
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT mo.ply, mo.san, mo.uci, mo.color, mo.fen_before, mo.fen_after,
                   me.classification, me.win_pct_before, me.win_pct_after, me.win_pct_loss,
                   me.best_uci, me.pv_json, mi.type AS mistake_type, mi.tags AS mistake_tags,
                   g.user_color
            FROM games g
            JOIN moves mo ON mo.game_id = g.id AND mo.ply IN (%s, %s)
            JOIN move_evals me ON me.move_id = mo.id AND me.run_id = g.current_run_id
            LEFT JOIN mistakes mi ON mi.move_eval_id = me.id
            WHERE g.id = %s
            ORDER BY mo.ply
            """,
            (ply, ply + 1, game_id),
        ).fetchall()
    by_ply = {r["ply"]: dict(r) for r in rows}
    if ply not in by_ply:
        return None
    return {"move": by_ply[ply], "next": by_ply.get(ply + 1)}


def get_puzzle_context(puzzle_id: str) -> dict[str, Any] | None:
    """A puzzle with its source mistake's move and loss, when it has one."""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT p.id, p.fen, p.side_to_move, p.solution_uci, p.themes,
                   mo.san AS source_san, mo.ply AS source_ply, me.win_pct_loss AS source_win_pct_loss
            FROM puzzles p
            LEFT JOIN mistakes mi ON mi.id = p.source_mistake_id
            LEFT JOIN move_evals me ON me.id = mi.move_eval_id
            LEFT JOIN moves mo ON mo.id = me.move_id
            WHERE p.id = %s
            """,
            (puzzle_id,),
        ).fetchone()
    return dict(row) if row else None


def insert_coach_answer(
    question_id: str,
    thread_id: str,
    body: str,
    facts_json: dict[str, Any],
    model: str,
    prompt_version: str,
    validation_status: str,
    job_id: str | None,
) -> None:
    """Store the answer to a question; a second answer to the same question is ignored."""
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO coach_messages
                (thread_id, role, body, reply_to, job_id, facts_json, model, prompt_version, validation_status)
            VALUES (%s, 'coach', %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (reply_to) WHERE reply_to IS NOT NULL DO NOTHING
            """,
            (thread_id, body, question_id, job_id, json.dumps(facts_json), model, prompt_version, validation_status),
        )
