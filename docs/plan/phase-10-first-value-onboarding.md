# Phase 10: Guided first-value onboarding

**Goal:** a new player goes from sign-up to their first review and first personal puzzle in about
two minutes, without ever seeing an empty screen.
**Depends on:** Phases 8 and 9, workstream S7 (shared components), and Phase 9c (review
requests and notifications).
**Status:** planned. Ordered after S7 and 9c on 2026-11-30 ([`improvement_plan.md`](../improvement_plan.md)).

## Deliverables
- **Fast first pass (the key design decision):**
  - On first sync, analyze the **most recent N games first** (for example N = 10) at a reduced
    first-pass depth.
  - Then backfill the rest of the archive and re-analyze at full depth as new, versioned runs.
  - N and the depth are config values.
  - Without this, analyzing a full archive at depth 14 cannot meet the time target.
- **Onboarding wizard:** shown on first login. It requests the first review through Phase 9c's
  request flow and uses its estimates and notifications; it adds no indicator of its own to the
  header. It asks for the chess.com username and shows
  progress by stage (fetching archives, analyzing, writing the review) with realistic time
  estimates.
- **First value:** redirect to the most instructive analyzed game with its worst user mistake
  highlighted, then prompt the user to solve the first puzzle generated from that game.
- **Empty states:** guidance for accounts with no recent games or no qualifying mistakes, with a
  sample-game fallback that uses fixture data.
- An explainer that links game evidence, weakness classification, and the recommended practice.

## Out of scope
- Statistical progress reporting (Phase 11).

## Contract changes
- A job priority or ordering field for first-pass jobs (additive migration).
- Onboarding state on the account.
- Document the new env vars.

## Tests
- Worker: recent-first ordering. The first-pass run is versioned and a full-depth run supersedes it
  without deleting it.
- Web: the wizard walks through every state, including empty states.

## Demo
1. Sign up and enter a chess.com username.
2. Follow the progress, read the first review, and solve the first puzzle, with no dead ends.

## Acceptance checks
- [ ] A new user reaches a review and a puzzle from sign-up without manual steps.
- [ ] Progress indicators show stages and realistic estimates.
- [ ] Zero-game and low-game accounts get guidance and a sample-game option.
- [ ] No empty dashboards appear during onboarding.
- [ ] Onboarding uses S7's buttons and dialogs and 9c's review states (no one-off variants).
