# Phase 13: Rating-cost diagnosis and weekly report

**Goal:** the player sees what is costing them the most rating right now (by mistake type,
phase, opening, clock use and conversion), and a weekly report shows how those priorities moved.
**Depends on:** Phases 5 (mistake types, phases, `time_pressure`), 11 (progress baselines), 9c
(notifications), 12c (Lichess games).
**Status:** Done (2026-12-03). Decisions: [ADR 0033](../adr/0033_rating_cost_diagnosis_and_weekly_reports.md). Gaps C1, C2, C4, C19, C29 in [`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Rating-cost model (C1):** for each of the player's recent rated games (window a named
  constant, default the last 50 rapid-or-slower games), the cost of each mistake is the expected
  points it lost (win-percentage loss converted to expected score, from the mover's side, ADR
  0004). A game is **result-turning** when a single mistake moved the expected result across a
  win/draw/loss boundary and the game ended on the worse side. Costs are summed by mistake type,
  phase, and opening family. They are ranked by expected points lost per game, with the count of
  result-turning games beside them. Derived numbers record the classifier version and the model
  version (AGENTS rule 11).
- **Clock profile (C2):** from stored move clocks: the median time per move by phase, the share of
  moves made with under 10% of the base time, and losses on time or decided in time trouble. Each
  is shown with its cost in the same units as C1. Games without clock data are counted and left
  out.
- **Conversion rate (C19):** the share of games where the player reached a winning position
  (75% or more, the `conversion` type's threshold) and won. Also the **save rate**: the share
  where they reached a losing position (25% or less) and did not lose. "Drawn-or-better and did
  not lose" was dropped because every game starts drawn (ADR 0033 §4). Both are shown with their
  sample size and by month.
- **Trends (C29):** the player's rating per time class over time (from `games.user_rating`), and
  accuracy per game (average win-percentage loss per move) over time.
- **Weekly report (C4):** a dated snapshot per account and player, created once a week and on
  demand. It records games played by time class, rating change, the top five costs and how each
  moved since the last report, practice done, conversion rate, and next week's three priorities.
  An in-app notification (9c) links to it. Earlier reports stay readable and are never
  overwritten.
- **Web:** the Weaknesses page leads with **Costing you the most** (ranked by rating cost, with
  links to the games and moves behind each row and **Train this**). The Progress page gains the
  rating and accuracy trends and the conversion rate. A new **Weekly report** view lists past
  reports. Loading, error and empty states (fewer than the minimum games) say what to do next.

## Out of scope
- The daily plan and goals (Phase 15). This phase only ranks.
- LLM prose in the report. If added later, it is built from the snapshot's facts and validated
  (AGENTS rule 5).
- Population comparisons (other players' costs).

## Contract changes
- V22: table `weekly_reports` (`data_model.md`).
- Endpoints `GET /api/diagnosis`, `GET /api/diagnosis/trends`, `GET`/`POST /api/reports/weekly`,
  `GET /api/reports/weekly/{id}`, `POST /api/reports/weekly/{id}/seen` (`api_design.md`).
- Route `/reports` (sidebar `g` then `e`); the bell counts unseen reports (`frontend.md`).
- No job kind, env var, scheduler, or dependency (ADR 0033 §6).

## Tests
- API: cost ranking on fixture games with known win-percentage losses (a result-turning blunder
  outranks several small inaccuracies); only the player's own moves count; other accounts' data
  never appears; games without clocks are excluded from the clock profile and counted; conversion
  rate on fixtures with won, drawn and lost winning positions; reports are created once per week
  and never overwritten.
- Worker (if a job kind is added): idempotent snapshot job, retry safe.
- Web: Weaknesses ranking with its links, the trends charts, the report list, and empty states.

## Demo
1. Open **Weaknesses**: **Costing you the most** ranks mistake types, phases and openings by
   points lost per game, each with its games.
2. Open **Progress**: rating and accuracy over time, and the conversion rate.
3. Open **Weekly report**, or wait for the notification: this week's top costs, how they moved,
   and next week's priorities, each with a link to the drill.

## Acceptance checks
- [x] The ranking is by rating cost (expected points lost), and every row links to the games and
  moves behind it. *`DiagnosisIntegrationTest`: a result-turning blunder (0.6 points) outranks
  four inaccuracies (0.2), the opponent's move is never counted, evidence names the game and ply;
  web `CostingYouMost.test` (links to the move and to a focused session). Clean-clone stack, 5
  uploaded fixture games: `opening_error` 0.5 points with 1 result-turning game, ranked first,
  evidence at ply 23.*
- [x] Clock profile and conversion rate state their sample sizes and exclude games without the
  data. *Integration tests: a daily game and a game without clocks are excluded and counted; time
  per move from consecutive clocks; loss on time. Clean-clone stack: 1 game with clocks, 4
  excluded; save rate 1 of 2.*
- [x] Weekly reports are kept as dated snapshots; regenerating keeps the earlier one (AGENTS
  rule 11). *Integration test: listing twice creates one weekly report; two on-demand reports are
  both kept and the second shows movement `same`; another account gets 404. Clean-clone stack:
  the week of 2026-11-23 created on first listing, then an on-demand report beside it, seen
  204.*
- [x] Derived numbers record the classifier and model versions that produced them.
  *`modelVersion` and `classifierVersion` on every diagnosis and report row.*
- [x] No live network calls; works on a cold `docker compose up` with the fixture games. *Fresh
  clone, isolated stack (prod mode): `/reports`, `/weaknesses`, `/progress` served; diagnosis
  401 without a session. Live: backup `chess_trainer_20261203_125935.dump`, V22 applied, games
  49,268 and attempts unchanged; the trends query took 0.87 s and the window query 0.13 s on the
  owner's data.*
