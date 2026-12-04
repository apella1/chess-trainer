# Phase 18: Opening repertoire trainer

**Goal:** the player keeps a small, practical repertoire (one system as White, replies as Black),
drills it with spaced repetition, and sees where their games leave it and what that costs.
**Depends on:** Phases 10c (courses), 12b (explorer), 13 (rating cost by opening), 15 (plan,
band weighting).
**Status:** done (2026-12-04, ADR 0038). Gaps C13, C15 (and C16 with Phase 15) in
[`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Repertoire (C13):** the player builds it from course lines, explorer lines, and moves from
  their own games. For each colour, a tree of the player's moves and the replies to prepare.
  Depth is limited by the player's band: short lines below 1600 and longer above (C16, constants
  shared with Phase 15). Every move is checked with Stockfish at the club threshold. A move that is
  a mistake is flagged before it can be saved.
- **Drill:** move-by-move recall of the player's moves in the repertoire, with spaced repetition
  per position. The plan of the course step is shown after each line.
- **Deviation detection (C15):** for each imported game, the first move where the game left the
  repertoire, by the player (forgot or chose differently) or the opponent (unprepared reply). The
  cost of the position after it comes from Phase 13. The most costly deviations become drill
  positions or repertoire additions.
- **Web:** a **Repertoire** page with the tree, drill and deviations. Bridges to courses, the
  explorer, and the game where a deviation happened.

## Out of scope
- Importing repertoires from other tools.
- Opening books beyond the bundled Lichess opening data.

## Contract changes
Fixed by [ADR 0038](../adr/0038_opening_repertoire.md):
- V27: `repertoire_moves`, `repertoire_drill_schedule`, `repertoire_drill_attempts`.
- Endpoints under `/api/repertoire`; the `/repertoire` route (tabs tree, drill, deviations).
- The engine service gains `POST /line` (legality, SAN, positions, engine checks); env vars
  `CHECK_DEPTH`, `CHECK_MOVETIME_MS`.
- The plan's openings item drills the repertoire when positions are due (`PLAN_MODEL_VERSION` 4).

## Tests
- API: the repertoire tree keeps one move per position for the player's side; a mistake move is
  rejected or flagged; deviations on fixture games (the player's and the opponent's); the drill
  schedule; band limits on depth.
- Web: tree editing, the drill, the deviations list with links.

## Demo
1. Build a repertoire: the London as White and the Scandinavian as Black, from their courses.
2. Drill it: missed moves return the next day.
3. **Deviations**: the games where you left the repertoire, with the cost, and **Add to
   repertoire** or **Drill this**.

## Acceptance checks
- [x] A repertoire can be built from courses, the explorer and own games, and every move is
  engine-checked.
  - `RepertoireIntegrationTest` covers course, manual, game and deviation sources, conflicts (409),
    and mistakes refused unless `acceptFlagged`.
  - Isolated cold start, end to end against the real engine service: the Italian course line was
    saved with each move checked (Stockfish 17.1, depth 16, 1.6 s). `1.e4 c5 2.Ba6` was called a
    mistake (best Nf3), refused, then saved flagged. `1.e4 e5 2.Bc4` was refused as a conflict
    with Nf3. An illegal line gave 400.
  - Web: `RepertoirePage.test.tsx` covers a game line handed over, and the explorer's conflict.
- [x] Drill uses spaced repetition per position.
  - The integration test covers a correct answer (box 2) and a miss (box 1). The miss is due again
    after 20 h, while the recalled position is not; Drill this makes a position due now.
  - End to end: the answers moved positions to box 2 (+24 h) and box 1 (+20 h), and the course plan
    ("The idea behind 3.Bc4") came with the answer.
- [x] Deviations are found in imported games with their cost and link to the game.
  - Integration test: player and opponent deviations, costliest first; older and other-colour
    games are skipped; someone else's game is refused (404).
  - End to end on two uploaded games: `2...d5` (opponent, 0.2 pts) and `3.Bb5` (player, 0.0 pts).
    Drill this gave 204; Add to repertoire saved `d5 exd5` with source `deviation:<game>:2`.
  - The web card links to `/games/<id>?ply=<ply>`.
- [x] Depth follows the player's band.
  - Integration test: unrated and below 1600, a line is cut after 6 player moves (`cutAt` 12); at
    1700 it keeps 10. `RepertoireRulesTest` covers the thresholds.
- Plan: `PlanIntegrationTest` covers the openings item with positions due (kind `repertoire`, link
  `/repertoire?tab=drill`, done after one drill answer, `modelVersion` 4).
- Verification: `make test` passed (API 209, worker 294 + 51 db, web 205); `make lint` passed. A
  cold `docker compose up --build` from a clean clone (isolated project and network) brought up 6
  healthy services.
- Deploy: `make backup` (`backups/chess_trainer_20261204_144851.dump`), then `make prod-up`.
  Flyway V27 applied, 49,268 games kept, the live engine's `/line` answers, `/repertoire` serves
  200 and its API answers 401 without a session.
