# ADR 0033: Rating-cost diagnosis and weekly reports

## Status
Accepted (2026-12-03, decided under the owner's delegation: "own the plans and proceed with the
implementation"). Phase 13 of [`coaching_roadmap.md`](../coaching_roadmap.md).

## Context
The Weaknesses page ranks mistake types by rate per 100 moves (Phase 5). The roadmap's first
need is a different question: **what is costing the player the most rating right now**. A
frequent small inaccuracy can matter less than a rare blunder that throws away won games.

Live data (2026-12-03, read-only) shapes what is possible:
- The owner's player has 448 rapid, 996 blitz, 657 bullet and 4 daily games.
- `moves.clock_ms_remaining` is filled for every move. `moves.time_spent_ms` is never filled.
- chess.com terminations read `<name> won on time`. Lichess games use `Time forfeit`.

Win percentages on `move_evals` are stored from the mover's side (ADR 0004). For the player's own
moves, `win_pct_after` is therefore the player's chance after the move.

## Decision
1. **Cost model (version `1`, `diagnosis.COST_MODEL_VERSION`).**
   - The cost of one of the player's mistakes is its win-percentage loss / 100, read as expected
     points lost.
   - A mistake is **result-turning** when it moves the player's expected result across a band:
     win at 66.7% or more, loss at 33.3% or less, draw in between. It also has to end in a worse
     band than before, and the game's result has to be no better than that worse band. Each game
     counts at most once per group.
   - Costs are grouped by mistake type, by phase, and by opening family (`ExplorerRules.family`).
   - Groups are ranked by expected points lost per game in the window, then by result-turning
     games.
   - Only the player's own moves count, from each game's current run, in the newest classifier
     version among the player's runs (as Phase 11, ADR 0026 §2).
   - The `other` catch-all type is reported but never ranked first.
2. **Window.** The last 50 analyzed games (`DIAGNOSIS_GAMES`) in the **serious** time classes,
   `rapid` and `daily`. If the player has fewer than 10 serious games, the window falls back to
   all time classes. The response states which (`scope`).
3. **Clock profile.**
   - Time per move is derived from consecutive own clocks: previous clock + increment − this
     clock. The base and increment are parsed from `time_control` (`600`, `600+5`). Daily games
     and games without a parsable control or clocks are counted and excluded.
   - The profile reports:
     - the median seconds per move by phase;
     - the share of own moves made with under 10% of the base time left (time trouble);
     - points lost per game on moves made in time trouble;
     - losses on time;
     - losses where the player's last move was made in time trouble.
   - Phase per move is opening up to ply 24 (the explorer's window). After that it is endgame
     when each side has at most 13 points of non-pawn material (queen 9, rook 5, bishop and
     knight 3), and middlegame otherwise.
4. **Conversion.**
   - Conversion rate: games where an own move left the player at 75% or more (the `conversion`
     type's threshold), and the share of those won.
   - Save rate: games where an own move left the player at 25% or less, and the share of those
     not lost.
   - Both are reported with their sample size and by month.
5. **Trends.**
   - Rating per game by time class (all imported games, from `games.user_rating`).
   - Accuracy per analyzed game: the mean of the player's per-move win-percentage loss, with
     negative values counted as 0.
6. **Weekly reports are stored** in a new table, `weekly_reports` (V22). Each one is a dated
   JSON snapshot of the diagnosis for the account's own player, so later weeks can show
   movement. Two kinds exist:
   - `weekly`, for the last completed ISO week (Monday 00:00 UTC). It is created lazily, at most
     once, when the account next asks for its reports; the bell does that every five minutes.
     Only the last completed week is created, and missed weeks are not backfilled. A
     partial-unique index keeps it at one row per account and week.
   - `on_demand`, for the last 7 days, created by the player. On-demand reports never replace
     anything, so regenerating keeps the earlier one (AGENTS rule 11).
   - Each row stores the classifier version, the model version, and `seen_at` for the in-app
     notification.
7. **Endpoints:**
   - `GET /api/diagnosis`
   - `GET /api/diagnosis/trends`
   - `GET /api/reports/weekly` (the list; it creates last week's report when it is due)
   - `GET /api/reports/weekly/{id}`
   - `POST /api/reports/weekly` (on demand)
   - `POST /api/reports/weekly/{id}/seen`

   All are for the signed-in account's own player, like `/api/progress`. Other accounts' reports
   return 404.

No job kind, no env var, no scheduler and no dependency are added.

## Rationale
- Expected points are the natural unit for "rating cost". Rating change is proportional to points
  scored against expectation, and win percentage already approximates expected score.
- Ranking by points per game, not per move, answers "what costs me the most" across the whole
  game.
- Result-turning games are shown beside the ranking, not mixed into it, so the player sees both
  the steady leak and the decisive moments.
- Serious time classes come first because the roadmap's goal is a rapid rating. Blitz and bullet
  habits would otherwise dominate the owner's sample (1,653 of 2,105 games).
- Lazy creation avoids a scheduler, a job kind, and a second writer. The worker stays focused on
  engine and LLM work. The cost is that a week the player never opens the app has no report. That
  is acceptable for a personal tool: the next report still shows movement against the previous
  one.
- Storing the snapshot, instead of deriving it on read, is what makes "how it moved since last
  week" honest after games are re-analyzed or reclassified.

## Consequences
- New table `weekly_reports` (additive migration V22; `data_model.md`). No JPA entity: the API
  reads and writes it with `JdbcTemplate`, like `review_requests`' aggregate queries.
- The Weaknesses page leads with the cost ranking. The Progress page gains trends and conversion.
  A `/reports` page lists reports, and the bell shows an unseen weekly report.
- Changing any threshold or the model bumps `COST_MODEL_VERSION`. Earlier snapshots keep the
  version they were made with.
- Later phases (15 plan, 16 review queue, 18 repertoire) rank their work with this cost.
