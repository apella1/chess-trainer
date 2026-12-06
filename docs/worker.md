# Worker

## Overview

The worker is a Python process that runs the computationally intensive parts of the pipeline:
Stockfish analysis, puzzle generation, and LLM review requests. It is intentionally separate
from the Spring API so it can be scaled independently and so its heavy dependencies
(Stockfish, python-chess, Ollama client) do not touch the API container.

## Technology

Exact versions are locked in `worker/uv.lock` and installed with `uv sync --frozen` (S2).

| Library               | Role                                          |
|-----------------------|-----------------------------------------------|
| Python 3.12           | Runtime (`.python-version`; image `python:3.12-slim-trixie`) |
| psycopg[binary,pool] 3 | PostgreSQL driver and pool                   |
| python-chess          | PGN parsing, board state, UCI engine control  |
| pydantic, pydantic-settings | Settings and output validation          |
| httpx                 | Ollama HTTP client                            |
| pytest, ruff          | Tests and lint (dev extra)                    |

## Source Layout

```
worker/
├── Dockerfile        — base / test / runtime stages (ADR 0006)
├── pyproject.toml, uv.lock, .python-version
└── src/worker/
    ├── main.py       — entrypoint: heartbeat thread, reaper, claim loop, dispatch, retry policy
    ├── healthcheck.py — container healthcheck: this instance's heartbeat is fresh
    ├── config.py     — env-based settings (pydantic-settings); the only place defaults live
    ├── db.py         — ALL SQL, including job claim/complete/fail/reap (there is no jobs.py)
    ├── engine.py     — Stockfish UCI wrapper
    ├── engine_server.py — the engine service (ADR 0037): stdlib HTTP, a Stockfish pool, `GET /health`, `POST /playout/move`, `POST /line`
    ├── playout.py    — play-out facts for one move: legality, game over, the player's score, the engine's reply, material facts
    ├── lines.py      — line facts (ADR 0038): UCI, SAN and positions of a line, and engine checks of one colour's moves
    ├── analysis.py   — per-game analysis pipeline
    ├── winprob.py    — centipawn → win%, classification thresholds
    ├── classify.py   — mistake types, tags, phases
    ├── eco.py        — ECO opening book (data/openings.json)
    ├── maia.py       — optional Maia/lc0 comparison
    ├── reclassify.py — re-runs classification on a game's mistakes
    ├── puzzles.py    — puzzle generation and quality filters
    ├── facts.py      — facts package for reviews
    ├── llm.py        — Ollama client, review and coach prompts, output schemas, validation
    ├── review.py     — review pipeline
    └── coach.py      — coach facts (lines, threat, hanging pieces, material) and the coach_answer job (ADR 0022)
```

**Rule:** all SQL lives in `db.py`. Other modules call `db.py` functions, so their logic can be
tested by mocking `db.py`.

## Main Loop

```
startup:
  run reaper (reset stale running jobs)
  backfill difficulty_prior for puzzles not on puzzles.DIFFICULTY_VERSION (ADR 0015;
    batches of 500, idempotent). On failure (for example, before Flyway has applied V13) it is
    retried before each claim, every BACKFILL_RETRY_SECONDS (30), until it succeeds once
  start classifier-upgrade thread (ADR 0018): refresh users.rating_band once, then re-derive
    games whose current run has another CLASSIFIER_VERSION from their stored evals, in batches of
    REDERIVE_BATCH_SIZE (25), beside the claim loop, until none are left. A failing game is skipped until the next
    restart; any other failure is retried every BACKFILL_RETRY_SECONDS
    When none are left it retires puzzles whose move is no longer a mistake in the game's current
    run (db.retire_stale_puzzles, ADR 0025: active = false, retired_at, retired_classifier_version;
    the row stays). generate_puzzles does the same for its game before adding puzzles
  start heartbeat thread (writes service_heartbeats every N seconds)
  check Ollama reachability, include result in heartbeat

loop:
  hourly: delete done jobs older than JOB_RETENTION_DAYS (ADR 0016; batches; never pending,
    running, or failed)
  claim one job
  if no job: sleep WORKER_POLL_SECONDS (default 5), continue
  dispatch to handler based on job.kind
  on success: complete(job), enqueue follow-on jobs
  on failure: fail(job, error), increment attempts
             if attempts >= max_attempts: leave as failed
             else: reset to pending with backoff delay
```

## Configuration

All configuration comes from environment variables, loaded by `config.py`. When you add a variable,
add it to `config.py`, `docker-compose.yml`, and `.env.example` with the **same default**
(AGENTS §3.2).

| Variable              | `config.py` default                 | Notes |
|-----------------------|-------------------------------------|-------|
| DB_URL                | (required)                          | `postgresql://user:pw@host:5432/db` |
| STOCKFISH_PATH        | `/usr/games/stockfish`              | |
| ANALYSIS_DEPTH        | `14`                                | |
| ANALYSIS_MULTIPV      | `3`                                 | |
| FIRST_PASS_DEPTH      | `10`                                | Depth of first-pass jobs (`{"first_pass": true}`): a new player's most recent games, analyzed quickly before the full-depth job (ADR 0021) |
| OLLAMA_URL            | `http://host.docker.internal:11434` | |
| OLLAMA_MODEL          | `qwen3:8b`                          | |
| LLM_PROVIDER          | `ollama`                            | `ollama`, or `openai` for any OpenAI-compatible server (ADR 0043) |
| LLM_BASE_URL          | empty                               | The server, for example `http://host.docker.internal:1234/v1`; empty means `OLLAMA_URL` (Ollama only) |
| LLM_MODEL             | empty                               | The review model; empty means `OLLAMA_MODEL` |
| LLM_COACH_MODEL       | empty                               | The coach model; empty means `LLM_MODEL` |
| LLM_API_KEY           | empty                               | Sent as `Authorization: Bearer …` when set. A secret: `.env` only |
| LLM_ALLOW_REMOTE      | `false`                             | A server off this machine (not localhost, `host.docker.internal`, a private address or a Compose service) gets nothing unless `true` |
| WORKER_POLL_SECONDS   | `5`                                 | Also the heartbeat interval |
| WORKER_INSTANCE_ID    | hostname                            | |
| JOB_RETENTION_DAYS    | `30`                                | Delete `done` jobs older than this, hourly (ADR 0016). `0` turns retention off. Never touches `pending`, `running`, or `failed` |
| LC0_PATH              | `lc0`                               | Optional Maia (ADR 0012) |
| MAIA_WEIGHTS_PATH     | unset (empty)                       | Optional Maia. Empty means off. In Docker, Maia also needs lc0 in the image and the weights mounted, neither of which exists yet |
| ENGINE_PORT           | `8090`                              | Engine service only (`python -m worker.engine_server`, ADR 0037): its HTTP port on the internal network |
| ENGINE_POOL_SIZE      | `2`                                 | Engine service: Stockfish processes in the pool (one request each at a time) |
| PLAYOUT_DEPTH         | `20`                                | Engine service: each play-out reply searches to this depth … |
| PLAYOUT_MOVETIME_MS   | `700`                               | … or for this long, whichever ends first |
| CHECK_DEPTH           | `16`                                | Engine service: repertoire line checks (`POST /line`, ADR 0038) search to this depth … |
| CHECK_MOVETIME_MS     | `1000`                              | … or for this long per analysis, whichever ends first |
| PRACTICE_MOVETIME_MS  | `600`                               | Engine service: practice play (`POST /practice/move`, ADR 0039). The opponent's think time per move |
| PRACTICE_DEPTH        | `12`                                | … and the depth of its candidate search when it picks a deliberate mistake at the lowest levels (ADR 0040 §1) |
| THREAT_DEPTH          | `10`                                | Practice blunder check: the threat search's depth … |
| THREAT_MOVETIME_MS    | `300`                               | … or its time per analysis, whichever ends first |

The API's `ENGINE_URL` (`http://engine:8090`) points at the engine service.

## Heartbeat

The worker writes to `service_heartbeats` every `WORKER_POLL_SECONDS` from its own thread, so a
long job never delays it. The Compose healthcheck (`python -m worker.healthcheck`, every 30 s)
reports the container unhealthy when this instance's row is older than
`max(HEARTBEAT_MAX_AGE_SECONDS = 60, 3 × WORKER_POLL_SECONDS + 10)` seconds, missing, or
unreadable. The row includes:

```json
{
  "ollamaReachable": true,
  "ollamaModelReady": true,
  "ollamaModel": "qwen3:8b"
}
```

The Status page in the UI reads this row and shows the worker as:
- `ok` — heartbeat within last 30 seconds
- `stale` — heartbeat within last 5 minutes
- `down` — no heartbeat in over 5 minutes

## Stockfish Lifecycle

One Stockfish process per worker instance. Started on worker startup, kept alive for the
duration. On analysis of each position, `setoption` and `go depth N` commands are sent via
UCI. The engine is not restarted between games.

The engine name and version are read from the UCI `id name` line on startup and passed to
`db.py` when creating `analysis_runs` rows.

## Resource Constraint

A player's first sync gives its most recent games a fast first pass at `FIRST_PASS_DEPTH`
(depth 10, about 2 s per game against 13–16 s at depth 14), claimed ahead of the backlog; the
full-depth analysis follows as a new run, and the first-pass run is kept (ADR 0021).

Stockfish analysis and Ollama inference should not run at the same time on a 24 GB machine. With
one worker instance, jobs run one at a time, so they never do. Reviews are generated only on
demand (ADR 0014), and the claim order (`coach_answer`, `review_game`, then `generate_puzzles`,
then `analyze_game`; see `job_queue.md`) puts a coach question and a requested review ahead of the
analysis backlog, so each waits for at most the analysis already running.

## Testing

See `testing_strategy.md`. `make test-worker` runs pytest in the image's `test` stage (Python 3.12
plus Stockfish). No live network or Ollama calls are made in tests.
