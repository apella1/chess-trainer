# ADR 0026: Progress evidence, adaptive priority, and recommendations

## Status
Accepted (2026-12-01, Phase 11). Decided under the owner's standing delegation to make and
document each phase's decisions ("make optimal decisions … with the decisions properly
documented"; "proceed"). Every number below is a named constant in `progress/ProgressService.kt`
and can be changed in one place.

## Context
Phase 11 asks whether practising a weakness is followed by fewer of those mistakes in real games,
and wants practice and recommendations to adapt to the answer. The phase file leaves open how a
baseline is kept, which thresholds gate a trend, and how recommendations are built. Constraints:
rates are only compared within one classifier version (S6, F9); nothing claims a cause; every
recommendation shows its evidence (acceptance checks); live data is never rewritten (rule 11).

Live data on 2026-12-01: one account, its own player with about 650 analyzed games (all on
classifier `7`, about 36 of the player's moves per game), practice since 2026-11-30, and no games
played since then. Most comparisons will therefore say "not enough data yet" for now, which is the
honest answer.

## Decision

### 1. Whose progress
The Progress report is about the **signed-in account's own player**: the games are that player's,
the practice is the account's. A followed player's games do not change because the account
practises, so the report never uses them for progress (they appear only as example positions,
§6). Only `own_game` puzzles count as practice of a mistake type; course and Lichess puzzles keep
their own progress (ADR 0024).

### 2. One classifier version
The report uses the **newest classifier version** among the player's current analysis runs
(compared as numbers). Games whose current run has another version, or none, are left out of every
rate, and the report states how many were left out. Baselines are therefore recomputed under a new
classifier as soon as its re-derivation reaches the games, and never mix versions.

### 3. Baselines are derived, not stored
- **Practice start** of a mistake type: the account's first attempt on an `own_game` puzzle whose
  themes contain the type. Attempts are never rewritten, so the start never moves.
- **Baseline:** the rate in the player's last 50 analyzed games (`WINDOW_GAMES`) played before the
  practice start. **Since practice:** the rate in up to 50 analyzed games played after it (the
  most recent ones).
- **Rate:** the player's own mistakes of the type (current run, own moves) per 100 of the player's
  moves in the same games. Every rate in the report is per 100 moves.
- No baselines table: the inputs (attempts, games, runs) are immutable or versioned, so the
  derived baseline cannot drift from them, and a stored copy would go stale on a classifier
  upgrade (§2). This deviates from the phase file's "recorded when practice starts" in form, not
  in effect.

### 4. Evidence gates and direction
- A window counts only with **at least 10 games and 300 of the player's moves**
  (`MIN_GAMES`, `MIN_MOVES`). Below that the comparison says **"Not enough data yet"** and names
  what is missing (for example "4 of 10 games since you started").
- With both windows above the gates, the direction comes from a two-proportion z-test of mistakes
  per move: **fewer** or **more** when |z| ≥ 1.96, otherwise **no clear change**. This keeps small
  wobbles from being shown as progress.
- The wording is observational: "fewer hanging pieces per 100 moves in games since you started
  practising". It never says practice caused it; the page's methodology notes say why.

### 5. Adaptive priority in practice
- A type is **persistent** when it has been practised (at least 5 attempts, `MIN_PRACTICE`), both
  windows pass the gates, and the direction is not "fewer".
- A type is **struggling** when the account solved under 60% (`STRUGGLING_ACCURACY`) of at least
  5 attempts on its puzzles.
- **Priority types** are the persistent ones, then the struggling ones, at most 3. The daily queue
  (no focus, no tag, no game, the account's own player) fills up to half of its new-puzzle slots
  with new puzzles of the priority types first, then the rest as before. The queue response names
  the priority types, and Sessions says why they are there.
- **Focus order** (the Sessions "Focus on top weaknesses" button): priority types first, then the
  remaining types by their rate in the last 20 games (`RECENT_GAMES`). `other` is never a focus.

### 6. Recommendations
Built on the server from the player's own data; each one carries its evidence (counts, the window,
and up to 3 games with the move: `/games/{id}?ply=`). No evidence, no recommendation; an empty list
is shown as such, with what to do next.
- **Practise from your games** (`session`): each priority type, with why it is a priority (the
  rates of §4 or the puzzle results of §5). Links `/sessions?focus=<type>`.
- **Learn a theme** (`theme`): for a type with at least 3 mistakes in the last 20 games
  (`MIN_RECENT_MISTAKES`), the first theme in the catalogue that lists the type (ADR 0024) and is
  not yet mastered. Once mastered, the theme is no longer recommended for that type.
- **Opening course** (`course`): a course whose ECO range (new `eco` field in the course file;
  Ruy Lopez C60–C99) matches at least 2 of the player's last 100 analyzed games, while the course is
  not complete. Evidence: those games.
- **Master game** (`master_game`): a master game whose new `MistakeTypes` PGN header lists a type
  with at least 3 mistakes in the last 20 games. Only the Opera Game carries one
  (`opening_error`: Morphy's model of fast development); others are added only when the game
  clearly illustrates the type.
- **Followed players** (`followed_position`): for the player's most frequent recent type, up to 3
  moves where a followed player made a mistake of the same type (their own moves, current run),
  one per game, newest game first, searched among the followed players' 500 most recent analyzed
  games (`FOLLOWED_LOOKBACK_GAMES`; unbounded, the search took 3.8 s on the live data, bounded
  0.1 s). Links to the move.
- At most 8 recommendations, ordered: practice, theme, course, master game, followed positions.
- They adapt by construction: puzzle accuracy changes struggling types, later games change the
  rates and persistence, theme mastery retires theme recommendations, course completion retires
  the course.

### 7. Endpoints
`GET /api/progress` (the report) and `GET /api/progress/recommendations`; `DailyQueueResponse`
gains `priorityTypes`. Both endpoints act on the signed-in account and its own player, take no
`player` parameter, and need no migration.

## Rationale
- A derived report cannot disagree with the games and attempts it summarizes, needs no backfill,
  and follows classifier upgrades without special handling.
- The gates and the test are simple enough to explain on the page and strict enough that a
  handful of games never reads as a trend.
- Structured evidence lets the web app phrase it (labels live there) and lets tests check that no
  recommendation is generic.

## Consequences
- New API package `progress`; `PracticeService` calls it for priority types. The call returns at
  once when no type has 5 attempts; otherwise it reads the player's games (about 0.45 s for 2,000
  analyzed games on the live data).
- Course files gain `eco`; `master_games.pgn` gains `MistakeTypes` on the Opera Game. Both are
  content changes covered by the content tests.
- Until the player plays games after starting practice, comparisons read "Not enough data yet".
- Causal claims and cross-user comparisons stay out of scope (phase file).
