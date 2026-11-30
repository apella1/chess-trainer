# Phase 6a: Practice sessions end to end

**Goal:** the user can run a daily practice session over spaced-repetition reviews and new puzzles,
and see their history and weakness trends.
**Depends on:** Phases 3 and 5, and the stabilization fixes for F14 and F16 (S6).
**Status:** done (2026-11-30). All acceptance checks pass. The browser demo ran headless (Playwright)
against an isolated stack seeded from `fixtures/pgn`, not the live database.

## Deliverables
- **DB:** V11 `review_schedule` and `practice_sessions` (exists).
- **API:**
  - 5-box Leitner scheduling, updated on every attempt, including repeat attempts (exists;
    F16 fixed).
  - `GET /api/sessions/today`, `POST /api/sessions`, and `GET /api/sessions` (exist).
    `/today` also returns the full puzzles, the box distribution, and the day streak.
  - A due review is an attempted puzzle past its `due_at`. Puzzles the queue hands out stay new
    until they are attempted (fixed 2026-11-30).
  - `GET /api/stats/trends`: rate per 100 user moves per type per month (exists).
- **Web:**
  - **Start Session** runs the daily queue in order, one puzzle at a time on the Train board
    (`PuzzleBoard`, shared with `/train`, inside `SessionRunner`). No retry in a session: only the
    first result counts, so a failed puzzle stays in box 1.
  - Shows progress (n of N).
  - Records the session once on finish or exit (End session, or leaving the page), and only if
    at least one puzzle was attempted (`POST /api/sessions`).
  - Ends on a summary screen with bridges to Weaknesses and to the next session.
  - Sessions page: due count, streak, box distribution, session history, and the trend chart,
    with each type marked falling or rising from its first to its last month.
- **Focus option:** start a session limited to the top 3 weakness types (from
  `/api/stats/weaknesses`).

## Out of scope
- Difficulty calibration and timed drills (Phase 6b).
- Statistical significance (Phase 11).

## Contract changes
- `GET /api/sessions/today` takes an optional `focus` (comma-separated mistake types). Its
  response adds `puzzles`, `focusTypes`, `boxes`, and `streakDays`. All additions are additive
  and documented in `api_design.md`.
- `POST /api/sessions` derives `startedAt` from `durationMs` and returns 400 for inconsistent
  counts.
- No new tables, endpoints, or env vars.

## Tests
- API:
  - Leitner transitions (solve advances one box, a fail returns to box 1, box 5 caps).
  - A repeat attempt is accepted.
  - The queue puts due items before new ones.
- Web: the session runner advances through the queue and records the session once.
- Tests: `PracticeQueueIntegrationTest`, `PracticeStreakTest`, `ReviewScheduleRepositoryTest`,
  and `SessionRunner.test.tsx`.

## Demo
1. Open **Sessions** and click **Start Session**.
2. Solve and fail some puzzles, and finish the session. The summary and history update.
3. The next day, the failed puzzles are due again in box 1.

## Acceptance checks
- [x] Failed puzzles return to box 1. Solved puzzles advance to longer intervals. Both happen
      across repeat attempts. *(`PracticeQueueIntegrationTest`: boxes 1→2→3→4→5→5→1, with
      due-now only in box 1.)*
- [x] A session can be started, completed, and recorded with no placeholder UI left (AGENTS rule 14).
      *(Browser demo: Start Session stays on `/sessions` and runs 4 puzzles with n of N progress
      and no Try Again. The summary shows 2 of 4 and is saved once. History shows 2/4. Boxes go
      to 2,2,0,0,0 with 2 due again. A focused session ended early records 1/1 with its focus
      types. Each session is POSTed exactly once, with no console errors.)*
- [x] A focused session draws puzzles from the user's top weakness types. *(Integration test.
      Against the live data on 2026-11-30, every puzzle in the focused queue for two accounts
      carried one of that account's top three types.)*
- [x] The trend chart shows whether a mistake type's rate is falling across months.
      *(Browser demo: "Hanging Piece ↓ falling 14.29 → 0 (2026-09 to 2026-11)". A type missing
      from an analyzed month counts as 0; see `lib/trends.test.ts`.)*
