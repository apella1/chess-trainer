# ADR 0012: Bundled ECO Opening Data and Optional Maia

## Status
Accepted (2026-11-29, retroactive: records Phase 5, commit `68d8ca5`), with a follow-up on the
data's provenance.

## Context
Phase 5 needs to (a) name openings and (b) avoid flagging normal book moves as mistakes. It also
offered an optional comparison against Maia, a neural network trained to predict human moves at a
given rating, to tag mistakes that are typical for the user's band.

## Decision
**ECO data:**
- A JSON file, `worker/src/worker/data/openings.json`, is bundled in the worker image. Each
  entry is `{eco, name, moves: [uci...]}`.
- `eco.py` loads it once into position-keyed lookups.
- A move counts as book if the position and move appear in the data
  (`winprob.classify_move` → `book`).
- If the file is missing, the worker logs a warning and continues; only the first 10 plies are
  then treated as book (and only for small losses, ADR 0013).

**Maia:**
- Optional. It is used only if `MAIA_WEIGHTS_PATH` points to a weights file and `LC0_PATH`
  resolves to an `lc0` binary.
- Otherwise it is skipped silently.
- It only ever adds the tag `rating_characteristic`. It never changes the mistake type or
  severity.

## Rationale
- Opening data is small, static, and licence-friendly to bundle. No network access at runtime.
- Stockfish heuristics give full classification coverage. Maia is a refinement, so it must never
  be a dependency. That matters especially because lc0 and Maia on arm64 containers are unverified
  (`plan.md` §11).

## Consequences
**Provenance gap (fixed 2026-11-30 by ADR 0019: regenerated from `lichess-org/chess-openings`, CC0, pinned commit, classifier `7`):**
- The bundled file has **114 openings** (ECO A–E, at most 24 plies).
- The plan names the Lichess `chess-openings` dataset (CC0), which has thousands of lines.
- The source of the 114-entry subset is not recorded, so it is a curated subset, not the full
  dataset.
- Book detection therefore covers only common main lines. Rarer book moves after ply 10 can still
  be classified and flagged.
- Follow-up (the next phase that touches classification, or Phase 12b):
  - Regenerate the file from `lichess-org/chess-openings` with a small script.
  - Record its source URL and commit in this ADR.
  - Re-run classification as a new, versioned run (F9).
  - Verify the licence and attribution then (AGENTS rule 8).

**Maia:**
- Compose does not pass `LC0_PATH` or `MAIA_WEIGHTS_PATH` yet, and the image has no lc0. In
  practice Maia is off in Docker (S6 follow-up).
- Maia and lc0 are GPL-3.0. Covered by the distribution audit in Phase 12f.
