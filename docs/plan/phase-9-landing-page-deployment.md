# Phase 9: Landing page, licensing, and a complete local app

**Goal:** a polished public front door, clear licensing, and an app that is complete end to end on
the owner's machine.
**Depends on:** Phase 8 (ADR 0007).
**Status:** done 2026-11-30 (ADR 0019). Re-scoped on 2026-11-30 by the owner: the app stays self-contained and
local at no cost; production packaging and public deployment move to
[Phase 9b](phase-9b-production-deployment.md).

## Deliverables
- **Public landing page** (no API calls, AGENTS rule 15):
  - A hero section with the value proposition and a CTA ("Analyze my games").
  - An interactive demo puzzle widget backed by **static fixture data only**.
  - "Why Chess Trainer" value pillars: level-aware mistakes rather than raw engine numbers,
    puzzles from your own games, local AI reviews, and evidence-based progress.
  - A feature showcase (game replay, eval chart, AI review) built from static sample data, aimed
    at 1000–1400 rapid players.
  - A footer with the repository link, docs, GPL-3.0 notices for Stockfish and python-chess, and
    a privacy disclosure.
- **Routing split:** visitors who are not logged in get the public pages; logged-in users get the
  app shell. The public header offers "Open the app" to a browser that signed in before, without
  calling the API.
- **Licensing (ADR 0019):** `LICENSE` (GPL-3.0-or-later), `THIRD_PARTY_NOTICES.md`, a public
  `/licenses` page linked from the footer and Settings, and `openings.json` regenerated from the
  CC0 Lichess dataset with its source recorded (closes the ADR 0012 provenance gap; classifier
  version `7`, re-derived through ADR 0018).

## Out of scope
- Production packaging (nginx, `docker-compose.prod.yml`, CORS, deploy script), login rate
  limiting, the chess.com terms review, and any public deployment: Phase 9b.
- Onboarding wizard (Phase 10).
- Paid tiers (a non-goal).

## Contract changes
- No API, schema, or env var changes. New public web routes: `/licenses`.
- Classifier version `7` (bigger opening book).

## Tests
- Web: the landing page, demo widget, and licenses page render with the API unreachable and make
  no requests; the demo puzzle accepts the solution and rejects a wrong move; the public header
  follows the sign-in hint.
- Worker: the regenerated opening book recognizes lines the old 114-line file did not, and every
  entry replays legally.

## Demo
1. Open the root URL in a private window and solve the demo puzzle.
2. Scroll through the pillars and showcase; open **Licenses** from the footer.
3. Click **Analyze my games** and register.

## Acceptance checks
- [x] The landing page is responsive across mobile, tablet, and desktop. Browser check on the
  cold-started stack at 375, 768, and 1280 px: no horizontal scroll, the demo board fits (343 px
  on mobile, 352 px otherwise), the CTA is visible; full-page screenshots reviewed.
- [x] Logged-out visitors trigger no backend errors and no protected API calls. The landing and
  licenses pages made **no** `/api/` requests at any size, and there were no console errors
  (browser check); `LandingPage.test.tsx` asserts `fetch` is never called.
- [x] GPL-3.0 attribution for Stockfish and python-chess is in the footer, with links to their
  sources and to `/licenses` (browser check and `LandingPage.test.tsx`).
- [x] The project has a license, and every bundled component's license is recorded with its source.
  `LICENSE` (GPL-3.0, canonical text), `THIRD_PARTY_NOTICES.md`, and ADR 0019's audit of the web,
  worker, API, Stockfish, and opening data. `openings.json` now comes from the CC0 Lichess dataset
  at a pinned commit (`test_eco.py::TestBundledDataset`); live, 9,525 games were re-derived to
  classifier `7` after backup `backups/chess_trainer_20261130_220800.dump`, with the earlier runs
  kept.
