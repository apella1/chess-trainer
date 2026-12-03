# Phase 14: Tactics rating and calculation training

**Goal:** puzzle difficulty follows the player's real strength per motif, and a calculation mode
trains seeing a whole line before moving, not only spotting the first move.
**Depends on:** Phases 3, 6a (spaced repetition), 6b (calibration, timed drills), 10c (themes,
Lichess puzzles), 13 (rating cost, to order motifs).
**Status:** Done (2026-12-03). Decisions: [ADR 0034](../adr/0034_tactics_rating_and_calculation_mode.md). Gaps C5, C6, C7 in [`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Ratings (C5):** every puzzle has a rating, and the player has a tactics rating overall and
  per motif. Both are updated from attempts with the rating system the ADR picks.
  - Lichess puzzles start from their published rating.
  - Own puzzles start from the difficulty prior (ADR 0015).
  - Practice-again attempts, and attempts made after a hint, do not change ratings.
  - Rating history is kept so it can be charted.
- **Selection:** the daily queue and theme practice pick puzzles near the player's rating for the
  motif. They keep the 70–80% success band (6b) as a guard and keep the spaced-repetition reviews
  (6a) first.
- **Calculation mode (C6):** a mode for puzzles whose solution is several moves long.
  - The player enters the whole line (their moves and the expected replies) on a board that
    does not move the pieces, or lists candidate moves first. Then they submit.
  - Scoring is on the full line: right, right first move but wrong continuation, or wrong.
  - The engine's line and the coach (10b) explain where the line differs.
  - Kept separate from pattern recognition (one-move judging) in attempts and ratings.
- **Larger pool (C7):** more Lichess puzzles (CC0), still bundled or imported once locally,
  without network calls at runtime. Each theme gets a minimum count across the 800–2200 rating
  range. Source and license are recorded as today.
- **Web:** the tactics rating and a per-motif rating with a chart. On the Train and theme boards,
  a mode switch between **Find the move** and **Calculate the line**. Labels say which puzzles are
  supplementary, as today.

## Out of scope
- The plan that decides how much time goes to tactics (Phase 15).
- Visualization and blindfold drills (12g).
- Making a puzzle from any move (Phase 16).

## Contract changes
- V23: `puzzles.tactics_*` (seeded, version recorded), `puzzle_attempts.mode`, `line_result`,
  `rated`, and tables `tactics_ratings` and `tactics_rating_history` (`data_model.md`).
- `POST /api/puzzles/{id}/attempts` takes `mode` and returns `lineResult`, `differsAt` and
  `rating`. `PuzzleDto` gains `tacticsRating`. New `GET /api/tactics/rating` (`api_design.md`).
- The Lichess subset stays bundled in the repository: 2,015 puzzles, 513 kB, CC0 checked on
  database.lichess.org (ADR 0034 §8).
- No env var, job kind, dependency or service.
- The planned "or lists candidate moves first" variant of calculation mode was not built. Whole
  line entry covers the acceptance check; candidate lists are a follow-up for 12g.

## Tests
- API: ratings move in the right direction after wins and losses; hint and practice-again
  attempts do not count; selection stays near the player's motif rating and inside the success
  band; a calculation answer with a wrong continuation is scored as such; supplementary puzzles
  still never enter weakness statistics.
- Worker: the importer stays idempotent with the larger subset, and every imported solution is
  legal.
- Web: the mode switch, line entry and submit, and the rating chart.

## Demo
1. Solve puzzles on **Train**: the tactics rating and the motif rating move.
2. Switch to **Calculate the line** on a mate-in-two: enter the full line, submit, and see where it
   differed from the engine's line.

## Acceptance checks
- [x] Every puzzle and the player have a rating, kept with its history and its version.
  *`TacticsRulesTest` reproduces Glickman's worked example (1464.06 / 151.52 / 0.05999);
  `TacticsRatingIntegrationTest`: a solve raises the player and lowers the puzzle, with 4 history
  rows and `glicko2-v1`; hints, timed drills, repeats and course positions are not rated; an
  unseeded puzzle is shown and rated with its prior's seed. Live after V23: 2,015 Lichess and
  5,606 own puzzles seeded, course positions unrated, the 23 earlier attempts unrated.*
- [x] Selection targets the player's rating per motif while keeping 70–80% success.
  *Integration test: with an overall rating of 1800 the 1790 puzzle comes next; once the motif
  has 5 rated attempts at 1210, the 1200 puzzle does. `bandOffset` moves the target ±100 outside
  the band (unit test). Live: the ordered query took 10 ms over the owner's 1,101 puzzles.*
- [x] Calculation mode scores the full line and is recorded separately from one-move solving.
  *Integration test: `first_move` with `differsAt` 2, `correct`, `wrong`; line attempts never move
  the puzzle's rating and have their own rating rows; one-move puzzles return 400. Web
  `PuzzleBoard.test`: the pieces stay put while the line is entered, Undo, Submit, and the
  differing move is marked. Clean-clone stack: a full mate-in-two line `correct`, a first-move-only
  line `first_move`/1, separate `line` and `move` ratings, a repeat not rated.*
- [x] Every theme has the minimum puzzle count; sources and licenses are recorded.
  *`test_content.py`: every theme has at least 15 puzzles in each 200-point slice from 800 to
  2199; every solution is legal. 680 → 2,015 with all earlier puzzles kept; file of 2026-12-01
  whose SHA-256 matches Lichess's published checksum; CC0-1.0 and source URL on every row
  (`TrainingIntegrationTest`). Backup `chess_trainer_20261203_142033.dump` before V23 went live.*
