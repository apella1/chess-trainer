# Phase 6b: Difficulty calibration and timed drills

**Goal:** practice stays in the 70–80% success band, and time-pressure weaknesses get practice under
time pressure.
**Depends on:** Phase 6a.
**Status:** planned.

## Deliverables
- **Calibration:** when choosing new puzzles, track the rolling success rate over the last N
  attempts and select by `difficulty_est`. Pick easier puzzles below 70% and harder ones above
  80%. The window and thresholds are named constants.
- **Timed drills:** a drill mode with a visible countdown per puzzle for puzzles tagged
  `time_pressure`, or any chosen type. A timeout counts as a failure. Response time is stored in
  `puzzle_attempts.time_ms`.
- **Web:** a drill launcher on the Sessions page and the countdown UI on the Train board.

## Out of scope
- Per-user rating-band thresholds (Phase 8).
- Statistical reporting (Phase 11).

## Contract changes
- New query parameters for difficulty and drill selection (document them in `api_design.md`).
- Any new column needs an additive migration and an update to `data_model.md`.

## Tests
- API: selection moves difficulty in the right direction at the band edges.
- Web: the countdown expires and records a failure with `timeMs`.

## Demo
1. Run a timed drill on `time_pressure` puzzles.
2. Over several sessions the success rate settles near 70–80%.

## Acceptance checks
- [ ] Puzzle selection adjusts toward a 70–80% success rate, shown by a test at both band edges.
- [ ] Timed drills enforce the per-puzzle limit and persist the response time.
