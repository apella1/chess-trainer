# ADR 0040: Practice play follow-ups

## Status
Accepted (2026-12-05). The owner asked for all Phase 19 follow-ups to be taken on ("take all of
them on", 2026-12-05). Amends [ADR 0039](0039_practice_play.md) §2 and §3,
[ADR 0035](0035_goals_and_daily_training_plan.md) §3 (the daily plan) and
[ADR 0038](0038_opening_repertoire.md) (game sources).

## Context
Phase 19 left five follow-ups:
1. **Uncalibrated levels.** From 1320 a level is Stockfish's `UCI_Elo`. Below it the opponent is
   Stockfish at 1320, with a mistake rate that falls linearly from 0.30 at 800 to 0.08 just below
   1320. None of this was measured against people. Levels are ordered (matches 8–2, 5.5–4.5,
   6.5–3.5) but not matched to how people at those ratings play.
2. **Late time losses.** A game whose player clock runs out while nobody is looking stays
   `playing` until it is next read. It then ends as a loss on time, with the read's time as its
   finish and `played_at`. Until then it is not analyzed and not in the recent games.
3. **No practice item in the plan.** The daily plan never suggests a practice game.
4. **A loose ply check.** `POST /api/repertoire/lines` accepts a game ply up to 48. The web
   (`OPENING_PLIES`), the explorer (`OPENING_PLY_LIMIT`) and the deviations all stop at 24.
5. **Removal in a loop.** Removing a repertoire move runs one `UPDATE` per move below it.

Maia stays as ADR 0039 left it: lc0 and the weights (GPL-3.0) are installed by the owner, not
bundled.

## Decision

### 1. Calibrate the levels against this database's rapid games
- **The measure.** The pipeline's own loss per move: depth 14, the win percentage before the best
  move minus the win percentage after the played move, from the mover's side
  (`winprob.classify_move`). The sample is 160 human moves per chess.com rapid band (800–999,
  1000–1199, 1200–1399), plies 9 to 80, from the database's analyzed games.
- **The comparison.** Each move is measured against Stockfish limited to several `UCI_Elo`
  settings, and against the expected deliberate mistake (`mistake_move`'s weights), on the same
  positions with the same measure. A replica of the measure agreed with the stored loss within 2
  points for 78% of the sampled moves and read 0.9 lower on average. Humans and engine are
  therefore compared on the replica only.
- **What it found.** Stockfish's own `UCI_Elo` scale reads far higher than chess.com rapid
  ratings. Its floor (1320) plays like a rapid player of about 1000. A mistake rate can make it
  weaker; nothing below the floor can make it stronger. So the calibration maps each level to a
  setting, not just to a mistake rate:

  | Band (middle) | Matching setting | Evidence (engine minus human mean loss, ±1 SE) |
  |---|---|---|
  | 800–999 (900) | floor, mistake rate 0.20 | floor −0.79 ± 0.81 |
  | 1000–1199 (1100) | `UCI_Elo` ≈ 1440 | 1320: +0.44 ± 0.89; 1500: −0.23 ± 0.83 |
  | 1200–1399 (1300) | `UCI_Elo` ≈ 1870 | 1700: +1.19 ± 0.76; 1900: −0.20 ± 0.65 |

  The share of moves losing 10 or more agrees. At 1100: humans 13%, 16% at 1320, 11% at 1500.
  At 1300: humans 11%, 13% at 1700, 9% at 1900.
- **The table.** `practice.CALIBRATION` holds the anchors `(level, UCI_Elo, mistake rate)`:
  `(800, 1320, 0.30)`, `(900, 1320, 0.20)`, `(1100, 1440, 0)` and `(1300, 1870, 0)`.
  - It is linear between anchors. 800 extends the 900–1100 slope of the rate.
  - Above 1300, the database has too few rapid moves to measure. The setting keeps the last
    offset (`level + 570`), capped at Stockfish's 3190. This is an estimate, and the Play page
    says so.
- **The opponent's name** becomes "Stockfish 17.1 (level 1200)": the level, not the setting.
- **Scope.** This matches the average loss per move (and the share of large losses), not the
  shape of mistakes or the clock. The samples are small (one standard error is about 0.8 points),
  so the anchors are good to roughly ±150 `UCI_Elo`. It replaces ADR 0039 §2's linear
  0.30-to-0.08 rate below 1320, and its `UCI_Elo = level` from 1320.

### 2. End games on time when the flag falls
- **A sweep.** The API finishes practice games whose player clock has run out:
  - every `PRACTICE_FLAG_SWEEP_SECONDS` (30, a constant in `PlayRules`);
  - Spring scheduling, with `FOR UPDATE SKIP LOCKED`, so a sweep and a read never finish a game
    twice.
- **The recorded time.** The game is stored and analyzed like any time loss. Its finish time and
  `played_at` are the moment the flag fell (turn start plus the remaining clock), whoever ends it:
  the sweep, a read, or a late move.
- **Only the player's flag.** The engine's moves are made inside the player's request, so the
  engine never has a running clock to lose on.

### 3. A practice game in the daily plan
- **A new item.** A plan item kind `practice_game` in a new area `practice`: "Play a practice game
  (10+5)", linking to `/play`.
- **When.** Only on days of at least `PRACTICE_GAME_MIN_DAY` (60) minutes, and only when no
  practice game was finished the day before or that day.
- **How long.** It reserves `PRACTICE_GAME_MINUTES` (25) before the weighted areas share the rest,
  as game review does (ADR 0036 §5).
- **Counting.** A game counts as done when it finishes that day: won, lost or drawn. An abandoned
  game does not count.
- **Version.** `PLAN_MODEL_VERSION` goes from 4 to 5. Stored plans keep their version.

### 4. Repertoire game sources stop at the opening
- **The limit.** `game`, `explorer` and `deviation` sources accept plies 1 to
  `CLOCK_OPENING_PLIES` (24), the same opening the web and the explorer use.
- **Deviations.** A deviation's line adds the best reply after the ply, so it can reach ply 25.
  That is the existing behaviour, and the band's depth cut still applies.

### 5. Removal in one statement
- Removing a repertoire move updates the move and every move below it in one `UPDATE … WHERE
  id = ANY(?)`.

## Rationale
- **A calibration this database can support.** The owner's own and studied games have tens of
  thousands of analyzed rapid moves at 800–1199 and hundreds at 1200–1399. That is enough for a
  mean loss per band, measured on the scale the app already uses for every review, and the
  levels then mean what the player's own rating means.
- **A sweep, not a job.** Ending a game needs the API's finish path (PGN, the practice player,
  analysis jobs). A scheduled method in the API reuses it without a new job kind or service.
- **The plan item.** The plan is the coaching loop's entry point (rule 12). Rapid habits (C27)
  are trained only by playing; a game takes too long for shorter days.

## Consequences
- **Changes to behaviour.** Every level plays differently. Levels from 1100 up are stronger than
  before (level 1400 was `UCI_Elo` 1400 and is now 1970), and the plan's 60-minute days change
  shape (version 5).
- **No contract additions.** No new endpoint, table, env var, dependency or job kind. Plan items
  gain a kind and an area value. The API's game sources reject plies 25 to 48.
- **A first scheduled task.** The API gains scheduling (`@EnableScheduling`) for the sweep.
