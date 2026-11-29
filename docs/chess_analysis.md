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

The checks run in this order, and the first match wins:

| Classification | Rule |
|---|---|
| `book` | `ply ≤ OPENING_PLY_LIMIT` (10), **or** the move is in the ECO book for that position (`eco.is_book_move`) |
| `best` | The played move equals the engine's best move |
| `good` | `win_pct_loss < INACCURACY_THRESHOLD` (5) |
| `inaccuracy` | `< MISTAKE_THRESHOLD` (10) |
| `mistake` | `< BLUNDER_THRESHOLD` (15) |
| `blunder` | `≥ 15` |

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
analyzed games. They are kept rather than deleted (AGENTS rule 11). Every consumer filters by colour:
- the stats SQL,
- `classify.users_own_mistakes` in puzzles and facts.

New code reading `mistakes` must filter the same way, and must not rely on `kind` for games from
before the fix until they are re-analyzed under a classifier version (F9).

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
| 6 | `missed_check` | The best move gives check |
| 7 | `missed_capture` | The best move is a capture and the played move is not |
| 8 | `ignored_threat` | The opponent's previous move created a threat that the played move did not address |
| 9 | `back_rank` | The best move is a rook or queen check along a back rank with the king boxed in by its own pawns. **Currently unreachable**, because rule 6 matches every check first (F17, S6) |
| 10 | `conversion` | `win_pct_before > 75` and `win_pct_after ≤ 55` |
| 11 | `opening_error` | `ply ≤ 24` (the first 12 moves each) and a loss of at least 10 points |
| 12 | `other` | Fallback |

**Tags:**

| Tag | Rule |
|---|---|
| `time_pressure` | Clock under 30 s, or under 10% of the base time from `TimeControl` |
| `rating_characteristic` | Optional. Maia (lc0 plus weights) predicts the same move, so it is typical for the rating band. Skipped silently if Maia is not installed |

`reclassify.py` re-runs these rules on a game's existing mistakes after analysis. It overwrites
`type`, `tags`, and `phase` in place, with no classifier version recorded (F9, S6).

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
- **`difficulty_est`:** `min(win_pct_loss / 15, 1)`.

**Design rule:**
- Puzzles start from the position before the **user's** mistake, with the user to move.
- Missed opportunities start from the position where the user could have punished the
  opponent's error.
- Spot-check a sample of generated puzzles after every generator change.

Puzzles are built only from `users_own_mistakes(...)`, with `side_to_move` set to the user's colour.

## Analysis pipeline per game (`analysis.py`)

1. Mark the game `running`. Clear any previous analysis of the game (`clear_game_analysis`).
   This deletes history instead of adding a new run, which conflicts with plan decision 7 (S6).
2. Create an `analysis_runs` row with the engine settings.
3. For each ply:
   - Write `moves` (SAN, UCI, FENs, clock).
   - Evaluate with Stockfish (depth and multi-PV as configured).
   - Write `move_evals`.
   - Write `mistakes` for the user's inaccuracies and worse (`mistake_kind`).
4. Reclassify the game's mistakes, complete the run, and mark the game `done`.
5. Enqueue `generate_puzzles` and `review_game`.

## Stockfish in the container

Stockfish is installed from Debian (trixie) in the worker image, at `/usr/games/stockfish`
(`STOCKFISH_PATH`). The base image is pinned so the engine version only changes deliberately.
