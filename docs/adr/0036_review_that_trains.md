# ADR 0036: Turning points, self-review, player-made drills and the review queue

## Status
Accepted (2026-12-04, decided under the owner's delegation of 2026-12-03 for Phases 13–19).
Phase 16 of [`coaching_roadmap.md`](../coaching_roadmap.md) (gaps C9–C12, C26).

## Context
An analyzed game shows the engine's view and, on request, an LLM review at once. The player never
tries first. The only highlighted moments are the LLM review's `key_moments`, so a game without
a review has none. Puzzles come only from mistakes that pass the puzzle filters (ADR 0015), and
nothing asks the player to review their serious games.

Facts that shape the design:
- `move_evals` holds, for every ply of the current run, the mover's win percentage before and
  after the move (ADR 0004) and up to `ANALYSIS_MULTIPV` (3) engine lines with their scores.
- The API has no chess library and no engine. The worker owns Stockfish.
- Every reader of own puzzles (Train, sessions, the plan, calibration, tactics ratings, the
  worker's retirement) filters on `puzzles.source = 'own_game'`.
- `diagnosis.SERIOUS_TIME_CLASSES` (rapid, daily) and the conversion thresholds
  (`CONVERSION_WIN_PCT` 75, `SAVE_WIN_PCT` 25) already exist (ADR 0033).

## Decision
1. **Turning points are derived on read** in the API (`selfreview/TurningPoints.kt`, pure, with
   `TURNING_POINTS_VERSION = "1"`) from the game's current run. Nothing is stored for them, so
   re-analysis changes them with the run and never rewrites history. They come back in
   `GameDetailDto.turningPoints` with the run id and version. The player's win percentage after a
   ply is the mover's `win_pct_after` on the player's moves and `100 − win_pct_after` on the
   opponent's. One entry per ply, with one or more kinds:
   - `swing`: the `MAX_SWINGS` (3) plies, either side, with the largest `win_pct_loss` of at least
     `SWING_MIN_PCT` (10, the standard mistake threshold).
   - `decisive`: in a lost game, the last own move that took the player from above
     `SAVE_WIN_PCT` to at or below it, when the player never rose above it again. In a drawn game,
     the last own move that took the player from at least `CONVERSION_WIN_PCT` to below it, when
     the player never reached it again.
   - `missed_win`: an own move with `win_pct_before ≥ CONVERSION_WIN_PCT`, `win_pct_after <
     CONVERSION_WIN_PCT` and a loss of at least `SWING_MIN_PCT`; at most `MAX_MISSED_WINS` (3),
     the largest losses.

   The LLM review's `key_moments` stay as they are and are shown in their own place.
2. **Self-review (V25 `self_reviews`).** One row per submitted attempt: account, the game's
   player, game, run, `turning_points_version`, the player's `marks` (ply and an optional
   proposed UCI move), the `result` computed at submit, and `found` / `total` counts.
   - Only the account's **own player's** analyzed games can be self-reviewed. Followed players
     stay read-only, and master games are not the player's.
   - Marks stay in the browser until submit. `POST /api/games/{id}/self-review` stores the attempt
     and returns the reveal. One attempt per account, game and run (unique). A second submit is a
     409. A re-analysis allows a new attempt.
   - `GET /api/games/{id}/self-review` returns the stored attempt or none. It never returns turning
     points before a submit. The game view hides the eval chart, classifications, turning points,
     the review and the coach while a self-review is open. The game detail itself is not filtered:
     it is the player's own data, and the mode is a training aid, not a security boundary.
   - **Scoring:** a turning point is found when a mark is within `MATCH_WINDOW_PLIES` (1) of its
     ply. Marks near no turning point are listed with the engine's view of that move.
   - **Proposed moves** are graded from stored engine facts only (AGENTS rule 5):
     - the engine's best line → `best`;
     - another stored line, or the move actually played → its loss against the best line, graded
       with the standard thresholds (5 / 10 / 15) as `good`, `inaccuracy`, `mistake` or `blunder`;
     - any other move → `unchecked`. When the stored lines already drop by an inaccuracy or more,
       it also reports that the move loses at least that much (a move outside the engine's top
       lines is no better than the last one).

     No job kind is added, and the reveal is synchronous. Win percentages from centipawns use the
     worker's formula (`winprob.py`, coefficient 0.00368208), mirrored in Kotlin and tested
     against the worker's constants.
3. **Drill this: player-made puzzles keep `source = 'own_game'`.** V25 adds to `puzzles`:
   - `origin`: `generated` (default, every existing row) or `player`;
   - `source_game_id`, `source_ply` and `source_run_id`, all nullable, with `ON DELETE SET NULL`.

   A new `source` value would have to be added to every own-puzzle reader. With `origin`, Train,
   sessions, the plan, the schedule and **View original game** work unchanged.
   `POST /api/games/{id}/drills {ply}`:
   - Only for the account's own player's analyzed game, on an **own** move that has a stored best
     move.
   - The puzzle is the position before that move. Its solution is the engine's best move (one
     move, like generated puzzles). Its themes are the move's mistake type in the current run, or
     `drill` when the move was not flagged.
   - **No duplicates:** when an active own puzzle of the player has the same FEN, it is reused.
     The call takes a transaction-scoped advisory lock on the player and FEN. Retired rows stay
     history; a new player-made row is created beside them.
   - The puzzle is put in the account's schedule, due now. The response says whether it was
     created or reused, and how clear the best move is (the gap to the second line, with
     `UNIQUENESS_THRESHOLD` 15 as "one clear best move").
   - Player-made puzzles have no `source_mistake_id`, so the worker's retirement (ADR 0025)
     never touches them: the player chose them. The worker's FEN dedupe already sees them, so a
     later `generate_puzzles` does not add a copy.
   - Attempts on player-made puzzles are **never rated** (ADR 0034 §4 gains this exclusion): the
     player saw the engine's answer when making the puzzle.
4. **Review queue.** `GET /api/review-queue` (paged): the own player's analyzed games in
   `SERIOUS_TIME_CLASSES`, played in the last `REVIEW_QUEUE_DAYS` (30), with no self-review by the
   account, newest first. Each item has the game summary and its turning-point count. Bullet and
   blitz games are never queued, counted or suggested; the Games page still lists them.
   A self-review with no marks is allowed, and counts as reviewed ("nothing stood out").
5. **Plan and progress (ADR 0035 amended).** `PLAN_MODEL_VERSION` becomes `2`.
   - A **game review** item takes `REVIEW_GAME_MINUTES` (10) after due reviews, before the split
     by weight, when the queue is not empty and the day has at least 30 minutes. Target one game.
     It is done when the account submits a self-review that day (UTC).
   - `PlanDto` gains `reviewQueue` (the count).
   - A **Game review** skill bar: the share of the window's serious games that were self-reviewed,
     against `REVIEW_SHARE_TARGET` (80%).
   - The weekly report payload gains `review`: serious games, serious games reviewed, self-reviews
     submitted, and turning points found and total. Reports stored earlier have none, so the field
     is nullable. `gamesByTimeClass` already gives the time-class mix, and the report page shows
     it as shares.
6. **Contract.**
   - New endpoints: `GET` and `POST /api/games/{id}/self-review`, `POST /api/games/{id}/drills`,
     `GET /api/review-queue`.
   - `GameDetailDto` gains `turningPoints`.
   - `PuzzleDto`'s source game and ply also come from `source_game_id` / `source_ply`.
   - Route: the Games page gains a **To review** tab (`/games?tab=review`). No new route.
   - No new dependency, service, env var or job kind.

## Rationale
- Deriving turning points on read keeps them in step with the current run (plan decision 7) for
  no storage. They are cheap: one pass over a game's plies.
- Storing the computed result with each self-review keeps old attempts honest after a
  re-analysis or a later `TURNING_POINTS_VERSION`.
- Grading from stored lines keeps the reveal immediate and needs no engine in the API. An honest
  `unchecked` is better than a guess, and the bound often still answers the question.
- `origin` instead of a new `source` keeps one meaning for `source` (where the puzzle comes from:
  the player's games) and avoids touching every own-puzzle query.

## Consequences
- A proposed move outside the engine's top three lines often gets only a bound, not a verdict.
  Grading every move would need a worker job, which can be added later if it is missed.
- The self-review hides the engine in the UI only.
- Turning-point thresholds are fixed constants, not rating-band aware (ADR 0018 bands apply to
  mistake classification only).
