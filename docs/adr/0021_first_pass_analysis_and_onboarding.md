# ADR 0021: Fast first-pass analysis and onboarding state

## Status
Accepted (2026-12-01, owner; Phase 10).

## Context
Phase 10 promises a new player their first review and first personal puzzle about two minutes
after sign-up. Today the first sync queues every game in the archive for analysis at depth 14,
multi-PV 3. On the live data a game takes a median of 16 s (90th percentile 29 s), so ten games
take about 2.7 minutes before any review can be written, and a large archive's backlog is queued
ahead of nothing in particular. Measured on the fixture games in the worker image, depth 10 takes
about 2 s per 40-ply game, against 13 s at depth 14, and finds nearly the same mistakes (7 against
6 on three fixtures).

The app also has no record of whether an account has been through onboarding, so it cannot show
a first-login wizard once and then never again.

## Decision

### 1. First sync gives the most recent games a fast first pass
- A player's **first** sync (no `synced_archives` rows yet) picks its `FIRST_PASS_GAMES` most
  recent new games (default 10). This includes players an account follows, whose first sync has
  the same problem. Later syncs are unchanged.
- Each of those games gets two `analyze_game` jobs:
  - a **first-pass** job, payload `{"first_pass": true}` and `priority = 1`;
  - the usual full-depth job (`priority = 0`), queued with the rest of the archive.
- The worker analyzes a first-pass job at `FIRST_PASS_DEPTH` (default 10) with the usual multi-PV,
  so puzzle uniqueness still works. The run records its depth like every run.
- The full-depth job later finds a current run at a different depth, creates a new run, and makes
  it current. **The first-pass run is kept** (plan decision 7, AGENTS rule 11).
- A first-pass job does nothing if the game already has a finished run, so it never replaces a
  full-depth run with a shallower one.
- While a game that already has a finished run is re-analyzed, `games.analysis_status` stays
  `done`, and stays `done` if the re-analysis fails, because the previous run is still current.
  Otherwise the game page and the review request (both gated on `done`) would go blank or fail
  for the very games the player just reached. The failed run is recorded as `failed` as before.
  This applies to every re-analysis, not only first passes.
- When a full-depth run replaces a first-pass run, the worker queues `generate_puzzles` again.
  Puzzles are deduplicated by FEN, so existing puzzles are kept and only new mistakes add puzzles.
  First-pass puzzles whose mistake disappears at full depth stay until stale-puzzle retirement
  (finding A5, Phase 10c).

### 2. Job priority (V18)
- `analysis_jobs.priority smallint NOT NULL DEFAULT 0`. The claim order becomes kind, then
  `priority DESC`, then the fair-share and age order of ADR 0017. Existing rows are 0, so the
  order of today's queue is unchanged.
- Only first-pass jobs use 1. Fair share still applies among them, so two new players take
  turns.

### 3. Onboarding state (V18)
- `accounts.onboarded_at timestamptz NULL`. The migration sets it to `created_at` for existing
  accounts (`WHERE onboarded_at IS NULL`), so nobody who already uses the app sees the wizard.
- `GET /api/auth/me` (`MeResponse`) gains `onboarded: boolean`. Registration goes to `/welcome`, and a signed-in
  account that is not onboarded is sent there from the app's home.
- `POST /api/onboarding/complete` sets it (finishing or skipping the wizard). It is idempotent.

### 4. Onboarding progress is derived, like review requests
`GET /api/onboarding` returns, for the account's own player:
- `stage`: `SYNCING` (a sync is running), `ANALYZING` (first-pass jobs pending or running),
  `READY`, `NO_GAMES` (sync done, no games), or `NO_MISTAKES` (analyzed, nothing to learn from).
- `firstPass`: `{ done, total, estimateSeconds }`. The estimate is remaining jobs × the median
  duration of the last 20 finished first-pass jobs (3 s with no history), plus what is left of a
  running one, as in ADR 0020.
- `game`: the **most instructive** analyzed game, meaning the one whose worst user mistake in the
  current run loses the most win percentage, preferring games with a puzzle. It is returned as
  `{ id, opponent, playedAt, ply, hasPuzzle }`, or null.

Nothing is stored for this; the API reads it from syncs, jobs, runs, mistakes, and puzzles. The
wizard requests the review through Phase 9c's flow, so its states, estimate, and bell are reused,
and adds nothing to the header.

### 5. Empty states use static sample data
With `NO_GAMES` or `NO_MISTAKES` the wizard explains why and offers a sample game. The sample game
is the landing page's static replay and puzzle (fixture data bundled in the web app, rule 15), so
nothing is written to the database for it.

### 6. Configuration
- `FIRST_PASS_GAMES` (API, default 10).
- `FIRST_PASS_DEPTH` (worker, default 10).
- Both go in `.env.example` and `docker-compose.yml`, with the same defaults; the worker one also
  goes in `config.py` and `docs/worker.md`.

## Rationale
- A priority column rather than a new job kind keeps one analysis handler and one claim query.
  Reading `payload` in the claim order would work, but a column is explicit and visible in the
  job summary.
- Queuing the full-depth job up front avoids a worker-side "re-enqueue" step and its idempotency
  questions; both jobs exist from the first sync and each is idempotent on its own.
- Deriving onboarding progress, like ADR 0020's request status, keeps it from drifting from the
  jobs it describes.
- Depth 10 rather than 8: nearly as fast, and closer to the full-depth result.

## Consequences
- V18 adds `analysis_jobs.priority` and `accounts.onboarded_at` (after `make backup`).
  `data_model.md`, `job_queue.md`, and `worker.md` change with it.
- New endpoints: `GET /api/onboarding` and `POST /api/onboarding/complete`. `MeResponse` gains
  `onboarded` (`api_design.md`, `web/src/types`).
- Ten games per new player are analyzed twice. That costs about 20 s of engine time per player.
- A first review may be written from a first-pass run. It stays as history; Regenerate after the
  full-depth run writes a new revision (ADR 0020).
