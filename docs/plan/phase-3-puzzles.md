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
- `worker/tests/test_puzzles.py`: uniqueness at and just below the threshold, decided positions at
  and outside 20–90, FEN dedup (existing and within one game), missing multi-PV, user rows only.

## Demo
1. Open **Train** and solve puzzles drawn from your own games.
2. Use a hint, fail one, and see the refutation.

## Acceptance checks
- [x] Every puzzle has a clear, unique solution according to the filters (`test_puzzles.py`, S5).
- [x] Attempts persist.
- [x] No puzzle comes from a decided position (`test_puzzles.py`, S5).
- [x] Puzzles come only from the user's own mistakes, with the user to move (fixed `dc39e31`).
- [x] A puzzle can be attempted more than once, and each attempt moves the Leitner schedule
      (fixed F16; `PuzzleAttemptIntegrationTest`).
