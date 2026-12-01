# ADR 0023: Puzzles are judged on the server; hints send only the square

## Status
Accepted (2026-12-01, Phase 10b, finding A1). Decided under the owner's instruction to make and
document the coach phase's decisions.

## Context
`PuzzleBoard` fetches `GET /api/puzzles/{id}/solution` to judge the first move and to show a hint,
so the answer reaches the browser before the player moves (dev tools show it). The attempt request
carries `solved`, computed in the browser, and the API stores it. S7 made the hint show only the
piece; the endpoint was left to this phase.

## Decision
- **`POST /api/puzzles/{id}/attempts` judges the attempt.** It is solved when the first move in
  `movesTried` equals the solution's first move (and, in a timed drill, `timeMs <= timeLimitMs`).
  The request's `solved` field is ignored and no longer required. The response adds
  `solutionUci`, so the board can show the answer once the attempt is recorded.
- **`GET /api/puzzles/{id}/hint`** returns `{ square }`: the square of the piece to move, never
  the destination.
- **`GET /api/puzzles/{id}/solution`** answers only after the account has attempted the puzzle;
  before that it is a `409`. It stays for showing the line again.

## Rationale
The server already knows the solution and records the attempt; judging there removes the only
reason the browser needed the answer early, and stops a modified client from recording a solve.

## Consequences
- Contract change: the attempt request's `solved` is ignored; the response gains `solutionUci`;
  a new hint endpoint; `/solution` can return `409` (`api_design.md`, `web/src/types`).
- A move is judged after one request instead of before it; the board waits for the response.
