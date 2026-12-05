# ADR 0039: Practice play against a human-like engine

## Status
Accepted (2026-12-05, decided under the owner's delegation of 2026-12-03 for Phases 13–19).
Phase 19 of [`coaching_roadmap.md`](../coaching_roadmap.md) (gaps C14, C24, C25, C27).

## Context
The player should practise whole games and chosen positions against an engine that plays like a
person at their level, with rapid habits, and then review those games like any other. What
already exists:
- **The engine service.** ADR 0037 added an internal service with a Stockfish pool and stdlib
  HTTP. The API calls it synchronously (`EngineClient`) for play-outs and, since ADR 0038, for
  line checks. It has the latency the job queue lacks.
- **Stockfish strength.** The installed Stockfish 17.1 reports `UCI_LimitStrength` (check) and
  `UCI_Elo` (spin, min 1320, max 3190), and `Skill Level` 0–20.
  - Verified with `uci` against the engine container, and in the
    [official UCI documentation](https://github.com/official-stockfish/Stockfish/wiki/UCI-&-Commands).
  - The documented calibration is at fast time controls against CCRL 40/4. That makes it an
    approximation for human ratings, and there is no setting below 1320, where most club
    players are.
- **Maia.** `maia.py` (ADR 0012) uses lc0 with Maia weights only when both are installed, and
  falls back silently otherwise.
  - The [maia-chess repository](https://github.com/CSSLab/maia-chess) is GPL-3.0 and names the
    weights per rating band (`maia-1100.pb.gz` …).
  - The image bundles neither lc0 nor weights. The owner supplies them through
    `LC0_PATH`/`MAIA_WEIGHTS_PATH`, so nothing GPL is distributed and the 12f audit is unchanged.
- **Games.** Every rated statistic reads the player's games by `games.user_id = <own player>`. That
  is 50 queries in the API and 13 in the worker. Master games (ADR 0024) stay out of all of them
  because they belong to a separate player (`users.kind = 'library'`).
- **Access.** Access to a game, puzzle or job goes through `account_players` (`PlayerAccess`).

## Decision

### 1. Practice games belong to a per-account practice player
- **The practice player.** Each account gets, on its first practice game, one practice player:
  - a `users` row with `kind = 'practice'` and `chesscom_username = 'practice:<account id>'`;
  - linked to the account in `account_players` with `relation = 'practice'`.
- **V28 (additive).** It widens the two CHECK constraints (`users.kind`,
  `account_players.relation`) and adds a partial unique index: one practice player per account.
- **What this gives:**
  - **Out of rated statistics by construction.** The diagnosis, trends, weaknesses, plan costs,
    reports, rating band, repertoire deviations and conversions all read only the account's own
    player.
  - **Same access as other games.** `requireGame`, `requireLinkedGame`, `requireJob` and
    `requirePuzzle` already accept every linked player, so the game view, the coach, reviews and
    job status work for practice games unchanged.
- **Queries that list every linked player** must skip the practice player:
  - the players list (`AccountRepository.findLinked`);
  - the explorer's three queries.
  - The data export keeps it: practice games are the account's data.
- **Analysis.** A finished game is stored as a normal `games` row with `source = 'practice'`, then
  analyzed by the existing pipeline (a first pass, then the full run):
  - `user_rating` is the player's current rating, `opp_rating` the engine level, and
    `opp_username` the opponent's name (`Stockfish 1400`, `Maia 1100`);
  - `time_class` is `rapid`, `time_control` like `900+10`;
  - the PGN carries `[%clk]` for both sides; a start other than the initial position carries
    `[SetUp "1"]`/`[FEN]`.
  - The worker does not queue `generate_puzzles` for practice games. A practice mistake becomes a
    puzzle through **Drill this** (ADR 0036), which writes an own puzzle.
- **Self review.** Practice games can be reviewed with **Review it yourself**: the self-review
  ownership check accepts the account's practice player.

### 2. The opponent: human-like choice in the engine service
The engine service gains `POST /practice/move` (`worker/practice.py`). It takes a start FEN, the
moves so far, the player's move (or none when the engine moves first), a level, and whether to
look for a threat. It returns:
- the facts of the player's move: legality, SAN, the game-over state;
- the engine's move with its SAN, the game-over state after it, the engine used, and its think
  time;
- when asked, the threat in the position after the engine's move (§4).

The engine picks its move in one of three ways:
- **Maia.** When it is installed (`maia.is_maia_available()`) and the level is within
  `MAIA_LEVEL_WINDOW` (150) of `MAIA_LEVEL` (1100, the weights the module names), Maia plays its
  top move (`nodes=1`).
- **Stockfish, limited.** At levels from 1320 (Stockfish's floor), Stockfish plays with
  `UCI_LimitStrength` and `UCI_Elo = level`, for `PRACTICE_MOVETIME_MS` (600). The options apply
  to that command only, so the pooled engines stay at full strength for play-outs and line
  checks.
- **Below 1320, the floor plus mistakes.** Stockfish plays limited to 1320, and with probability
  `error_rate(level)` the move is a deliberate mistake instead:
  - Stockfish lists `PRACTICE_MULTIPV` (5) candidates (to `PRACTICE_DEPTH` 12 or the movetime);
  - the mistake is one of the candidates more than `NEAR_EQUAL_PCT` (3 win-percentage points)
    worse than the best, weighted towards smaller losses; with none, the limited move is played;
  - `error_rate` falls linearly from 0.30 at level 800 to 0.08 just below 1320.

  Stockfish's own limit already varies its choice among near-equal moves, so that part of the
  phase is covered. Levels below 1320 are not calibrated against human games; they are never
  stronger than 1320 and get weaker as the level falls.

  *Superseded by [ADR 0040](0040_practice_play_follow_ups.md) §1:* levels are now mapped to
  `UCI_Elo` and a mistake rate by a table measured against this database's rapid games.

  *Amended 2026-12-05 during the phase's verification.* The first design sampled uniformly among
  the near-equal candidates of a depth-12 search below 1320. In a measured match it beat
  Stockfish limited to 1400 by 9–1, so below 1320 it played stronger than the levels above it.
  The floor-plus-mistakes rule replaced it before release.
- **Levels.** Levels run from 800 to 2400 in steps of 100. The default is the player's latest
  rating in the goal's time class (rapid without a goal), rounded to 100; without a rating, 1200.
- **No mid-game Maia fallback.** If Maia fails mid-game, Stockfish plays that move. The engine
  name of each move is recorded.

### 3. Starting points, time controls and the clock
- **Start kinds:**
  - `start`: the initial position;
  - `repertoire`: a repertoire move (ADR 0038). The game is its path plus the move, from the
    initial position; the player plays the repertoire's colour;
  - `course`: a course line (`courseId`, `stepId`, `lineId`), resolved by the engine service's
    `/line`; the player picks the colour;
  - `endgame`: an endgame library position (ADR 0037); the player is the side to move;
  - `game`: an own game's position before a ply (`gameId`, `ply`); the player keeps their colour.
- **Line starts.** For repertoire and course starts, the line's moves are stored as `book` moves
  and are part of the PGN, so the game is a real game from the initial position. The clocks start
  after them. When the line ends on the player's move, the engine moves first.
- **Time controls.** Rapid only, no bullet or blitz: `10+0`, `10+5`, `15+10` (the default) and
  `30+0`.
- **The server keeps the clocks:**
  - each turn records when it started; a player move deducts the elapsed time and adds the
    increment;
  - the engine's clock is charged its measured think time;
  - a player move or a read after the player's time is up ends the game, lost on time;
  - the browser counts down from the returned clock and `turnStartedAt`, and asks again at zero.
- **The clock profile.** The Play page shows the clock profile of practice games, computed by the
  Phase 13 diagnosis on the practice player: labelled practice, never mixed with rated games.

### 4. Blunder check (C27)
- **Optional, per game.** When on, the position after each engine move is checked for a threat:
  with a null move, the engine side's best move and the win percentage it would gain.
  - A gain of at least `THREAT_MIN_GAIN_PCT` (15) is a threat.
  - The search uses `THREAT_DEPTH` (10) or `THREAT_MOVETIME_MS` (300). There is no check while in
    check.
- **When it asks.** The API asks "What does your opponent threaten?" after every engine move with
  a threat. It also asks after every `QUIET_CHECK_EVERY` (4th) engine move without one, so the
  question does not give the threat away.
- **Answering.** The player answers with the threatening move (an opponent piece on the board) or
  "No direct threat". The answer is right when it names the threat move, or says "none" when there
  is none.
- **No moves while a question is open** (409). The clock keeps running: spotting threats is part
  of the thinking time.
- **The score** is shown at the end and stored with the game.

### 5. Storage: `practice_games` (V28)
One row per practice game. Columns:
- the account;
- the start kind and reference, start FEN, the player's colour;
- level, engine kind and name;
- time control (base and increment), both clocks, and when the turn started;
- moves (jsonb: uci, san, by `player`/`engine`/`book`, clock after, think time, engine);
- blunder check on/off, the pending question (with its hidden answer), and the answered checks;
- status (`playing`, `finished`, `abandoned`), result and end reason;
- the analyzed `games` row once finished; created and finished times.

Rules:
- **One game at a time.** Starting another game abandons the one in progress; an abandoned game
  is not stored in `games`.
- **Resigning** ends the game as a loss and stores it.

### 6. Contract
- **V28:**
  - widened `users.kind` and `account_players.relation`;
  - `idx_account_players_one_practice`;
  - `practice_games`.
- **Endpoints:**
  - `GET /api/practice`: levels, time controls, the default, the current game, recent games, and
    the practice clock profile;
  - `POST /api/practice/games`: start;
  - `GET /api/practice/games/{id}`;
  - `POST /api/practice/games/{id}/moves`;
  - `POST /api/practice/games/{id}/threat`: answer the blunder check;
  - `POST /api/practice/games/{id}/resign`.
- **The game view** gains `practice` (boolean) on `GameDetailDto`.
- **Route:** `/play`, which takes start parameters so other pages can link to a start.
- **Engine service:** `POST /practice/move`.
- **Env vars:**
  - `PRACTICE_MOVETIME_MS` (600), `PRACTICE_DEPTH` (12);
  - `THREAT_DEPTH` (10), `THREAT_MOVETIME_MS` (300).
- **No new dependency, service or job kind.**

### 7. Latency target
- **Target.** An engine reply, including the threat check, arrives within 1.5 s at the 95th
  percentile on the local stack.
- **How it is measured.** On the isolated stack, in the phase's end-to-end check. The result is
  recorded in the phase file.

## Rationale
- **A separate player.** A practice player keeps 63 rated queries untouched, and none of them can
  forget a filter. Access, analysis, the game view, reviews and the coach work through the paths
  that already exist.
- **Two strength mechanisms.** Stockfish's own strength limit is the documented mechanism where it
  exists. The sampled choice covers the levels below it, which matter most for this player, with
  a rule small enough to test.
- **Server-kept clocks.** The game is stored and analyzed; server clocks make its `[%clk]` data
  trustworthy without trusting the browser.

## Consequences
- **Practice needs the engine service.** Without it, starting or moving answers 503, as for
  play-outs.
- **Approximate levels.** Below 1320 the level is not calibrated; the Play page says the
  opponent's level is approximate.
- **Practice puzzles.** Practice mistakes reach puzzles only through Drill this, not by the
  automatic puzzle generation.
- **Out of scope.** Playing people, engine-versus-engine play, opening books beyond the chosen
  start, and a plan item for practice games.
