# Phase 10c: Training ground

**Goal:** a player can study beyond their own games: progressive opening courses, tactical and
positional themes by level, and master games, with progress that is kept and resumed daily.
**Depends on:** Phase 10b (the coach explains lessons).
**Status:** Done (2026-12-01). Decisions: [ADR 0024](../adr/0024_training_ground_content_and_progress.md), [ADR 0025](../adr/0025_retiring_stale_puzzles.md). Inventory items 3.1, 3.2, 3.4, and A5 in [`improvement_plan.md`](../improvement_plan.md).
Absorbs Phase 12a (Lichess puzzle supplement).

## Deliverables
- **Training section (web):** a new top-level area with Openings, Themes, and Master games, each
  organized by level (for example beginner, club 1000–1400, intermediate 1400–1800).
- **Opening courses:** an opening (first course: the Ruy Lopez; since 2026-12-03 also the Italian
  Game, Scotch Game, Scandinavian Defence, and London System) is taught in ordered steps:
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
- As built (ADR 0024): no content or progress tables. Content is files in
  `api/src/main/resources/content/`; progress is derived from `puzzle_attempts`. V20 adds
  `users.kind`, `games.license`, and `puzzles.external_id`, `source_url`, `license`, `rating`,
  `retired_at`, `retired_classifier_version` (`data_model.md`).
- Endpoints `GET /api/training/today`, `/courses`, `/courses/{id}`, `/themes`,
  `/themes/{id}/puzzles`, `/master-games`; `PuzzleDto` gains `rating`, `sourceUrl`, `license`;
  `GameDetailDto` gains `master` (`api_design.md`). Scripts `scripts/compile_courses.sh` and
  `scripts/import_lichess_puzzles.sh`.

## Deviations from the plan
- **Positional themes** (outposts, weak squares, pawn structures) are not in the catalogue: the
  Lichess puzzle tags have no such themes, and tactics puzzles cannot test them. The catalogue has
  17 themes over three levels, including rook and pawn endgames. Follow-up for a later phase.
- **The coach in course steps** answers on the practice positions (after the attempt, like every
  puzzle); the line viewer itself has no coach panel.

## Tests
- Import: the puzzle subset and master games load idempotently with their recorded source.
- API: progress is per user; supplementary puzzles never enter weakness statistics.
- Web: a course resumes at the last step; empty and loading states link to the next step.

## Demo
1. Open Training → Openings → Ruy Lopez. Complete the first step and its practice positions.
2. Come back the next day: **Continue** opens the next step.
3. Open Themes, pick a theme at your level, and practise supplementary puzzles.

## Acceptance checks
- [x] A course step can be completed and is resumed later at the next step. *API test
  `a completed course step is resumed at the next step, per account`; web `CoursePage.test`;
  clean-clone stack: two solved positions → step 1 complete, `currentStepId` and today's
  suggestion move to `main-line` (step 2 of 5); a second account starts at step 1.*
- [x] Themes show a level and a "learn next" order. *API test `themes have a level and a
  learn-next order…` (9 of 10 solved → mastered, learn next moves on); web `TrainingPage.test`;
  clean-clone stack: levels beginner, club, intermediate; learn next `hanging-piece`.*
- [x] Every imported item records its source and license. *API test `every bundled item is
  imported once…` (idempotent on restart); clean-clone and live startup log: 21 practice
  positions, 680 puzzles, 5 master games; Lichess puzzles carry CC0-1.0, URL, and rating; master
  games "Public domain (game score of 1858)" and their source URL.*
- [x] Supplementary puzzles are labelled and excluded from weakness statistics. *API test
  `bundled puzzles never enter the player's own training…` (`/api/puzzles/next` 204, empty daily
  queue and theme filter, no `review_schedule` row); web `ThemePracticePage.test` (source,
  license, "not counted in your weaknesses"); clean-clone stack: 4 attempts, 0 schedule rows.*
- [x] Retired puzzles keep their rows and record the classifier version that retired them.
  *Worker DB tests `TestRetireStalePuzzles` (row kept, `active = false`, `retired_at`,
  `retired_classifier_version`; current mistakes untouched) and the classifier-upgrade test. Live:
  1 of 4,645 own puzzles is stale; it is retired when its game's puzzles are next generated or the
  next classifier upgrade completes.*
