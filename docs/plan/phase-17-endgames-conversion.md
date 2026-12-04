# Phase 17: Endgames and conversion

**Goal:** the player can reliably win won endgames and hold drawn ones. They practise the
essential theoretical positions and the positions they failed to convert in their own games, by
playing them out against the engine.
**Depends on:** Phases 2 (engine), 10c (training content format), 13 (conversion rate), 15 (plan
areas).
**Status:** done (2026-12-04, ADR 0037). Gaps C17, C18 in [`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Endgame library (C17):** essential positions in ordered lessons, in the course format of ADR
  0024 (text written for this project, positions checked with python-chess and Stockfish):
  - king and pawn against king, and the opposition;
  - the square of the pawn;
  - Lucena and Philidor;
  - rook against pawn;
  - queen against pawn;
  - basic bishop and knight endings;
  - mating with queen and with rook.

  Each position has a goal (win or draw) and is played out to that result.
- **Play-out:** the player moves and the engine defends (or attacks) at full strength. The
  position ends when the goal is reached, the result becomes impossible (engine facts), or a move
  limit is hit. Spaced repetition brings failed positions back.
- **Convert and save from your games (C18):** positions from the player's own games where the
  engine saw a win and the game was not won (**Convert it**), or a draw and the game was lost
  (**Save it**). They are played out the same way and linked to the game.
- **Web:** an **Endgames** section in Training with lessons and progress. The play-out board shows
  the goal, a move counter and the coach after the attempt. Conversion positions are reachable
  from the game view and from Phase 13's conversion rate.
  - *Deviation (ADR 0037, Consequences):* the coach is not offered on the play-out board, because
    its contexts are a game move or a puzzle (ADR 0022). A game position's play-out links back to
    the game, where the coach answers on that move.

## Out of scope
- Tablebases unless the ADR accepts a local copy; online tablebase lookups are not allowed (local
  only).
- Complex endgames beyond the essential list (later content).

## Contract changes
Fixed by [ADR 0037](../adr/0037_endgame_playout_and_engine_service.md):
- An internal `engine` service (worker image, stdlib HTTP, a Stockfish pool) answers play-out
  moves; shared with Phase 19. Env vars `ENGINE_PORT`, `ENGINE_POOL_SIZE`, `PLAYOUT_DEPTH`,
  `PLAYOUT_MOVETIME_MS` (worker) and `ENGINE_URL` (API).
- Content file `content/endgames.json`. No tablebases: every library position has five pieces or
  fewer and is checked by Stockfish in the tests.
- V26: `endgame_attempts` and `endgame_schedule`.
- Endpoints under `/api/endgames`; routes `/training?tab=endgames`, `/training/endgames/:lessonId`,
  `/training/endgames/play`. The plan's endgame item becomes play-outs (`PLAN_MODEL_VERSION` 3).

## Tests
- Worker: every library position is legal, its goal is what the engine (or tablebase) says, and
  the stated winning or drawing method holds at the test depth (`@pytest.mark.engine`).
- API: play-out ends on the goal, on an impossible result, and on the move limit; failed positions
  return on schedule; convert positions come only from the player's own games, with no duplicates.
- Web: the play-out board, the goal and end states, lesson progress.

## Demo
1. **Training → Endgames → Lucena**: read the idea, then win the position against the engine.
2. **Convert it** on a won position from your own game: play it out to the win.
3. **Progress**: the conversion rate over time.

## Acceptance checks
- [x] Every library position is legal and its goal is confirmed by the engine (or local
  tablebase).
  *`test_endgame_content.py` (`make test-worker`, Stockfish 17.1 at depth 22): 12 positions in 9
  lessons, each legal with the player to move, at most 5 pieces, the prompt naming the side to
  move, the key move legal with the stated SAN, and the engine confirming the goal before and after
  the key move (a win is mate or +300; a draw within ±100). One candidate (a rook-against-pawn
  position) was a draw, not a win, and was dropped before the content was written.*
- [x] Play-out ends correctly in all three ways, and failed positions return.
  *`PlayoutRulesTest` (6): goal (mate, promotion while winning, bare king with mating material, a
  mate score or +1000), impossible (win% below 60 for win goals, at most 25 or a mate against for
  draws, checkmated, a draw by rule for win goals) and the move limit (a failure for win goals, a
  success for draws). `EndgameIntegrationTest` (10): success moves up a box and is no longer due; a
  failure returns to box 1, due now, listed under `due`; a 30-move hold ends on the move limit;
  resign fails; a restart abandons the open attempt; illegal moves are 400 with nothing stored;
  moves after the end are 409. `test_playout.py` (9): legality, checkmate before the engine's reply,
  stalemate, an actual threefold repetition, material facts, the HTTP server. Clean clone against
  Stockfish: *the square* promoted in 3 moves (0.1–0.3 s a reply, box 2, due the next day); giving
  the queen away failed (K v K, `draw_rule`) and the position was due again.*
- [x] Convert and save positions come from the player's own games and link back to them.
  *Integration test: a lost game gives Save it at its decisive own move, a drawn game Convert it;
  won, bullet and older-than-90-day games give none; another player's game and a ply that is not the
  decisive move are 400, an unknown game 404; the attempt and due list carry the game id.
  `GameDetailPage.test.tsx`, `EndgamesTab.test.tsx`, `EndgamePlayPage.test.tsx`: Convert it / Save it
  on the game view, See the game and Back to the game links. Clean clone: an uploaded lost game gave
  Save it at ply 30 (43% → 18%) and started a play-out from that position.*
- [x] Works locally with no network calls.
  *The engine service runs in the worker image with Stockfish and has no host port (a request from
  the host fails; one on `chess_trainer_net` gets Stockfish 17.1 at depth 20). No tablebases, no
  online lookups; API tests mock the engine client. With the engine stopped, a move answers 503
  with "The engine service is not running" and the rest of the API stays healthy.*

**Verification (2026-12-04):** `make test` (API 199, worker 288 passed and 51 skipped plus 51 database
tests, web 194, web-prod and script checks) and `make lint` pass. A clean clone started cold with
`docker compose up --build` on an isolated network: six services healthy, including `engine`.
Live: `make backup` (`backups/chess_trainer_20261204_131225.dump`, 30 tables), then
`make prod-up` applied V26 with no data lost (49,268 games).
