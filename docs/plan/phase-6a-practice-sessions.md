# Phase 6a: Practice sessions end to end

**Goal:** the user can run a daily practice session over spaced-repetition reviews and new puzzles,
and see their history and weakness trends.
**Depends on:** Phases 3 and 5, and the stabilization fixes for F14 and F16 (S6).
**Status:** in progress. Scheduling, the trends endpoint, and the history exist. The session flow is a
placeholder, and repeat attempts are blocked (F16).

## Deliverables
- **DB:** V11 `review_schedule` and `practice_sessions` (exists).
- **API:**
  - 5-box Leitner scheduling, updated on every attempt (exists). Repeat attempts must be allowed
    (F16).
  - `GET /api/sessions/today`, `POST /api/sessions`, and `GET /api/sessions` (exist).
  - `GET /api/stats/trends`: rate per 100 user moves per type per month (exists).
- **Web:**
  - **Start Session** runs the daily queue in order, one puzzle at a time on the Train board.
  - Shows progress (n of N).
  - Records the session on finish or exit (`POST /api/sessions`).
  - Ends on a summary screen with bridges to Weaknesses and to the next session.
  - Sessions page: due count, streak, box distribution, session history, and the trend chart.
- **Focus option:** start a session limited to the top 3 weakness types (from
  `/api/stats/weaknesses`).

## Out of scope
- Difficulty calibration and timed drills (Phase 6b).
- Statistical significance (Phase 11).

## Contract changes
- Possibly a `focus` parameter on `/api/sessions/today`. Document it in `api_design.md` if it is
  added.
- No new tables.

## Tests
- API:
  - Leitner transitions (solve advances one box, a fail returns to box 1, box 5 caps).
  - A repeat attempt is accepted.
  - The queue puts due items before new ones.
- Web: the session runner advances through the queue and records the session once.

## Demo
1. Open **Sessions** and click **Start Session**.
2. Solve and fail some puzzles, and finish the session. The summary and history update.
3. The next day, the failed puzzles are due again in box 1.

## Acceptance checks
- [ ] Failed puzzles return to box 1. Solved puzzles advance to longer intervals. Both happen
      across repeat attempts.
- [ ] A session can be started, completed, and recorded with no placeholder UI left (AGENTS rule 14).
- [ ] A focused session draws puzzles from the user's top weakness types.
- [ ] The trend chart shows whether a mistake type's rate is falling across months.
