# Testing Strategy

## Principles

- Tests run without live external services. No chess.com API calls, no live Ollama, no
  network.
- Fixtures live in `fixtures/`. Fixture PGN files, chess.com JSON responses, and expected
  analysis outputs are committed to the repo.
- Tests are deterministic. Engine tests use low depth (5) and known fixture positions so
  the same classification is produced on every run.
- Tests accompany every feature change. A PR that adds a feature without tests will not
  be merged.

## API Tests (Kotlin, Spring Boot, Testcontainers)

**Framework:** JUnit 5 + Spring Boot Test + Testcontainers (PostgreSQL)  
**Location:** `api/src/test/kotlin/me/apella/chesstrainer/`

Pattern:
- One base test class `IntegrationTestBase` that starts a Testcontainers Postgres, applies
  all Flyway migrations, and exposes a `MockMvc` instance.
- Tests extend this base class.
- HTTP layer tests use `MockMvc` to call controllers and assert response shapes.
- No live chess.com network calls. The chess.com HTTP client is mocked or replaced with a
  fixture-loading implementation.

Coverage targets:
- Sync idempotency: re-syncing the same fixture response never duplicates `games` rows.
- Malformed PGN upload: returns 400 with a clear error body.
- `/api/status`: returns correctly shaped response with all fields.
- Job enqueue: sync creates one `analyze_game` job per new game.

## Worker Tests (Python, pytest)

**Framework:** pytest  
**Location:** `worker/tests/`

Test categories:

### Unit tests (no DB, no engine)

- `test_winprob.py` — centipawn to win% conversion; mate scores; boundary values.
- `test_classify.py` — mistake type detection from fixture board positions.
- `test_puzzles.py` — quality filters at their boundaries, using the constants in `puzzles.py`
  (uniqueness, decided position, FEN deduplication).
- `test_llm_validation.py` — every validation rule in `llm_reviews.md`, with a valid review and
  deliberately corrupted ones, plus the 3-call limit (F7).
- `test_user_mistakes.py`, `test_analysis_runs.py`, `test_claim_policy.py`, `test_prompt_version.py`
  — pipeline rules from the S6 fixes, with the database monkeypatched.

### Integration tests (real Stockfish, fixture PGNs, no DB)

- `test_analysis.py` — runs the real pipeline (`analysis.analyze_game`, real Stockfish at depth 5,
  multi-PV 3, database replaced in memory by `tests/fixture_analysis.py`) on every game in
  `fixtures/pgn/`, and compares each ply's classification and each recorded mistake (ply, kind,
  type) with `fixtures/expected/<name>.json`.
- Each fixture uses a **fresh Stockfish process**. A reused process keeps its hash table, so
  results depend on the previous game (F25). With a fresh process, regeneration is reproducible.
- `make test-worker` mounts `fixtures/` into the worker test image (`FIXTURES_DIR=/fixtures`).
  That image has Stockfish (S5 decision: engine tests run in the container, not on the host).
- Engine tests are marked `@pytest.mark.engine`. They always run under `make test`, because the worker
  test image includes Stockfish, and they are skipped only under `make test-local` without Stockfish.

### DB integration tests (real Postgres, via Docker)

- `test_db.py` (`@pytest.mark.db`): claim, claim order, `SKIP LOCKED`, retry delay (F18),
  exhausted jobs, reaper, and the V12 run lifecycle, all against the real schema.
- `make test-worker-db` starts a throwaway `postgres:16` on tmpfs on a private Docker network.
  It mounts the Flyway migrations read-only, runs `pytest -m db` in the worker test image with
  `TEST_DB_URL`, and removes the container and network, even when tests fail.
- The schema is built by applying the Flyway SQL files in version order as plain SQL (owner
  decision, S5). No Flyway or new dependency is involved; the trade-off is that
  `flyway_schema_history` is not exercised.
- **Safety:** the fixture refuses any database whose name does not start with
  `chess_trainer_test`, so the live `chess_trainer` database cannot be used. Each test gets a
  fresh database cloned from a migrated template, so tests never delete or truncate rows.
- Without `TEST_DB_URL` (plain `make test-worker`, `make test-local`), these tests are skipped.

## Frontend Tests (TypeScript, Vitest, Testing Library)

**Framework:** Vitest + React Testing Library  
**Location:** `web/src/**/*.test.tsx`

Coverage targets:
- API client functions: mock `fetch`, assert correct URLs and request shapes.
- Component rendering: Status page shows correct badges for ok/stale/down states.
- Puzzle board: move entry triggers attempt recording.
- Board replay: clicking moves advances the position correctly.
- **Accessibility (ADR 0042):** axe-core runs after every test on whatever it rendered
  (`src/test/setup.ts`, WCAG 2.2 A/AA rules, colour contrast off because jsdom computes no
  colours). `lib/contrast.test.ts` checks the theme tokens' contrast instead, light and dark.

## End-to-End Smoke Test

A shell script in `scripts/smoke_test.sh` that:
1. Starts the full stack with `docker compose up --build -d`
2. Waits for `/api/status` to return ok
3. Uploads a three-game fixture PGN
4. Polls `/api/jobs/summary` until all jobs are done
5. Asserts a `game_reviews` row exists for each game
6. Exits 0 on success, 1 on failure

This is run manually before declaring a phase complete, because it requires Ollama on the host.

## Verification Is Local (no CI)

By owner decision (2026-11-29), the project has **no hosted CI**. Verification happens locally with
the same containerized targets (ADR 0006), which need only Docker and Make:
- `make test`: API Testcontainers tests, worker pytest (unit + engine at low depth), web Vitest
- `make lint`: ktlint, ruff, eslint + `tsc -b`

Run both before every phase or workstream sign-off (AGENTS rule 7). Do not add a CI workflow
without asking the owner first.


## Fixtures

`fixtures/pgn/`:
- `simple_game.pgn` — Short game with one obvious blunder (`3...Nf6??`, mate next). It sits inside
  the 10-ply book window, so it is classified `book` and not flagged (F24).
- `clock_game.pgn` — Game with clock comments (`[%clk h:mm:ss]`), tests clock parsing.
- `opening_only.pgn` — Game that ends in the opening, tests early-termination handling.
- `middlegame_errors.pgn` — 42 plies; the user plays Black and makes errors after the book
  window. The fixture that exercises classification, mistake kind, and mistake type.
- `missed_recapture.pgn` — the user (White) recaptures with the wrong piece (`12.Bxe2?`, dropping
  the f4 bishop). The position before it passes the puzzle filters at production depth
  (`test_fixture_puzzle.py`, an engine test), so a fresh stack seeded with fixtures gets a real
  puzzle (finding A12).

`fixtures/expected/`:
- JSON files matching PGN fixture names, containing expected move classifications.
- Updated by running `scripts/update_fixtures.sh`, which runs `tests/fixture_analysis.py` in the
  worker test image, then reviewing the diff before committing. Each file records the engine,
  depth, multi-PV, and classifier version. The test fails with a "regenerate" message when the
  engine or classifier version changes.
