# Phase 6b: Difficulty calibration and timed drills

**Goal:** practice stays in the 70–80% success band, and time-pressure weaknesses get practice under
time pressure.
**Depends on:** Phase 6a. ADR 0015.
**Status:** in progress.

## Deliverables
- **Difficulty (ADR 0015):** `difficulty_est` caps at 1.0 for almost every puzzle, so it cannot
  drive selection. The worker stores an engine prior (`difficulty_prior`: mistake type plus
  forcing-move adjustment, versioned, with existing puzzles backfilled). At selection time the API
  blends the prior with the user's own failure rate on the puzzle's type.
- **Calibration:** when choosing new puzzles (`/api/sessions/today` and `/api/puzzles/next`), track
  the success rate over the last N attempts and order by distance from a target difficulty. The
  target is easier below 70%, harder above 80%, and unchanged in between. The window, thresholds,
  and step are named constants.
- **Timed drills:** a drill mode with a visible countdown per puzzle for puzzles tagged
  `time_pressure` (the source mistake's tag), or any chosen type. A timeout counts as a failure,
  and so does a late answer: the API enforces the limit sent with the attempt. Response time is
  stored in `puzzle_attempts.time_ms`.
- **Web:** a drill launcher on the Sessions page and the countdown UI on the Train board.

## Out of scope
- Per-user rating-band thresholds (Phase 8).
- Statistical reporting (Phase 11).

## Contract changes
- V13: `puzzles.difficulty_prior`, `puzzles.difficulty_version` (nullable, additive).
- `GET /api/sessions/today`: optional `tag` (source-mistake tag, for example `time_pressure`).
  The response adds `calibration`.
- `POST /api/puzzles/{id}/attempts`: optional `timeLimitMs`. A late or untimed answer is stored as
  failed.
- No new endpoints, tables, job kinds, or env vars.

## Tests
- API: selection moves difficulty in the right direction at the band edges.
- Web: the countdown expires and records a failure with `timeMs`.

## Demo
1. Run a timed drill on `time_pressure` puzzles.
2. Over several sessions the success rate settles near 70–80%.

## Acceptance checks
- [ ] Puzzle selection adjusts toward a 70–80% success rate, shown by a test at both band edges.
- [ ] Timed drills enforce the per-puzzle limit and persist the response time.
