# Phase 14: Tactics rating and calculation training

**Goal:** puzzle difficulty follows the player's real strength per motif, and a calculation mode
trains seeing a whole line before moving, not only spotting the first move.
**Depends on:** Phases 3, 6a (spaced repetition), 6b (calibration, timed drills), 10c (themes,
Lichess puzzles), 13 (rating cost, to order motifs).
**Status:** planned. Gaps C5, C6, C7 in [`coaching_roadmap.md`](../coaching_roadmap.md).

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
- To be fixed by an ADR before work starts. The expected changes are:
  - rating columns on puzzles, plus a rating table and history for players (additive migration,
    with existing rows seeded and the seed version recorded);
  - the attempt endpoint takes a line for calculation mode;
  - endpoints for ratings.
- The decision on the Lichess subset's size and storage is part of the same ADR, with its
  license check (AGENTS rule 8).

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
- [ ] Every puzzle and the player have a rating, kept with its history and its version.
- [ ] Selection targets the player's rating per motif while keeping 70–80% success.
- [ ] Calculation mode scores the full line and is recorded separately from one-move solving.
- [ ] Every theme has the minimum puzzle count; sources and licenses are recorded.
