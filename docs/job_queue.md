# Job Queue

## Why Postgres, Not a Message Broker

The job queue is implemented as a table in Postgres using `SELECT ... FOR UPDATE SKIP LOCKED`.
This avoids a dependency on Redis, RabbitMQ, or any external broker. The benefits for this
project are:

- **Simplicity.** One fewer service to run, configure, and debug.
- **Transactionality.** A worker can claim a job and write its first results in a single
  transaction. If the transaction rolls back, the job is never marked as running.
- **Debuggability.** Job state is visible in the database alongside the data it operates on.
  A simple `SELECT` shows everything.
- **Sufficient throughput.** This application analyzes chess games, not millions of events per
  second. Postgres can handle the job volume comfortably.

## Table: analysis_jobs

See `data_model.md` for the full schema. Key columns:

- `status`: `pending` → `running` → `done` | `failed`
- `locked_by`: the worker instance UUID that claimed the job
- `locked_at`: when the claim happened
- `attempts`: incremented on each claim
- `max_attempts`: default 3; after this many failures the job is not retried

## Claim Pattern

Implemented in `worker/src/worker/db.py` (`claim_job`):

```sql
UPDATE analysis_jobs
SET    status = 'running', locked_by = :instance_id, locked_at = now(),
       attempts = attempts + 1, started_at = now()
WHERE  id = (
    WITH pending AS (   -- claimable jobs with their kind priority
        SELECT id, user_id, created_at, priority, <prio(kind)> AS prio FROM analysis_jobs
        WHERE  status = 'pending' AND attempts < max_attempts AND created_at <= now()
          AND  (kind <> 'review_game' OR payload->>'on_demand' = 'true')
    ),
    served AS (         -- when each player was last served at each priority
        SELECT user_id, <prio(kind)> AS prio, max(started_at) AS last_served FROM analysis_jobs
        WHERE  started_at > now() - :fair_share_window GROUP BY 1, 2
    )
    SELECT j.id FROM pending h JOIN analysis_jobs j ON j.id = h.id
    LEFT JOIN served s ON s.user_id = h.user_id AND s.prio = h.prio
    WHERE  j.status = 'pending'
    ORDER  BY h.prio, h.priority DESC, s.last_served NULLS FIRST, h.created_at
    FOR UPDATE OF j SKIP LOCKED
    LIMIT 1
)
RETURNING *;
```

`SKIP LOCKED` means concurrent workers each get a different job, with no contention or deadlocks.

### Claim order (ADR 0014)

`k1..k4` come from `db.CLAIM_KIND_ORDER`: `coach_answer`, `review_game`, `generate_puzzles`,
`analyze_game`.

- Coach answers go first (ADR 0022): the player is waiting on the coach panel, and it is the
  shortest LLM job (a short engine search plus one short answer).

- Reviews are on demand: a job exists only because a user opened the game (or pressed
  Regenerate) and is waiting on the page, so it goes first.
- Puzzles go next because they are cheap (no engine, no LLM). Each game's puzzles appear right
  after its analysis instead of after the whole backlog.
- Within a kind, a higher `priority` goes first. Only first-pass analysis uses 1 (ADR 0021): a
  new player's most recent games are analyzed quickly, ahead of every player's backlog, but never
  ahead of a requested review or puzzles.
- Then players take turns (ADR 0017): the player served least recently goes next
  (`FAIR_SHARE_WINDOW_SECONDS`, 24 h, bounds the look-back), and each player's jobs run oldest
  first. One player's bulk sync cannot starve another player's single game. Order is a preference, never a filter: if no job of the
  first kind is pending, the next kind runs.
- Only review jobs with `"on_demand": true` in the payload are claimed. Review jobs queued
  automatically before ADR 0014 are ignored, and the job summary does not count them as pending.
- `created_at <= now()` skips jobs whose retry delay (below) has not passed yet (F18).
- This replaces the F21 review slot (`main.ClaimPolicy`, `REVIEW_EVERY_N_ANALYSES`), now removed.

## Reaper

The worker runs a reaper on startup and periodically (every 5 minutes). It resets jobs that
have been in `running` state for more than 15 minutes:

```sql
UPDATE analysis_jobs
SET    status    = 'pending',
       locked_by = null,
       locked_at = null
WHERE  status    = 'running'
  AND  locked_at < now() - interval '15 minutes';
```

This handles worker crashes without manual intervention.

## Retry Backoff

Implemented in `worker/src/worker/main.py` (`compute_retry_delay`) and `db.fail_job`. When a
handler raises an exception:

| Failed attempt | Outcome |
|---|---|
| 1 | Back to `pending` with no delay |
| 2 | Back to `pending`, delayed 5 minutes |
| 3 (= `max_attempts`) | `failed`, with `last_error` recorded |

The delay works by setting `created_at = now() + delay`, and the claim only takes jobs with
`created_at <= now()`. A side effect is that a retried job loses its original creation time. A
missing handler (`NotImplementedError`) fails immediately and is not retried.

## Job Kinds

| Kind              | Enqueued by             | Does                                          |
|-------------------|-------------------------|-----------------------------------------------|
| analyze_game      | sync / PGN upload; a first sync adds a first-pass job (`{"first_pass": true}`, priority 1) for the newest games (ADR 0021) | Runs Stockfish (first pass at `FIRST_PASS_DEPTH`), writes a new run with moves, move_evals, mistakes. A first pass skips a game that already has an analysis; a full-depth run that replaces a first pass queues `generate_puzzles` again. A re-analysis keeps the game `done` |
| generate_puzzles  | analyze_game completion | Creates puzzles from qualifying mistakes      |
| review_game       | `POST /api/games/{id}/review` or `/review/regenerate`, payload `{"on_demand": true}` (ADR 0014) | Builds facts package, calls Ollama, writes the review as the next revision with its `job_id`; a retry whose review is already stored does nothing (ADR 0020) |
| coach_answer      | `POST /api/coach/threads/{id}/messages`, payload `{"message_id": ...}` (ADR 0022) | Builds the coach facts (stored evals plus a depth-12 threat search), calls Ollama, validates, and stores one answer per question (`reply_to` is unique); a retry of an answered question does nothing |

## Idempotency

- Jobs check for existing work before writing. Re-running a completed job does not create
  duplicate rows.
- `analyze_game` is only enqueued once per game by the API (`JobService.enqueueAnalysis`).
- Re-analysis creates a new `analysis_runs` row instead of overwriting history (V12). A retried
  `analyze_game` marks the crashed attempt's run `failed` and starts a new one. A job for a game
  whose current run already has the same settings is a no-op (`chess_analysis.md`).
- Retention: `done` jobs accumulate. Cleanup is planned in Phase 7 (ADR 0002).

## Resource Constraint

On a 24 GB machine, Stockfish and Ollama should not run at the same time. The worker runs one job
at a time, so they never compute together. The remaining cost is Ollama keeping the model loaded
between jobs. Reviews are therefore limited to roughly one per `REVIEW_EVERY_N_ANALYSES`
analyses while a backlog drains, and run freely once analysis is idle.
