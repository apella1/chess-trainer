# ADR 0024: Training ground: content, sources, storage, and progress

## Status
Accepted (2026-12-01, Phase 10c). Decided under the owner's standing delegation to make and
document each phase's decisions ("make optimal decisions … with the decisions properly
documented", Phase 10b; "proceed", Phase 10c). The owner can revise any of it; content is plain
files in the repository.

The size of the Lichess subset was amended by [ADR 0034](0034_tactics_rating_and_calculation_mode.md) §8
(every earlier puzzle kept, at least 15 per 200-point slice from 800 to 2199 per theme).

## Context
Phase 10c adds study beyond the player's own games: opening courses (first: the Ruy Lopez),
themes by level, and master games, with progress kept and resumed. The phase file left three
decisions open: content sources and licenses, the content format and its author, and the
mastery model. Constraints: everything stays local and free (`local-only` decision), the LLM
never computes chess facts (AGENTS rule 5), and live training data is never disturbed (rule 11).

What exists: puzzles with `user_id = NULL` are already readable by every account
(`PlayerAccess.requirePuzzle`); puzzle attempts are judged on the server, with hints and the
coach after the attempt (ADR 0022, ADR 0023); analyzed games already have the integrated analysis
view and the coach on every move (Phase 10b).

## Decision

### 1. Sources and licenses (checked 2026-12-01, AGENTS rule 8)
- **Supplementary puzzles: the Lichess puzzle database.** database.lichess.org: "Database exports
  are released under the Creative Commons CC0 license … Use them for research, commercial
  purpose, publication, anything you like." File `lichess_db_puzzle.csv.zst`, last updated
  2026-11-11. Columns `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,
  GameUrl,OpeningTags,DailyDate`; "FEN is the position before the opponent makes their move";
  the player's solution starts at the second move.
- **Master games: public-domain game scores from 1851–1907** (Anderssen–Kieseritzky 1851,
  Anderssen–Dufresne 1852, Morphy–Brunswick and Isouard 1858, Lasker–Bauer 1889,
  Rotlewi–Rubinstein 1907). The move lists were taken from each game's Wikipedia article (the URL
  is stored with the game); only the moves, which are facts, are used, not article text. Every
  score was replayed with python-chess: all moves legal, the three mates end in checkmate.
- **Course lines** come from the Lichess chess-openings data already bundled (CC0, ADR 0019).
- **Course and theme text is written for this project** and is GPL-3.0-or-later with the code.
- Every imported row records its source and license (§3). `THIRD_PARTY_NOTICES.md` and the
  `/licenses` page list the two new data sources.

### 2. Content format: files in the repository, loaded by the API
- `api/src/main/resources/content/`: `courses/*.json` (steps, text, lines, practice positions),
  `themes.json` (catalogue), `master_games.pgn`, and `lichess_puzzles.json` (the subset: 40 puzzles per theme).
- They are reviewed and versioned like code. There are no content tables: the catalogue is read
  from the files at startup and served by the API.
- **Who authors it:** the agent, under the delegation above, for the first course and the theme
  catalogue; the owner edits the files to change them. `scripts/import_lichess_puzzles.py`
  regenerates the puzzle subset from the published file and records its date and checksum.
- **Checks (`make test`):** the worker's test image reads the content files (mounted read-only)
  and checks them with python-chess and Stockfish: every line and practice position is legal and
  matches its FEN; every move written in course text appears in that step's lines (the same
  grounding rule as reviews and the coach); main-line moves are not errors by the engine at the
  club threshold, and moves the text calls mistakes are errors. The Lichess subset is checked for
  legality and for solutions starting from the position shown.

### 3. Storage of the playable parts (V20)
- **Practice positions and supplementary puzzles are rows in `puzzles`** with `user_id = NULL`,
  `source = 'course'` or `'lichess'`, and new nullable columns `external_id` (unique: `course:…`
  or `lichess:<PuzzleId>`), `source_url`, `license`, and `rating` (the Lichess rating). Being
  puzzles, they get server judging, hints, and the coach for free.
- **Master games are rows in `games`** owned by one library player: `users.kind = 'library'`
  (new column, default `'chesscom'`), username `library:masters` (a colon cannot occur in a
  chess.com username). They have `source = 'library'`, `url` = the source article, and a new
  `games.license` column. The normal pipeline analyzes them; with no `user_color` they record no
  mistakes and generate no puzzles. Every account can read them; the library player is never
  followed, listed, synced, or claimed (`AuthService.claimExistingData` skips it).
- **The API imports at startup** (`TrainingContentImporter`): idempotent, keyed on
  `external_id`, insert-only (`ON CONFLICT DO NOTHING`); a new library game gets one analysis job
  at normal priority, so fair share (ADR 0017) interleaves it with a sync backlog. Changing a
  practice position means giving it a new id: rows are never rewritten.

### 4. Kept apart from the player's own training
- Train, the daily queue, Leitner boxes, difficulty calibration, the theme filter, and all
  statistics consider only `source = 'own_game'` puzzles. Attempts on course and supplementary
  puzzles are recorded in `puzzle_attempts` (they drive progress) but are never scheduled in
  `review_schedule`. Supplementary puzzles are labelled "Supplementary (Lichess, CC0)".

### 5. Progress and mastery: derived from attempts, no progress table
- **A course step is complete** when every practice position of the step has a solved attempt by
  the account. A course resumes at its first incomplete step; "Continue where you left off" is
  the course with the most recent attempt that is not complete.
- **Theme mastery** comes from the account's last 10 attempts on the theme's puzzles: `new` (no
  attempt), `learning`, or `mastered` (at least 10 attempts and 8 of the last 10 solved).
  **Learn next** is the first theme that is not mastered, in catalogue order: level (beginner,
  club, intermediate), then the theme's place in its level.
- **Levels** use Lichess puzzle ratings for picking puzzles: beginner below 1000, club
  1000–1400, intermediate 1400–1800.
- **Daily suggestion** (Sessions page and Training): continue the course in progress, otherwise
  the learn-next theme.
- Progress is a view of attempts, so it cannot drift from them, needs no migration when content
  changes, and is per account by construction.

### 6. Endpoints
`GET /api/training/today`, `/courses`, `/courses/{id}`, `/themes`, `/themes/{id}/puzzles`,
`/master-games` (`api_design.md`). Master games open in the existing game view
(`/games/{id}`), which shows player names instead of "you" for library games.

## Rationale
- Files keep content reviewable, versioned, and free, with no editor to build; a test suite can
  check every move against the engine, which is the grounding rule the coach already follows.
- Reusing `puzzles` and `games` gives practice positions and master games the existing board,
  judging, hints, analysis view, and coach, with additive columns instead of parallel tables.
- Deriving progress from attempts avoids a second record that can disagree with the first.

## Consequences
- V20 adds `users.kind`, `games.license`, and six nullable `puzzles` columns (`data_model.md`).
- Every query that serves or counts puzzles for a player's own training gains
  `source = 'own_game'`.
- The library player exists in every database after the first API start, including tests.
- The Lichess subset is 680 puzzles (40 per theme, 172 kB) in the repository; regenerating it
  needs the published file (1.18 GB compressed, sha256 `7b0d235f…`), downloaded by the script,
  never at runtime.
- Explorations of the player's own variations stay out of scope (ADR 0022 §1).
