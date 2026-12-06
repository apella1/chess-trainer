# Chess Trainer: Build Plan

A personal chess training app built from your own chess.com games. This is version 3 of the plan,
written for human readers and for AI coding agents. Version 3 restructures version 2 into single
sources of truth (2026-11-29, see `project_review.md`).

## 1. How to use this document

- This document owns **product scope, the problem, design decisions, the bill of materials, and
  the phase index**. Every other fact has one owning document. The table is in AGENTS.md §4:
  tables are in `data_model.md`, endpoints in `api_design.md`, analysis rules in
  `chess_analysis.md`, review rules in `llm_reviews.md`, and so on.
- Rules for agents live only in [`AGENTS.md`](../AGENTS.md).
- Build one phase at a time. Every phase ends in a runnable app (`docker compose up`), and no phase
  depends on a later one.
- Where a doc says **verify**, check current official documentation instead of trusting memory, and
  record what you found (AGENTS rule 8).
- Do not add dependencies, tables, endpoints, env vars, job kinds, or services that are not listed
  in `docs/` without an ADR (AGENTS rule 9).

## 2. The problem

**User:** a ~1100 rapid player (range 1050–1150) on chess.com Premium. They want to improve
faster, and they also want to learn the chess software ecosystem by building the tool.

**Why existing tools fall short:**
- Engine analysis reports what a 3500-rated engine would play. At 1100, most rating loss comes
  from hanging pieces and missed 1–3 move tactics, not subtle positional errors. Raw engine output
  is mostly noise at that level.
- Generic puzzle sets are not tied to the player's own recurring mistakes.
- Feedback is numbers ("−2.4") instead of explanations.
- Nothing closes the loop: the player never learns whether practice reduces mistakes in real games.

**What the app does:**
1. Imports games from chess.com (public API), with PGN upload as a fallback.
2. Analyzes every move with Stockfish and converts evaluations into win-probability loss, so
   errors are judged sensibly.
3. Turns the user's own mistakes into solvable puzzles, with quality filters.
4. Writes a local-LLM review of an analyzed game when the user opens it, and saves it
   (on demand, ADR 0014).
5. Classifies mistakes by type and builds a weakness profile from error rates.
6. Schedules deliberate practice (spaced repetition, targeted sessions) and measures whether
   real-game error rates fall.
7. Supports multiple users, so another person can enter a username and get the same experience.

**The value loop:**

```
import games → explain level-relevant mistakes → turn recurring weaknesses into practice
           → measure whether those weaknesses fall in later real games → adjust practice
```

Progress reporting must show how much evidence it rests on, and must not claim that practice alone
caused a change.

**Success metrics:**
- Puzzle success rate stays between 70% and 80%.
- Blunder rate per 100 moves in the top weakness categories falls over 6–8 weeks of real games.
- A new user can onboard with only a username and no manual steps.

**Non-goals (for now):** playing games, writing a chess engine, mobile apps, Rust, real-time
analysis during live games, paid tiers.

## 3. Design decisions

Each decision is intentional. Changing one requires an ADR (AGENTS rule 2).

1. **Monorepo.** One repo, one `docker compose up`, one commit for cross-cutting changes. No
   submodules (ADR 0001, ADR 0005).
2. **Spring Boot owns the schema.** Only Flyway migrations in `api/` create or alter tables. The
   worker reads and writes rows but never runs DDL.
3. **Postgres is the job queue.** A table plus `SELECT ... FOR UPDATE SKIP LOCKED`. No Redis and no
   broker (ADR 0002).
4. **React talks only to Spring.** The worker and Ollama are never exposed to the browser.
5. **Ollama runs natively on the host.** Docker on macOS cannot use the Apple GPU. Containers reach
   Ollama at `http://host.docker.internal:11434` (ADR 0003).
6. **Everything is idempotent.** Games are unique on `(user_id, source, external_id)`. Re-syncing
   never duplicates. Jobs can be retried safely.
7. **Everything derived is versioned.** Analysis stores the engine name, version, depth, and
   multi-PV. Reviews store the model and prompt version. Classification will store a classifier
   version (S6). Output can always be regenerated and compared.
8. **Evaluations are stored from the mover's perspective** (ADR 0004).
9. **The LLM never computes chess facts.** It receives a structured facts package and writes
   prose. Its output is validated against that package.
10. **Level-aware by default.** Prefer error types and short tactics over deep engine lines.
11. **Only the user's moves are mistakes.** The opponent's errors become missed opportunities when
    the user failed to punish them. (Currently violated in code: F14, fixed in S6.)
12. **Tests and lint run in containers** (ADR 0006).
13. **Auth before public exposure.** No public deployment of the API before Phase 8 (ADR 0007).

## 4. Architecture

```
Browser (React/Vite, :5176)
        │  /api/*  (Vite proxy in dev)
        ▼
Spring Boot API (:8084) ──── Postgres 16 (:5432) ────  Python worker
                                                         ├── Stockfish (in the worker image)
                                                         └── Ollama (host, :11434)
```

**Pipeline for one game:**
1. The user triggers a sync. Spring fetches chess.com monthly archives, inserts new `games` rows,
   and enqueues one `analyze_game` job per new game.
2. The worker claims the job, parses the PGN, writes `moves`, runs Stockfish on each position,
   writes `move_evals`, classifies moves, and writes `mistakes`.
3. On success the worker enqueues `generate_puzzles`.
4. `generate_puzzles` creates puzzles from qualifying mistakes and missed opportunities.
5. When the user opens an analyzed game, the page calls `POST /api/games/{id}/review`, which
   enqueues an on-demand `review_game` (ADR 0014). The worker builds the facts package, calls
   Ollama, validates the JSON, and writes `game_reviews`.
6. The UI reads results through Spring and polls job progress.

Details: [`architecture_overview.md`](architecture_overview.md), [`job_queue.md`](job_queue.md),
[`worker.md`](worker.md), [`chess_analysis.md`](chess_analysis.md),
[`llm_reviews.md`](llm_reviews.md), [`frontend.md`](frontend.md).

## 5. Bill of materials

Pin versions (lockfiles: `uv.lock`, `pnpm-lock.yaml`, and Gradle plugin versions). The phase column
shows where each component entered, or will enter, the project.

| Area | Component | Role | License | Phase |
|---|---|---|---|---|
| Runtime | Docker Engine, Docker Compose v2 | Local orchestration, test toolchains | Apache-2.0 | 0 |
| Database | PostgreSQL 16 | Store and job queue | PostgreSQL | 0 |
| API | JDK 25 (Temurin), Kotlin 2.x, Gradle (Kotlin DSL) | Build and language | GPLv2+CE / Apache-2.0 | 0 |
| API | Spring Boot 4.x: webmvc, actuator, validation, data-jpa, flyway | Framework | Apache-2.0 | 0–1 |
| API | PostgreSQL JDBC, Flyway (`flyway-database-postgresql`) | DB driver, migrations | BSD-2 / Apache-2.0 | 0 |
| API | jackson-module-kotlin, kotlin-reflect, `plugin.spring`, `plugin.jpa` | Kotlin support | Apache-2.0 | 0 |
| API | spring-boot-starter-security | Sessions, CSRF, and 401 for protected routes (ADR 0017) | Apache-2.0 | 0 / 8 |
| API | spring-boot-starter-session-jdbc (Spring Session 4.1.1) | Login sessions stored in Postgres (ADR 0017) | Apache-2.0 | 8 |
| API tests | spring-boot-starter-test, Testcontainers (postgresql), MockMvc | Tests against real Postgres | MIT / EPL-2.0 | 1 |
| API quality | ktlint (Gradle plugin) | Lint | MIT | 0 |
| Frontend | React 19, TypeScript, Vite 7 | UI | MIT | 0 |
| Frontend | Tailwind CSS 4, shadcn/ui (Radix), lucide-react | Styling, accessible primitives, icons | MIT / ISC | 0 |
| Frontend | React Router, TanStack Query | Routing, server state, polling | MIT | 1 |
| Frontend | Redux Toolkit | Client-only UI state (configured, currently unused) | MIT | 1 |
| Frontend | react-chessboard, chess.js | Board, move validation, PGN replay | MIT / BSD-2 | 1 |
| Frontend | Recharts | Eval graph, trend charts | MIT | 2 |
| Frontend tests | Vitest, Testing Library, jsdom | Unit and component tests | MIT | 1 (added in S2) |
| Worker | Python 3.12, uv | Runtime, locked dependencies | PSF / MIT-Apache | 0 |
| Worker | psycopg[binary,pool] 3 | DB access | LGPL-3.0 | 0 |
| Worker | pydantic, pydantic-settings | Settings and output validation | MIT | 0 |
| Worker | python-chess | Boards, PGN, UCI engine control | GPL-3.0 | 2 |
| Worker | Stockfish (Debian package in the image) | Engine | GPL-3.0 | 2 |
| Worker | httpx | Ollama HTTP client (retries are a plain loop in `llm.py`; tenacity removed with F7) | BSD | 4 |
| Worker quality | pytest, ruff | Tests and lint | MIT | 2 |
| LLM | Ollama (host) with qwen3:8b (fallback llama3.1:8b) | Review writer | MIT / Apache-2.0 / Llama community | 4 |
| Optional | Maia weights + lc0 | Human-like move prediction | GPL-3.0 | 5 |
| Data | Lichess chess-openings (ECO names, `openings.json`, pinned commit, ADR 0019) | Opening names and book moves | CC0 | 5 |
| Data | Lichess puzzle database | Supplementary puzzles | CC0 | 12a |
| Source | chess.com Public API | Games | Read their terms | 1 |

**Not used, on purpose:** WebFlux, Redis or message brokers, Spring AI, Spring Batch, Rust, a
separate FastAPI service.

**License note:** the project is GPL-3.0-or-later (ADR 0019), which matches Stockfish and
python-chess. Every bundled component and its license is in `THIRD_PARTY_NOTICES.md`. Distributing
images later must ship or offer the source of the GPL components (Phase 9b, 12f).

## 6. Repository layout

```
chess-trainer/
├── AGENTS.md                 # rules for agents (the only copy)
├── README.md                 # quick start, make targets, build status, demos
├── Makefile                  # up/down/logs, containerized test/lint, backup, guarded clean
├── docker-compose.yml
├── .env.example
├── docs/
│   ├── plan.md               # this file
│   ├── plan/                 # one file per phase (template: project_review.md §6)
│   ├── project_review.md     # current review, stabilization workstreams S1–S6
│   ├── adr/                  # NNNN_short_title.md
│   └── *.md                  # topic docs (see AGENTS.md §4)
├── fixtures/
│   ├── pgn/                  # sample games, including one with clocks
│   └── expected/             # expected classifications (to be generated in S5)
├── api/                      # Spring Boot, package me.apella.chesstrainer
│   └── src/main/
│       ├── kotlin/me/apella/chesstrainer/
│       │   ├── ApiApplication.kt
│       │   ├── config/ common/ users/ status/ sync/ games/
│       │   └── jobs/ puzzles/ practice/ reviews/ stats/
│       └── resources/
│           ├── application.yaml
│           └── db/migration/ # V1__init.sql ... (see data_model.md)
├── worker/
│   ├── Dockerfile            # base / test / runtime stages
│   ├── pyproject.toml, uv.lock
│   ├── src/worker/           # main, config, db (ALL SQL), engine, analysis, winprob,
│   │                         # classify, eco, maia, reclassify, puzzles, facts, llm, review
│   └── tests/
└── web/
    ├── Dockerfile, vite.config.ts, package.json
    └── src/
        ├── api/              # typed clients, one file per resource
        ├── pages/ components/ hooks/ lib/ types/
        └── test/             # Vitest setup
```

Kotlin code is organized by feature, not by layer. Worker SQL lives only in `db.py`. Job
claim, complete, and fail functions also live in `db.py`; there is no separate `jobs.py`.

## 7. Local runtime

| Service | Source | Port | Notes |
|---|---|---|---|
| postgres | `postgres:16` | 5432 | Named volume `pgdata` (live data; AGENTS rule 11). Healthcheck `pg_isready` |
| api | `./api` | 8084 | Waits for a healthy postgres. Healthcheck `/actuator/health` |
| worker | `./worker` (target `runtime`) | — | Waits for a healthy postgres. Scale with `--scale worker=N` |
| web | `./web` | 5176 | Vite dev server; nginx static build in production mode (ADR 0031) |
| Ollama | host process | 11434 | Not in Compose |

Environment variables are listed in `.env.example` (the owner). Setup and commands are in
[`local_development.md`](local_development.md).

## 8. Phases

A phase is complete only when its acceptance checks pass and the app runs end to end from
`docker compose up`. Every phase file uses the template in `project_review.md` §6.

**Stabilization:** workstreams S1–S7 (all done) in
[`project_review.md`](project_review.md) §4. The owner's 2026-11-30 improvement request is
inventoried and ordered in [`improvement_plan.md`](improvement_plan.md). The owner's 2026-12-03
request (a 1000 → 2000 rapid coaching roadmap) is measured against the app, and its gaps are
ordered into Phases 13–19, in [`coaching_roadmap.md`](coaching_roadmap.md).

| Phase | File | Status |
|---|---|---|
| 0 | [Walking skeleton](plan/phase-0-walking-skeleton.md) | Done |
| 1 | [Game library](plan/phase-1-game-library.md) | Done |
| 2 | [Engine analysis and mistake flagging](plan/phase-2-engine-analysis.md) | Done (2026-11-29, after S5/S6) |
| 3 | [Puzzles from your mistakes](plan/phase-3-puzzles.md) | Done (2026-11-29, after S5/S6) |
| 4 | [Local LLM game reviews](plan/phase-4-game-reviews.md) | Done (2026-11-29, after S5 and F26) |
| 5 | [Level-aware weakness profile](plan/phase-5-weakness-profile.md) | Done |
| 6a | [Practice sessions end to end](plan/phase-6a-practice-sessions.md) | Done (2026-11-30) |
| 6b | [Difficulty calibration and timed drills](plan/phase-6b-calibration-drills.md) | Done (2026-11-30) |
| 7 | [App shell and navigation](plan/phase-7-app-shell-navigation.md) | Done (2026-11-30) |
| 8 | [Multi-user authentication and tenant isolation](plan/phase-8-multi-user-auth.md) | Done |
| 8b | [Rating-band calibration](plan/phase-8b-rating-band-calibration.md) | Done |
| 9 | [Landing page, licensing, and a complete local app](plan/phase-9-landing-page-deployment.md) | Done |
| 9b | [Production packaging and public deployment](plan/phase-9b-production-deployment.md) | Local packaging done (2026-12-02, ADR 0031); public deployment deferred (owner, 2026-11-30) |
| 9c | [Review requests and in-app notifications](plan/phase-9c-review-requests.md) | Done |
| 10 | [Guided first-value onboarding](plan/phase-10-first-value-onboarding.md) | Done |
| 10b | [AI coach and integrated analysis](plan/phase-10b-ai-coach.md) | Done (2026-12-01) |
| 10c | [Training ground](plan/phase-10c-training-ground.md) | Done (2026-12-01) |
| 11 | [Evidence-based improvement loop and recommendations](plan/phase-11-improvement-loop.md) | Done (2026-12-01) |
| 12e | [Data export and scheduled backups](plan/phase-12e-data-export-backups.md) | Done |
| 12c | [Lichess account sync](plan/phase-12c-lichess-sync.md) | Done |
| 12f | [GPL-3.0 distribution audit](plan/phase-12f-gpl-distribution-audit.md) | Done |
| 12b | [Rating-band opening explorer](plan/phase-12b-opening-explorer.md) | Done |
| 13 | [Rating-cost diagnosis and weekly report](plan/phase-13-rating-cost-diagnosis.md) | Done (2026-12-03, ADR 0033) |
| 14 | [Tactics rating and calculation training](plan/phase-14-tactics-calculation.md) | Done (2026-12-03, ADR 0034) |
| 15 | [Goals, adaptive training plan and motivation](plan/phase-15-training-plan-goals.md) | Done (2026-12-03, ADR 0035) |
| 16 | [Game review that trains](plan/phase-16-review-that-trains.md) | Done (2026-12-04, ADR 0036) |
| 17 | [Endgames and conversion](plan/phase-17-endgames-conversion.md) | Done (2026-12-04, ADR 0037) |
| 18 | [Opening repertoire trainer](plan/phase-18-opening-repertoire.md) | Done (2026-12-04, ADR 0038) |
| 19 | [Practice play against a human-like engine](plan/phase-19-practice-play.md) | Done (2026-12-05, ADR 0039) |
| 19a | [Practice play follow-ups](plan/phase-19a-practice-follow-ups.md) | Done (2026-12-05, ADR 0040) |
| 20 | [In-app user guide](plan/phase-20-user-guide.md) | Done (2026-12-05, ADR 0041) |
| 21 | [Accessibility (WCAG 2.2 AA)](plan/phase-21-accessibility.md) | Done (2026-12-05, ADR 0042) |
| 22 | [Pluggable AI models, local by default, hosted opt-in](plan/phase-22-pluggable-ai-models.md) | In progress (ADR 0043) |

## 9. Testing strategy (summary)

- **API:** Testcontainers Postgres, one base test class, fixtures for chess.com JSON. No live
  network.
- **Worker:** pytest with fixture PGNs and low-depth Stockfish for determinism. Unit tests for
  winprob, classify, and puzzle filters. LLM tests use recorded and deliberately broken outputs.
- **Web:** Vitest and Testing Library.
- **End to end:** a smoke script runs the full pipeline on a three-game fixture and asserts that
  requesting a review for each game produces one. It is planned and not yet written.

Details and commands: [`testing_strategy.md`](testing_strategy.md).

## 10. Conventions

- **Naming:** snake_case in SQL and Python, camelCase in Kotlin and TypeScript. Migrations are named
  `V{n}__snake_case_description.sql`.
- **Config:** only through environment variables, read via `application.yaml` (API) and `config.py`
  (worker). No secrets in git.
- **Errors:** the API returns the error body in `api_design.md`. The worker records `last_error` on
  jobs and never crashes the loop.
- **Logging:** structured, one line per job transition, with the job id and game id.
- **Commits:** Angular Conventional Commits, as defined in AGENTS.md rule 10.

## 11. Risks and open questions

- **chess.com terms and rate limits:** read the terms before opening the app to others (Phase 9b).
- **Puzzle quality** makes or breaks the training value. Keep the spot-check routine.
- **LLM hallucination:** the validation step is mandatory. It is currently weaker than specified
  (F7, S6).
- **Maia on arm64 containers:** unverified. It is optional by design.
- **Data integrity:** the database holds real training data. Schema changes are additive, and a
  backup is taken first (AGENTS rule 11).
- **Database choice:** Postgres rather than MySQL (JSONB, partial indexes, `FILTER`). Revisit only
  with a concrete reason.

## 12. Glossary

| Term | Meaning |
|---|---|
| FEN | Text snapshot of a position |
| SAN | Move notation such as `Nf3` |
| UCI | The protocol used to talk to Stockfish; also the move format `g1f3` |
| PV | Principal variation: the engine's best line |
| Multi-PV | Asking the engine for several best lines |
| ECO | Opening classification codes |
| Win-percentage loss | Drop in the mover's winning chances caused by a move |
| Missed opportunity | An opponent error the user failed to punish |
| Leitner box | Spaced-repetition bucket (1–5); higher boxes are reviewed less often |
