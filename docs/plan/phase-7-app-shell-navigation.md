# Phase 7: App shell and navigation

**Goal:** the app feels like one product. Every feature is one click away, background work is
visible, and no view is a dead end.
**Depends on:** Phase 6a (and 6b if it is done).
**Status:** planned.

## Deliverables
- **App shell:**
  - Collapsible sidebar on desktop and a slide-out drawer on mobile.
  - Highlights the active route.
  - A badge shows the number of due reviews.
  - Keyboard shortcuts for the main sections.
- **Activity pill:** a header indicator that polls `/api/jobs/summary`, showing sync, analysis,
  and review progress without blocking the page.
- **Failed jobs:** a way to see failed jobs and their `last_error`, and to retry them. This needs a
  small jobs endpoint; document it in `api_design.md`.
- **Job retention:** remove or archive `done` jobs older than N days (ADR 0002). It must be scoped
  and must never touch user data (AGENTS rule 11).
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
  - Sound on or off.
  - Dark mode.
- **Branding:** "Chess Trainer" everywhere the user can see it.

## Out of scope
- Accounts and login (Phase 8).
- The public landing redesign (Phase 9).

## Contract changes
- A failed-jobs list and retry endpoint.
- The `/settings` route.
- No user tables.

## Tests
- Web:
  - The shell renders all sections.
  - The pill reflects the job summary states.
  - The breadcrumbs navigate.
- API: retention never deletes `pending` or `running` jobs.

## Demo
1. Navigate everything from the sidebar and watch the activity pill during a sync.
2. Jump from a puzzle to the original game, then back to training.

## Acceptance checks
- [ ] Every core page is reachable within one click from anywhere.
- [ ] Background jobs show a persistent, non-blocking indicator, and failed jobs are visible.
- [ ] Every view links to the next step in the coaching loop.
- [ ] The mobile layout works, with an accessible drawer.
