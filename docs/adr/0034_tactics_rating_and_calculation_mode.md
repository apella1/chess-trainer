# ADR 0034: Tactics rating and calculation mode

## Status
Accepted (2026-12-03, decided under the owner's delegation: "own the plans and proceed with the
implementation"). Phase 14 of [`coaching_roadmap.md`](../coaching_roadmap.md).

## Context
Puzzle difficulty follows a 0–1 engine prior blended with the player's failures (ADR 0015). The
player has no tactics rating, and own puzzles have no rating. Every attempt is judged on its
first move only (ADR 0023), even for the Lichess puzzles whose solutions are 3, 5 or 7 plies
long. The supplementary pool has 680 Lichess puzzles in 17 themes, 40 each, inside each theme's
level range (ADR 0024).

Live data (2026-12-03, read-only): 5,577 active own puzzles, all with a one-move solution; 680
Lichess puzzles (53 one-move, 627 longer); 108 course positions; 23 attempts.

## Decision
1. **Rating system: Glicko-2** (Glickman, "Example of the Glicko-2 system", 2013,
   <http://www.glicko.net/glicko/glicko2.pdf>), as Lichess uses for puzzles. Each rated attempt
   is a rating period with one game between the player and the puzzle.
   - Player start: 1500, deviation 350, volatility 0.06. τ = 0.5. Deviation stays within
     45–350. No inflation for idle time.
   - One attempt moves a rating by at most 100 points (`MAX_RATING_CHANGE`). Pure Glicko-2 takes
     a new player from 1500 to about 912 for missing an 899 puzzle (seen on the verification
     stack); the cap keeps a single puzzle from swinging a provisional rating that far. The
     deviation and volatility still update as Glicko-2 says.
   - The version is `glicko2-v1` (`tactics.RATING_SYSTEM_VERSION`), stored on every rating row,
     history row and seeded puzzle.
   - A rating is **provisional** while its deviation is above 110 (Lichess's threshold).
2. **Puzzle ratings.**
   - Lichess puzzles start from their published rating, with deviation 80 (the importer's
     maximum).
   - Own puzzles start from the difficulty prior `p` (ADR 0015): `1500 + 400·log10(p / (1 − p))`
     with `p` clamped to 0.05–0.95 and 0.5 when there is no prior. So a 1500 player is expected
     to fail as often as the prior says. Deviation 200.
   - Existing rows are seeded by V23. The startup import seeds the Lichess puzzles it adds. Own
     puzzles made later are shown and selected with the same formula and stored the first time
     they are rated.
   - Course positions are not tactics and get no rating.
   - A puzzle's rating moves only with rated **find-the-move** attempts.
3. **Player ratings** are kept per account, per mode (`move`, `line`) and per motif, plus an
   overall rating (`motif = '*'`). A rated attempt updates the overall rating and its motif's.
   - The motif of an own puzzle is its mistake type (`themes[0]`).
   - The motif of a Lichess puzzle is its theme's first mistake type in `themes.json`, else the
     theme id. So the Lichess "Hanging pieces" theme and own `hanging_piece` puzzles share one
     rating.
4. **Which attempts are rated.** Only the account's first attempt on a puzzle in that mode, with
   no hint and no time limit, on an own or Lichess puzzle. Repeat reviews (6a), hints, timed
   drills and course positions are recorded as before and marked `rated = false`. Practice
   replays are never sent to the API. Player-made puzzles (ADR 0036) are never rated: the player
   saw the engine's answer when making them.
5. **History.** Every rated attempt writes a `tactics_rating_history` row per updated rating:
   the player's rating before and after, the deviation after, and the puzzle's rating before and
   after.
6. **Selection.** When the account has at least 5 rated find-the-move attempts:
   - New puzzles in Train and in sessions are ordered by distance from a target rating. The
     target is the player's rating for the puzzle's motif (once that motif has 5 rated attempts),
     else the overall rating.
   - The 70–80% band (6b) stays as a guard. The target moves 100 points down below 70% recent
     success and 100 up above 80%.
   - Due reviews still come first (6a).
   - Theme practice orders its puzzles the same way, with unattempted puzzles first as before.
   - Before 5 rated attempts, selection is unchanged (ADR 0015 calibration).
7. **Calculation mode (`line`).**
   - For puzzles whose solution has at least 3 plies.
   - The player enters the whole line, their moves and the replies, on a board whose pieces do
     not move, then submits it.
   - The API judges it as `correct` (the whole line), `first_move` (right first move, wrong
     continuation), or `wrong`. Only `correct` is solved.
   - The response gives the solution and the first ply where the line differs.
   - Exact match only. Lichess also accepts an alternative mate on the last move; the API has no
     move generator, and adding one is a dependency. Recorded as a follow-up.
   - The coach (ADR 0022) is offered after the attempt as for any puzzle.
   - Attempts store `mode` and `line_result`. Line ratings are separate from find-the-move
     ratings, and line attempts never move puzzle ratings.
   - Find-the-move judging is unchanged (ADR 0023).
8. **Larger pool.** The importer keeps every puzzle already bundled and adds puzzles until each
   theme has at least 15 in each 200-point slice from 800 to 2199 (at least 105 per theme), with
   the same quality filters. It still runs once, locally (`scripts/import_lichess_puzzles.sh`),
   and the JSON stays in the repository (about 0.5 MB).
   - The startup import inserts new ids and never changes or removes existing rows.
   - License: database.lichess.org says "Database exports are released under the Creative
     Commons CC0 license" (checked 2026-12-03; the CC BY-SA line there covers broadcast games
     only). File `lichess_db_puzzle.csv.zst` of 2026-12-01.
9. **Contract.**
   - V23 adds:
     - `puzzles.tactics_rating`, `tactics_rd`, `tactics_volatility`, `tactics_rating_version`;
     - `puzzle_attempts.mode`, `line_result`, `rated`;
     - the tables `tactics_ratings` and `tactics_rating_history`.
   - `POST /api/puzzles/{id}/attempts` takes an optional `mode`. The response adds
     `lineResult`, `differsAt` and `rating`.
   - New endpoint: `GET /api/tactics/rating`.
   - No env var, job kind, dependency or service.

## Rationale
- Glicko-2 tracks uncertainty, so a new player's rating moves quickly and then settles. Lichess
  ratings are on the same scale, so they need no conversion. The paper's worked example is a
  deterministic test (rule 8).
- Rating only clean first attempts keeps the number honest: a hint or a repeat review says
  nothing about strength on an unseen puzzle.
- Separate line ratings keep calculation from inflating or deflating the pattern rating.
- Keeping every bundled puzzle makes the import a superset, so attempts and ratings on existing
  puzzles keep their meaning.

## Consequences
- Ratings start with the first Phase 14 attempt. The 23 earlier attempts are not replayed.
- Own puzzles cannot be trained in calculation mode until a generator makes longer own puzzles
  (follow-up). Calculation mode lives on theme practice, and Train links to it.
- Puzzle ratings are shared across accounts on one install, like the puzzles themselves.
