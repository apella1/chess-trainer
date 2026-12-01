"""
Worker entrypoint.

Responsibilities:
1. Run the reaper on startup (reset stale running jobs).
2. Start the heartbeat thread (writes service_heartbeats every WORKER_POLL_SECONDS).
3. Run the main claim loop indefinitely.

Job handlers are dispatched by job kind. In Phase 0, no job kinds are handled yet —
the worker loops, writes heartbeats, checks Ollama, and sleeps.
"""

import logging
import socket
import threading
import time
from typing import Any

import httpx

from worker.config import settings
from worker.db import (
    claim_job,
    complete_job,
    delete_old_done_jobs,
    fail_job,
    reset_stale_jobs,
    upsert_heartbeat,
)
from worker.engine import EngineWrapper

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
log = logging.getLogger(__name__)

def get_instance_id() -> str:
    """Return a stable identifier for this worker process."""
    if settings.worker_instance_id:
        return settings.worker_instance_id
    return socket.gethostname()


def check_ollama_reachable(url: str) -> bool:
    """Check whether Ollama is reachable by hitting its version endpoint."""
    try:
        response = httpx.get(f"{url}/api/version", timeout=3.0)
        return response.status_code == 200
    except Exception:
        return False


def check_ollama_model_ready(url: str, model: str) -> bool:
    """
    Check whether the configured model is fully downloaded and available.

    Hits GET /api/tags and looks for the model name in the response.
    A model that is still downloading will not appear in this list.
    Returns False if Ollama is unreachable.
    """
    try:
        response = httpx.get(f"{url}/api/tags", timeout=5.0)
        if response.status_code != 200:
            return False
        data = response.json()
        available = [m.get("name", "") for m in data.get("models", [])]
        # Ollama model names may or may not include a tag (e.g. "qwen3:8b" or "qwen3")
        # Match if the configured name is a prefix of any available name
        return any(name == model or name.startswith(model.split(":")[0] + ":") and model in name
                   for name in available)
    except Exception:
        return False


def heartbeat_loop(instance_id: str, stop_event: threading.Event) -> None:
    """
    Background thread: write a heartbeat row every WORKER_POLL_SECONDS.

    Reports three Ollama-related facts in the details payload:
    - ollamaReachable: Ollama server is up (/api/version returns 200)
    - ollamaModelReady: the configured model is fully downloaded (/api/tags)
    - ollamaModel: the model name being checked (for display)

    Handles UndefinedTable gracefully: if the service_heartbeats table does not
    exist yet (Flyway has not finished migrating), the error is logged at debug
    level and the thread retries on the next cycle. This covers the startup race
    where the worker starts before the API has run migrations.
    """
    while not stop_event.is_set():
        ollama_reachable = check_ollama_reachable(settings.ollama_url)
        ollama_model_ready = (
            check_ollama_model_ready(settings.ollama_url, settings.ollama_model)
            if ollama_reachable
            else False
        )

        details: dict[str, Any] = {
            "ollamaReachable": ollama_reachable,
            "ollamaModelReady": ollama_model_ready,
            "ollamaModel": settings.ollama_model,
        }

        try:
            upsert_heartbeat(instance_id, details)
        except Exception as exc:
            # UndefinedTable is expected during startup if the worker starts
            # before the API has finished running Flyway migrations. Log at
            # debug level so it doesn't spam the logs; the next cycle will retry.
            exc_msg = str(exc)
            if "does not exist" in exc_msg:
                log.debug("Heartbeat skipped: schema not ready yet (Flyway may still be running)")
            else:
                log.error("Failed to write heartbeat: %s", exc)

        if ollama_reachable and not ollama_model_ready:
            log.info("Ollama is up but model '%s' is not ready yet (still downloading?)", settings.ollama_model)

        stop_event.wait(timeout=settings.worker_poll_seconds)


def dispatch_job(job: dict[str, Any], engine: EngineWrapper) -> None:
    """
    Dispatch a claimed job to the appropriate handler based on kind.
    """
    kind = job["kind"]
    job_id = str(job["id"])

    log.info("Processing job %s kind=%s", job_id, kind)

    if kind == "analyze_game":
        from worker.analysis import analyze_game
        analyze_game(job, engine)
        return

    if kind == "generate_puzzles":
        from worker.puzzles import generate_puzzles
        generate_puzzles(job)
        return

    if kind == "review_game":
        from worker.review import review_game
        review_game(job)
        return

    if kind == "coach_answer":
        from worker.coach import answer_question
        answer_question(job, engine)
        return

    raise NotImplementedError(f"No handler registered for job kind: {kind!r}")


def compute_retry_delay(attempts: int) -> int:
    """Return retry delay in seconds based on attempt count."""
    delays = {1: 0, 2: 300, 3: 1800}
    return delays.get(attempts, 1800)


# Job retention (ADR 0016): how often to run it, and how many rows one DELETE removes.
RETENTION_INTERVAL_SECONDS = 3600
RETENTION_BATCH_SIZE = 1000


class JobRetention:
    """
    Deletes done jobs older than settings.job_retention_days, at most once per
    RETENTION_INTERVAL_SECONDS, in batches. Never raises, so the claim loop never crashes.
    """

    def __init__(self, clock=time.monotonic) -> None:
        self._clock = clock
        self._next_run = 0.0

    def run_if_due(self) -> int:
        now = self._clock()
        if now < self._next_run:
            return 0
        self._next_run = now + RETENTION_INTERVAL_SECONDS
        days = settings.job_retention_days
        if days <= 0:
            return 0
        total = 0
        try:
            while True:
                deleted = delete_old_done_jobs(days, RETENTION_BATCH_SIZE)
                total += deleted
                if deleted < RETENTION_BATCH_SIZE:
                    break
            if total:
                log.info("Job retention: deleted %d done job(s) older than %d day(s)", total, days)
        except Exception as exc:
            log.warning("Job retention failed: %s (retrying in %ds)", exc, RETENTION_INTERVAL_SECONDS)
        return total


# Seconds between attempts of a failed difficulty backfill (for example, before V13 is applied).
BACKFILL_RETRY_SECONDS = 30


class DifficultyBackfill:
    """
    Runs puzzles.backfill_difficulty_priors() once per process, retrying every
    BACKFILL_RETRY_SECONDS after a failure. Never raises, so the claim loop never crashes.
    """

    def __init__(self, clock=time.monotonic) -> None:
        self._clock = clock
        self.done = False
        self._next_try = 0.0

    def run_if_due(self) -> None:
        if self.done or self._clock() < self._next_try:
            return
        try:
            from worker.puzzles import DIFFICULTY_VERSION, backfill_difficulty_priors

            updated = backfill_difficulty_priors()
            self.done = True
            log.info("Difficulty backfill: %d puzzle(s) updated to version %s", updated, DIFFICULTY_VERSION)
        except Exception as exc:
            self._next_try = self._clock() + BACKFILL_RETRY_SECONDS
            log.warning("Difficulty backfill failed: %s (retrying in %ds)", exc, BACKFILL_RETRY_SECONDS)


# Seconds of re-derivation per call of ClassifierUpgrade.run_if_due (ADR 0018).
UPGRADE_TIME_BUDGET_SECONDS = 5.0


class ClassifierUpgrade:
    """
    Brings existing games to the current classifier version without the engine (ADR 0018):
    refreshes the users.rating_band cache once, then re-derives batches of REDERIVE_BATCH_SIZE
    games from their stored evals for up to UPGRADE_TIME_BUDGET_SECONDS per call, until none are
    left. Runs in its own thread (run_until_done), beside the claim loop, because it never needs
    the engine. Never raises; a failure is retried after BACKFILL_RETRY_SECONDS.
    """

    def __init__(self, clock=time.monotonic) -> None:
        self._clock = clock
        self.done = False
        self._bands_refreshed = False
        self._next_try = 0.0
        self._skipped: set[str] = set()
        self._created = 0

    def run_if_due(self) -> int:
        if self.done or self._clock() < self._next_try:
            return 0
        try:
            from worker import db
            from worker.classify import CLASSIFIER_VERSION
            from worker.derive import REDERIVE_BATCH_SIZE, rederive_batch

            if not self._bands_refreshed:
                updated = db.refresh_rating_bands()
                self._bands_refreshed = True
                log.info("Rating bands: %d player(s) updated", updated)
            deadline = self._clock() + UPGRADE_TIME_BUDGET_SECONDS
            created_now = 0
            while True:
                fetched, created = rederive_batch(REDERIVE_BATCH_SIZE, self._skipped)
                created_now += created
                self._created += created
                if fetched < REDERIVE_BATCH_SIZE:
                    # Every game is on the current version: retire puzzles whose move is no
                    # longer an error (ADR 0025).
                    retired = db.retire_stale_puzzles(CLASSIFIER_VERSION)
                    log.info("Retired %d puzzle(s) that are no longer errors under classifier %s", retired, CLASSIFIER_VERSION)
                    self.done = True
                    log.info(
                        "Classifier upgrade to version %s finished: %d game(s) re-derived, %d skipped after errors",
                        CLASSIFIER_VERSION, self._created, len(self._skipped),
                    )
                    break
                if self._clock() >= deadline:
                    break
            return created_now
        except Exception as exc:
            self._next_try = self._clock() + BACKFILL_RETRY_SECONDS
            log.warning("Classifier upgrade failed: %s (retrying in %ds)", exc, BACKFILL_RETRY_SECONDS)
            return 0

    def run_until_done(self, stop_event: threading.Event) -> None:
        """Thread body: call run_if_due until done or stopped, waiting out retry delays."""
        while not self.done and not stop_event.is_set():
            self.run_if_due()
            if not self.done and self._clock() < self._next_try:
                stop_event.wait(self._next_try - self._clock())


def main() -> None:
    instance_id = get_instance_id()
    log.info("Worker starting. instance=%s", instance_id)

    # Start the heartbeat thread FIRST so the worker is visible on the status
    # page immediately, even before the schema is fully ready.
    stop_event = threading.Event()
    hb_thread = threading.Thread(
        target=heartbeat_loop,
        args=(instance_id, stop_event),
        daemon=True,
        name="heartbeat",
    )
    hb_thread.start()
    log.info("Heartbeat thread started")

    # Start the Stockfish engine
    engine = EngineWrapper()
    try:
        engine.start()
    except Exception as exc:
        log.error("Failed to start Stockfish: %s. Analysis jobs will fail until fixed.", exc)

    # Run the reaper after the heartbeat is running.
    reset_count = reset_stale_jobs()
    log.info("Reaper: reset %d stale job(s) on startup", reset_count)

    # Versioned difficulty-prior backfill (ADR 0015). Retried from the loop until it succeeds,
    # because on a cold start or an upgrade the worker can come up before Flyway has migrated.
    backfill = DifficultyBackfill()
    backfill.run_if_due()
    retention = JobRetention()
    # Rating bands and re-derivation of older runs (ADR 0018), beside the claim loop.
    upgrade = ClassifierUpgrade()
    threading.Thread(
        target=upgrade.run_until_done, args=(stop_event,), daemon=True, name="classifier-upgrade"
    ).start()

    # Main claim loop
    log.info("Entering claim loop (poll every %ds)", settings.worker_poll_seconds)
    try:
        while True:
            backfill.run_if_due()
            retention.run_if_due()
            try:
                job = claim_job(instance_id)
            except Exception as exc:
                log.error("Error claiming job: %s", exc)
                time.sleep(settings.worker_poll_seconds)
                continue

            if job is None:
                time.sleep(settings.worker_poll_seconds)
                continue

            job_id = str(job["id"])
            log.info("Claimed job id=%s kind=%s attempt=%d", job_id, job["kind"], job["attempts"])

            try:
                dispatch_job(job, engine)
                complete_job(job_id)
                log.info("Completed job id=%s kind=%s", job_id, job["kind"])
            except NotImplementedError as exc:
                # Expected in Phase 0: no handlers yet. Fail without retry.
                log.warning("No handler for job id=%s: %s", job_id, exc)
                fail_job(job_id, str(exc))
            except Exception as exc:
                log.error("Job id=%s failed: %s", job_id, exc, exc_info=True)
                delay = compute_retry_delay(job["attempts"])
                max_attempts = job.get("max_attempts", 3)
                if job["attempts"] >= max_attempts:
                    fail_job(job_id, str(exc))
                    log.error("Job id=%s exhausted retries, marked failed", job_id)
                else:
                    fail_job(job_id, str(exc), retry_after_seconds=delay)
                    log.info("Job id=%s will retry after %ds", job_id, delay)

    except KeyboardInterrupt:
        log.info("Worker shutting down")
    finally:
        stop_event.set()
        hb_thread.join(timeout=5)
        engine.stop()
        log.info("Worker stopped")


if __name__ == "__main__":
    main()
