# Phase 5: Level-aware weakness profile

**Goal:** the user sees which kinds of mistakes cost them the most, ranked by rate rather than by
raw count, and can drill each one.
**Depends on:** Phases 2–4.
**Status:** done. Stats are correct because they filter to the user's own moves. The F14 fix (S6)
will also clean up the underlying rows.

## Deliverables
- **Worker:**
  - `classify.py` mistake heuristics for the 1000–1400 band: hanging and underdefended pieces,
    missed mate, fork, pin, skewer, check, and capture, ignored threats, back rank, conversion
    collapse (> 75% falling below 55%), opening errors, and a `time_pressure` tag.
  - ECO book data (`eco.py`, `openings.json`) to name openings and suppress flags on book moves.
  - Phase tagging from material and development (`chess_analysis.md`).
  - Optional Maia comparison (`maia.py`) with a graceful fallback when lc0 or the weights are
    missing.
  - Reclassification of existing mistakes (`reclassify.py`).
  - Review prompt v2, which includes types and tags.
- **DB:** V10 index on `mistakes (user_id, type, phase)`.
- **API:** `GET /api/stats/weaknesses` (rate per 100 user moves, frequency %, severity breakdown,
  and an optional `phase` filter).
- **Web:** Weaknesses page with ranked cards, phase filter, and severity breakdown. "Train
  Weakness" on each card opens Train filtered to that type.

## Out of scope
- Trends over time (Phase 6a/6b).
- Statistical baselines (Phase 11).

## Contract changes
- `GET /api/stats/weaknesses`.
- Optional env vars `LC0_PATH` and `MAIA_WEIGHTS_PATH`.
- Prompt version `v2`.

## Tests
- `test_classify.py`, `test_eco.py`, and `test_maia.py` (worker).
- `StatsServiceTest` (API).

## Demo
See the README, "How to Demo Phase 5".

## Acceptance checks
- [x] Rankings are driven by error rate per 100 moves, not raw counts.
- [x] Opening moves that follow ECO book theory are not classified as tactical blunders.
- [x] Clicking a weakness card launches training for that mistake type.
- [x] The Maia comparison falls back gracefully without lc0 or the weights (`test_maia.py`).
- [x] Classification is deterministic and idempotent across re-runs. Re-analysis adds a
      versioned run (F9, V12), and the engine resets before every analysis (F25), checked by
      `test_analysis.py::test_results_do_not_depend_on_the_previous_game`.
