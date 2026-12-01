# ADR 0020: Explicit review requests, estimates, notifications, and review history

## Status
Accepted (2026-11-30, owner; Phase 9c). Amends ADR 0014.

## Context
ADR 0014 made reviews on-demand, but the request is implicit: opening a game page asks for its
review, and polling stops while the tab is hidden (ADR 0014, finding A6). The owner wants a review
to start only when asked (from the game page or "Train this game's mistakes"), with an estimate,
to keep running after the player leaves, and to be announced in the app when it is ready
(`improvement_plan.md` items 2.1, 2.4). The header's "Analyzing N" and failed-job badge are noise
for a player (2.4). Separately, regenerating a review with the same model and prompt version
overwrites the stored review (`db.insert_review`, `ON CONFLICT ... DO UPDATE`), losing history
against AGENTS rule 11 (finding A10).

## Decision

### 1. A `review_requests` table records who asked for what (V17)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| account_id | uuid NOT NULL → `accounts.id`, cascade | The requester (tenant key, ADR 0017) |
| game_id | uuid NOT NULL → `games.id`, cascade | |
| job_id | uuid NULL → `analysis_jobs.id`, `ON DELETE SET NULL` | The job that will produce the review |
| regenerate | boolean NOT NULL default false | |
| created_at | timestamptz NOT NULL default now() | |
| seen_at | timestamptz NULL | Set when the player opens or dismisses the notification |

- At most one open request per account and game: a partial unique index on
  `(account_id, game_id) WHERE seen_at IS NULL`. Asking again returns the open request.
- When a review job is already pending or running for that game (another account asked, or a
  retry), the request links to that job instead of queuing a second one.
- **Status is derived when read, never stored:** `queued` (job pending), `writing` (job running),
  `ready` or `flagged` (job done; the review's `validation_status`), `failed` (job failed, or
  done without a stored review, for example after an Ollama outage). The
  worker does not touch this table, so a status can never drift from the job it describes, and
  the claim loop and handlers are unchanged.
- Rows are kept (they are the request history); nothing deletes them.

### 2. Requests are explicit
- `POST /api/games/{gameId}/review` and `.../review/regenerate` record a request and return it:
  `{ status: EXISTS | QUEUED | PENDING, request: ReviewRequestDto | null }`. `EXISTS` (a review
  already exists, no regenerate) records nothing.
- The game page no longer requests on load. It shows **Get an AI review**; "Train this game's
  mistakes" also requests it, so the review is ready after practice.
- `GET /api/games/{gameId}/review` stays free of side effects (unchanged).

### 3. Estimates
- `estimateSeconds = (queuePosition + 1) × typical`, minus the elapsed time of a running job.
  `typical` is the median `finished_at − started_at` of the last 20 finished `review_game` jobs,
  or 60 seconds when there are none. `queuePosition` counts pending on-demand review jobs created
  before this one, plus one if any job is running.
- Shown as "about 2 minutes, 1 ahead of you". Labelled as an estimate: one worker claims jobs one
  at a time, so an analysis job already in progress can delay a review.

### 4. Notifications are the request list
- `GET /api/review-requests` returns the account's open requests and those finished in the last
  7 days that are not yet seen, newest first, each with its derived status and estimate.
- `POST /api/review-requests/{id}/seen` marks one seen (404 for another account's request).
- The header shows a bell with the count of unseen finished requests, and the activity pill
  shows only "Writing review" / "N reviews queued". The "Analyzing N" count and failed-job badge
  leave the header; they stay on the Status page and the Games page's job progress. Sync
  progress stays in the pill (the player started it).
- Polling (`src/lib/polling.ts`) runs while any request is open, from every page, including a
  hidden tab at a slower interval (amends ADR 0014's visible-only rule). With nothing open, the
  list is fetched once per page load and not polled.

### 5. Regenerating keeps history (V17, finding A10)
- `game_reviews` gains `revision integer NOT NULL default 1` and `job_id uuid NULL`.
- The unique constraint `(game_id, model, prompt_version)` is replaced by a unique index on
  `(game_id, model, prompt_version, revision)`, and a partial unique index on `job_id`.
  Existing rows keep revision 1. No column is dropped; the constraint change is additive in effect
  (every existing row satisfies the new index).
- The worker always inserts a new row with the next revision. A retried job finds its own
  `job_id` row and does nothing (idempotent, AGENTS §3.2). "Latest review" = highest revision
  with content.

## Rationale
- Deriving status from the job avoids a second state machine and needs no worker change for
  notifications; only the review insert (§5) changes in the worker.
- A table, rather than requests stored in the job payload, gives tenant-scoped queries, the
  "seen" flag, and one job shared by several requesters.
- 10b's coach answers can reuse the same pattern (request row, derived status, header list).

## Consequences
- New table `review_requests`; two new columns and a changed unique key on `game_reviews`
  (V17, after `make backup`). `data_model.md`, `api_design.md`, `job_queue.md`, `worker.md`,
  `frontend.md`, and the web types change with it.
- New endpoints: `GET /api/review-requests`, `POST /api/review-requests/{id}/seen`. Changed
  response: the two review POSTs.
- Old games are not reviewed until someone asks, as under ADR 0014.
- Reviews of a game can accumulate revisions; the UI shows the latest.
