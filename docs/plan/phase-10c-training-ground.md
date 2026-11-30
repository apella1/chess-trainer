# Phase 10c: Training ground

**Goal:** a player can study beyond their own games: progressive opening courses, tactical and
positional themes by level, and master games, with progress that is kept and resumed daily.
**Depends on:** Phase 10b (the coach explains lessons).
**Status:** planned. Inventory items 3.1, 3.2, 3.4, and A5 in [`improvement_plan.md`](../improvement_plan.md).
Absorbs Phase 12a (Lichess puzzle supplement).

## Deliverables
- **Training section (web):** a new top-level area with Openings, Themes, and Master games, each
  organized by level (for example beginner, club 1000–1400, intermediate 1400–1800).
- **Opening courses:** an opening (first course: the Ruy Lopez) is taught in ordered steps:
  ideas, main line with the reason for each move, popular variations, common mistakes and traps,
  and plans. Each step ends with practice positions (play the next move of the line). The coach
  (10b) answers questions in every step. Lines come from the Lichess opening data already bundled
  (ADR 0019); explanatory text is written from engine facts and checked like reviews.
- **Themes:** a catalogue beyond today's mistake types (forks, pins, skewers, discovered attacks,
  back rank, deflection, outposts, weak squares, pawn structures, endgames), each with a mastery
  level and a "learn next" order. Practice positions come from the Lichess puzzle database (CC0)
  with `source = 'lichess'`, labelled as supplementary and never counted in weakness statistics.
- **Master games:** a curated, license-checked set of public master games, replayed in the
  integrated analysis view with the coach.
- **Progress:** per-user progress per course step and theme; "Continue where you left off" and a
  daily practice suggestion on the Sessions page.
- **Stale puzzles (A5):** puzzles whose source move is no longer an error under the current
  classifier are retired with a recorded version, never deleted (AGENTS rule 11).

## Out of scope
- Personalized recommendations across the catalogue (Phase 11).
- Paid or licensed content.

## Open decisions (ADRs before building)
- Content sources and licenses for master games and puzzles (AGENTS rule 8): candidates are the
  Lichess puzzle database (CC0) and public-domain historical master games.
- Course content format and storage (files in the repo versus tables), and who authors it.
- Mastery model: what completion means for a step and a theme.

## Contract changes
- Tables for courses, steps, themes, and per-user progress (additive migrations, `data_model.md`).
- Endpoints for the catalogue and progress (`api_design.md`); import scripts in `scripts/`.

## Tests
- Import: the puzzle subset and master games load idempotently with their recorded source.
- API: progress is per user; supplementary puzzles never enter weakness statistics.
- Web: a course resumes at the last step; empty and loading states link to the next step.

## Demo
1. Open Training → Openings → Ruy Lopez. Complete the first step and its practice positions.
2. Come back the next day: **Continue** opens the next step.
3. Open Themes, pick a theme at your level, and practise supplementary puzzles.

## Acceptance checks
- [ ] A course step can be completed and is resumed later at the next step.
- [ ] Themes show a level and a "learn next" order.
- [ ] Every imported item records its source and license.
- [ ] Supplementary puzzles are labelled and excluded from weakness statistics.
- [ ] Retired puzzles keep their rows and record the classifier version that retired them.
