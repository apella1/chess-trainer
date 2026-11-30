# Phase 8b: Rating-band calibration

**Goal:** mistake severity fits the player's level. A 1100 player and a 2000 player are not judged
by the same win-percentage thresholds.
**Depends on:** Phase 8. Split out of Phase 8 on 2026-11-30 (owner decision, ADR 0017).
**Status:** planned.

## Deliverables
- Derive `users.rating_band` from the player's recent games (versioned, re-derivable).
- Severity thresholds in `classify.py` depend on the band, with named constants per band.
- Bump `classify.CLASSIFIER_VERSION`. Reclassification writes new versioned rows and never
  overwrites history (AGENTS rule 11).

## Out of scope
- Changing the engine settings or the review prompt.

## Contract changes
- None expected in the API. A new classifier version on `mistakes`.

## Tests
- Worker: thresholds per band at the band edges, and reclassification keeps the old version's rows.

## Demo
1. Compare the weakness profile of a low-rated and a high-rated followed player before and after.

## Acceptance checks
- [ ] Severity thresholds depend on the player's rating band, shown by tests at each band edge.
- [ ] Reclassification is versioned and leaves earlier results intact.
