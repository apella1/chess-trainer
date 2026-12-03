# Phase 12: Optional extensions

**Goal:** expand the product with independent, optional modules.
**Depends on:** Phase 8 at minimum, because each module assumes accounts.
**Status:** planned.

Each module below is **independent**. It can be built, shipped, and demoed on its own, in any
order, and each one is a separate unit of work under AGENTS rule 1. Before starting a module,
move it into its own `phase-12x-*.md` file using the template in `project_review.md` §6.

## 12a. Lichess puzzle supplement — moved to [Phase 10c](phase-10c-training-ground.md) (2026-11-30)
- **Goal:** supplementary puzzles for mistake types that the user's own games cover thinly, plus
  warm-up drills.
- **Deliverables:**
  - An importer for a filtered subset of the Lichess puzzle database (CC0), stored with
    `source = 'lichess'` and `user_id = NULL`.
  - A theme mapping to this project's mistake types.
- **Acceptance:** supplementary puzzles are clearly labelled and never mixed into weakness
  statistics.

## 12b. Rating-band opening explorer — moved to [phase-12b-opening-explorer.md](phase-12b-opening-explorer.md) (2026-12-01)
- **Goal:** common amateur mistakes by opening variation for 1000–1400 games.
- **Acceptance:** statistics are aggregated only within the target rating band, and the data
  source is documented in an ADR.

## 12c. Lichess account sync — moved to [phase-12c-lichess-sync.md](phase-12c-lichess-sync.md) (2026-12-01)
- **Goal:** import Lichess games alongside chess.com games.
- **Deliverables:** a Lichess client (`source = 'lichess'`) that reuses the analysis pipeline.
- **Acceptance:** it respects the Lichess API terms and rate limits, imports are idempotent, and
  the tests use fixtures.

## 12d. LLM puzzle hints — moved to [Phase 10b](phase-10b-ai-coach.md) (2026-11-30)
- **Goal:** conversational hints during drills.
- **Rule:** hints are built only from the stored engine line and mistake type (AGENTS rule 5) and
  are validated like reviews.
- **Acceptance:** a hint never reveals a move or an evaluation that is not in the facts.

## 12e. Data export and backup tooling — moved to [phase-12e-data-export-backups.md](phase-12e-data-export-backups.md) (2026-12-01)
- **Goal:** one-click export of a user's PGNs, analysis, and attempt history, plus scheduled
  backups.
- **Acceptance:** exports are valid PGN and JSON, and backups build on `make backup`.

## 12f. GPL-3.0 distribution audit — moved to [phase-12f-gpl-distribution-audit.md](phase-12f-gpl-distribution-audit.md) (2026-12-01)
- **Goal:** document what distributing images would require for Stockfish and python-chess.
- **Acceptance:** licensing documentation complies with GPL-3.0, and the attribution matches
  Phase 9's footer.

## 12g. Visualization and blindfold drills (added 2026-12-03, [`coaching_roadmap.md`](../coaching_roadmap.md) N1)
- **Goal:** board vision: follow a line without moving the pieces, then name the resulting square,
  piece or check; a light blindfold mode where the board hides after the first moves.
- **Deliverables:** a drill mode on existing puzzles and course lines; reuses Phase 14's line entry.
- **Acceptance:** answers are checked with python-chess against the line; attempts are labelled and
  kept out of tactics ratings and weakness statistics.

## 12h. Pawn-structure lessons (added 2026-12-03, N2)
- **Goal:** short lessons on the pawn structures that appear in the player's own games (isolated
  queen's pawn, Carlsbad, hanging pawns, the London and Caro-Kann structures), each ending in
  practice positions.
- **Deliverables:** lesson content in the course format (ADR 0024); structure detection on the
  player's games to order the lessons.
- **Acceptance:** every lesson position is legal and engine-checked; lessons link to the player's
  games with that structure.

## 12i. Offline drills (added 2026-12-03, N3)
- **Goal:** the daily queue works on a phone without a connection to the home machine, and
  attempts sync when it is back.
- **Deliverables:** an installable web app (PWA) cache of the day's puzzles; queued attempts.
- **Acceptance:** attempts made offline are recorded once, with their time, and spaced repetition
  stays correct. Needs an ADR (service worker, conflict rules).

## 12j. Accountability and coach notes (added 2026-12-03, N4) — deferred
- **Goal:** a coach or training partner can see the plan and leave notes.
- **Why deferred:** anyone outside the local machine needs public access, which waits for public
  deployment (Phase 9b) under the local-only constraint (owner, 2026-12-02).
