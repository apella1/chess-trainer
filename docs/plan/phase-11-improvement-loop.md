# Phase 11: Evidence-based improvement loop and recommendations

**Goal:** show honestly whether practising a weakness is followed by fewer of those mistakes in
real games, and adapt practice to match.
**Depends on:** Phases 6a and 6b (trends, sessions), and classifier versioning (S6, F9). Rates
must only be compared within one classifier version.
**Status:** Done (2026-12-01). Decisions: [ADR 0026](../adr/0026_progress_evidence_and_recommendations.md). Gained personalized recommendations (item 3.3 in
[`improvement_plan.md`](../improvement_plan.md)) on 2026-11-30; depends on Phase 10c's catalogue.

## Relationship to Phase 6
Phase 6a shows the **raw** monthly rate per type. Phase 11 adds baselines, sample-size gates,
practice-versus-game comparison, and methodology notes on top of it. It does not rebuild the trend
pipeline.

## Deliverables
- **Baselines:** a per-weakness baseline rate (mistakes per 100 user moves) over a historical
  window, recorded when focused practice on that weakness starts.
- **Comparison:** the baseline compared with the rate in games played after practice began,
  using only one classifier version.
- **Evidence gates:** a minimum number of games and moves before any trend direction is shown.
  Below that, show "not enough data yet" explicitly.
- **Correlation view:** puzzle accuracy per theme next to the in-game rate for that theme.
  It is labelled as correlation, never as cause.
- **Adaptive priority:** weaknesses that persist in recent games despite practice move up in
  session composition.
- **Progress Report page** with methodology notes.
- **Personalized recommendations (3.3):** from recurring mistakes, openings played, and puzzle
  results, recommend Phase 10c courses, themes, and master games, and positions from followed
  players' games that show the same pattern. Each recommendation states the evidence behind it
  ("7 hanging pieces in your last 20 games") and adapts as the baselines change.

## Out of scope
- Causal inference.
- Cross-user comparisons.

## Contract changes
- As built: `GET /api/progress` and `GET /api/progress/recommendations`; `DailyQueueResponse`
  gains `priorityTypes` (`api_design.md`). No migration: baselines are derived (ADR 0026 §3).
- Content: the course file gains `eco`; `master_games.pgn` gains a `MistakeTypes` header.

## Deviations from the plan
- **Baselines are derived, not recorded.** The practice start is the first own-game puzzle attempt
  of a type, which never changes; the baseline is recomputed from it, so it follows classifier
  upgrades instead of going stale (ADR 0026 §3).
- **Demo data:** the live account has 2 games since practice began (2026-11-30) and no type with 5
  attempts, so its comparisons honestly read "Not enough data yet" and the daily queue has no
  priority types yet.

## Tests
- API: rates are normalized per 100 moves, the gates hide trends below the thresholds, and versions
  are never mixed.
- Web: the insufficient-data state renders.

## Demo
1. Open **Progress** and look at the "Hanging piece" baseline and its rate since practice began.
2. See the practice recommendations update.

## Acceptance checks
- [x] Every rate is normalized per 100 moves. *`ProgressMathTest` (rate per 100 moves);
  integration test `rates are per 100 moves, use one classifier version…` (30 mistakes in 600
  moves = 5.00; a classifier-6 game left out and counted in `excludedGames`); clean-clone stack:
  3 hanging pieces in 49 moves = 6.12, classifier 7.*
- [x] No trend direction is shown below the sample-size thresholds, and this is stated explicitly.
  *`ProgressMathTest` (gates; |z| < 1.96 is "no clear change"); integration test (3 games since →
  `not_enough_data`); web `progress.test` and `ProgressPage.test` ("Not enough data yet" with
  "0 of 10 games and 0 of 300 of your moves since you started"); clean-clone stack: a 5-game
  baseline reads `not_enough_data`.*
- [x] Recommendations adapt to both puzzle accuracy and later game performance. *Integration
  tests: 2 of 6 solved → struggling, priority, `session` recommendation with attempts and
  solved; 14 more solved → no longer a priority. Same practice, games after it with the mistake
  → `persistent`, priority; games after it without → `fewer`, no priority. The daily queue then
  gives the priority type extra new puzzles and names it.*
- [x] Reports state observed changes without causal claims. *Web `progress.test` (no "because",
  "thanks to", "caused", "due to" in any comparison); the correlation table and methodology
  notes say "Correlation, not cause" and that the page "never claims practice caused it".*
- [x] Every recommendation shows the games or results it is based on; none is generic.
  *Integration test `every recommendation carries its evidence` (theme, course, master game,
  followed position: each with a count above 0 and at least one game; one move per followed
  game); no evidence → no recommendation (empty-player test); web shows each evidence game as a
  link to the move; clean-clone stack: a theme recommendation with "3 hanging piece mistakes" and
  its game.*
