# Phase 8b: Rating-band calibration

**Goal:** mistake severity fits the player's level. A 1100 player and a 2000 player are not judged
by the same win-percentage thresholds.
**Depends on:** Phase 8. Split out of Phase 8 on 2026-11-30 (owner decision, ADR 0017).
**Status:** done 2026-11-30 (ADR 0018).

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
   (Full steps: README, Phase 8b.)

## Acceptance checks
- [x] Severity thresholds depend on the player's rating band, shown by tests at each band edge.
  `test_rating_bands.py`: rating edges of every band (799/800 … 1999/2000) and, per band, the
  inaccuracy, mistake, blunder, and opening-forgiveness edges. On the cold-started stack the same
  move (32.Rxe4, −13 win%) was a `mistake` for a 1700 player and an `inaccuracy` for a 500 player.
- [x] Reclassification is versioned and leaves earlier results intact.
  `test_db.py::TestRederivation` (source run, evals, and mistakes unchanged; new run with
  classifier `6`, band, and `derived_from_run_id`; idempotent; never overwrites a newer run).
  Rehearsed on a restored copy of the live backup (9,330 games in 112 s, no failures), then run
  live after backup `backups/chess_trainer_20261130_211010.dump`: every current run is now
  classifier `6` (9,386), 9,370 runs were re-derived with eval counts equal to their sources, and
  all engine runs (9,400) and their 100,857 mistakes are kept. The owner's flagged errors went from
  14,329 to 10,206.
