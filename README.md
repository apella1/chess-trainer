# Chess Trainer

A personal chess improvement tool that turns your chess.com games into targeted training
material. Analyzes your mistakes with Stockfish, generates puzzles from your own games,
and writes coaching reviews with a local LLM.

## Quick Start

```bash
# 1. Install prerequisites
#    - Docker Desktop (with Compose v2)
#    - Ollama: brew install ollama && ollama pull qwen3:8b

# 2. Configure environment
cp .env.example .env
# Edit .env — set DB_PASSWORD and CHESSCOM_USER_AGENT at minimum

# 3. Start everything
make up

# 4. Open the app
open http://localhost:5176
```

The Status page shows whether all services are running. The worker writes a heartbeat every
few seconds; if Ollama is reachable, that is shown too.

## Make Targets

| Command       | What it does                                                        |
|---------------|---------------------------------------------------------------------|
| `make up`     | Build and start all services                                        |
| `make down`   | Stop all services (data is kept)                                    |
| `make logs`   | Tail logs for all services                                          |
| `make test`   | Run all tests (API, worker, worker DB, web) in containers; needs only Docker |
| `make lint`   | Run all linters (ktlint, ruff, eslint + tsc) in containers          |
| `make backup` | Dump the database to `backups/`                                     |

`make help` lists every target. That includes the per-service `test-*`/`lint-*` targets and the faster
host-toolchain `test-local`/`lint-local`. See [docs/local_development.md](docs/local_development.md)
for backups, restore, and the guarded `make clean`.

## Architecture

```
Browser (React + Vite)
        │  /api/*
        ▼
Spring Boot API (port 8084)
        │
        ▼
   PostgreSQL (port 5432) ◄─── Python Worker
                                     │
                               Stockfish (in container)
                               Ollama (host, port 11434)
```

See `docs/architecture_overview.md` for details.

## Documentation

| Document | Contents |
|---|---|
| [docs/plan.md](docs/plan.md) | Shared product scope, architecture, data model, and conventions |
| [docs/plan/](docs/plan/) | Phase-by-phase deliverables, demos, and acceptance checks |
| [docs/architecture_overview.md](docs/architecture_overview.md) | System design and key decisions |
| [docs/data_model.md](docs/data_model.md) | All database tables and columns |
| [docs/api_design.md](docs/api_design.md) | API endpoints and conventions |
| [docs/job_queue.md](docs/job_queue.md) | Job queue design and retry logic |
| [docs/chess_analysis.md](docs/chess_analysis.md) | Stockfish analysis and mistake classification |
| [docs/llm_reviews.md](docs/llm_reviews.md) | LLM review pipeline and validation |
| [docs/frontend.md](docs/frontend.md) | Frontend stack and conventions |
| [docs/worker.md](docs/worker.md) | Python worker design and configuration |
| [docs/testing_strategy.md](docs/testing_strategy.md) | Testing approach per service |
| [docs/local_development.md](docs/local_development.md) | Dev environment setup |
| [docs/adr/](docs/adr/) | Architecture Decision Records |
| [docs/project_review.md](docs/project_review.md) | Current review, stabilization workstreams (S1–S6), and roadmap decisions |

## Build Status

Phase status, including open acceptance gaps, is tracked in **[docs/plan.md §8](docs/plan.md#8-phases)**.
The stabilization plan in [docs/project_review.md](docs/project_review.md) §4 (S1–S6) is done, and
Phases 0–7 are complete. Current work is [Phase 8](docs/plan/phase-8-multi-user-auth.md).

| Phase | Highlights |
|---|---|
| 0 Walking skeleton | Docker Compose, Flyway, `/api/status`, worker heartbeat, Status page |
| 1 Game library | Incremental chess.com sync, PGN upload, filtered games list, PGN replay |
| 2 Engine analysis | Stockfish analysis, win-probability classification, eval chart, mistake highlighting, clocks |
| 3 Puzzles | Quality-filtered puzzles, click-to-move and drag, hints, restart, attempts persisted |
| 4 LLM reviews | Facts package → Ollama → validated JSON review; regenerate; model/prompt tag |
| 5 Weakness profile | Mistake heuristics, ECO book, phases, rate-per-100 ranking, Train Weakness, optional Maia |
| 6a Practice sessions | Daily and focused sessions on the Train board, Leitner boxes, streak, history, falling/rising trends |
| 6b Calibration and drills | Blended difficulty (engine prior + your results) keeps new puzzles near 70–80% solved; 20 s timed drills |
| 7 App shell and navigation | Sidebar and mobile drawer, activity pill, failed-job retry, job retention, settings, links between every step |

## Demos

### Phase 0
`make up`, then open http://localhost:5176/status. Every service is green.

### Phase 1
On **Games**, enter a chess.com username and sync. Open a game and step through it.

### Phases 2–4
Wait for analysis (the job progress shows it), then open a game. The eval chart, highlighted
mistakes, and the AI review appear. Click **Regenerate** for a new review. Open **Train** to solve
puzzles from your games.

### Phase 5
1. Sync games from a chess.com account (or upload PGNs) and allow engine analysis to complete.
2. Navigate to **Weaknesses** (`http://localhost:5176/weaknesses`) in the navigation bar.
3. Review your recurring flaws ranked by error rate per 100 moves, with frequency percentages and severity breakdowns (blunders, mistakes, inaccuracies).
4. Filter by game phase (Opening, Middlegame, Endgame) using the phase filter buttons.
5. Click **Train Weakness** on any weakness card (such as Hanging Piece or Missed Fork) to immediately launch tactical training for that specific category.

### Phase 6a
1. Open **Sessions** (`http://localhost:5176/sessions`). It shows the due reviews, new puzzles,
   day streak, and Leitner box distribution.
2. Click **Start Session**, or **Focus on top weaknesses** to draw only from your top three
   weakness types. Solve some puzzles and fail some. The bar and "Puzzle n of N" show progress.
3. Finish, or click **End session**. The summary shows your score, and the session appears under
   **Recent Sessions**. Failed puzzles are back in box 1 and due again right away. Solved ones
   move up a box.
4. **Weakness Trends** shows each mistake type's rate per 100 moves by month, and whether it is
   falling.

### Phase 6b
1. On **Sessions**, under **Timed Drills**, click **Time-pressure drill**. These are puzzles from
   moves you made with little time on the clock. Each puzzle has a 20-second countdown. Let one
   run out: it shows **Time's up**, counts as a miss, and comes back in box 1. Solve another in
   time.
2. After 5 or more attempts, **Today's Practice** shows your recent success rate and whether new
   puzzles are getting easier, getting harder, or staying on target (70–80%). Over several
   sessions the rate settles in that band.

### Phase 7
1. Move between sections with the sidebar, or press `g` then `s`, `g`, `t`, `w`, `h` or `,`
   (`?` lists them). On a phone, the ☰ button opens the same list in a drawer.
2. Start a sync on **Games** and move to another page: the pill in the header keeps showing the
   sync, then the analysis it queues. When jobs fail, it shows the count. Click it to open
   **Status → Failed jobs**, read the error, and press **Retry**.
3. In a session, answer a puzzle, then click **View original game at move N**. The game opens at
   that move (Games › vs opponent › Move N). Click **Train this game's mistakes** to go back to
   training on that game.
4. On **Weaknesses**, **Start focused session** trains one mistake type. A review's habit to fix
   links to practising that game's mistakes.
5. **Settings** switches the account and sets the board theme, coordinates, sound, and dark mode.
   Done jobs older than `JOB_RETENTION_DAYS` (default 30) are deleted hourly; failed jobs are kept.
