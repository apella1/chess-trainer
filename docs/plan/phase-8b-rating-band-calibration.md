# Phase 8b: Rating-band calibration

**Goal:** mistake severity fits the player's level. A 1100 player and a 2000 player are not judged
by the same win-percentage thresholds.
**Depends on:** Phase 8. Split out of Phase 8 on 2026-11-30 (owner decision, ADR 0017).
**Status:** in progress (ADR 0018).

## Deliverables
- Each game is judged at the band of the player's rating in that game (`games.user_rating`), with
  `users.rating_band` (derived from recent games, refreshed by the worker) as the fallback
  (ADR 0018, owner decision).
- Severity thresholds depend on the band, with named constants per band in `winprob.py`, where
  the thresholds live (`winprob.RATING_BANDS`).
- Bump `classify.CLASSIFIER_VERSION` to `6`. Every run records the band it used.
- Existing analyzed games are re-derived from their stored evals into new versioned runs (no
  Stockfish); source runs stay untouched (AGENTS rule 11).

## Out of scope
- Changing the engine settings or the review prompt.

## Contract changes
- V16: `analysis_runs.rating_band` and `analysis_runs.derived_from_run_id` (nullable).
- Classifier version `6`. No API, env var, or job-kind changes.

## Tests
- Worker: thresholds per band at the band edges, and reclassification keeps the old version's rows.
- Worker (db): re-derivation creates a new run from stored evals, moves `current_run_id`, leaves
  the source run and its mistakes intact, and is idempotent.

## Demo
1. Compare the weakness profile of a low-rated and a high-rated followed player before and after.

## Acceptance checks
- [ ] Severity thresholds depend on the player's rating band, shown by tests at each band edge.
- [ ] Reclassification is versioned and leaves earlier results intact.
