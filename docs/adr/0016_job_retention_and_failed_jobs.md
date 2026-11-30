# ADR 0016: Job retention, failed-job retry, and stale review jobs
## Status
Accepted (2026-11-30, owner chose each option for Phase 7)
## Context
ADR 0002 left two jobs for later: clean up old `done` rows, and give the user a way to see
failed jobs. Phase 7 schedules both. In the live database `analysis_jobs` holds 17,985 `done`
rows (9.7 MB). It also holds 7,800 `review_game` jobs that were queued automatically before
ADR 0014. They stay `pending` forever, because the worker claims only reviews requested on
demand. `/api/jobs/summary` already hides them, but they are dead rows that never finish.
## Decision
- **Retention (worker).** About once an hour (`RETENTION_INTERVAL_SECONDS` in `main.py`), the
  worker deletes `done` jobs whose `finished_at` is older than `JOB_RETENTION_DAYS` (new env var,
  default 30). It deletes in batches of `RETENTION_BATCH_SIZE`. Only `status = 'done'` is ever
  deleted: `pending`, `running` and `failed` rows are never touched, so failed jobs stay visible
  and retryable. `JOB_RETENTION_DAYS=0` turns retention off. Job rows are queue bookkeeping, not
  user data. Games, analyses, puzzles, attempts, reviews and sessions are separate tables and are
  not touched.
- **Stale review jobs (V14, a data migration).** `pending` `review_game` jobs without
  `"on_demand": true` become `failed`, with `last_error = 'superseded by ADR 0014 (reviews are
  generated on demand)'` and `finished_at = now()`. Nothing is deleted, and the rows show up in
  the failed-jobs list. Flyway records that it ran. A backup is taken before it is applied to the
  live database.
- **Failed jobs (API).**
  - `GET /api/jobs/failed`: paged, newest first, optional `kind`.
  - `POST /api/jobs/{id}/retry`: only for a `failed` job (otherwise `409`). It sets `status =
    'pending'`, `attempts = 0`, and clears the lock and timing columns. `last_error` is kept until
    the next attempt overwrites it. Retrying a `review_game` job adds `"on_demand": true` to its
    payload: a retry is an explicit request, and without the flag the worker would never claim it
    (ADR 0014).
## Rationale
- Hourly batched deletes keep the table small without a new service or scheduler.
- An env var lets the owner keep history longer, or turn retention off, without a code change.
- A versioned data migration is auditable and repeatable, unlike an ad-hoc `UPDATE` against the
  live database.
## Consequences
- New env var `JOB_RETENTION_DAYS`, with the same default in `config.py`, `docker-compose.yml`,
  `.env.example` and `docs/worker.md`.
- V14 changes job rows only. `docs/data_model.md` lists it.
- `done` job history older than the retention window is gone. `analysis_runs`, `mistakes` and the
  other derived tables keep their own history and versions (V12).
