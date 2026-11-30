# Phase 11: Evidence-based improvement loop and recommendations

**Goal:** show honestly whether practising a weakness is followed by fewer of those mistakes in
real games, and adapt practice to match.
**Depends on:** Phases 6a and 6b (trends, sessions), and classifier versioning (S6, F9). Rates
must only be compared within one classifier version.
**Status:** planned. Gained personalized recommendations (item 3.3 in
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
- New stats endpoints (document them in `api_design.md`).
- Possibly a baselines table (additive migration and `data_model.md`).

## Tests
- API: rates are normalized per 100 moves, the gates hide trends below the thresholds, and versions
  are never mixed.
- Web: the insufficient-data state renders.

## Demo
1. Open **Progress** and look at the "Hanging piece" baseline and its rate since practice began.
2. See the practice recommendations update.

## Acceptance checks
- [ ] Every rate is normalized per 100 moves.
- [ ] No trend direction is shown below the sample-size thresholds, and this is stated explicitly.
- [ ] Recommendations adapt to both puzzle accuracy and later game performance.
- [ ] Reports state observed changes without causal claims.
- [ ] Every recommendation shows the games or results it is based on; none is generic.
