# ADR 0037: Endgame library, play-out against the engine, and the engine service

## Status
Accepted (2026-12-04, decided under the owner's delegation of 2026-12-03 for Phases 13–19).
Phase 17 of [`coaching_roadmap.md`](../coaching_roadmap.md) (gaps C17, C18). §1 is shared with
Phase 19, which builds on it.

## Context
The player should be able to win won endgames and hold drawn ones. That means:
- practising the essential theoretical positions;
- practising the positions they failed to convert or save in their own games, by playing them
  out against the engine.

Constraints:
- **No engine in the API.** The API has no engine and no chess library. Stockfish lives in the
  worker, which only claims jobs from the Postgres queue (ADR 0002). The queue polls every few
  seconds, which is too slow for move-by-move play.
- **Local only, no cost.** Everything runs on this machine, with no network calls
  (`local-only` decision).
- **The LLM never judges positions.** The coach (ADR 0022) only explains engine facts
  (AGENTS rule 5).
- **Course format exists.** ADR 0024 defines training content as repository files checked by the
  worker's tests with python-chess and Stockfish.
- **Conversion and save points exist.** Phase 16 (ADR 0036) already derives, per game, the own
  move that lost or drew it (`decisive` turning points), using Phase 13's thresholds:
  `CONVERSION_WIN_PCT` 75 and `SAVE_WIN_PCT` 25.

## Decision

### 1. An internal engine service (shared with Phase 19)
- **The `engine` Compose service** runs the worker image with `python -m worker.engine_server`.
  - It is a stdlib `ThreadingHTTPServer`, so no new dependency.
  - It serves a pool of `ENGINE_POOL_SIZE` (2) Stockfish processes.
  - It listens on `ENGINE_PORT` (8090), on the internal network only, with no host port.
  - It is healthy when `GET /health` answers.
- **Facts only.** The service returns chess facts and stores nothing. `POST /playout/move` takes
  the start FEN, the moves so far (UCI) and the player's move, and returns:
  - whether the move is legal, and its SAN;
  - the position after it, and whether the game ended there (checkmate, stalemate, insufficient
    material, a position that has occurred three times, or 50 moves by each side without a
    capture or pawn move; python-chess's `claim_draw` is not used, because it also counts a
    repetition the side to move could only make next);
  - whether the move promoted, and the material facts after it: the defender has a bare king,
    and the player still has mating material;
  - otherwise: the engine's evaluation for the player before the reply, the engine's reply (SAN and UCI), and the game-over state after the reply.
- **Strength.** The engine searches to `PLAYOUT_DEPTH` (20) or for `PLAYOUT_MOVETIME_MS` (700),
  whichever ends first, with one thread per process. That is full strength for these endgames.
- **The API calls it** through `EngineClient`, a Spring `RestClient` to `ENGINE_URL`
  (`http://engine:8090`).
  - When the service is unreachable, play-out answers 503 with an error body that says so.
  - Nothing else in the API depends on the service, so the API starts without it.
- **Why not the alternatives:**
  - A browser engine (Stockfish WASM) is a new web dependency, cannot host Maia for Phase 19,
    and would leave results unverifiable.
  - A job per move is too slow.

### 2. The endgame library: content files, like courses
- **Content.** `api/src/main/resources/content/endgames.json` holds ordered lessons:
  - king and pawn against king (the opposition);
  - the square of the pawn;
  - Lucena;
  - Philidor;
  - rook against pawn;
  - queen against pawn;
  - bishop and knight basics (the wrong bishop, a knight against a pawn);
  - mating with the queen;
  - mating with the rook.
- **Lessons.** Each lesson has text written for this project (GPL-3.0-or-later) and one or more
  positions.
- **Positions.** Each position has an `id`, a `fen` with the player to move, a `goal` and a
  `moveLimit` (the player's moves), a prompt, and a `keyMove` that the text names. Goals:
  - `mate`: checkmate the defender;
  - `promote`: promote a pawn while staying winning;
  - `win`: leave the defender a bare king while keeping mating material, or reach a position the
    engine scores as a forced mate, or at least `WIN_SECURED_CP` (1000) for the player;
  - `draw`: hold.
- **Checks (`make test`, `@pytest.mark.engine`):**
  - every FEN is legal and has the player to move;
  - the engine's evaluation agrees with the goal: a win is mate or at least +300 for the player,
    a draw is within ±100 at depth 22;
  - the `keyMove` is legal and keeps the goal.
- **No tablebases.** All library positions have five pieces or fewer, which Stockfish settles at
  the test depth. Local Syzygy files (about 1 GB for five pieces) are not bundled. The tests are
  the check, and online lookups are not allowed.
- **Loading.** The API loads the file at startup with the other content (ADR 0024 §2). Positions
  are not puzzles and get no rows. They are keyed `lib:<lesson>:<position>`.

### 3. Positions from the player's own games
- A game position comes from the account's **own player's** analyzed game that was not won, at
  its `decisive` turning point (ADR 0036 §1), when that point is an own move:
  - **Convert it** (goal `win`): the player's win percentage before the move was at least
    `CONVERSION_WIN_PCT`.
  - **Save it** (goal `draw`): otherwise. The game was lost from a position the engine held as
    playable (`SAVE_WIN_PCT` < win% < 75).
- The position is the one before that move, from `moves.fen_before`, keyed `game:<gameId>:<ply>`.
  One key per game and run, so there are never duplicates.
- **The list.** `GET /api/endgames/conversions` lists them from games of the last
  `CONVERSION_WINDOW_DAYS` (90), excluding bullet.
  - A SQL prefilter keeps own non-won games with an own move crossing either threshold.
  - The turning-point rule then runs on the newest `CONVERSION_LIST_MAX` (30).
- **Move limits** are `GAME_WIN_MOVE_LIMIT` (40) for a convert and `GAME_DRAW_MOVE_LIMIT` (30)
  for a save.

### 4. Play-out rules (API, `endgames/PlayoutRules.kt`, named constants)
- **After each player move:**
  - **Success:**
    - `mate`: the player checkmated.
    - `promote`: the player promoted, and their win% is at least `CONVERSION_WIN_PCT`.
    - `win`: checkmate; the defender left with a bare king while the player can still mate
      (`defenderBareKing`, `playerCanMate` from the service); an engine mate score for the
      player; or at least `WIN_SECURED_CP`. Stockfish often scores a won K+Q or K+R ending at
      about +5 until it sees the mate, so the material fact is what usually ends a won ending.
    - `draw`: a draw by rule, the move limit reached with the player's win% above
      `SAVE_WIN_PCT`, or the player checkmating the engine.
  - **Failure (the goal became impossible, from engine facts):**
    - Win goals (`mate`, `promote`, `win`) fail on a draw by rule, on the player being mated, or
      when the player's win% falls below `WIN_GOAL_LOST_PCT` (60). The 60 sits between a clear
      advantage and a draw, so normal swings of the evaluation do not end a won position.
    - `draw` fails when the player is mated or their win% is at most `SAVE_WIN_PCT`.
  - **Move limit:** a win goal fails when it is reached.
  - **Resign:** the player may resign, which is a failure.
- **Each attempt is stored** with its moves. The API replays nothing itself: the engine service
  is given the history.

### 5. Storage (V26)
- `endgame_attempts`: account, the own player, `position_key`, source (`library` or `game`),
  game and ply for game positions, start FEN, goal, move limit, moves (jsonb: the player's and
  the engine's, with SAN), status, end reason, the engine name and depth, created and finished
  times.
  - Status is `playing`, then `success`, `failed` or `abandoned`.
  - End reasons: `goal`, `impossible`, `move_limit`, `draw_rule`, `mated`, `resigned`,
    `restarted`.
  - Starting a position again sets an open attempt to `abandoned` (`restarted`), so there is one
    open attempt per account and position.
  - Rows are never deleted.
- `endgame_schedule`: one row per account and position.
  - It holds a box, `due_at`, the last result, and counts of attempts and successes.
  - It uses the practice Leitner intervals (6a): a success moves up a box, a failure returns to
    box 1, which is due now.
  - Lesson progress is derived from it: a position is **learned** once it has a success.

### 6. Plan and progress (ADR 0035 amended)
- `PLAN_MODEL_VERSION` becomes `3`.
- The endgame area's item becomes **Endgames: play out positions**:
  - target: its minutes / `MINUTES_PER_PLAYOUT` (4);
  - done: the play-outs finished that day;
  - link: `/training?tab=endgames`.
- The Lichess endgame themes stay in Training.
- The **Won positions converted** skill bar links to the Endgames tab, where the player's own
  convert positions are listed. Phase 13's conversion rate by month on Progress is the measure
  over time.

### 7. Contract
- **New endpoints:**
  - `GET /api/endgames` (lessons with per-position progress);
  - `GET /api/endgames/conversions`;
  - `POST /api/endgames/attempts {positionKey}`;
  - `GET /api/endgames/attempts/{id}`;
  - `POST /api/endgames/attempts/{id}/moves {uci}`;
  - `POST /api/endgames/attempts/{id}/resign`.
- **Web:** the Training page gains an **Endgames** tab (`/training?tab=endgames`), and there are
  new routes `/training/endgames/:lessonId` and `/training/endgames/play?key=…`.
- **New service:** `engine`.
- **New env vars**, with the same defaults in `config.py`, `docker-compose.yml`, `.env.example`
  and `docs/worker.md`:
  - `ENGINE_PORT` (8090), `ENGINE_POOL_SIZE` (2), `PLAYOUT_DEPTH` (20), `PLAYOUT_MOVETIME_MS`
    (700) in the worker;
  - `ENGINE_URL` (`http://engine:8090`) in the API.
- No new dependency and no job kind.

## Rationale
- **Facts in the service, rules in the API.** The engine service holds only chess facts and the
  API holds the rules. The rules can then be tested without Stockfish, and the service stays a
  reusable engine port for Phase 19.
- **Game positions reuse Phase 16's decisive move**, so the same move the game view calls "lost
  it here" is the one the player practises.
- **The library is content, not data.** It is reviewed like code and checked by the engine, so a
  wrong lesson fails the build.

## Consequences
- **Resources.** One more container, with two Stockfish processes that are idle unless someone
  is playing.
- **The coach is not offered on library positions.** Its contexts are a game move or a puzzle
  (ADR 0022). Game positions link back to the game, where the coach is available. Extending the
  coach is left for later.
- **Evaluation noise.** A long win in a game position can still fail on the move limit or on an
  engine evaluation drop. The thresholds are named constants and can be tuned.
