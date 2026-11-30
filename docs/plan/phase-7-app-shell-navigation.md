# Phase 7: App shell and navigation

**Goal:** the app feels like one product. Every feature is one click away, background work is
visible, and no view is a dead end.
**Depends on:** Phase 6a (and 6b if it is done). ADR 0016.
**Status:** done (2026-11-30). V14 applied to the live database after a backup.

## Deliverables
- **App shell:**
  - Collapsible sidebar on desktop and a slide-out drawer on mobile.
  - Highlights the active route.
  - A badge shows the number of due reviews.
  - Keyboard shortcuts for the main sections.
- **Activity pill:** a header indicator that polls `/api/jobs/summary`, showing sync, analysis,
  and review progress without blocking the page.
- **Failed jobs:** a way to see failed jobs and their `last_error`, and to retry them. This needs a
  small jobs endpoint; document it in `api_design.md`. The 7,800 stale pre-ADR-0014 review jobs
  are marked failed by the V14 data migration (ADR 0016).
- **Job retention:** remove or archive `done` jobs older than N days (ADR 0002). It must be scoped
  and must never touch user data (AGENTS rule 11). The worker deletes only `done` jobs older than
  `JOB_RETENTION_DAYS` (default 30), hourly (ADR 0016).
- **Navigation bridges audit:** confirm every view links to the next step in the coaching loop
  (AGENTS rule 12):
  - Game → Train this game's mistakes.
  - Review → Practise the habit to fix.
  - Weakness card → Start a focused session.
  - Puzzle → Open the original game at that move.
  - Fill any gaps found.
- **Breadcrumbs** for nested views, for example Games › vs opponent › Move 24.
- **Settings page** (`/settings`):
  - The current username (a user switcher until Phase 8).
  - Board theme.
  - Coordinates on or off.
  - Sound on or off. Short tones for move, correct, wrong, and time's up, synthesized with the
    Web Audio API (no audio files). Off by default.
  - Dark mode.
- **Branding:** "Chess Trainer" everywhere the user can see it.

## Out of scope
- Accounts and login (Phase 8).
- The public landing redesign (Phase 9).

## Contract changes
- `GET /api/jobs/failed` and `POST /api/jobs/{id}/retry` (ADR 0016).
- `PuzzleDto` adds `gameId` and `ply` (the source game and move) for "open the original game".
- `GET /api/sessions/today` adds an optional `gameId` (train one game's mistakes).
- V14: a data-only migration that marks stale review jobs failed. Env var `JOB_RETENTION_DAYS`.
- Routes: `/settings`, and the deep links `/games/:id?ply=N` and `/sessions?focus=…|tag=…|game=…`.
- No user tables.

## Tests
- Web:
  - The shell renders all sections.
  - The pill reflects the job summary states.
  - The breadcrumbs navigate.
- Worker (retention lives there, ADR 0016): retention never deletes `pending`, `running`, or
  `failed` jobs.
- API: failed-jobs list and retry.

## Demo
1. Navigate everything from the sidebar and watch the activity pill during a sync.
2. Jump from a puzzle to the original game, then back to training.

## Acceptance checks
- [x] Every core page is reachable within one click from anywhere.
      *(`AppShell.test.tsx`: every section is linked and the active one is marked. Browser demo on
      an isolated stack: all 36 from-to pairs of the six sections took one sidebar click and
      highlighted the target. `g` shortcuts also tested.)*
- [x] Background jobs show a persistent, non-blocking indicator, and failed jobs are visible.
      *(`ActivityPill.test.tsx`: idle, analysis, review, failed, and sync states. `FailedJobs.test.tsx`
      and `FailedJobsIntegrationTest`: list, retry, and the 409 guard. Browser demo: the pill showed
      "1 failed" and linked to the list with `last_error`; Retry made it show "Analyzing 1", then
      "Idle", with no reload. Retention: `TestJobRetention` and `test_job_retention.py`, and the
      demo worker deleted only a 40-day-old done job.)*
- [x] Every view links to the next step in the coaching loop.
      *(Bridges table in `docs/frontend.md`. Browser demo: weakness card → focused session; a
      puzzle, after the answer → its game at that move, with breadcrumbs → train this game's
      mistakes; review habit → practise this game's mistakes; failed job → its game.
      `GameQueueIntegrationTest` covers the API side.)*
- [x] The mobile layout works, with an accessible drawer.
      *(Browser demo at 390×844: no horizontal scroll; the drawer is a modal `<dialog>` with focus
      inside; Esc closes it; choosing a section navigates and closes it. `AppShell.test.tsx` covers
      open and close.)*
