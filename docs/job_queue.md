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
    SELECT id FROM analysis_jobs
    WHERE  status = 'pending' AND attempts < max_attempts AND created_at <= now()
    ORDER  BY CASE kind WHEN :k1 THEN 1 WHEN :k2 THEN 2 WHEN :k3 THEN 3 ELSE 4 END,
              CASE WHEN kind = 'review_game' THEN created_at END DESC NULLS LAST,
              created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
RETURNING *;
```

`SKIP LOCKED` means concurrent workers each get a different job, with no contention or deadlocks.

### Claim order (F21)

`k1..k3` come from `db.CLAIM_KIND_ORDER`:

| Mode | Order | When |
|---|---|---|
| `normal` | `generate_puzzles`, `analyze_game`, `review_game` | Default |
| `review_slot` | `review_game`, `generate_puzzles`, `analyze_game` | After every `REVIEW_EVERY_N_ANALYSES` (5, in `main.py`) claimed analyses |

- Puzzles go first because they are cheap (no engine, no LLM). Each game's puzzles appear right
  after its analysis instead of after the whole backlog.
- Within a kind, jobs run oldest first, except reviews, which run **newest first**. Recently
  analyzed games are reviewed before an old backlog.
- The counter (`main.ClaimPolicy`) lives in memory and resets when the worker restarts. Order is a
  preference, never a filter: if no job of the preferred kind is pending, the next kind runs.
- `created_at <= now()` skips jobs whose retry delay (below) has not passed yet (F18).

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
| analyze_game      | sync / PGN upload       | Runs Stockfish, writes moves, move_evals, mistakes |
| generate_puzzles  | analyze_game completion | Creates puzzles from qualifying mistakes      |
| review_game       | analyze_game completion | Builds facts package, calls Ollama, writes review |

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
