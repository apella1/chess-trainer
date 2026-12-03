# Phase 15: Goals, adaptive training plan and motivation

**Goal:** the player sets a target rating and a date, and every day gets a plan sized to their
available time that goes where their rating is being lost. They can also see whether they are on
pace.
**Depends on:** Phases 13 (rating cost, trends, conversion), 14 (tactics rating), 6a (sessions,
streak), 10c (courses, themes), 11 (progress direction).
**Status:** Done (2026-12-03). Decisions: [ADR 0035](../adr/0035_goals_and_daily_training_plan.md).
Gaps C8, C16, C20–C23, C28, C30, C31 in [`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Goal and forecast (C23):** a target rating, time class and date per player. The rating trend
  (Phase 13) gives an on-pace forecast and the rate needed. The uncertainty is stated, and the
  forecast says "not enough games" below a minimum.
- **Milestones (C21):** stages from the current band to the goal (1200, 1400, 1600, 1800, 2000).
  Each stage has measurable targets:
  - a tactics rating;
  - a blunder rate per 100 moves;
  - a conversion rate;
  - a share of serious games reviewed (once Phase 16 ships);
  - endgame library progress (once Phase 17 ships).

  The targets are named constants in one place, documented with their rationale.
- **Daily plan (C20, C22):** the player picks 15, 30 or 60 minutes a day. The plan gives minutes
  to each available area:
  - the spaced-repetition reviews that are due;
  - tactics (motifs ordered by Phase 13's cost);
  - a course step or theme;
  - later, game review, endgames, repertoire and play.

  Shares come from each area's rating cost, so they follow the player's weaknesses. Opening work is
  weighted down below the band set in this phase (C16). The weekly view shows the week's plan and
  what was done.
- **Skill bars (C28):** one bar per area from that area's own measure. An area without data says
  how to start it and links there (AGENTS rule 12).
- **Weakness closed (C31):** a mistake type is **closed** when its rate stays below its target for
  a set number of games (named constants). The player is told, and the plan lowers its share. A
  type that reopens is shown again.
- **Habits (C8, C30):** a daily target, with completion and the streak shown on the plan. Motif
  graphs over time (from Phase 14's history). Progress points, if any, count only practice
  quality: positions solved, games reviewed, positions converted. They never count games played.
- **Web:** a **Plan** page as the signed-in home, with today's items in order, each a direct link
  into the activity. The goal and forecast, milestones and skill bars sit beside the plan.
  Sessions' today card follows the plan.

## Out of scope
- Areas whose phases have not shipped. The plan shows only areas that exist, with no placeholder
  buttons (AGENTS rule 14).
- Push notifications outside the app.

## Contract changes
- Fixed by [ADR 0035](../adr/0035_goals_and_daily_training_plan.md) §8:
  - V24 adds `training_goals`, `training_plan_settings`, `daily_plans` and `weakness_closures`
    ([`data_model.md`](../data_model.md));
  - `GET /api/plan`, `PUT /api/plan/settings`, `POST /api/plan/closures/{id}/seen`, and
    `GET`/`PUT`/`DELETE /api/goal`; `DiagnosisDto.blunders` ([`api_design.md`](../api_design.md));
  - the `/plan` route is the signed-in home ([`frontend.md`](../frontend.md)).

## Tests
- API: the plan's shares follow rating cost on fixtures (the costliest area gets the most time);
  the plan fits the chosen minutes; opening time is lowered below the band; a closed type loses
  its share and regains it when it reopens; the forecast says "not enough games" below the
  minimum; milestones read their constants.
- Web: the Plan page with its links, the goal form, skill bars with empty-state links.

## Demo
1. Set a goal (1600 rapid by a date) and 30 minutes a day.
2. **Plan** shows today's items with minutes and links, the on-pace forecast, and the current
   milestone's targets.
3. Practise the first item: the plan marks it done, and the streak and daily target update.

## Acceptance checks
- [x] The plan fits the chosen time and its shares follow rating cost.
  *`PlanRulesTest`: every minutes choice and due count fills the day exactly in 5-minute blocks;
  weights 0.3/0.1/0.05 give 20/5/5. `PlanIntegrationTest`: tactics costing 0.30 a game get more
  time than openings at 0.10; 60 minutes gives revision 2, revision 1 kept. Clean clone: 30 then
  15 minutes; after analysis, openings 0.10 (weighted 0.05 below 1600) and tactics 0.04 split the
  day 15/15.*
- [x] Every plan item links directly into its activity; areas without data explain how to start.
  *Integration test: `/sessions?focus=hanging_piece` and `/training/themes/hanging-piece`.
  `PlanPage.test.tsx`: Start/Do more links, empty skill bars link to Train. Clean clone: an
  account without games gets a theme item, and bars without data link to games or practice
  (fixed in `d26c4fe` so analyzed games are not sent to sync).*
- [x] The forecast states its uncertainty and its minimum sample.
  *`PlanRulesTest`: below 20 games, `not_enough_games`; a 1-point-a-day series gives 30/month
  inside its interval and a projection of about 1490 between its bounds; `on_pace`, `behind` and
  `uncertain`. `plan.test.ts`: the text always carries the range or the missing sample. Clean
  clone: `not_enough_games` with 0 games, minimum 20.*
- [x] Closing a weakness is shown to the player and shifts the plan.
  *Integration test: a type absent from the last 20 games closes, is unseen until dismissed
  (404 for another account's), and the tactics weight rises when it reopens; one row kept.*
- [x] Nothing in the plan or rewards counts games played.
  *Done counts read only `puzzle_attempts` of the day; there are no points or XP (ADR 0035 §3).
  The streak counts complete plan days. Clean clone: solving the 10 theme puzzles completed the
  item and set the streak to 1.*

Live: `make backup` (`chess_trainer_20261203_145408.dump`), then `make prod-up` applied V24.
Games unchanged at 49,268; health UP.
