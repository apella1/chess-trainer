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
| `make test`   | Run all tests (API, worker, web) in containers; needs only Docker   |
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

Phase 0 ✅ [Walking skeleton](docs/plan/phase-0-walking-skeleton.md)
- Docker Compose, Flyway V1, `/api/status`, worker heartbeat, Status page

Phase 1 ✅ [Game library](docs/plan/phase-1-game-library.md)
- chess.com sync (incremental), PGN upload, games list with filters, PGN replay viewer
- Tempo branding, board themes, click-through from landing page

Phase 2 ✅ [Engine analysis](docs/plan/phase-2-engine-analysis.md)
- Stockfish depth-14 analysis, win-probability classification (Lichess formula)
- Moves, eval chart, mistake highlighting in game detail view
- Job progress indicator, clock data from PGN

Phase 3 ✅ [Puzzles from your mistakes](docs/plan/phase-3-puzzles.md)
- Quality filters (unique solution ≥15% gap, decided position exclusion, FEN dedup)
- Theme grouping, click-to-move with valid square dots, drag-and-drop
- Restart button, attempt persistence

Phase 4 ✅ [Local LLM game reviews](docs/plan/phase-4-game-reviews.md)
- Facts package → Ollama (qwen3:8b) → structured JSON review with validation
- ReviewPanel in game detail: summary, key moments, strengths, habit to fix
- Regenerate button, model/prompt version badge

Phase 5 ✅ [Level-aware weakness profile](docs/plan/phase-5-weakness-profile.md)
- Complete mistake heuristics tailored to the 1000–1400 rating band (hanging/underdefended piece, missed tactics, forks, pins, skewers, ignored threats, conversion collapse, time-pressure tagging)
- ECO dataset opening book integration to categorize openings and suppress false tactical blunder flags on book moves
- Game phase tagging (opening, middlegame, endgame) based on piece count, material, and development
- Aggregated `/api/stats/weaknesses` endpoint ranking mistakes strictly by error rate per 100 moves, with frequency percentages and severity breakdown
- Interactive Weaknesses page with ranked cards, phase filtering (All, Opening, Middlegame, Endgame), and severity breakdown
- Direct tactical drill-down: click "Train Weakness" on any weakness card to immediately launch targeted practice
- Optional Maia 1100 model comparison with graceful fallback when lc0/weights are not installed
- LLM game review regeneration incorporating rich classification tags and mistake context

### How to Demo Phase 5
1. Sync games from a chess.com account (or upload PGNs) and allow engine analysis to complete.
2. Navigate to **Weaknesses** (`http://localhost:5176/weaknesses`) in the navigation bar.
3. Review your recurring flaws ranked by error rate per 100 moves, with frequency percentages and severity breakdowns (blunders, mistakes, inaccuracies).
4. Filter by game phase (Opening, Middlegame, Endgame) using the phase filter buttons.
5. Click **Train Weakness** on any weakness card (such as Hanging Piece or Missed Fork) to immediately launch tactical training for that specific category.

Phase 6 🔄 (in progress) — [Deliberate practice loop](docs/plan/phase-6-practice-loop.md)
Phase 7 (planned) — [Unified navigation and app shell](docs/plan/phase-7-app-shell-navigation.md)
Phase 8 (planned) — [Business-grade landing page and public deployment](docs/plan/phase-8-landing-page-deployment.md)
Phase 9 (planned) — [Multi-user auth and tenant isolation](docs/plan/phase-9-multi-user.md)
Phase 10 (planned) — [Guided first-value onboarding](docs/plan/phase-10-first-value-onboarding.md)
Phase 11 (planned) — [Evidence-based improvement loop](docs/plan/phase-11-improvement-loop.md)
Phase 12 (planned) — [Extensions and ecosystem integrations](docs/plan/phase-12-extensions.md)
