# Phase 10: Guided first-value onboarding

**Goal:** a new player goes from sign-up to their first review and first personal puzzle in about
two minutes, without ever seeing an empty screen.
**Depends on:** Phases 8 and 9, workstream S7 (shared components), and Phase 9c (review
requests and notifications).
**Status:** done 2026-12-01 (ADR 0021; commits `c7c90c9`..`c8f74e2`).

## Deliverables
- **Fast first pass (the key design decision):**
  - On first sync, analyze the **most recent N games first** (for example N = 10) at a reduced
    first-pass depth.
  - Then backfill the rest of the archive and re-analyze at full depth as new, versioned runs.
  - N and the depth are config values.
  - Without this, analyzing a full archive at depth 14 cannot meet the time target.
- **Onboarding wizard:** shown on first login. It requests the first review through Phase 9c's
  request flow and uses its estimates and notifications; it adds no indicator of its own to the
  header. The chess.com username is the one given at registration (Phase 8), so the wizard
  shows it rather than asking again, and shows progress by stage (fetching archives, analyzing, writing the review) with realistic time
  estimates.
- **First value:** redirect to the most instructive analyzed game with its worst user mistake
  highlighted, then prompt the user to solve the first puzzle generated from that game.
- **Empty states:** guidance for accounts with no recent games or no qualifying mistakes, with a
  sample-game fallback that uses fixture data.
- An explainer that links game evidence, weakness classification, and the recommended practice.

## Out of scope
- Statistical progress reporting (Phase 11).

## Contract changes (ADR 0021)
- V18: `analysis_jobs.priority` (first-pass jobs are 1) and `accounts.onboarded_at` (existing
  accounts set to `created_at`) (`data_model.md`).
- Endpoints: `GET /api/onboarding`, `POST /api/onboarding/complete`; `/api/auth/me` gains
  `onboarded` (`api_design.md`).
- Env vars: `FIRST_PASS_GAMES` (API, 10) and `FIRST_PASS_DEPTH` (worker, 10) (`.env.example`,
  `docs/worker.md`).

## Tests
- Worker: recent-first ordering. The first-pass run is versioned and a full-depth run supersedes it
  without deleting it.
- Web: the wizard walks through every state, including empty states.

## Demo
1. Sign up and enter a chess.com username.
2. Follow the progress, read the first review, and solve the first puzzle, with no dead ends.

## Acceptance checks
- [x] A new user reaches a review and a puzzle from sign-up without manual steps. Browser check
  on a cold clean-clone stack, with another player's 60-game backlog queued first: sign-up →
  `/welcome` → most instructive game after 12 s → first review ready after 37 s (local model) →
  **Solve your first puzzle** opens that game's puzzle. The new player's games were pre-seeded
  and queued exactly as a first sync queues them, so no chess.com call was made; the sync's
  first-pass selection is covered by `SyncIntegrationTest` with a mocked client.
- [x] Progress indicators show stages and realistic estimates: "0 of 5 done, under a minute
  left", and all five first passes took 0.3–2.1 s. The estimate's arithmetic is covered by
  `OnboardingIntegrationTest`.
- [x] Zero-game and low-game accounts get guidance and a sample-game option. Browser check: with
  chess.com unreachable, "No games found" with **Check again** and **Explore a sample game**
  (static landing data). A low-game account gets a first pass over the games it has (five in
  the check). No-mistake accounts: `WelcomePage.test.tsx`.
- [x] No empty dashboards appear during onboarding: every stage has a message and a way forward,
  and **Skip for now** lands on home without being sent back (browser check and unit tests).
- [x] Onboarding uses S7's buttons and dialogs and 9c's review states (no one-off variants): the
  wizard uses `Button` and `describeRequest`; the header showed only "Idle" during analysis.

Live: V18 applied after backup `backups/chess_trainer_20261201_121038.dump`; the existing account
is marked onboarded, every existing job has priority 0, and games (49,133) and reviews (207) are
unchanged.
