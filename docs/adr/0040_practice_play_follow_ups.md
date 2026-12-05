# ADR 0040: Practice play follow-ups

## Status
Accepted (2026-12-05). The owner asked for all Phase 19 follow-ups to be taken on ("take all of
them on", 2026-12-05). Amends [ADR 0039](0039_practice_play.md) §2 and §3,
[ADR 0035](0035_goals_and_daily_training_plan.md) §3 (the daily plan) and
[ADR 0038](0038_opening_repertoire.md) (game sources).

## Context
Phase 19 left five follow-ups:
1. **Uncalibrated levels.** Below Stockfish's `UCI_Elo` floor (1320), the opponent is Stockfish at
   1320 with a mistake rate that falls linearly from 0.30 at 800 to 0.08 just below 1320. The
   rates were chosen, not measured. Levels are ordered (matches 8–2, 5.5–4.5, 6.5–3.5) but not
   matched to how people at those ratings play.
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

### 1. Calibrate the levels below 1320 against this database's rapid games
- **The measure.** The pipeline's own loss per move: depth 14, the win percentage before the best
  move minus the win percentage after the played move, from the mover's side
  (`winprob.classify_move`). Human means come from all analyzed chess.com rapid games in the
  database, plies 9 to 80, by the mover's rating band (800–999, 1000–1199, 1200–1399).
- **The engine side.** On a sample of the same bands' positions, with the same measure:
  - the loss of Stockfish limited to 1320;
  - the expected loss of a deliberate mistake (`mistake_move`'s weights).
- **The fit.** A band's mistake rate is the rate at which the opponent's mean loss equals the
  human mean: `(human − floor) / (mistake − floor)`, clipped to 0..1.
  - It applies at the band's middle (900, 1100, 1300).
  - Between the middles it is linear; from 1320 it is 0 (Stockfish's own limit).
- **Where it lives.** The fitted rates are named constants in `practice.py`
  (`CALIBRATED_ERROR_RATES`), with the measurement in the follow-up record. They replace
  `ERROR_RATE_AT_MIN`/`ERROR_RATE_AT_FLOOR`.
- **Scope.** This matches the **average** loss per move, not the shape of mistakes or the clock.
  The levels from 1320 keep Stockfish's documented `UCI_Elo` scale; this database has too few
  rated rapid moves above 1400 to fit it.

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
  mean loss per band, measured on the scale the app already uses for every review.
- **A sweep, not a job.** Ending a game needs the API's finish path (PGN, the practice player,
  analysis jobs). A scheduled method in the API reuses it without a new job kind or service.
- **The plan item.** The plan is the coaching loop's entry point (rule 12). Rapid habits (C27)
  are trained only by playing; a game takes too long for shorter days.

## Consequences
- **Two changes to behaviour.** Games below 1320 play differently, and the plan's 60-minute days
  change shape (version 5).
- **No contract additions.** No new endpoint, table, env var, dependency or job kind. Plan items
  gain a kind and an area value. The API's game sources reject plies 25 to 48.
- **A first scheduled task.** The API gains scheduling (`@EnableScheduling`) for the sweep.
