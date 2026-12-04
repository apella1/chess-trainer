# Phase 16: Game review that trains

**Goal:** the player reviews every serious game: first on their own, then with the engine and
the coach. Any moment can become a drill.
**Depends on:** Phases 2 (analysis), 3 (puzzles), 4 and 9c (reviews on request), 10b (coach and
integrated analysis), 13 (rating cost).
**Status:** Done (2026-12-04). Decisions: [ADR 0036](../adr/0036_review_that_trains.md). Gaps C9–C12, C26 in [`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Turning points (C10):** for every analyzed game, without needing an LLM review:
  - the largest win-percentage swings;
  - the move that lost (or drew) the game;
  - missed wins.

  Thresholds are named constants, and the turning points record the analysis run they came from.
  They are shown on the eval chart and as a list in the game view. The LLM review's
  `key_moments` keep their own place.
- **Review it yourself (C9):** an opt-in mode in the game view that hides the engine's view and
  the review.
  - The player steps through the game, marks the moments they think mattered, and may propose a
    better move at each.
  - Then the engine and coach reveal. The player sees which turning points they found and
    whether their proposed moves were good (engine facts only, AGENTS rule 5).
  - The attempt is stored, so the habit shows up in Phase 15's skill bars and the weekly report.
- **Drill this (C11):** on any flagged move or chosen position of the player's own games, one
  click makes it the player's own puzzle (source recorded) and schedules it like the others. The
  usual puzzle filters stay for automatic generation; a player-made puzzle shows the engine's
  solution and how clear it is.
- **To review queue (C12, C26):** unreviewed rapid and slower games, newest first, with a count on
  the Plan (Phase 15) and in the weekly report. The weekly report shows the time-class mix and the
  share of serious games reviewed. Bullet and blitz games are listed but never pushed.
- **Web:** game view changes (turning points, review-it-yourself mode, **Drill this**) and the
  queue on the Games page, each with loading, error and empty states.

## Out of scope
- Annotating games with free text.
- Reviewing opponents' games (followed players stay read-only, as today).

## Contract changes
Fixed by [ADR 0036](../adr/0036_review_that_trains.md):
- Turning points are derived on read from the current run and returned in
  `GameDetailDto.turningPoints` (nothing stored).
- V25: the `self_reviews` table. On `puzzles`, an `origin` column (`generated` or `player`) with
  `source_game_id`, `source_ply` and `source_run_id`. Player-made puzzles keep
  `source = 'own_game'`, instead of the new `source` value first expected, so every own-puzzle
  reader keeps working.
- Endpoints: `GET`/`POST /api/games/{id}/self-review`, `POST /api/games/{id}/drills`,
  `GET /api/review-queue`. `PlanDto.reviewQueue`, the weekly report's `review` block, and the
  plan's game-review item (`PLAN_MODEL_VERSION` 2).

## Tests
- Worker or API: turning points on fixture games with a known decisive blunder and a missed win;
  idempotent on re-analysis, versioned by run.
- API: a self-review reveals only after submit; found and missed turning points scored; **Drill
  this** creates one puzzle per position (no duplicates) for the player's own moves only; the
  queue excludes reviewed games and bullet by default.
- Web: hidden engine view until submit, turning-point list, **Drill this** flow, queue states.

## Demo
1. Open a lost rapid game in **Review it yourself**: mark two moments, propose a move, submit.
   See the turning points you found, the one you missed, and the coach's explanation.
2. Click **Drill this** on the missed one. It appears in tomorrow's queue.
3. **Games → To review** shows the remaining serious games.

## Acceptance checks
- [x] Every analyzed game shows engine-derived turning points without an LLM review.
  *`TurningPointsTest` (7): a decisive blunder in a lost game, no decisive move after a recovery,
  a missed win (decisive in a draw), the top 3 swings from either side, same plies give the same
  points, and the win% formula matches `winprob.py`. `SelfReviewIntegrationTest`: the game detail
  carries them with run and version, null when unanalyzed. Clean clone: an uploaded fixture game
  analyzed by Stockfish 17.1 showed 2 swings with no review.*
- [x] Review-it-yourself hides the engine until the player submits, and stores the attempt.
  *Integration test: no attempt before submit; the reveal scores found and missed points, grades
  proposals (best, a third-line inaccuracy, unchecked with a 17.6-point bound); a second submit is
  409; followed players' games and proposals on opponent moves are 400.
  `GameDetailPage.test.tsx`: chart, turning points, engine view and training bridge hidden until
  submit, then revealed. Clean clone: found 1 of 2, proposal graded `best`, resubmit 409.*
- [x] Any own position can become a scheduled puzzle with its source recorded, without duplicates.
  *Integration test: one `own_game`/`player` puzzle per FEN with game, ply and no source mistake,
  due now; a generated puzzle of the same position is reused; opponent moves and unanalyzed games
  are 400; attempts are never rated; the puzzle links back to its game. Clean clone: created, then
  reused with the same id; an opponent move gave 400.*
- [x] The review queue and the weekly report count serious games reviewed; bullet is never pushed.
  *Integration test: the queue holds recent unreviewed rapid and daily games newest first, never
  blitz, bullet, older than 30 days, unanalyzed or reviewed ones; the plan shows the count and a
  `game_review` item, done by a self-review; the weekly report's `review` block and the skill bar
  count it. Live: the owner's queue starts with 50 analyzed rapid games; 74 blitz and 68 bullet
  games of the same 30 days are not queued.*

Live: `make backup` (`chess_trainer_20261204_124447.dump`, 29 tables readable by `pg_restore
--list`), then `make prod-up` applied V25. 7,859 existing puzzles are `generated`; games unchanged
at 49,268; health ok.
