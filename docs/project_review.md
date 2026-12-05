# Project Review and Stabilization Plan (2026-11-29)

A review of the plan, the docs, and the code as of commit `3191e35`. The goal is to get the
repository, docs, and toolchain back into agreement before finishing Phase 6. It also proposes
a cleaner, more modular roadmap for Phases 6–12.

Nothing here changes code. Each workstream below is meant to be done as its own small, reviewable
unit of work under the normal rules in `AGENTS.md`.

---

## 1. The problem (restated)

A ~1100 rapid player wants to improve faster using their own games. Generic engine output is
noise at that level. Most rating loss comes from hanging pieces and short missed tactics. The
product loop is:

```
import games → explain level-relevant mistakes → turn recurring weaknesses into practice
           → measure whether those weaknesses fall in later real games → adjust practice
```

Success metrics (from `plan.md`): puzzle success 70–80%, falling blunder rate per 100 moves in
the top weakness categories over 6–8 weeks, onboarding with only a username.

The plan describes this problem well. Most of the issues below are **drift**: the docs, the
code, and the phase files have each moved on their own since the plan was written.

---

## 2. Current state (verified)

| Phase | Built | Gaps found |
|---|---|---|
| 0 Walking skeleton | Yes | Cold checkout is broken (see F1) |
| 1 Game library | Yes | API has a sync idempotency test; no web tests |
| 2 Engine analysis | Yes | `fixtures/expected/` has no JSON files. The acceptance check "fixture games produce expected classifications" is **not met**. There is no `test_analysis.py` |
| 3 Puzzles | Yes | No `test_puzzles.py` for the quality filters |
| 4 LLM reviews | Yes | No `test_llm.py`. The acceptance check "corrupted LLM output is rejected" is **not met**. Validation is weaker than the spec (F7) |
| 5 Weakness profile | Yes | Works. Scope was expanded after the original build |
| 6 Practice loop | Partial | Leitner scheduling and trends exist. The session flow is a placeholder (`void recordMutation; // referenced by future Start Session flow` in `SessionsPage.tsx`). There is no difficulty calibration and no timed drills |

Toolchain results on this machine: worker `pytest` passes (51 tests), `ruff` is clean, web
`eslint` and `tsc -b` are clean. API tests were not run because they need JDK 25 and Docker; the
host has JDK 17 and no Gradle toolchain resolver. Stockfish is not installed on the host.

---

## 3. Findings

### Critical (blocks the "cold checkout works" rule)

**F1. `web/` is an orphaned gitlink.**
- The root repo records `web` as a submodule commit (mode 160000), but there is no `.gitmodules`.
  A fresh `git clone` produces an empty `web/`, so `docker compose up --build` fails.
- `web/`'s own remote is `react-vite-tailwind-shadcn-template.git`, not a chess-trainer repo.
- Every UI change takes two commits ("bump submodule"). That contradicts ADR 0001: "one commit
  for cross-cutting changes."
- **Recommendation:** fold `web/` into the monorepo with `git subtree add` (this keeps history) and
  record the change in an ADR.

### High (docs that agents follow are wrong)

**F2. Phase numbering conflicts across documents.**
- Auth is "Phase 7" in `api_design.md`, `data_model.md`, `SecurityConfig.kt`,
  `application.yaml`, and the BOM in `plan.md` §5. It is Phase 9 in `docs/plan/`.
- Lichess puzzles are "Phase 8" in `data_model.md` and the BOM. They are Phase 12 in `docs/plan/`.
- `/settings` is listed as a Phase 7 route in `frontend.md` and `plan.md` §11, but no phase file
  delivers a Settings page.

**F3. `plan.md` §6 describes a repo layout that does not exist.**
- `com/chesstrainer/`, `Application.kt`, `application.yml`, `docker-compose.override.yml`,
  `scripts/`, and `worker/jobs.py` all appear in the plan. The real code uses
  `me/apella/chesstrainer/`, `ApiApplication.kt`, and `application.yaml`.
- There is no override file and no `scripts/` directory. Job functions live in `db.py` and
  `main.py`.
- ADR 0002 also relies on the `jobs.py` abstraction.

**F4. `data_model.md` does not match the migrations.**
- Its migration list (V1–V6, with names) is wrong. The real migrations are V1–V11 in a different
  order.
- `puzzles.solution_uci` and `puzzles.themes` are documented as `text[]`. V8 changed them to
  `jsonb`.
- Win-percentage columns are documented as `numeric`. V5 changed them to `double precision`.
- Two tables are missing from both the plan and this doc, and neither has an ADR:
  `synced_archives` (V3) and `practice_sessions` (V11). This breaks AGENTS rule 9.

**F5. `api_design.md` describes the wrong identity mechanism and leaves out endpoints.**
- It says "an `X-User-Id` header or a default user." In reality, every endpoint takes a
  `?username=` query parameter.
- Undocumented endpoints and parameters:
  - `GET /api/users`
  - `GET /api/puzzles/themes`
  - `GET /api/puzzles/{id}/solution`
  - `GET /api/sessions` (history)
  - `phase` on `/api/stats/weaknesses`
  - `periods` on `/api/stats/trends`
- None of the documented error-body, pagination, or response shapes are checked against code.

**F6. Three documents state agent rules and conventions, and they disagree.**
- `plan.md` §15 "copy into AGENTS.md" no longer matches `AGENTS.md`.
- `plan.md` §14 says commits look like `phase-2: ...`. AGENTS.md says Angular Conventional
  Commits.
- `plan.md` §14 says migration names are kebab-case (`V3__add-puzzles.sql`). The real files use
  snake_case.
- AGENTS.md says to read `architecture_overview.md` first. `plan.md` says to read `plan.md` first.

### High (correctness bugs in built phases)

**F7. LLM validation is weaker than `llm_reviews.md` specifies.** (`worker/src/worker/llm.py`)
- The doc's rule 4 (no evaluation numbers that are not in the facts) is not implemented.
- `better_move` is never validated.
- `san` is checked against the set of all SANs, not against the SAN for that specific ply.
- There is no minimum of 1 key moment.
- Length limits are 400/600 in code but 300/500 in the doc.
- The prompt sends `best_uci` where the facts spec says "best SAN". This makes `better_move`
  impossible to validate and harder for a beginner to read.
- Tenacity's 3 retries sit inside a 3-pass loop, so one review can call Ollama up to 9 times.
  The doc says 3.

**F7 status: fixed 2026-11-29 (`64a1092`).** All five rules are implemented, with per-ply SAN and
better-move checks, best SAN in the facts, and at most 3 Ollama calls. The prompt is now `v3`.
`tenacity` was removed, since it is no longer used.

**F8. The `REVIEW_PROMPT_VERSION` default is overridden in Docker.**
- `config.py` defaults to `v2`, but `docker-compose.yml` and `.env.example` default to `v1`.
- Under Compose, reviews are stamped `v1` even though they use the v2 prompt from commit
  `8e0bf5b`. Versioning is silently wrong.

**F8 status: fixed 2026-11-29 (`1fa5c47`).** The version is the code constant
`llm.REVIEW_PROMPT_VERSION`, and the env var is gone. The 20 live reviews stamped `v1` (made by
the v2 prompt) are left as they are.

**F9. Derived-data versioning is incomplete.**
- `reclassify.py` updates `mistakes` in place with no classifier version recorded.
- That breaks plan decision 7 ("everything derived is versioned"). It also means future
  trend analysis (Phase 11) cannot tell old heuristics from new ones.

### Critical and high, found during S3 (correctness bugs in built phases)

**F14. Opponent errors are treated as the user's mistakes.** (`analysis.py`, `puzzles.py`, `facts.py`)
- `analysis.py` writes a `mistakes` row for inaccuracies and worse by **both** colours, always
  with `kind = 'mistake'`. No `missed_opportunity` row is ever produced.
- ~~Weakness and trend stats are not affected~~. **Wrong** (corrected 2026-11-29, see F23): only
  the move count filtered by colour. The mistake counts did not.
- **Review facts are affected.** The top 5 mistakes can include the opponent's moves, so the LLM
  may present the opponent's blunder as the user's key moment.
- **Puzzles are affected.** Opponent errors become puzzles in which the user plays the opponent's
  side.
- This breaks plan decision 11 and undermines Phases 3 and 4.

**F14 status: fixed 2026-11-29 (`dc39e31`, `3953326`).** No data writes were needed. A read-only
audit after a fresh backup found 0 puzzles, 0 attempts, and 0 reviews, so nothing wrong was ever
generated. The only affected data is 42,795 legacy opponent rows in `mistakes`, which every
consumer filters out. The fix also excludes inactive puzzles from the review queue.

**F21. No puzzles or reviews until the whole analysis backlog is done.** (Found during the F14
audit. The review slot was superseded 2026-11-30 by on-demand reviews, ADR 0014; puzzles still
run before analysis.)
- The claim query runs every pending `analyze_game` before any `generate_puzzles` or `review_game`.
- On 2026-11-29 there were 21,771 pending analyses, against 6,668 done.
- So the live database had **0 puzzles and 0 reviews**, and none would appear until the entire
  backlog drained. At depth 14 that could take weeks.
- `generate_puzzles` is cheap (no engine, no LLM), so it should not wait behind analysis.
- Reviews wait on purpose, so that Stockfish and Ollama do not run together (24 GB machine), but
  not behind an unbounded backlog. Phase 10 (recent games first) is related.

**F21 status: fixed 2026-11-29 (owner chose option A).** Puzzles are claimed first. Reviews get a
slot after every 5 analyses, newest first (`job_queue.md` "Claim order"). Verified with a read-only
`SELECT` of both orders against the live queue. Analysis itself still runs oldest job first; Phase
10 owns recency.

**F15. Game list paging totals ignore filters.** `GamesController` uses
`countGames(username)`, so `totalElements` and `totalPages` are wrong whenever `result`, `color`,
or `timeClass` is set.

**F15 status: fixed 2026-11-29.** `GameService.listGames` returns the filtered `Page`'s totals.
`GameListIntegrationTest` covers this.

**F16. Repeat puzzle attempts are rejected.**
- `PuzzleService.recordAttempt` throws "Puzzle already attempted" (an `IllegalStateException`,
  which surfaces as HTTP 500) on any second attempt.
- The Leitner schedule therefore never moves past the first update.
- Every due re-review fails when it is recorded, so spaced repetition (Phase 6a) cannot work.

**F16 status: fixed 2026-11-29.** The check is removed; every attempt is kept as history and moves
the schedule. Covered by `PuzzleAttemptIntegrationTest`.

**F17. `back_rank` is unreachable.** The rule requires the best move to give check, and
`missed_check` is tested earlier with that same condition, so it always matches first.

**F17 status: fixed 2026-11-29.** `back_rank` is checked before `missed_check`. The classifier
version is bumped to `3`. Existing runs keep their version and types; they change only if a game
is re-analyzed.

**F18. Retry backoff is ineffective.** The claim query never checks `created_at <= now()`, so a job
delayed for retry can be claimed again before its delay has passed.

**F18 status: fixed 2026-11-29.** The claim requires `created_at <= now()`. This mattered more after
F21: reviews are claimed newest first, so a delayed review sorted to the front and was retried at
once.

**F19. Conflicts return 500.** `GlobalExceptionHandler` has no mapping for
`IllegalStateException`. "Puzzle already attempted" and "game not analyzed yet" should return 409.

**F19 status: fixed 2026-11-29.** A new `ConflictException` maps to 409, and `ReviewService` uses it.
`IllegalStateException` deliberately stays 500, because Kotlin `check()` throws it for real bugs.

**F22. Integration tests could hit an unmigrated database.** (Found while fixing F16.) The base
class restarted the Postgres container per test class while Spring reused the cached context, so a
second class sharing that context saw an empty database. Fixed with the Testcontainers singleton
container pattern in `IntegrationTestBase`.

**F20. Analysis status and history.**
- `games.analysis_status` is never set to `failed`, so a failed analysis stays `running`.
- `clear_game_analysis` deletes the previous analysis instead of adding a new run, which conflicts
  with plan decision 7. This is related to F9.
- Two smaller gaps: `LC0_PATH` and `MAIA_WEIGHTS_PATH` are not passed through Compose, and the
  Redux store is configured but never provided.

**F9 and F20 status: fixed 2026-11-29 (V12).**
- `analysis_runs.classifier_version` (`classify.CLASSIFIER_VERSION`, `2` at the time) and
  `games.current_run_id` (backfilled).
- Re-analysis adds a run; nothing is deleted. Crashed partial runs are marked `failed`.
- `analysis_status = 'failed'` when the latest attempt fails. The previous current run stays
  readable.
- Every reader uses the current run. V12 was rehearsed on a restore of the 2026-11-29 backup:
  6,668 games backfilled in about 0.4 s, with no mismatches.
- From F20: `LC0_PATH` and `MAIA_WEIGHTS_PATH` are now passed through Compose and listed in
  `.env.example` (2026-11-29). Maia stays off in Docker until the image has lc0 and the weights
  are mounted; that is a new dependency and needs approval. Still open: the Redux store is never
  provided.

**F23. Weakness and trend stats counted the wrong mistakes.** (Found while fixing F9.)
- Weaknesses counted every `mistakes` row for the user, including legacy opponent rows.
- Trends joined each mistake against every user move in the game, multiplying counts by the
  number of moves.
- The weaknesses query also failed with no `phase` filter ("could not determine data type of
  parameter"), because the null parameter had no type.
- Measured on the 2026-11-29 backup: weakness counts were about **2x** the true values for both
  analyzed accounts (for example, `hanging_piece` 13,687 → 6,521 for dutchy_82).
- **Fixed 2026-11-29** together with F9. `AnalysisRunReadersIntegrationTest` covers all three.

**F24. Opening blunders are never flagged.** (Found in S5. **Fixed 2026-11-29, ADR 0013:** the
window forgives only losses below `OPENING_FORGIVE_BELOW`; classifier `5`.) `winprob.classify_move` treats every
move up to ply 10 (`OPENING_PLY_LIMIT`) as `book`, whatever it costs. In `fixtures/pgn/simple_game.pgn`,
`3...Nf6??` allows mate in one, but it is `book`. Early tactical blunders, which are common at
1100, are never mistakes, puzzles, or review moments. A fix changes classification, so it needs a
classifier-version bump and an owner decision (for example, keep the window only for moves that
lose less than a threshold).

**F25. Analysis depends on the previous game.** (Found in S5. **Fixed 2026-11-29:** a new
python-chess `game` token per analysis makes the engine reset with `ucinewgame`; classifier `4`.
The same commit makes `engine_version` the version parsed from the UCI name instead of the
author string.) The worker reuses one Stockfish
process for every game, and its hash table carries over. The same fixture game classified
differently depending on which game was analyzed before it (the mistake set changed at depth 5).
Phase 5's "deterministic across re-runs" check is therefore not strictly true. Fix: start each
game with `ucinewgame`, for example via python-chess `analyse(..., game=<id>)`, or clear the hash.
That is an engine-settings change, so record it on the run.

**F26. An Ollama outage was stored as a review.** (Found 2026-11-29. **Fixed the same day.**)
When all three Ollama calls failed with network errors, `generate_review` stored an empty review
as `flagged` and the job completed, so the game was never reviewed. After a Docker/host restart
left Ollama down, 124 of 154 v3 reviews were such empty rows. Now no output means
`ReviewUnavailableError`, so the claim loop retries and nothing is stored, and
`db.review_exists` ignores the old empty rows. Remediation (2026-11-30, after Ollama was
restarted): all 125 empty v3 rows were requeued with `POST /api/games/{id}/review/regenerate`
(125 × 202). Superseded the same day by ADR 0014: those jobs, like every review job queued
before it, are no longer claimed. Opening such a game now requests a real review, which replaces
its empty row (`test_db.py`, `ReviewRequestIntegrationTest`).

### Medium (toolchain and operations)

**F10. Makefile.**
- `make test` assumes a local JDK 25 and an activated Python venv. The `e0a148c` change moved
  tests off containers, so they no longer run from a clean machine.
- `make lint` and `make test` skip `web/`.
- `make migrate` runs `./gradlew` inside the runtime image, which contains only the jar. It cannot
  work.
- `make seed` is a stub.
- `make clean` (`down -v`) is still present and documented in both the README and
  `local_development.md`, even though AGENTS rule 11 forbids it.
- There is no backup target.

**F11. The worker image ignores `pyproject.toml`.**
- The Dockerfile installs dependencies without version pins.
- It uses `ghcr.io/astral-sh/uv:latest`.
- Tests run on Python 3.13 locally, but the image uses 3.12.
- `pytest-asyncio` is declared but unused.
- There is no lockfile (`uv.lock`).

**F12. Missing test infrastructure the plan promised.**
- No Vitest or Testing Library in `web/`. The BOM puts it in Phase 1.
- No `scripts/smoke_test.sh`.
- No `test_db.py` for claim, reaper, and backoff.
- No local Stockfish for `@pytest.mark.engine` tests.

**F13. Housekeeping.**
- The README says the API is on port 8080; it is on 8084.
- The app is branded "Tempo" in `web/` and in the Phase 8 file, and "Chess Trainer" everywhere
  else.
- A Redux store is configured but empty, and it is never provided to the React tree.
- Two leftover `swarm-*` worktree branches from another agent tool are still attached to this repo.
- ADR 0002 promises a cleanup job for old `analysis_jobs` rows. No phase plans it.

### Roadmap structure issues

**R1. Public deployment (Phase 8) comes before auth (Phase 9).**
- Every endpoint is open and keyed by username.
- A public deploy would expose every user's data.
- It would also let anyone queue Stockfish and LLM work for any chess.com username.
- AGENTS rule 15 tries to cover this, but the phase order still invites the mistake.

**R2. Phase 7's "contextual navigation bridges" duplicate AGENTS rule 12.**
- Rule 12 already requires bridges in every phase.
- Phase 7 should own the shell, breadcrumbs, and activity pill. It should list bridges only as an
  audit and completion pass.

**R3. Phase 6 trends and Phase 11 both measure "is the weakness declining".**
- The boundary should be explicit:
  - Phase 6 shows the raw per-batch rate.
  - Phase 11 adds baselines, sample-size gates, and practice-versus-game correlation.

**R4. Phase 10's "under two minutes to first review" conflicts with full-archive depth-14 analysis.**
- Reaching that target needs a named design decision: prioritize the most recent N games and set
  a fast first-pass depth. That decision belongs in Phase 10's deliverables.

**R5. Phase 12 bundles six unrelated features.**
- None of them depends on another.
- It should become independent, optional modules (12a–12f), each shippable on its own.

**R6. Phase files use different shapes.**
- Phases 0–4 have no goal line, dependencies, or out-of-scope section.
- Phases 7–12 have goals but no data, API, or test deltas.

---

## 4. Stabilization plan (do before finishing Phase 6)

There are six independent workstreams. Each one has its own acceptance checks, and each one should
be its own commit or small series of commits. Order: S1 → S2 → S3 → S4 (all done). After that, S5 and S6 go together: write the
failing test (S5) and then fix the bug (S6), starting with F14 and F16, which block Phase 6a.

### S1. Repository integrity — DONE (2026-11-29, merge `210f498`)

Verified: a fresh clone run as an isolated Compose project (Postgres on tmpfs) built every image.
All services reported healthy, Flyway applied V1–V11 to an empty database, `/api/status`
returned ok for the api, database, and worker, and the web app served its pages and proxied
`/api/*`. Ollama was down only because it was not running on the host. The leftover `swarm-*`
worktrees were removed on 2026-12-02 with the owner's approval: both were clean and at `d517e8c`,
already in `main`.

- Fold `web/` into the monorepo with `git subtree add --prefix=web <web-repo> main`. This keeps
  the web history.
- ADR 0005 records the decision: "web lives in the monorepo; no submodules."
- Remove the leftover `swarm-*` worktrees and branches only after confirming they hold no unmerged
  work.

**Accept when:** `git clone` into a temp dir followed by `cp .env.example .env && docker compose up --build`
brings all services healthy.

### S2. Toolchain and Make targets — DONE (2026-11-29, commits `af8f6c9`..`6dd5985`)

Verified on Docker Desktop (macOS):
- `make test` passes: API 4 tests across 3 suites (fresh `--rerun`, Testcontainers Postgres 16),
  worker 51 tests (Python 3.12.16, Stockfish 17.1 in the image), web 4 tests (Vitest).
- `make lint` passes: ktlint, ruff, eslint, `tsc -b`.
- `make backup` produced a 95 MB dump of the live database (28,449 games). `pg_restore --list`
  reads it back with data for all 15 tables.
- Not verified: `make clean`'s refusal (agent sandbox correctly blocks running it; owner should run
  `make clean` once without `CONFIRM` and see it refuse), and hosted CI, which
  was later removed at the owner's request (local verification only).

Findings for later workstreams:
- No worker test is marked `engine` yet, so Stockfish was never the reason engine tests were not
  running. Covered by S5.
- Before `--rerun`, Gradle reported cached 9-day-old test results as a pass. Any API test
  claim made before 2026-11-29 should be treated as unverified.
- The Gradle problems report (`api/build/reports/problems/`) should be reviewed for deprecations.

Original scope:
- `make test` and `make lint` cover the api, worker, **and** web, and run in containers
  (ADR 0006). `make test-local` and `make lint-local` keep the host-toolchain path.
- Add `make backup` (`pg_dump` to `backups/`, gitignored) and `make restore`.
- Fix `make migrate`. Either remove it (Flyway already runs on API startup) or run Flyway through
  the API container.
- Remove `make clean`, or rename it to something that refuses to run without an explicit typed
  confirmation. Update the README and `local_development.md` to match.
- Pin worker dependencies with `uv.lock`, install from it in the Dockerfile, pin the `uv` image
  tag, and align Python to 3.12.
- Add Vitest and Testing Library to `web/`, plus one smoke test. This needs a short ADR, or a note
  that the BOM already lists them.
- ~~Add a CI workflow.~~ Added and then removed: the owner wants local verification only.

**Accept when:** a clean machine with only Docker and Make can run `make test` and `make lint`, and
both pass.

### S3. Single sources of truth for the docs — DONE (2026-11-29, commits `5938d8a`..`dd09fae`)

Done:
- `data_model.md` is rebuilt from V1–V11 and `api_design.md` from the controllers.
- `plan.md` v3 owns scope, decisions, the BOM, the layout, and phase status (§8). All other
  content links to its owning doc. §15 is removed; the agent rules live only in AGENTS.md.
- The phase files are renamed for ADR 0007 and rewritten in the template with honest status and
  open checkboxes. Phase 6 is split into 6a and 6b, and Phase 12 into 12a–f.
- The topic docs match the code: `chess_analysis`, `worker`, `job_queue`, `frontend`,
  `architecture_overview`, and `llm_reviews`.
- The stale phase references in `SecurityConfig.kt` and `application.yaml` are fixed.
- The visible brand is renamed to Chess Trainer.
- Verified: `make lint-api` passes, and the web lint, type check, and tests pass after the rename.

While reading the code against the docs, S3 found F14–F20 (above). S6 now covers them.

Original scope:
- `plan.md`: scope, problem, decisions, BOM, and the phase index **only**.
  - Delete §15 and replace it with a link to `AGENTS.md`.
  - Fix §6 to show the real layout.
  - Fix §14 to show the real conventions.
  - Fix the phase numbers in the BOM.
- `data_model.md`: regenerate from the migrations. Add `synced_archives` and `practice_sessions`.
  Fix the column types and the migration list.
- `api_design.md`: regenerate from the controllers. Document `?username=` as the interim identity
  mechanism, and list every endpoint and parameter.
- Fix the phase-number references in `SecurityConfig.kt`, `application.yaml`, `frontend.md`, and
  `data_model.md`.
- Fix the README port and the brand-name inconsistency. Choose either "Tempo" or "Chess Trainer"
  as the product name.
- Rewrite every phase file in the template in §6 below.

**Accept when:** a grep for phase numbers and the table and endpoint lists match the code. Each fact
lives in exactly one document.

### S4. Retroactive ADRs for decisions already made — DONE (2026-11-29)

Written: ADRs 0008–0012. ADR 0002 got a dated note (no `jobs.py`; retention in Phase 7; F18).
ADR 0012 found a provenance gap: `openings.json` has 114 openings of unrecorded origin, not the
full Lichess dataset the plan names. Regenerating it from the source is a follow-up and needs a
versioned re-classification (F9).

Original scope:
- ADR 0008: `?username=` query parameter as interim identity until auth (Phase 8 in the new order).
- ADR 0009: `synced_archives` incremental sync.
- ADR 0010: `practice_sessions` table.
- ADR 0011: JSONB instead of `text[]` for puzzle arrays (Hibernate mapping).
- ADR 0012: ECO opening data (Lichess `chess-openings`, CC0) bundled as `openings.json`, and Maia
  as optional.

**Accept when:** every table, dependency, and service in the code is either in `plan.md` or covered
by an ADR.

### S5. Test debt for the completed phases — DONE (2026-11-29), one Phase 4 check open

Added: `test_analysis.py` with real Stockfish against `fixtures/expected/` (plus the new fixture
`middlegame_errors.pgn` and `scripts/update_fixtures.sh`), `test_puzzles.py`, `test_db.py` with
`make test-worker-db` (throwaway Postgres; owner chose plain-SQL schema setup),
`PgnUploadIntegrationTest`, and `test_clocks.py`. Engine tests run in the worker container.
Found along the way: F24 (opening blunders never flagged) and F25 (analysis depends on the
previous game).
The acceptance checks for Phases 1–3 all pass. Phase 4's "every analyzed game has a stored
review" is still open: reviews are throttled to one per 5 analyses (F21), so coverage arrives only
as the backlog drains. That is operational, not a code gap.
Verified from a clean clone: `make test`, `make lint`, and a cold `docker compose up --build`
(isolated project, tmpfs, no ports).

Original scope:
- Generate `fixtures/expected/*.json` at depth 5 and add `test_analysis.py` (engine-marked) to
  close Phase 2.
- Add `test_puzzles.py` for the uniqueness, decided-position, and dedup filters (Phase 3).
- ~~Add `test_llm.py`~~: done in S6 as `test_llm_validation.py` (F7).
- Add `test_db.py` (db-marked) for the claim, reaper, and backoff behaviour.
- Install Stockfish locally or run engine tests in the worker container. Document which one.

**Accept when:** the acceptance checks for Phases 2–4 pass as written.

### S6. Correctness fixes in built code — DONE (2026-11-29)

All items below are fixed, each with a test that fails without the fix. Found and fixed along the
way: F21 (pipeline priority), F22 (integration test database), F23 (stats counted the wrong
mistakes). V12 was applied to the live database after a backup. Still open, not part of S6: the
Redux store is configured but never provided; Maia in Docker needs approval for lc0 in the image.

In priority order. Fixes that touch live data use additive migrations and take a backup first
(AGENTS rule 11).

0. **F21: per-game pipeline priority.** **Done** (2026-11-29, option A).
1. **F14: only the user's moves are mistakes.** **Done** (`dc39e31`, `3953326`; no data writes were
   needed).
   - Write `kind = 'mistake'` only for the user's colour.
   - Write `missed_opportunity` for the user's move after an opponent error that the user failed
     to punish.
   - Filter facts and puzzles by user colour.
   - Existing rows: deactivate the wrong puzzles (`active = false`) instead of deleting them,
     and re-derive mistakes through versioned re-analysis.
2. **F16 and F19: allow repeat attempts and map conflicts to 409.** **Done** (2026-11-29).
3. **F9 and F20: version derived data.** **Done** (2026-11-29, V12), together with F23.
4. **F7: LLM validation to spec.** **Done** (2026-11-29).
5. **F8:** take `REVIEW_PROMPT_VERSION` from a single source. **Done** (2026-11-29). **F18:** add the `created_at <= now()`
   check to the claim. **Done** (2026-11-29).

6. **F15:** filtered paging totals. **F17:** check `back_rank` before `missed_check`. Pass the LC0
   and MAIA variables through Compose. **Done** (2026-11-29).

**Accept when:** each fix has a test that fails before the fix and passes after it, and the live
database survives every migration intact (backup taken, row counts checked).

### S7. UX defects and shared components — DONE (2026-11-30)

From the owner's feedback after Phase 9; inventory and history in
[`improvement_plan.md`](improvement_plan.md). Web only: no tables, endpoints, or job kinds.

1. **1.1 / A2: "Home" looks like a sign-out.** The app logo links to `/`, the public landing
   page, which shows Sign in / Get started. Signed in, the logo goes to `/sessions`; `/`, `/login`,
   and `/register` redirect a signed-in browser to the app. As built, the redirect reads the local
   sign-in hint, because a public page may not call the API (AGENTS rule 15); `RequireAuth` then
   checks `/api/auth/me` and clears a stale hint, so an expired session ends on the sign-in form
   without a loop. The session is only lost on expiry (14 days) or sign-out.
2. **1.5: hints show only the piece.** `PuzzleBoard` highlights the from-square only, in Train,
   sessions, and drills. (A server-side hint that keeps the move out of the browser, A1, is
   Phase 10b.)
3. **1.2 / A7 / A8: keyboard move navigation.** One hook, used by the game view and the landing
   replay: ←/→ previous/next move, ↑/↓ first/last. Ignored while typing in a field or when a
   modifier is held; the shortcut list in the help dialog is updated.
4. **1.3 / A3: app dialogs.** A shared `ConfirmDialog` on the native `<dialog>` the app already
   uses (`useModal`, moved to `hooks/`), so no new dependency. Replaces `window.confirm` for
   unfollow and asks before regenerating a review, which replaces the visible one (finding A10).
   Sign-out is not confirmed: it loses nothing.
5. **1.4 / A3: one button hierarchy.** Shared `Button` variants (primary, secondary, ghost,
   destructive) and sizes; each view has at most one primary action. Replaces the 8 hand-written
   primary-button class strings.
6. **A4:** correct the eval chart legend direction.

**Result:** done 2026-11-30; see the history in [`improvement_plan.md`](improvement_plan.md).

**Accept when:** each defect has a test that fails before the fix; no `window.confirm` or
`window.alert` remains; every primary action uses the shared `Button`; `make test`, `make lint`,
and a browser check of the game view, Players, and Train pass.

---

## 5. Roadmap (Phases 6–12): applied in S3; see `plan.md` §8

| # | Phase | Change from the current plan |
|---|---|---|
| 6a | Practice sessions, end to end | Split from 6. A real Start Session flow over the daily queue, recording, and history. Removes the placeholder |
| 6b | Calibration and timed drills | Split from 6. Targets 70–80% success and adds `time_pressure` drills with a countdown |
| 7 | App shell and navigation | Bridges become an audit task, not a new feature (R2). Adds a Settings page so `/settings` exists |
| 8 | **Auth and tenant isolation** | Was 9. Moved before public deployment (R1) |
| 9 | **Landing page and production deployment** | Was 8. The demo widget uses static fixture data only |
| 10 | First-value onboarding | Adds "recent N games first" and a fast first-pass depth (R4) |
| 11 | Evidence-based improvement loop | Explicitly builds on the 6b trends (R3) |
| 12a–f | Optional extensions | One file each: Lichess puzzles, opening explorer, Lichess sync, LLM puzzle hints, export and backup, GPL audit (R5) |

Ops items that need a home: an `analysis_jobs` retention job (ADR 0002) and a
`/api/jobs` failed-job view. I suggest putting them in Phase 7, since they feed the activity pill.

---

## 6. Phase file template

Every `docs/plan/phase-*.md` should use this shape so an agent can scope a task without guessing:

```markdown
# Phase N: <name>

**Goal:** one sentence on the user value.
**Depends on:** phases / workstreams that must be complete.
**Status:** planned | in progress | done (date, commit)

## Deliverables
- Grouped by layer: DB (migrations), Worker (jobs/modules), API (endpoints), Web (pages/components).

## Out of scope
- Things a reader might assume are included but are not.

## Contract changes
- New/changed tables, endpoints, DTOs, env vars, job kinds. Each must be reflected in
  data_model.md / api_design.md / .env.example in the same change.

## Tests
- Named test files and what they prove.

## User guide
- Guide topics (`web/src/guide/`) added or changed, and why (AGENTS.md rule 16). "None" only
  when nothing a user sees changes.

## Demo
- Step-by-step, copied into the README when the phase is done.

## Acceptance checks
- Observable, binary checks. Each one maps to a test or a demo step.
```

---

## 7. Decisions (resolved 2026-11-29)

| # | Question | Decision | Recorded in |
|---|---|---|---|
| 1 | web submodule (F1) | Fold `web/` into the monorepo with a subtree merge that keeps its history | ADR 0005 |
| 2 | Phase order (R1) | Auth and tenant isolation become Phase 8, ahead of the landing page and public deployment (now Phase 9). Phase files are renamed in S3 | ADR 0007 |
| 3 | Product name (F13) | **Chess Trainer**. The user-visible "Tempo" strings in `web/src/lib/brand.ts`, `package.json`, and the Phase 8 file are renamed in S3. The `tempo-*` localStorage keys stay as they are, so existing browser preferences survive | This table |
| 4 | Test execution (S2) | `make test` and `make lint` run in containers (canonical; needs only Docker and Make). `make test-local` and `make lint-local` keep the faster host-toolchain path from `e0a148c` | ADR 0006 |
| 5 | LLM length limits (F7) | Code values win: `summary` ≤ 600, `key_moments[].lesson` ≤ 400, `key_moments[].what_happened` ≤ 400 characters. Existing `ok` reviews were validated against these limits, so tightening them would retroactively contradict stored data. `llm_reviews.md` is updated. The other F7 gaps are still S6 work | `llm_reviews.md` |
