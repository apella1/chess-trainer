# Phase 2: Engine analysis and mistake flagging

**Goal:** every imported game is analyzed unattended, and the user can see where they lost winning
chances.
**Depends on:** Phase 1.
**Status:** built. Acceptance gaps are open (S5 tests, S6 fixes).

## Deliverables
- **DB:** V4 `analysis_jobs`, `moves`, `analysis_runs`, `move_evals`, and `mistakes`. V5 changes
  the win-percentage columns to double precision.
- **Worker:** claim loop with a reaper and retry backoff (`job_queue.md`), a Stockfish wrapper, the
  per-game analysis pipeline, and win-probability classification (`chess_analysis.md`).
- **API:** sync and upload each enqueue one `analyze_game` job per new game.
  `GET /api/jobs/summary`. `GET /api/games/{id}` includes moves with evals once analysis is done.
- **Web:** job progress, an evaluation chart, and mistakes highlighted on the board and in the
  move list.

## Out of scope
- Mistake *types* (Phase 5). Phase 2 only produces severity classifications.

## Contract changes
- The tables above.
- The `analyze_game` job kind.
- `GET /api/jobs/summary`.
- Env vars `STOCKFISH_PATH`, `ANALYSIS_DEPTH`, `ANALYSIS_MULTIPV`, and `WORKER_POLL_SECONDS`.

## Tests
- `test_winprob.py`: the formula, mate handling, and classification bands.
- Planned in S5:
  - `test_analysis.py` (engine-marked, depth 5) compared against `fixtures/expected/*.json`.
  - `test_db.py` (db-marked) covering claim, reaper, and backoff.

## Demo
1. Sync games and watch the job progress.
2. Open an analyzed game. The eval chart and the highlighted mistakes show where blunders
   happened.

## Acceptance checks
- [x] A full account analyzes unattended.
- [ ] Killing the worker mid-game and restarting resumes cleanly with no duplicate rows. Re-analysis
      currently deletes the previous analysis (`clear_game_analysis`) instead of adding a new run, which
      conflicts with plan decision 7 (S6). There is no test (S5).
- [ ] Fixture games produce the expected classifications in `fixtures/expected/`. The directory
      has no JSON yet (S5).
- [x] Clock data appears on moves.
- [x] Only the user's moves are recorded as mistakes, with missed opportunities identified
      (fixed `dc39e31`; legacy opponent rows are filtered, see `data_model.md`).
