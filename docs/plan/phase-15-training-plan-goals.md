# Phase 15: Goals, adaptive training plan and motivation

**Goal:** the player sets a target rating and a date, and every day gets a plan sized to their
available time that goes where their rating is being lost. They can also see whether they are on
pace.
**Depends on:** Phases 13 (rating cost, trends, conversion), 14 (tactics rating), 6a (sessions,
streak), 10c (courses, themes), 11 (progress direction).
**Status:** planned. Gaps C8, C16, C20–C23, C28, C30, C31 in
[`coaching_roadmap.md`](../coaching_roadmap.md).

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
- To be fixed by an ADR before work starts. The expected changes are:
  - tables for goals and plan settings, plus plan history if kept (additive migration);
  - endpoints for goal, plan, milestones and skill bars;
  - the `/plan` route, which becomes the signed-in landing route (`frontend.md`).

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
- [ ] The plan fits the chosen time and its shares follow rating cost.
- [ ] Every plan item links directly into its activity; areas without data explain how to start.
- [ ] The forecast states its uncertainty and its minimum sample.
- [ ] Closing a weakness is shown to the player and shifts the plan.
- [ ] Nothing in the plan or rewards counts games played.
