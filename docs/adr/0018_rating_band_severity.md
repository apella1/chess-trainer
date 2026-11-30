# ADR 0018: Rating-band severity thresholds and re-derivation from stored evals
## Status
Accepted (2026-11-30, owner chose each option for Phase 8b)
## Context
Every move has been judged by the same win%-loss thresholds (inaccuracy 5, mistake 10, blunder
15; Lichess's values). They suit strong players. The live players are rated 100–1,200, so the
weakness profile flags nearly every imprecise move and hides the habits that matter at their
level. A player's level also differs by time control: the owner is about 490 in bullet and about
1,000 in rapid.

Existing games keep the thresholds of the run that analyzed them. Re-analysis is the only way to
change that today, and it means Stockfish on every move: days of CPU for the ~9,300 analyzed live
games. Most of those runs (7,564) also predate classifier versioning, so they still use older
rules (for example opponent moves recorded as mistakes, F14).
## Decision
- **Band per game.** A game is judged at the band of the rating the player had in that game
  (`games.user_rating`, set for every live game). Without one, the player's `users.rating_band` is
  used. Without either, the standard thresholds (the 1600–1999 row) apply and the band is
  recorded as NULL.
- **Thresholds** (`winprob.RATING_BANDS`, win% points lost by the move):

  | Band | Inaccuracy | Mistake | Blunder |
  |---|---|---|---|
  | under 800 | 8 | 16 | 24 |
  | 800–1199 | 7 | 13 | 20 |
  | 1200–1599 | 6 | 11 | 17 |
  | 1600–1999 | 5 | 10 | 15 |
  | 2000+ | 4 | 8 | 12 |

  The opening window forgives losses below the band's mistake threshold (ADR 0013).
- **`users.rating_band`** is a cache: the median `user_rating` of the player's 50 latest rated
  rapid games, or of their 50 latest rated games of any kind if they have no rated rapid games. The
  worker refreshes it on start. The band actually used is recorded on every run, so a changed cache
  never changes history.
- **Versioning.** `classify.CLASSIFIER_VERSION` becomes `6`. V16 adds `analysis_runs.rating_band`
  (the lowest rating of the band used, NULL for the standard fallback) and
  `analysis_runs.derived_from_run_id`.
- **Re-derivation from stored evals.** On start, the worker re-derives every game whose current
  run is `done` with another classifier version, in batches on its own thread beside the claim loop
(it never needs the engine). For each game
  it builds a new run from the current run's stored evaluations: same engine fields, new
  classifications, new mistakes (same rules and code path as engine analysis), and
  `derived_from_run_id` pointing at the source run. Everything is written in one transaction and
  the game's `current_run_id` moves only if it still points at the source run. Source runs are
  never changed (AGENTS rule 11). No new job kind, no new env var.
- Puzzles are not regenerated. Raising thresholds can only remove errors, so the bands used by
  live players add no new mistakes. Puzzles already made stay, linked to their original mistake.
## Rationale
- The per-game rating fits the time control and the player's level at the time. An improving
  player's old games are not judged by today's standard.
- Win%-loss is already position-aware. Scaling it by band is simple, explainable, and testable
  at the band edges. Chess.com and Lichess publish no rating-dependent table to copy. These values
  keep the standard thresholds for 1600–1999 and scale them about 1.6× at the bottom and 0.8× at
  the top.
- Re-deriving from stored evals takes minutes instead of days, keeps history, and also brings
  older runs up to today's rules.
## Consequences
- Re-derived runs keep their source evals. Runs from before classifier `4` were computed before
  the engine reset fix (F25), so their evals can differ slightly from a fresh analysis.
  `derived_from_run_id` makes that traceable. A later Stockfish re-analysis still adds a normal run.
- The database grows by one copy of the current runs' evals (about 543k rows live).
- Weakness counts drop for low-rated players. That is the intended effect.
- Retiring puzzles whose source move is no longer an error at the player's band is a follow-up.
- Implementation note: the first version ran one batch between job claims. Live, each claim was
  a minutes-long Stockfish analysis, so the upgrade would have taken hours. It now runs on its own
  thread. A re-derived run only becomes current while its source is still current (row lock), so
  it cannot overwrite a newer analysis.
