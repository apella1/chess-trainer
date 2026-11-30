# ADR 0015: Puzzle difficulty blends an engine prior with the user's own results
## Status
Accepted (2026-11-30, owner chose "both, blended")
## Context
Phase 6b calibrates practice toward a 70–80% success rate by choosing easier or harder puzzles.
The plan said to select by `puzzles.difficulty_est`. In the live data that column is 1.0 for 3,920
of 3,927 puzzles. The worker computes `min(win_pct_loss / 15, 1)`, and puzzles only come from
mistakes that lose 15 or more points, so the value always caps. Every solution is also one move
long. Selecting by `difficulty_est` would pass a unit test and do nothing for the user.

No validated difficulty measure exists for a single user's puzzles. Lichess rates puzzles from
millions of attempts, which this app does not have. Two weaker signals are available:
- **Engine and board features.** Forcing moves (captures and checks) are the first moves club
  players look for, so a puzzle solved by one is easier than one solved by a quiet move. Some
  motifs (pins, skewers, forks) are harder to see than others (hanging pieces, captures).
- **The user's own results.** A user's failure rate on a mistake type is direct evidence of how
  hard those puzzles are for that user. It needs attempts before it means anything.
## Decision
- **Engine prior (worker).** `puzzles.difficulty_prior` (0–1) is a per-type base value
  (`puzzles.TYPE_DIFFICULTY_PRIOR`) plus a forcing-move adjustment (`CAPTURE_ADJUST`,
  `CHECK_ADJUST`, `QUIET_ADJUST`), clamped to `[PRIOR_MIN, PRIOR_MAX]`. The value is
  `DIFFICULTY_VERSION`. Every new puzzle gets it. Existing puzzles are backfilled by the worker at
  startup, in batches, for rows whose `difficulty_version` is not the current one. The backfill is
  idempotent and versioned (AGENTS rule 11). `difficulty_est` is kept as it is and no longer used
  for selection.
- **Blend (API, at selection time).** A puzzle's effective difficulty treats the prior as
  `BLEND_PSEUDO_ATTEMPTS` (K) attempts at that difficulty, combined with the user's real
  attempts on the puzzle's mistake type (its first theme):
  `effective = (prior * K + failures_type) / (K + attempts_type)`. With no attempts it equals the
  prior. As attempts accumulate it moves to the user's failure rate on that type. A missing
  prior counts as `DEFAULT_PRIOR` (0.5).
- **Calibration.** Over the user's last `CALIBRATION_WINDOW` (20) attempts:
  - below `CALIBRATION_MIN_ATTEMPTS` (5): no calibration, and the newest puzzles come first, as
    before;
  - success below `BAND_LOW` (0.70): target = recent level − `DIFFICULTY_STEP` (0.10);
  - success above `BAND_HIGH` (0.80): target = recent level + `DIFFICULTY_STEP`;
  - otherwise: target = recent level.

  "Recent level" is the mean effective difficulty of the puzzles in the window. New puzzles are
  ordered by distance from the target. This applies to new puzzles in `/api/sessions/today` and
  to `/api/puzzles/next`. Due reviews are not reordered, because spaced repetition decides when
  they come back.
- Drill attempts count toward the window like any other attempt.
## Rationale
- The prior gives a usable spread from day one without needing any attempts.
- The user's results replace the guess as evidence accumulates, which is what a one-user app can
  measure honestly.
- Moving the target one step from the user's recent level adjusts gradually instead of jumping
  to the extremes. It also stays correct as the user improves.
- New nullable columns and a versioned backfill leave existing data untouched.
## Consequences
- V13 adds `puzzles.difficulty_prior` and `puzzles.difficulty_version`.
- The type priors and forcing adjustments are unvalidated heuristics. Changing them means bumping
  `DIFFICULTY_VERSION`, which re-derives the prior on the next worker start.
- The effective-difficulty formula exists in two places: the SQL ordering and the Kotlin level
  computation. Both name this ADR, and an integration test covers them together.
- Per-user rating bands (Phase 8) and statistics on whether calibration works (Phase 11) stay out
  of scope.
