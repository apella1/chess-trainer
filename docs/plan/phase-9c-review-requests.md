# Phase 9c: Review requests and in-app notifications

**Goal:** a player asks for a game review when they want one, sees how long it will take, can
leave the page while it runs, and is told in the app when it is ready.
**Depends on:** Phase 9 and workstream S7 (shared buttons, dialogs, and status components).
**Status:** done 2026-12-01 (ADR 0020; commits `355e754`..`7a8e3f5`). Inventory items 2.1, 2.4, A6, A10, and A12 in [`improvement_plan.md`](../improvement_plan.md).

## Context
ADR 0014 already generates reviews on demand, but the request is implicit: opening a game page
requests its review, polling stops when the tab is hidden, and nothing tells the player when a
review they waited for is done. The header pill shows engine analysis counts and failed jobs,
which mean little to a player now that reviews are the visible background work.

## Deliverables
- **Explicit request (web, API):** the game page's review panel shows **Get an AI review** instead
  of requesting on page load. "Train on this game's mistakes" also requests the review, so it is
  ready after practice. Both use the existing idempotent `POST /api/games/{gameId}/review`.
- **Estimate (API, web):** the request response and the review status carry an estimate:
  queue position and expected seconds, from the median duration of recent `review_game` jobs
  (fallback constant when there is no history). Shown as "about 2 minutes, 1 ahead of you".
- **Background and notifications (API, web):**
  - Requested reviews are tracked per user (the job payload already records the game; the
    requester is added).
  - A notifications list in the header: "Review ready: vs. opponent, 30 Nov" linking to the game,
    and "Review failed" with a retry link. Notifications are marked read when opened.
  - Polling uses `src/lib/polling.ts` and continues while any request is pending, in any view,
    including a hidden tab at a slower interval (amends ADR 0014's hidden-tab rule; finding A6).
- **Header (web):** remove the "Analyzing N" count and the failed-jobs badge from the header pill
  (2.4). The pill shows only the player's pending review requests. Engine and job health stay on
  the Status page.
- **Review history (A10):** regenerating keeps the previous review as a versioned row instead of
  overwriting it (AGENTS rule 11); the ADR decides the key.
- **Demo data (A12):** a fixture game whose mistake yields a qualifying puzzle.
- **States:** requested, queued (with estimate), writing, ready, flagged (validation failed,
  shown with the existing notice), failed (with retry).

## Out of scope
- Browser or OS notifications, email, and push.
- AI conversations (Phase 10b).

## Contract changes (ADR required before building, AGENTS rule 9)
- New ADR amending ADR 0014: explicit requests, requester, estimates, notification storage, and
  hidden-tab polling.
- Likely a `notifications` table (additive migration, `data_model.md`) or a derived view over
  requested jobs; decided in the ADR.
- Endpoints: `GET /api/notifications`, `POST /api/notifications/{id}/read`; the review request and
  status responses gain `estimateSeconds` and `queuePosition` (`api_design.md`, `web/src/types`).

## Tests
- API: the estimate from job history and its fallback; notifications are scoped to the requesting
  user (tenant isolation); a repeated request does not create a second notification.
- Worker: the requester is carried through the job; completion and failure create one
  notification each, and a retry does not duplicate it.
- Web: the panel shows every state; the header no longer shows analysis counts; a notification
  arrives after leaving the game page.

## Demo
1. Open a game without a review. Click **Get an AI review** and read the estimate.
2. Go to Sessions. When the review finishes, the header shows "Review ready"; open it.

## Acceptance checks
- [x] Opening a game page does not request a review; the button or the training bridge does.
  Browser check on the cold-started stack: no review POST on page load, exactly one after
  **Get an AI review**; `ReviewPanel.test.tsx` and the bridge test in `GameDetailPage.test.tsx`.
- [x] An estimate is shown for every queued request ("Queued: about a minute"; browser check).
  The estimate comes from recent review durations (`ReviewRequestIntegrationTest`).
- [x] A review requested before leaving the page completes and produces exactly one notification.
  Browser check against the local model: the bell showed "1 new" 21 s after leaving the page,
  and opening it cleared the badge; repeat requests return the same request (API test).
- [x] The header shows no "Analyzing" count or failed-jobs badge; failed jobs remain on Status
  (`ActivityPill.test.tsx` fails if the pill even fetches the job summary; browser check).
- [x] Loading, queued, ready, flagged, and failed states use S7's shared components (`Button`,
  `ConfirmDialog`; `ReviewPanel.test.tsx` covers each state).
- [x] Regenerating keeps the earlier review (A10): browser check left revisions 1 and 2 in
  `game_reviews`; `test_db.py` covers revisions and a retried job writing once. Live: V17 applied
  after backup `backups/chess_trainer_20261201_000534.dump`; 207 reviews became revision 1,
  game count unchanged (49,133).
- [x] A fresh stack seeded from fixtures gets a real puzzle (A12): `test_fixture_puzzle.py` at
  production depth, and the browser check found it on Train.
