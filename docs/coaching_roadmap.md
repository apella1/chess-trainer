# Coaching roadmap: 1000 → 2000 rapid (owner request, 2026-12-03)

This document owns the gap analysis of the owner's 2026-12-03 request: measure the app against
a recommended feature set for taking a motivated player from about 1000 to 2000 rapid in six
months. For each recommendation it records what the app already does, the gap, and the follow-up
phase that closes it. Scope and acceptance checks live in the phase files linked below. Phase
status lives in [`plan.md`](plan.md) §8. Update this file in the same change as the work it
records.

**Recommended formula:** diagnose from real games, then attack the highest-cost weaknesses with
spaced-repetition drills (especially tactics and conversion). Review every serious game and stay
consistent. Tactics, game review, conversion and basic endgames bring the largest gains in this
range. Deep opening theory matters less early and more after about 1600.

**Standing constraints** (owner, 2026-11-30 and 2026-12-02):
- Everything stays self-contained and local, at no cost.
- AI stays local (Ollama), and the LLM only puts engine facts into words (AGENTS rule 5).
- Public deployment is deferred.

Any feature below that would need a hosted service, a paid data source, or a network call at
runtime has to find a local alternative or wait.

## 1. Where the work goes, and in what order

| Order | Phase | Gaps | Why here |
|---|---|---|---|
| 1 | **13**: [Rating-cost diagnosis and weekly report](plan/phase-13-rating-cost-diagnosis.md) | C1, C2, C4, C19, C29 | The roadmap's foundation is "what costs you the most rating right now". Every later phase ranks its work by this cost. It builds on data the app already stores (mistakes, clocks, game ratings), with no new engine work. |
| 2 | **14**: [Tactics rating and calculation training](plan/phase-14-tactics-calculation.md) | C5, C6, C7 | Tactics are the biggest lever from 1000 to 1800. Puzzle ratings and a tactics rating are also the first skill rating that Phase 15's plan and its progress bars need. |
| 3 | **15**: [Goals, adaptive training plan and motivation](plan/phase-15-training-plan-goals.md) | C8, C16, C20–C23, C28, C30, C31 | Consistency over six months needs a goal, a daily plan that spends the player's time where Phase 13 finds the cost, and visible progress. Later phases add their areas (review, endgames, openings, play) to the plan. |
| 4 | **16**: [Game review that trains](plan/phase-16-review-that-trains.md) | C9–C12, C26 | Closes the loop between playing and improving: try first, then see the engine and the coach; turn any moment into a drill; review every serious game. |
| 5 | **17**: [Endgames and conversion](plan/phase-17-endgames-conversion.md) | C17, C18 | Conversion is a major difference between players as they climb towards 1800–2000. It needs play-out against the engine, which is new engine work. |
| 6 | **18**: [Opening repertoire trainer](plan/phase-18-opening-repertoire.md) | C13, C15 | Openings matter less early, so this comes after the high-return areas. The courses and the explorer already cover principles and plans. |
| 7 | **19**: [Practice play against a human-like engine](plan/phase-19-practice-play.md) | C14, C24, C25, C27 | The largest new capability (an interactive engine opponent). It reuses Phases 17 and 18 (play out from a position or an opening). |
| — | Phase 12 extensions 12g–12j | N1–N4 | Optional and independent ([`phase-12-extensions.md`](plan/phase-12-extensions.md)). |

The phases are ordered by return on effort, not by dependency alone:
- Phase 15 could run before 14, but its tactics bar would then have no rating behind it.
- Phases 16–19 each add an area to Phase 15's plan instead of waiting for it.

## 2. Gap inventory

Status of the current app: **Done** (the recommendation is met), **Partial** (part of it exists;
the gap says what is missing), **Missing**. Return: how much the recommendation is worth from 1000
to 2000 (high, medium, low). Complexity: **S** (hours), **M** (a day or two), **L** (a phase on its
own), **XL** (several ADRs).

### 2.1 Personalized diagnosis from real games

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Import from chess.com and Lichess | Done (Phases 1, 12c; ADR 0032 adds followed players' Lichess accounts) | — | — | — | — | — |
| Automatic analysis of the last 20–50+ games | Done: every imported game is analyzed by Stockfish (Phase 2); LLM reviews on request (9c) | — | — | — | — | — |
| Surface hanging pieces, missed motifs, opening errors, failed conversions, time trouble, phase-specific weaknesses | Done as mistake types, tags and phases (Phase 5, classifier 7) | — | — | — | — | — |
| Rank "what is costing you the most rating right now" | Partial: Weaknesses ranks by rate per 100 moves and severity, not by what each type costs in results | C1 | Rank mistake types, phases and openings by **rating cost**: expected points lost, and games whose result a mistake turned (win → draw/loss, draw → loss), over the recent window | High | L | 13 |
| Time-trouble patterns | Partial: `time_pressure` tag and timed drills (6b). Clocks are stored per move. | C2 | A clock profile: time spent by phase, share of moves made in time trouble, losses on time and in time trouble, and the cost of each | Medium | M | 13 |
| Opening deviations that lose rating | Partial: `opening_error` type, the band explorer (12b), courses by ECO (ADR 0026) | C15 | See §2.4 | — | — | 18 |
| Weekly reports that update priorities | Missing: Progress (Phase 11) is computed on demand; nothing summarizes a week or records how priorities moved | C4 | A weekly report kept as a dated snapshot: games, rating change, the top costs and how they moved, practice done, next week's priorities; with an in-app notification (9c) | High | M | 13 |

### 2.2 Adaptive tactics and calculation

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Puzzles from the user's own missed tactics | Done (Phase 3; 5,426 live own puzzles) | — | — | — | — | — |
| Themed motif drills, prioritized by real weaknesses | Done: 17 themes with mastery and learn-next order (10c), recommendations and adaptive priority (11) | — | — | — | — | — |
| Spaced repetition until patterns are automatic | Done: Leitner boxes and the review schedule (6a) | — | — | — | — | — |
| Difficulty that tracks real strength, not a single puzzle rating | Partial: the daily queue keeps success at 70–80% (6b) from a difficulty prior. The player has no tactics rating, and own puzzles have no rating. | C5 | A rating for every puzzle and for the player, overall and per motif, updated from attempts. Selection then targets the player's rating per motif. | High | L | 14 |
| Separate pattern-recognition and calculation modes | Missing: every puzzle is judged move by move with immediate feedback | C6 | A **calculation mode**: enter the whole line (or candidate moves) before any feedback, with visualization of the line without moving pieces; scored on the full line | High | L | 14 |
| Large puzzle pool | Partial: 680 Lichess puzzles (CC0) spread over 17 themes; some themes have few | C7 | A larger, still bundled and offline Lichess subset, sized per theme and rating, with an ADR on repository size versus a one-time local import | Medium | M | 14 |
| Streaks, daily targets, progress graphs by motif | Partial: a practice streak (6a); theme mastery; Progress rates per type | C8 | A daily target the player sets, and per-motif graphs over time (solve rate, rating) | Medium | M | 15 |

### 2.3 Game review and mistake correction

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Plain-language coach explanations | Done: LLM reviews from engine facts (Phase 4), the coach (10b) | — | — | — | — | — |
| Tracking of recurring errors over time | Done: Progress before and after practice, by type (11) | — | — | — | — | — |
| Self-analysis first, then engine and coach | Missing: the engine's view and the review show at once | C9 | A **review-it-yourself** mode: the player marks the moments they think mattered and proposes better moves; then the engine and coach reveal, with a score for what they found | High | L | 16 |
| Critical-moment highlighting | Partial: the LLM review's `key_moments` (chosen from engine plies), the eval chart. Without a requested review there are no highlighted moments. | C10 | Engine-derived **turning points** for every analyzed game (largest swings, the move that lost the game, missed wins), without needing an LLM review | High | S | 16 |
| One-click conversion of any mistake into a puzzle or drill | Partial: puzzles are generated automatically, but only from mistakes that pass the puzzle filters | C11 | **Drill this** on any flagged move or chosen position, stored as the player's own puzzle with its source, scheduled like others | Medium | M | 16 |
| Encourage reviewing every serious game | Missing | C12 | A **to review** queue of unreviewed rapid and slower games, with a nudge and a count in the weekly report | Medium | S | 16 |

### 2.4 Practical opening training

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Principles, structures and plans at the player's band | Done: 5 courses (Ruy Lopez, Italian, Scotch, Scandinavian, London; ADR 0024), the band explorer (12b) | — | — | — | — | — |
| Spaced-repetition drilling of a limited repertoire | Missing | C13 | A **repertoire** (one system as White, replies as Black) built from courses and explorer lines, drilled move by move with spaced repetition | Medium | L | 18 |
| Practise the user's openings against a human-like engine, or from their own games | Missing | C14 | See §2.7 | — | — | 19 |
| Detect where the user leaves their repertoire, and what it costs | Missing | C15 | For each imported game, the first move off the repertoire (by the player or the opponent), and the cost of those positions | Medium | M | 18 |
| Shift emphasis with rating: principles early, precise lines after 1600 | Partial: courses have a level; nothing gates depth by rating | C16 | The plan (Phase 15) weights openings by band; repertoire depth grows with the player's rating | Low | S | 15, 18 |

### 2.5 Endgame technique and conversion

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Essential theoretical positions, played out against the engine until converted | Missing: only two endgame themes (rook, pawn) as one-move Lichess puzzles | C17 | An **endgame library** (king and pawn, opposition, Lucena, Philidor, basic minor-piece and queen endings) played out against Stockfish to the result, with spaced repetition | High | L | 17 |
| Convert-the-advantage and save-the-draw modes from the user's own games | Missing | C18 | Positions from the player's games where the engine saw a win (or a draw) and the player did not achieve it, played out to the result | High | M | 17 |
| Track how often won positions are converted | Partial: the `conversion` mistake type (a won position collapsing) | C19 | A **conversion rate** (won positions converted, drawn positions held), shown in diagnosis and over time | High | S | 13 |

### 2.6 Structured, adaptive training plans

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Daily and weekly plans that split time across tactics, review, endgames and openings by weakness and time to the goal | Partial: a daily puzzle queue (6a), Training's suggestion (10c), recommendations (11) | C20 | A **daily plan** with minutes per area, from Phase 13's costs and the time available; areas join as their phases ship | High | L | 15 |
| Milestone path (1200 → 1400 → 1600 → 1800 → 2000) with skill targets | Missing | C21 | Milestones with measurable targets per stage (tactics rating, blunder rate, conversion rate, review habit) | Medium | M | 15 |
| Adjustable intensity | Missing | C22 | 15, 30 or 60 minutes a day; the plan fits it | Medium | S | 15 |
| Rating forecast: "are you on pace?" | Missing. Each game stores the player's rating. | C23 | A **goal** (target rating and date), the rating trend per time class, and an on-pace forecast with its uncertainty stated | Medium | M | 15 |

### 2.7 Practice that transfers to real games

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Human-like AI opponents at adjustable strength | Missing. Maia is optional and used only to compare moves (Phase 5). | C24 | **Play** against an engine that plays like a human at a chosen level: limited-strength Stockfish by default, Maia when installed | Medium | XL | 19 |
| Force specific openings or position types | Missing | C25 | Start a practice game from a repertoire line, a course line, an endgame, or a position from the player's games | Medium | M | 19 |
| Encourage serious rapid games over endless bullet | Missing | C26 | The weekly report and the review queue show the mix of time classes and how many serious games were reviewed. Bullet is never pushed. | Low | S | 16 |
| Time-pressure and decision-discipline drills | Partial: timed drills (6b) | C27 | A **blunder check** option in practice games (name the opponent's threats before moving), scored | Low | M | 19 |

### 2.8 Progress analytics, habits and motivation

| Recommendation | Today | ID | Gap | Return | Size | Phase |
|---|---|---|---|---|---|---|
| Separate skill ratings for tactics, calculation, endgames, openings, conversion | Missing | C28 | **Skill bars** per area from the area's own measure (tactics rating, conversion rate, endgame library, repertoire recall); an area without data says how to start it | Medium | M | 15 |
| Rating trajectory, accuracy trends, motif mastery charts | Partial: theme mastery; rates per type (11). No rating or accuracy chart. | C29 | Rating over time per time class, accuracy (average win-chance loss) per game over time | Medium | S | 13 |
| Streaks, daily goals, XP, weekly reviews | Partial: a streak. Weekly report: C4. | C30 | Daily goal completion and streaks on the plan. XP only if it rewards practice quality (solved, reviewed, converted), never volume of games. | Low | S | 15 |
| Clear feedback when a weakness is closed, so the plan shifts | Partial: Progress shows a direction per type (11) | C31 | A **closed** rule (rate below a target for a sustained window), shown to the player, after which the plan lowers that area's share | Medium | S | 15 |

### 2.9 Nice to have

| ID | Recommendation | Note | Where |
|---|---|---|---|
| N1 | Visualization and light blindfold drills | Board hidden after the first moves of a line; name the square, piece or check. Shares the line entry of C6. | 12g |
| N2 | Short lessons on pawn structures that appear in the player's games | Content, like courses (ADR 0024); structures detected from the player's games | 12h |
| N3 | Offline mode for core drills | The app is already local. This would make drills work on a phone with no connection to the home server (a PWA cache of the daily queue). | 12i |
| N4 | Community or coach notes for accountability | Conflicts with the local-only constraint for anyone outside the household. Deferred with public deployment (9b). | 12j |

## 3. Guardrails for every phase above (from "what to avoid")

- **Active, not passive.** Every new view ends in something the player does: a drill, a move, a
  review. Nothing in this roadmap adds video or long reading without a task.
- **No theory overload below 1600.** Opening features stay with principles, plans and short lines
  until the player's rating passes the band set in Phase 15. Longer lines come later.
- **No engine number without words and a next step.** Every evaluation shown with a new feature
  has a plain-language explanation from engine facts (AGENTS rule 5) and a link to the drill that
  trains it (AGENTS rule 12).
- **Never reward volume of play.** Nothing counts games played as progress. Rewards and plans
  count practice done, games reviewed and positions converted.
- **Rating-cost first.** A feature that ranks or recommends must use Phase 13's cost, so the plan,
  the recommendations and the weekly report agree.

## 4. Decisions needed before the phases start

Each needs an ADR under AGENTS rules 2 and 9 (next free number: 0033):

| Phase | Decision |
|---|---|
| 13 | Rating-cost model: expected points lost per mistake (from win percentage) versus result-turning games; window; versioning of derived numbers (AGENTS rule 11). Weekly report storage (table versus derived on read) and the scheduling job kind. |
| 14 | Rating system for players and puzzles (Glicko-2 or Elo); seeding own puzzles from the difficulty prior; Lichess subset size and where it is stored. |
| 15 | Goal and plan storage; the forecast method and how it states its uncertainty; how areas are weighted from Phase 13's costs. |
| 16 | Storing self-analysis attempts; turning-point definition (thresholds as named constants); user-made puzzles (`source` value). |
| 17 | Endgame library content and license; play-out engine strength; local Syzygy tablebases (size, license) versus Stockfish only. |
| 18 | Repertoire storage and drill scheduling (reuse of the review schedule or a new one). |
| 19 | How the browser plays against the engine with low latency: the job queue is too slow for moves. Options: a synchronous engine endpoint in the worker, or a new engine service. Also human-like play (Stockfish `UCI_LimitStrength`/`UCI_Elo` versus Maia via lc0, and Maia's weights and license against the 12f audit). |

## 5. Progress

Status values: **Pending**, **In progress**, **Done**, **Blocked** (with the reason).

| Unit | Status | Blocked on |
|---|---|---|
| 13 | Done (2026-12-03, ADR 0033) | — |
| 14 | Done (2026-12-03, ADR 0034) | — |
| 15 | Done (2026-12-03, ADR 0035) | — |
| 16 | Done (2026-12-04, ADR 0036) | — |
| 17 | Done (2026-12-04, ADR 0037) | — |
| 18 | Done (2026-12-04, ADR 0038) | — |
| 19 | Done (2026-12-05, ADR 0039) | — |

## 6. Implementation history

Newest first.

- **2026-12-05: Phase 19a done** (ADR 0040). Practice levels mean chess.com rapid ratings,
  calibrated on this database's games: Stockfish's floor of 1320 plays like ~1000, so level 1300
  is `UCI_Elo` ~1870. Practice games end on time within 30 s of the flag, dated at the flag; 60-
  minute plans suggest a 10+5 practice game; repertoire game sources stop at ply 24.

- **2026-12-05: Phase 19 done** (`1c97aaa` ADR 0039, `e20bc7d` engine `/practice/move`, `dc37c8a`
  V28, `7f81d67` API, `2ecc2bd` web, `1d6ddef` below-floor fix). Closes C14, C24, C25, C27.
  - **Play**: rapid games (10+0 to 30+0) against Stockfish limited to the level from 1320, or
    Stockfish at 1320 plus rating-shaped mistakes below; Maia at its band when installed.
  - **Starts**: the initial position, a repertoire or course line, an endgame position, or a
    position from an own game, linked from those pages.
  - **Blunder check**: name the opponent's threat when asked; scored per game.
  - Practice games belong to a per-account practice player, so they are analyzed and reviewable
    but never in rated statistics. Engine reply p95 0.65 s end to end.

- **2026-12-04: Phase 18 done** (`b878ca8` ADR 0038, `966b0a7` engine `/line`, `a40675d` V27,
  `753220e` API, `77df1aa` web). Closes C13, C15.
  - **Repertoire**: one tree per colour, keyed by position. Lines come from courses, the explorer,
    own games, deviations or the board. Every player move is checked by the engine service at the
    club thresholds; a mistake is saved only on purpose. Depth follows the band (6 or 10 moves).
  - **Drill**: spaced recall per position (practice Leitner intervals; a miss comes back after
    20 h), with the course step's plan after each answer.
  - **Deviations**: the first move off the repertoire in recent own games, by you or the opponent,
    costed in expected points, with Drill this and Add to repertoire.
  - The plan's openings item drills the repertoire when positions are due (`PLAN_MODEL_VERSION` 4).

- **2026-12-04: Phase 17 done** (`5335886` ADR 0037, `2522081` engine service, `488108f` library,
  `24c0ffb` V26, `5388a44` API, `4af9977` web). Closes C17, C18.
  - An internal **engine** service (worker image, stdlib HTTP, two Stockfish processes) answers
    play-out moves with chess facts; the API's `PlayoutRules` decides the outcome. Phase 19 reuses it.
  - **Training → Endgames**: 9 lessons and 12 engine-checked positions (opposition, the square,
    Lucena, Philidor, rook and queen against pawn, minor pieces, mates with queen and rook), played
    out to the goal, with Leitner repetition of failures.
  - **Convert it / Save it** from the decisive move of own lost or drawn games, on the game view
    and the Endgames tab; the plan's endgame item counts play-outs (`PLAN_MODEL_VERSION` 3).
  - The coach is not on the play-out board (its contexts are game moves and puzzles).

- **2026-12-04: Phase 16 done** (`c03cdd2` ADR 0036, `0665230` V25, `a9fe6bb` API, `40c738c`
  web, `5fdbda6` test fixtures). Closes C9–C12, C26.
  - Every analyzed game shows engine-derived turning points (swings, the move that lost, missed
    wins), on the eval chart and as a list.
  - **Review it yourself** hides the engine until submit, then scores the turning points found and
    grades proposed moves from the stored engine lines only.
  - **Drill this** turns any own move into a scheduled own puzzle (`origin = player`, unrated).
  - **Games → To review** queues recent rapid and daily games; the plan adds a 10-minute review,
    a skill bar tracks the share reviewed, and the weekly report counts it.

- **2026-12-03: Phase 15 done** (`aa0e793` ADR 0035, `332c4ca` V24, `3c030bd` API, `28751f6`
  web, `d26c4fe` fix). Closes C8, C16, C20–C23, C28, C30, C31.
  - **Plan** is the signed-in home: 15, 30 or 60 minutes a day, shared by rating cost (due
    reviews first, then tactics, endgames, openings at half weight below 1600, and the clock).
    Each item links into its activity and counts the day's matching puzzles.
  - A goal gives a linear forecast with 80% intervals, or says how many games it still needs.
    Milestone targets (1200–2000) drive six skill bars.
  - Weaknesses close at 0.3 and reopen at 0.6 per 100 moves over the last 20 games.
  - The clean-clone check found empty skill bars telling players with analyzed games to sync
    them; they now say what is missing.

- **2026-12-03: Phase 14 done** (`b227cce` ADR 0034, `d8f275f` V23, `3ce1507` API, `9d9c4eb`
  pool, `587cda5` web, `815b342` fix). Closes C5, C6, C7.
  - Glicko-2 ratings for the player (per mode and motif) and every puzzle, with history.
    Selection aims at the motif rating inside the 70–80% band.
  - **Calculate the line** judges a whole line entered without moving the pieces.
  - The Lichess pool grew from 680 to 2,015 puzzles across 800–2199.
  - The clean-clone check found unseeded imports and a 588-point swing for one miss. The import
    now seeds puzzles, and one attempt moves a rating by at most 100 points.

- **2026-12-03: Phase 13 done** (`9d891d0` ADR 0033, `533f757` V22, `4706b15` API, `9352618`
  web). Closes C1, C2, C4, C19, C29.
  - Mistakes are priced in expected points and ranked by type, phase and opening, with
    result-turning games.
  - Adds a clock profile, conversion and save rates, rating and accuracy trends, and stored
    weekly reports with movement and priorities.
  - Verified on a clean-clone stack and deployed live after a backup.
  - The save rate replaces the "drawn-or-better" rate (every game starts drawn).

- **2026-12-03: roadmap written.** Gap analysis against the owner's recommended feature set, with
  phases 13–19 and extensions 12g–12j. Documentation only.
