# Phase 3: Puzzles from your mistakes

**Goal:** the user practises on positions from their own games, where one clear move was missed.
**Depends on:** Phase 2.
**Status:** built. Acceptance gaps are open (S5 tests, S6 fixes).

## Deliverables
- **DB:** V6 `puzzles` and `puzzle_attempts`. V7 and V8 adjust the types (double precision and
  jsonb arrays).
- **Worker:** the `generate_puzzles` job, applying the quality filters in `chess_analysis.md`.
- **API:** `GET /api/puzzles/next` (optional `theme` filter), `GET /api/puzzles/themes`,
  `GET /api/puzzles/{id}/solution`, and `POST /api/puzzles/{id}/attempts`.
- **Web:** Train page with click-to-move and drag, legal-move hints, a hint button, retry and
  restart, refutation display, and theme grouping.

## Out of scope
- Spaced repetition (Phase 6a).
- Lichess puzzles (Phase 12a).

## Contract changes
- The tables and endpoints above.
- The `generate_puzzles` job kind.

## Tests
- Planned in S5: `test_puzzles.py` covering uniqueness (≥ 15 points), decided positions (outside
  20–90), and FEN dedup.

## Demo
1. Open **Train** and solve puzzles drawn from your own games.
2. Use a hint, fail one, and see the refutation.

## Acceptance checks
- [ ] Every puzzle has a clear, unique solution according to the filters. The filter is
      implemented but untested (S5).
- [x] Attempts persist.
- [ ] No puzzle comes from a decided position. Implemented but untested (S5).
- [ ] Puzzles come only from the user's mistakes (user to move) and from real missed
      opportunities. Today opponent errors also become puzzles in which the user plays the
      opponent's side (F14, S6).
- [ ] A puzzle can be attempted more than once. Repeat attempts are rejected (F16, S6).
