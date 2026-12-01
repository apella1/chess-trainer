# ADR 0025: Retiring puzzles whose source move is no longer an error

## Status
Accepted (2026-12-01, Phase 10c, finding A5). Decided under the owner's delegation (ADR 0024).

## Context
A puzzle comes from a mistake in the player's game. When the classifier changes (version 6:
thresholds by rating band; version 7: the full opening book, ADR 0019) a game is re-derived into
a new current run (ADR 0018), and the move behind an older puzzle may no longer be an error.
Such puzzles are still served. AGENTS rule 11 forbids deleting them or silently rewriting history.
Measured on the live data (2026-12-01, read-only): 4,604 active puzzles; 1 whose move has no
mistake in its game's current run.

## Decision
- A puzzle from the player's game (`source = 'own_game'`) is **stale** when its game's current
  run has no mistake on the puzzle's move (same `moves.id`).
- A stale puzzle is **retired**: `active = false`, `retired_at = now()`, and
  `retired_classifier_version` = the classifier version that judged it (new columns, V20). The
  row, its attempts, and its schedule stay. A retired puzzle is never served (every query already
  requires `active`).
- The worker retires stale puzzles (`db.retire_stale_puzzles`, one `UPDATE … WHERE` statement):
  - once the classifier upgrade has brought every game to the current version (worker start);
  - after each puzzle generation for a game, for that game's puzzles (a re-analysis can change
    the current run too).
- Only puzzles with an active row and a current run are considered; a game with no current run
  is left alone. Retirement is not undone automatically: if a later classifier calls the move an
  error again, the existing generation rules decide (the position is already known, so no
  duplicate is created).

## Rationale
Checking against the current run uses the same source of truth as the game view and statistics,
needs no engine, and is one indexed statement.

## Consequences
- V20 adds `puzzles.retired_at` and `puzzles.retired_classifier_version` (`data_model.md`).
- The Leitner counts drop by the retired puzzles; their attempts remain in history.
