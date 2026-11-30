# ADR 0013: The opening window forgives only small losses
## Status
Accepted (2026-11-29; the owner delegated the decision, see `project_review.md` F24)
Amended by ADR 0019 (2026-11-30): an ECO book move is also forgiven only below the band's mistake threshold.
## Context
`winprob.classify_move` treated every move in the first `OPENING_PLY_LIMIT` (10) plies as
`book`, whatever it cost (ADR 0012 relies on this as the fallback when the ECO file is missing).
At the target level (around 1100), early tactical blunders are common: leaving a piece hanging,
or allowing Scholar's Mate (`fixtures/pgn/simple_game.pgn`, `3...Nf6??`). None of them became
mistakes, puzzles, or review moments (F24).

The window exists because the bundled ECO data covers only 114 main lines (ADR 0012), so
harmless move-order deviations would otherwise be flagged as inaccuracies.
## Decision
- A move in the ECO book is always `book`, as before.
- Any other move within the first `OPENING_PLY_LIMIT` plies is `book` only if its win% loss is
  below `OPENING_FORGIVE_BELOW` (= `MISTAKE_THRESHOLD`, 10 points). Larger losses are classified
  normally, as `mistake` or `blunder`.
- Inaccuracies (5–10 points) stay forgiven inside the window, so mistake rates for the opening do
  not jump from move-order noise.
- `classify.CLASSIFIER_VERSION` becomes `5`.
## Rationale
- Losing 10+ win% points in the first five moves is never a move-order question; it is the
  hanging-piece and mate-in-one material this product exists to train.
- Reusing `MISTAKE_THRESHOLD` keeps a single threshold scale; the constant is separate so it can
  be tuned independently.
- The ECO-missing fallback still works: the window remains, it just stops hiding blunders.
## Consequences
- Opening-phase mistake counts and `opening_error` puzzles increase for runs at version `5`.
  Runs at older versions stay as they are (rule 11, F9); readers use each game's current run.
- Existing games pick up the rule only when they are re-analyzed; nothing re-analyzes them
  automatically.
- Tests: `test_winprob.py` (window rules at their thresholds) and
  `test_analysis.py::test_opening_blunder_is_flagged_with_real_engine`.
