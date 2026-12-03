# ADR 0035: Goals, the daily training plan, and closed weaknesses

## Status
Accepted (2026-12-03, decided under the owner's delegation: "own the plans and proceed with the
implementation"). Phase 15 of [`coaching_roadmap.md`](../coaching_roadmap.md).

## Context
Phase 13 prices the player's mistakes in expected points per game (ADR 0033), and Phase 14 gives
a tactics rating per motif (ADR 0034). The home page is still the session queue (6a). Nothing
says how much time to spend on what, whether the player is on pace for a goal, or when a
weakness is done.

Every practice activity that exists today is a puzzle attempt: own puzzles (sessions, Train),
Lichess theme puzzles, and course positions. So "what was done today" can be read from
`puzzle_attempts`. Game review, endgames, repertoire and play join the plan when their phases
ship (16–19).

## Decision
1. **Storage (V24).**
   - `training_goals`: one active goal per account (time class, target rating, target date, the
     rating when it was set). Changing or clearing a goal sets `replaced_at` on the old row and
     never deletes it.
   - `training_plan_settings`: the daily minutes, 15, 30 or 60 (default 30 when unset).
   - `daily_plans`: the plan of each day as it was made (items, minutes, `plan.PLAN_MODEL_VERSION`).
     It is created on the first request of the day (UTC, as the 6a streak). Changing the minutes
     adds the next `revision` of today's plan; the newest revision counts. So the weekly view
     reads the plans as they were, not as they would be today.
   - `weakness_closures`: when a mistake type closed, when it reopened, and when the player saw
     it.
   - No job kind, scheduler, env var, dependency or service. Plans and closures are made lazily
     when the plan is read.
2. **Areas and their weight.** Each area's weight is its cost from the current diagnosis
   (ADR 0033), in expected points per game:
   - **Tactics:** the tactical types (`hanging_piece`, `missed_capture`, `missed_fork`,
     `missed_pin`, `missed_skewer`, `missed_mate`, `missed_check`, `back_rank`,
     `ignored_threat`). Two items: own puzzles focused on the three costliest tactical types
     (`/sessions?focus=…`), and the Lichess theme of the costliest one, where calculation mode
     lives.
   - **Endgame technique:** `conversion`. Item: the least mastered of the endgame themes
     (rook endgame, pawn endgame, promotion).
   - **Openings:** `opening_error`. Item: the course recommended for the player's openings
     (ADR 0026), else the courses tab. Below 1600 the weight is halved (C16: principles early,
     precise openings later).
   - **Clock:** points lost in time trouble. Item: the timed drill (`/sessions?tag=time_pressure`),
     only when such puzzles exist.
   - `other` is never planned.
   - A **closed** type counts at a quarter of its cost (§5).
   - With no costs yet (no analyzed games), tactics takes everything, from bundled puzzles.
3. **Fitting the minutes.**
   - Due spaced-repetition reviews come first: 1 minute each, at most 40% of the day, at least
     5 minutes when any are due.
   - The rest is split by weight and rounded to 5-minute blocks. An area under 5 minutes is
     dropped and its time goes to the others. The total never exceeds the chosen minutes.
   - Each item has a target count of positions: 1.5 minutes per puzzle, 2 per course position.
   - An item is **done** when today's attempts that match it reach its target:
     - reviews: repeat attempts on own puzzles;
     - tactics: first attempts on own puzzles of its types;
     - a theme: attempts on its Lichess puzzles;
     - openings: attempts on course positions;
     - the clock: attempts on `time_pressure` puzzles.
   - The day is complete when every item is done. The **plan streak** counts complete days in a
     row; the 6a practice streak stays as it is.
   - There are no progress points or XP. Completion counts practice only, and nothing counts
     games played.
4. **Goal and forecast.**
   - The forecast fits a least-squares line to the player's ratings in the goal's time class
     over the last 120 days.
   - It needs at least 20 games spanning at least 14 days, else it says "not enough games" and
     states the minimum.
   - It reports:
     - the trend per 30 days, with an 80% interval from the slope's standard error;
     - the projected rating at the target date, with an 80% prediction interval;
     - the rate needed per 30 days.
   - Status: `on_pace` (the interval's low end reaches the target), `behind` (its high end does
     not), or `uncertain` (in between).
   - The page says plainly that a straight line is a rough guide.
5. **Closed weaknesses.**
   - A type **closes** when its rate over the player's last 20 analyzed games is at most 0.3 per
     100 own moves, with Phase 11's gates passed (10 games, 300 moves).
   - It **reopens** at 0.6 or more. The gap stops a type flapping between states.
   - Closures and reopenings are stored with their time. The plan shows new ones until they are
     seen.
6. **Milestones** (`plan.MILESTONES`, one place). Stages at 1200, 1400, 1600, 1800 and 2000 in
   the goal's time class (rapid when there is no goal). The current stage is the first one above
   the player's rating. Each stage has three targets:
   - a tactics rating;
   - a blunder rate (own moves losing 15 or more win-percentage points, per 100 moves);
   - a conversion rate.

   | Stage | Tactics rating | Blunders / 100 moves | Conversion |
   |---|---|---|---|
   | 1200 | 1300 | 4.0 | 50% |
   | 1400 | 1500 | 3.0 | 60% |
   | 1600 | 1700 | 2.0 | 70% |
   | 1800 | 1900 | 1.5 | 75% |
   | 2000 | 2100 | 1.0 | 80% |

   These are the project's own coaching heuristics, not a published standard. Puzzle ratings run
   above game ratings, so tactics targets sit 100 above the stage. Blunder and conversion targets
   step from "rarely give a piece away" towards "convert most won positions". Review and endgame
   targets join with Phases 16 and 17.
7. **Skill bars.**
   - One bar per area, each from its own measure: tactics rating and calculation rating (both
     against the stage's tactics target), blunder rate, conversion rate, the share of moves in
     time trouble (target 5%), and opening points lost per game (target 0.03).
   - A bar without data says how to start and links there.
8. **Contract.**
   - New endpoints:
     - `GET /api/plan`;
     - `PUT /api/plan/settings`;
     - `POST /api/plan/closures/{id}/seen`;
     - `GET /api/goal`, `PUT /api/goal`, `DELETE /api/goal`.
   - `DiagnosisDto` gains `blunders` `{ moves, blunders, ratePerHundred }` over its window.
   - Route `/plan` becomes the signed-in home; the onboarding gate keeps its place. The Sessions
     page shows today's plan progress.

## Rationale
- Weights come from rating cost, so time follows what loses points. Areas join only when a phase
  ships them, so the plan never shows a placeholder (AGENTS rule 14).
- Storing each day's plan keeps the weekly view honest, and changing the minutes adds a revision
  instead of rewriting history (AGENTS rule 11).
- A linear trend with stated intervals is simple and explainable. A tighter model would promise
  more than one player's noisy ratings support.
- Hysteresis on closing keeps the "closed" message meaningful.

## Consequences
- Plans are made from the diagnosis, which costs about a second on the owner's data. This
  happens once per day, or when the minutes change.
- The milestone targets are heuristics. They live in one file and can be tuned without a
  migration.
