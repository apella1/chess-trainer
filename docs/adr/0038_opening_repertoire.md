# ADR 0038: Opening repertoire, drill and deviations

## Status
Accepted (2026-12-04, decided under the owner's delegation of 2026-12-03 for Phases 13–19).
Phase 18 of [`coaching_roadmap.md`](../coaching_roadmap.md) (gaps C13, C15).

## Context
The player should keep a small, practical repertoire, drill it, and see where their games leave
it and what that costs. What already exists:
- **Courses.** Course lines are SAN movetext in `content/courses/*.json` (ADR 0024).
- **Explorer.** The explorer (ADR 0030) lists the band's common mistakes, each with the position,
  the engine's best move and an example game.
- **Own games.** Each analyzed own game stores every move with `uci`, `fen_before` and `fen_after`,
  and its evaluation with `best_uci` and the mover's `win_pct_loss`.
- **Cost model.** Phase 13 turns a win-percentage loss into expected points
  (`DiagnosisMath.points`). Phase 15 weights openings by band (`OPENING_FULL_WEIGHT_RATING`).
- **No chess library in the API.** Phase 17 added the internal engine service (ADR 0037 §1),
  which already has python-chess and a Stockfish pool.

## Decision

### 1. Chess facts for lines come from the engine service
- **New endpoint.** The engine service gains `POST /line`. It takes a start FEN (default: the
  initial position), a list of moves and an optional colour to check.
  - Moves may be SAN or UCI. Move numbers and `?`/`!` marks are ignored, so course movetext
    works as written.
  - It returns each move's UCI, SAN, colour, the FEN before and after, or the first illegal move.
- **Engine check.** For every move of the colour to check, it also returns the best move and the
  mover's win percentage before and after, so the API gets the loss.
  - The search stops at `CHECK_DEPTH` (16, the course-check depth) or after `CHECK_MOVETIME_MS`
    (1000) per analysis, whichever comes first.
  - New env vars: `CHECK_DEPTH` and `CHECK_MOVETIME_MS` (worker config, compose, `.env.example`,
    `docs/worker.md`).
- **No chess code in the API.** The API still has no chess library: legality, SAN and positions
  all come from this endpoint.

### 2. The repertoire: one tree per colour, keyed by position
- **Storage.** `repertoire_moves` (V27) holds one row per move per account and colour: the move
  played in a position (`position_key` is the first four FEN fields, so transpositions meet),
  with these columns:
  - `by` is `player` or `opponent`;
  - the path from the initial position (`path_uci`), the FEN before and after, and SAN;
  - the source: `course`, `explorer`, `game`, `deviation` or `manual`, with a reference;
  - for player moves, the engine check: loss, best move, verdict, engine name and depth.
- **One move per position for the player.** There is one active player move per position and
  colour (a partial unique index). The player prepares any number of opponent replies.
- **Conflicts.** A line whose player move conflicts with a stored one is refused with 409 and
  names the conflict. The player first removes the stored move. Removing a move soft-deletes it
  and every move below it (`removed_at`): rows are never deleted.
- **Verdicts.** They use the club band's thresholds (1200–1599, `winprob.RATING_BANDS`): a loss of
  at least `REPERTOIRE_INACCURACY_LOSS` (6) is an inaccuracy, at least `REPERTOIRE_MISTAKE_LOSS`
  (11) a mistake.
  - A line with a mistake is refused (409, with the checks) unless the request sets
    `acceptFlagged`. The move is then saved with `flagged = true` and shown as such.
  - Opponent moves are not judged: the player prepares the replies that are actually played.
- **Depth follows the band (C16).** The player's rating is their latest in the goal's time class,
  or rapid when there is no goal.
  - Below `OPENING_FULL_WEIGHT_RATING` (1600, shared with Phase 15), a line keeps at most
    `REPERTOIRE_PLAYER_MOVES_EARLY` (6) player moves.
  - From 1600 on, it keeps at most `REPERTOIRE_PLAYER_MOVES_FULL` (10).
  - Moves beyond the limit are cut, and the preview says where.
- **Sources** (each is a line from the initial position):
  - **course:** `{ courseId, stepId, lineId }`; the API reads the line from the content;
  - **explorer:** a common mistake's example game, up to the position, then the engine's best
    move;
  - **game:** an own game's moves up to a ply;
  - **deviation:** see §4;
  - **manual:** moves played on the repertoire board.
- **Preview.** `POST /api/repertoire/lines/preview` returns the same checks, conflicts and cut
  without saving.

### 3. Drill: recall per position, spaced
- **Schedule.** Every position with a player move has a row in `repertoire_drill_schedule`, due
  when the move is added.
- **Drilling.** The drill shows the line up to a due position and asks for the move. The API
  judges the answer against the stored move and records it in `repertoire_drill_attempts`
  (insert only).
- **Leitner steps.** They use the practice intervals (6a):
  - a correct answer moves up a box;
  - a miss returns the position to box 1, due after `DRILL_MISSED_RETRY_HOURS` (20), so "the next
    day".
- **Course plan.** When the move came from a course, the answer carries that step's title and
  first paragraph (the plan), shown after the move.

### 4. Deviations: where the games left the repertoire, and what it cost
- **Which games.** The colour's own analyzed games of the last `DEVIATION_WINDOW_DAYS` (90), at
  most `DEVIATION_MAX_GAMES` (200), newest first, within the opening (`CLOCK_OPENING_PLIES`, 24).
- **Walking each game:**
  - **Player deviation:** at a position where the repertoire has a player move, the player played
    another move. Its cost is that move's points (`DiagnosisMath.points(win_pct_loss)`).
  - **Opponent deviation:** at a position where the repertoire prepares at least one reply, the
    opponent played an unprepared one. Its cost is the points the player lost on their next move.
  - A position the repertoire does not cover ends the walk with no deviation: that is just the
    end of the prepared line.
- **The list.** `GET /api/repertoire/deviations?color=` lists the first deviation of each game,
  costliest first, with the game and ply.
  - Player deviations offer **Drill this**: the position becomes due now.
  - Opponent deviations offer **Add to repertoire**: the opponent's move and the player's best
    reply (the stored `best_uci` of the player's next move), saved as a `deviation` line, checked
    like any other.

### 5. Plan
- **The openings item.** When repertoire positions are due, the openings area's item becomes
  **Drill your repertoire**:
  - kind `repertoire`;
  - target: its minutes / `MINUTES_PER_REPERTOIRE_POSITION` (0.5);
  - done: the drill answers that day;
  - link: `/repertoire?tab=drill`.
- **Otherwise** it stays the opening course.
- `PLAN_MODEL_VERSION` becomes `4`.

### 6. Contract
- **V27:** `repertoire_moves`, `repertoire_drill_schedule`, `repertoire_drill_attempts`.
- **Endpoints:**
  - `GET /api/repertoire?color=`;
  - `POST /api/repertoire/lines/preview`;
  - `POST /api/repertoire/lines`;
  - `DELETE /api/repertoire/moves/{id}` (soft);
  - `GET /api/repertoire/drill?color=`;
  - `POST /api/repertoire/drill/answers`;
  - `POST /api/repertoire/drill/due`;
  - `GET /api/repertoire/deviations?color=`.
- **Route:** `/repertoire`, with tabs `tree`, `drill` and `deviations`.
- **Engine service:** `POST /line`.
- **Env vars:** `CHECK_DEPTH`, `CHECK_MOVETIME_MS`.
- No new dependency and no job kind.

## Rationale
- **Keyed by position.** Keying the tree by position rather than by path makes transpositions,
  deviation detection and the one-move rule simple lookups.
- **Facts from the engine service.** Reusing the engine service keeps chess rules out of the
  API, and keeps one engine configuration for interactive work.
- **Drill per position.** Drilling per position, not per line, is what C13 asks for. It also lets
  a missed move come back without repeating a whole line.

## Consequences
- **The engine service is needed to add lines.** Adding lines needs the engine service; without
  it, the API answers 503 as for play-out. The drill and the deviations work without it.
- **Short wait on save.** Checking a ten-move line costs about twenty analyses, a few seconds at
  depth 16. The preview shows the result before saving.
- **Out of scope.** Importing repertoires from other tools, and opening books beyond the bundled
  data.
