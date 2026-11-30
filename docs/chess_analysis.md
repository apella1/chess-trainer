# Chess Analysis

This document owns the analysis rules: win probability, move classification, mistake types,
phases, and puzzle filters (AGENTS §4). All thresholds are named constants in the worker modules
named below. Change a constant and this doc together.

The goal is not grandmaster commentary. It is to identify the mistakes that cost rating points at
around 1100: hanging pieces, missed 1–3 move tactics, and won positions that were not converted.

## Engine settings

| Setting | Default | Env var | Notes |
|---|---|---|---|
| Depth | 14 | `ANALYSIS_DEPTH` | Per position |
| Multi-PV | 3 | `ANALYSIS_MULTIPV` | Needed for `second_best_eval_cp` (puzzle uniqueness) |

The engine name and version come from the UCI `id name` line at startup (for example
`Stockfish 17.1`) and are stored on every `analysis_runs` row.

## Win probability (`winprob.py`)

Centipawns are converted with the Lichess formula:

```
win% = 50 + 50 × (2 / (1 + exp(−0.00368208 × cp)) − 1)
```

Mate scores map to 100 (a forced win) or 0 (a forced loss). All values are from the **mover's
perspective** (ADR 0004), and `win_pct_loss = win_pct_before − win_pct_after`.

Win probability compresses extreme values. A swing from +0.5 to +2.0 matters a lot; a swing from
+8.0 to +9.5 is noise.

## Move classification (`winprob.classify_move`)

The checks run in this order, and the first match wins. *I*, *M*, and *B* are the inaccuracy,
mistake, and blunder thresholds of the game's rating band (below).

| Classification | Rule |
|---|---|
| `book` | `win_pct_loss < M` **and** either the move is in the ECO book for that position (`eco.is_book_move`) or `ply ≤ OPENING_PLY_LIMIT` (10). Larger losses are classified normally, also for book moves, because the Lichess book names trap lines (ADR 0013, ADR 0019) |
| `best` | The played move equals the engine's best move |
| `good` | `win_pct_loss < I` |
| `inaccuracy` | `< M` |
| `mistake` | `< B` |
| `blunder` | `≥ B` |

### Rating bands (`winprob.RATING_BANDS`, ADR 0018)

A game is judged at the band of the player's rating **in that game** (`games.user_rating`). If the
game has no rating, the player's `users.rating_band` is used. If neither is known, the standard
thresholds apply (the 1600–1999 row: `INACCURACY_THRESHOLD`, `MISTAKE_THRESHOLD`,
`BLUNDER_THRESHOLD`, with `OPENING_FORGIVE_BELOW` = its mistake threshold).

| Band (`analysis_runs.rating_band`) | I | M | B |
|---|---|---|---|
| `0` (under 800) | 8 | 16 | 24 |
| `800` (800–1199) | 7 | 13 | 20 |
| `1200` (1200–1599) | 6 | 11 | 17 |
| `1600` (1600–1999) | 5 | 10 | 15 |
| `2000` (2000+) | 4 | 8 | 12 |

The band used is stored on every run (NULL = standard thresholds). `users.rating_band` is a cache
of the median rating of the player's 50 latest rated rapid games (else of their 50 latest rated
games); the worker refreshes it on start (`db.refresh_rating_bands`).

`inaccuracy`, `mistake`, and `blunder` produce a `mistakes` row (`winprob.is_mistake`).

## Whose moves count

**Design rule (plan decision 11):**
- Only the user's moves are `kind = 'mistake'`.
- An opponent error that the user then failed to punish becomes `kind = 'missed_opportunity'`,
  recorded on the user's following move.

**Implementation (`classify.mistake_kind`, fixed in `dc39e31`):**
- A move produces a row only if it is the user's (`moves.color = games.user_color`) and is
  classified `inaccuracy`, `mistake`, or `blunder`.
- It is a `missed_opportunity` if the opponent's previous move was a `mistake` or `blunder`.
  Otherwise it is a `mistake`.
- Unknown `user_color`: no rows are recorded.

**Legacy rows:** games analyzed before `dc39e31` also have rows for the opponent's moves, all with
`kind = 'mistake'`. On 2026-11-29 that was 42,795 opponent rows and 42,356 user rows, across 6,668
analyzed games. They are kept rather than deleted (AGENTS rule 11). Every consumer filters by colour and by the
game's current run (`data_model.md`, "Reading mistakes"):
- the weakness and trend SQL in `StatsService` (fixed in F23; before that it counted these rows),
- `classify.users_own_mistakes` in puzzles and facts.

New code reading `mistakes` must filter the same way. Do not rely on `kind` for runs with
`classifier_version` NULL; re-analyzing such a game adds a version `2` run.

## Mistake types (`classify.classify_mistake`)

Each mistake gets one type, the first match in this priority order. Tags are independent of the
type.

| # | Type | Rule |
|---|---|---|
| 1 | `hanging_piece` | After the played move, a piece of the mover is attacked and undefended or underdefended, and the opponent can win material |
| 2 | `missed_mate` | The best move delivers checkmate |
| 3 | `missed_fork` | After the best move, one piece attacks two or more valuable targets |
| 4 | `missed_pin` | The best move creates a pin |
| 5 | `missed_skewer` | The best move creates a skewer |
| 6 | `back_rank` | The best move is a rook or queen check along the back rank, with at least two of the king's own pieces on the rank in front of it. A back-rank **mate** is `missed_mate` (rule 2). Checked before `missed_check`, which would otherwise match every check (F17, classifier version 3) |
| 7 | `missed_check` | The best move gives check |
| 8 | `missed_capture` | The best move is a capture and the played move is not |
| 9 | `ignored_threat` | The opponent's previous move created a threat that the played move did not address |
| 10 | `conversion` | `win_pct_before > 75` and `win_pct_after ≤ 55` |
| 11 | `opening_error` | `ply ≤ 24` (the first 12 moves each) and a loss of at least 10 points |
| 12 | `other` | Fallback |

**Tags:**

| Tag | Rule |
|---|---|
| `time_pressure` | Clock under 30 s, or under 10% of the base time from `TimeControl` |
| `rating_characteristic` | Optional. Maia (lc0 plus weights) predicts the same move, so it is typical for the rating band. Skipped silently if Maia is not installed |

`reclassify.py` re-runs these rules on the mistakes of the run being built, before it completes.
Completed runs are never rewritten. A rule change bumps `classify.CLASSIFIER_VERSION` (now `7`),
which is stored on every run; re-analysis then adds a new run (F9). Version history is in the
comment on that constant.

### Re-derivation from stored evals (`derive.py`, ADR 0018)

The per-move rules (classification at the band, `mistake_kind`, type, tags, phase) live in
`derive.derive_ply`, which engine analysis and re-derivation share. On start, the worker
re-derives every game whose current run is `done` with another classifier version: a new run with
the source run's engine fields and evals, new classifications and mistakes, and
`derived_from_run_id` set to the source. It is written in one transaction and becomes current only
if the source is still current. Source runs are never changed. Batches of `REDERIVE_BATCH_SIZE`
(25) run on their own worker thread, beside the claim loop; a game that fails is logged and skipped until the next restart. No
engine is used, so evals of runs from before classifier `4` keep their pre-F25 values.
Puzzles are not regenerated.

## Game phase (`classify.determine_phase_from_fen`)

The checks run in this order:
1. **endgame**: no queens and at most 6 non-pawn, non-king pieces. Or both sides have non-pawn
   material of at most 13 points and at most 4 such pieces are left.
2. **opening**: `ply ≤ 6`.
3. **middlegame**: `ply > 24`.
4. Between ply 7 and 24: **opening** while both sides still have at least 2 minor pieces on their
   home squares, otherwise **middlegame**.

If the FEN cannot be parsed: opening if `ply ≤ 12`, endgame if `ply ≥ 45`, otherwise middlegame.

## Puzzle quality filters (`puzzles.py`)

A mistake becomes a puzzle only if all of these hold:
1. `20 ≤ win_pct_before ≤ 90`, so the position is not already decided.
2. Best and second-best evaluations both exist (multi-PV), and the best beats the second-best by
   at least 15 win-percentage points, so the solution is effectively unique.
3. No puzzle with the same FEN exists for this user.
4. The engine's best move is known.

The puzzle produced is:
- **Position:** `fen_before` of the mistake, with `side_to_move` set to the user's colour.
- **Solution:** a single move, the engine's best move. The design allows up to 3 user moves;
  longer lines are future work.
- **Themes:** `[type, classification]`.
- **`difficulty_est`:** `min(win_pct_loss / 15, 1)`. Legacy: it caps at 1.0 for nearly every
  puzzle, so selection does not use it.
- **`difficulty_prior`** (ADR 0015, `puzzles.difficulty_prior_for`, version
  `DIFFICULTY_VERSION`): the mistake type's base value from `TYPE_DIFFICULTY_PRIOR` (for
  example `hanging_piece` 0.30, `missed_fork` 0.60, `missed_pin` 0.65). Add `CAPTURE_ADJUST`
  (−0.10) if the solution captures and `CHECK_ADJUST` (−0.05) if it gives check, or add
  `QUIET_ADJUST` (+0.10) if it does neither. Clamp to `[PRIOR_MIN, PRIOR_MAX]`. This is an
  unvalidated heuristic: forcing moves are found first, and geometric motifs are the hardest to
  spot. The API blends it with the user's own results (see ADR 0015 for the formula and
  calibration). Changing a value means bumping `DIFFICULTY_VERSION`.

**Design rule:**
- Puzzles start from the position before the **user's** mistake, with the user to move.
- Missed opportunities start from the position where the user could have punished the
  opponent's error.
- Spot-check a sample of generated puzzles after every generator change.

Puzzles are built only from `users_own_mistakes(...)`, with `side_to_move` set to the user's colour.

## Analysis pipeline per game (`analysis.py`)

1. If the game's current run has the same engine, depth, multi-PV, and classifier version, skip
   (only make sure the follow-up jobs exist).
2. Mark runs a crashed attempt left `running` as `failed` (kept, never read). Create an
   `analysis_runs` row with the engine settings, `CLASSIFIER_VERSION`, and the game's rating
   band, and mark the game `running`. Nothing is deleted.
3. For each ply:
   - Write `moves` (SAN, UCI, FENs, clock).
   - Evaluate with Stockfish (depth and multi-PV as configured). Every analysis passes a new
     python-chess `game` token, so the engine gets `ucinewgame` and starts with a clear hash;
     results never depend on the game analyzed before (F25).
   - Write `move_evals`.
   - Classify at the band and write `mistakes` for the user's inaccuracies and worse
     (`derive.derive_ply`).
   Moves are shared by all runs (`ON CONFLICT (game_id, ply)` reuses them); evals and mistakes
   belong to the run.
4. Reclassify the run's mistakes. Complete the run, make it `games.current_run_id`, and mark the
   game `done`, in one transaction. On any error the run and the game are marked `failed`, the
   previous current run stays current, and the main loop retries.
5. Enqueue `generate_puzzles`. Reviews are generated on demand when the game is opened
   (ADR 0014).

## Stockfish in the container

Stockfish is installed from Debian (trixie) in the worker image, at `/usr/games/stockfish`
(`STOCKFISH_PATH`). The base image is pinned so the engine version only changes deliberately.
