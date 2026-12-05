# Data Model

This document owns the description of every table and column (see AGENTS §4). It mirrors the
Flyway migrations in `api/src/main/resources/db/migration/`, which are the source of truth. When a
migration changes the schema, update this file in the same change.

The API owns all DDL. The worker reads and writes rows but never runs DDL (AGENTS rules 3 and 4).

## Conventions

- Primary keys are UUIDs with a database default of `gen_random_uuid()` (`pgcrypto`, enabled in V1).
- All timestamps are `timestamptz`, stored in UTC.
- Table and column names are snake_case.
- No soft deletes. Derived data is superseded by new versioned rows (AGENTS rule 11).
- Most child tables use `ON DELETE CASCADE` from `users` or `games`. The exception is
  `games.user_id`, which has no cascade.
- List-valued columns are `jsonb` arrays where Hibernate maps them (`puzzles`,
  `practice_sessions`), and `text[]` where only the worker and native SQL touch them
  (`mistakes.tags`). See ADR 0011.
- Win-percentage columns are `double precision` (V5, V7). Hibernate maps them to `Double`.

## Migrations

| Version | File | Creates or changes |
|---|---|---|
| V1 | `V1__init.sql` | `users`, `service_heartbeats`; enables `pgcrypto` |
| V2 | `V2__games.sql` | `games` |
| V3 | `V3__synced_archives.sql` | `synced_archives` |
| V4 | `V4__analysis.sql` | `analysis_jobs`, `moves`, `analysis_runs`, `move_evals`, `mistakes` |
| V5 | `V5__numeric_to_double.sql` | `move_evals.win_pct_*`, `mistakes.severity` → `double precision` |
| V6 | `V6__puzzles.sql` | `puzzles`, `puzzle_attempts` |
| V7 | `V7__puzzle_double.sql` | `puzzles.difficulty_est` → `double precision` |
| V8 | `V8__puzzle_array_to_jsonb.sql` | `puzzles.solution_uci`, `puzzles.themes`: `text[]` → `jsonb` |
| V9 | `V9__game_reviews.sql` | `game_reviews` |
| V10 | `V10__weakness_index.sql` | index `mistakes (user_id, type, phase)` |
| V11 | `V11__sessions.sql` | `review_schedule`, `practice_sessions` |
| V12 | `V12__analysis_run_versioning.sql` | `analysis_runs.classifier_version`, `games.current_run_id` (backfilled), indexes on runs and evals |
| V13 | `V13__puzzle_difficulty_prior.sql` | `puzzles.difficulty_prior`, `puzzles.difficulty_version`, index on `difficulty_version` (ADR 0015) |
| V14 | `V14__fail_stale_review_jobs.sql` | Data only: pending `review_game` jobs without `on_demand` become `failed` (ADR 0016) |

| V15 | `V15__accounts_and_sessions.sql` | `accounts`, `account_players`, `SPRING_SESSION`, `SPRING_SESSION_ATTRIBUTES`; nullable `account_id` on the three training tables (ADR 0017) |

| V16 | `V16__analysis_run_rating_band.sql` | `analysis_runs.rating_band`, `analysis_runs.derived_from_run_id` (ADR 0018) |

| V17 | `V17__review_requests_and_revisions.sql` | `review_requests`; `game_reviews.revision`, `game_reviews.job_id`; the unique key on `game_reviews` becomes `(game_id, model, prompt_version, revision)` (ADR 0020) |

| V18 | `V18__first_pass_priority_and_onboarding.sql` | `analysis_jobs.priority`; `accounts.onboarded_at`, set to `created_at` for existing accounts (ADR 0021) |

| V19 | `V19__coach_conversations.sql` | `coach_threads`, `coach_messages` (ADR 0022) |

| V20 | `V20__training_ground.sql` | `users.kind`; `games.license`; `puzzles.external_id`, `source_url`, `license`, `rating`, `retired_at`, `retired_classifier_version` (ADR 0024, ADR 0025) |

| V21 | `V21__lichess_username.sql` | `users.lichess_username`, unique when set (ADR 0028) |

| V22 | `V22__weekly_reports.sql` | `weekly_reports` (ADR 0033) |

| V23 | `V23__tactics_ratings.sql` | `puzzles.tactics_rating`, `tactics_rd`, `tactics_volatility`, `tactics_rating_version` (seeded); `puzzle_attempts.mode`, `line_result`, `rated`; `tactics_ratings`, `tactics_rating_history` (ADR 0034) |

| V24 | `V24__goals_and_daily_plans.sql` | `training_goals`, `training_plan_settings`, `daily_plans`, `weakness_closures` (ADR 0035) |

| V25 | `V25__self_reviews_and_player_drills.sql` | `self_reviews`; `puzzles.origin`, `source_game_id`, `source_ply`, `source_run_id`; index `puzzles (user_id, fen)` for own puzzles (ADR 0036) |

| V26 | `V26__endgame_playouts.sql` | `endgame_attempts`, `endgame_schedule` (ADR 0037) |

| V27 | `V27__opening_repertoire.sql` | `repertoire_moves`, `repertoire_drill_schedule`, `repertoire_drill_attempts` (ADR 0038) |

| V28 | `V28__practice_play.sql` | Widens `users.kind` (`practice`) and `account_players.relation` (`practice`), `idx_account_players_one_practice`, `practice_games` (ADR 0039) |

Next migration: **V29**. Name it `V{n}__snake_case_description.sql`.

## Tables

### users (V1)
One row per chess.com **player** (not a login). A row is created on first sync, follow, PGN upload,
or registration. Game data hangs off the player and is shared by every account that links it
through `account_players` (ADR 0017). Usernames are stored lowercase.

| Column            | Type        | Notes |
|-------------------|-------------|-------|
| id                | uuid PK     | |
| chesscom_username | text        | NOT NULL, UNIQUE |
| display_name      | text        | NOT NULL |
| rating_band       | integer     | Nullable. A cache, refreshed by the worker on start: median `user_rating` of the 50 latest rated rapid games, else of the 50 latest rated games. Fallback band for games without a rating (ADR 0018) |
| created_at        | timestamptz | NOT NULL, default `now()` |
| lichess_username  | text        | Nullable (V21). The linked Lichess account, lowercase; unique where set (`idx_users_lichess_username`). Only an account's own player has one (ADR 0028) |
| kind              | text        | NOT NULL, default `chesscom` (V20). `library` for the one player that owns the bundled master games (`library:masters`, ADR 0024): every account can read its games; it is never followed, synced, or claimed. `practice` (V28) for an account's practice player (`practice:<account id>`, ADR 0039), which owns its practice games: never synced, followed, claimed, or listed with players |

### accounts (V15)
A person who signs in (ADR 0017). Passwords are BCrypt (strength 12) hashes; never returned by
the API or logged.

| Column              | Type        | Notes |
|---------------------|-------------|-------|
| id                  | uuid PK     | default `gen_random_uuid()` |
| email               | text        | NOT NULL. Unique case-insensitively (`idx_accounts_email` on `lower(email)`) |
| password_hash       | text        | NOT NULL |
| display_name        | text        | NOT NULL |
| created_at          | timestamptz | NOT NULL, default `now()` |
| password_changed_at | timestamptz | NOT NULL, default `now()` |
| onboarded_at        | timestamptz | V18. Set when the welcome wizard is finished or skipped; null shows it on the next visit home. Accounts that existed before V18 were set to `created_at` (ADR 0021) |

### account_players (V15)
Which players an account sees: its own (`self`) and the players it studies (`following`).

| Column     | Type        | Notes |
|------------|-------------|-------|
| account_id | uuid        | PK part 1 → `accounts.id`, cascade |
| user_id    | uuid        | PK part 2 → `users.id`, cascade |
| relation   | text        | NOT NULL, `self`, `following`, or `practice` (V28: the account's practice player, ADR 0039) |
| created_at | timestamptz | NOT NULL, default `now()` |

Indexes: `(user_id)`; partial unique `(user_id) WHERE relation = 'self'` (a player is `self` for at
most one account); partial unique `(account_id) WHERE relation = 'self'` (one own player per
account); partial unique `(account_id) WHERE relation = 'practice'` (one practice player per
account, V28).

The first account registered claims data from before accounts: every unlinked player becomes
`following`, and training rows with a null `account_id` are set to it (`AuthService`).

### SPRING_SESSION, SPRING_SESSION_ATTRIBUTES (V15)
Login sessions, owned by Spring Session JDBC. The DDL is copied verbatim from
spring-session-jdbc 4.1.1 `schema-postgresql.sql`; Spring's own schema initializer is off
(`spring.session.jdbc.initialize-schema: never`). Expired sessions are removed by Spring Session's
cleanup job every 30 minutes.

### service_heartbeats (V1)
Upserted by each worker instance every `WORKER_POLL_SECONDS`. Read by `/api/status`.

| Column    | Type        | Notes |
|-----------|-------------|-------|
| service   | text        | PK part 1, e.g. `worker` |
| instance  | text        | PK part 2: hostname or `WORKER_INSTANCE_ID` |
| last_seen | timestamptz | NOT NULL, default `now()` |
| details   | jsonb       | NOT NULL, default `{}`. Keys: `ollamaReachable`, `ollamaModelReady`, `ollamaModel` |

### games (V2)
One row per imported game. Re-syncing never duplicates rows (unique constraint).

| Column          | Type        | Notes |
|-----------------|-------------|-------|
| id              | uuid PK     | |
| user_id         | uuid        | NOT NULL → `users.id` (no cascade) |
| source          | text        | NOT NULL, default `chesscom`; `lichess` for games of the player's linked Lichess account (ADR 0028); `pgn_upload` for uploads; `library` for the bundled master games (ADR 0024); `practice` for practice games against the engine (ADR 0039: owned by the account's practice player, `external_id` is the `practice_games` id) |
| external_id     | text        | NOT NULL. chess.com game id, Lichess `GameId`, or an id built from PGN headers for uploads |
| url             | text        | |
| pgn             | text        | NOT NULL. Full PGN including `[%clk]` comments |
| played_at       | timestamptz | |
| time_class      | text        | `rapid`, `blitz`, `bullet`, `daily` |
| time_control    | text        | e.g. `600`, `180+2` |
| user_color      | text        | `white` or `black` |
| result          | text        | `win`, `loss`, `draw` (from the user's side) |
| termination     | text        | |
| user_rating     | integer     | |
| opp_rating      | integer     | |
| opp_username    | text        | |
| eco             | text        | From the PGN header |
| opening_name    | text        | From the PGN header |
| analysis_status | text        | NOT NULL, default `none`. Written values: `none` → `running` → `done`, or `failed` when the latest attempt failed (it returns to `running` on retry). `queued` is never set |
| current_run_id  | uuid        | → `analysis_runs.id`, on delete set null (V12). The run every reader uses: the latest completed one. Set by the worker when a run completes; a failed re-analysis leaves it on the previous run |
| created_at      | timestamptz | NOT NULL, default `now()` |
| license         | text        | Nullable (V20). License of a bundled master game (`Public domain (game score of 1858)`); null for a player's games. A master game's `external_id` and `url` are its source page |

Unique: `(user_id, source, external_id)`.
Indexes: `(user_id, played_at DESC)`, `(user_id, result)`, `(user_id, user_color)`,
`(user_id, time_class)`.

### synced_archives (V3)
Records which chess.com monthly archives have been fully imported. Re-sync skips them, except
the most recent one, which can still gain games (ADR 0009).

| Column      | Type        | Notes |
|-------------|-------------|-------|
| user_id     | uuid        | PK part 1 → `users.id`, cascade |
| archive_url | text        | PK part 2 |
| synced_at   | timestamptz | NOT NULL, default `now()` |

### analysis_jobs (V4)
The job queue (ADR 0002). See `job_queue.md` for the claim, reaper, and backoff behaviour.

| Column       | Type        | Notes |
|--------------|-------------|-------|
| id           | uuid PK     | |
| user_id      | uuid        | NOT NULL → `users.id`, cascade |
| game_id      | uuid        | Nullable → `games.id`, cascade |
| kind         | text        | NOT NULL. `analyze_game`, `generate_puzzles`, `review_game`, `coach_answer` (ADR 0022) |
| status       | text        | NOT NULL, default `pending`. `pending` → `running` → `done` or `failed` |
| attempts     | integer     | NOT NULL, default 0. Incremented on each claim |
| max_attempts | integer     | NOT NULL, default 3 |
| locked_by    | text        | Worker instance id |
| locked_at    | timestamptz | |
| last_error   | text        | |
| payload      | jsonb       | NOT NULL, default `{}`. `review_game` may carry `{"regenerate": true}`; a first-pass `analyze_game` carries `{"first_pass": true}` (ADR 0021); `coach_answer` carries `{"message_id": ...}` (ADR 0022) |
| priority     | smallint    | NOT NULL, default 0 (V18). 1 for a first-pass job; claimed ahead of 0 within a kind (ADR 0021) |
| created_at   | timestamptz | NOT NULL, default `now()`. Pushed into the future to delay retries |
| started_at   | timestamptz | |
| finished_at  | timestamptz | |

Index: `idx_jobs_pending (created_at) WHERE status = 'pending'`.

### moves (V4)
One row per ply, written by the worker during analysis.

| Column             | Type    | Notes |
|--------------------|---------|-------|
| id                 | uuid PK | |
| game_id            | uuid    | NOT NULL → `games.id`, cascade |
| ply                | integer | NOT NULL. 1-based; odd = White, even = Black |
| color              | text    | NOT NULL. `white` or `black` (the side that played the move) |
| san                | text    | NOT NULL |
| uci                | text    | |
| fen_before         | text    | NOT NULL |
| fen_after          | text    | NOT NULL |
| clock_ms_remaining | bigint  | From `[%clk]` |
| time_spent_ms      | bigint  | |

Unique: `(game_id, ply)`. Index: `(game_id, ply)`.

### analysis_runs (V4, V12, V16)
Engine and classifier settings used for one analysis of one game. Re-analysis creates a new run;
earlier runs, with their evals and mistakes, are kept as history and never rewritten (plan decision
7). **Readers use only `games.current_run_id`**: join `move_evals.run_id = games.current_run_id`.

| Column         | Type        | Notes |
|----------------|-------------|-------|
| id             | uuid PK     | |
| game_id        | uuid        | NOT NULL → `games.id`, cascade |
| engine_name    | text        | NOT NULL. From the UCI `id name` line, e.g. `Stockfish 17.1` |
| engine_version | text        | Numeric version parsed from the UCI name (`17.1`). Runs before classifier `4` hold the UCI author string instead |
| depth          | integer     | NOT NULL |
| multipv        | integer     | NOT NULL |
| classifier_version | text    | V12. `classify.CLASSIFIER_VERSION` that produced the run's mistakes. NULL = before versioning |
| status         | text        | NOT NULL, default `running`. `running`, `done`, `failed` (also used for runs a crashed attempt left unfinished) |
| rating_band    | integer     | V16. Lowest rating of the severity band used (`winprob.RATING_BANDS`, ADR 0018). NULL = standard thresholds |
| derived_from_run_id | uuid   | V16. → `analysis_runs.id`, `ON DELETE SET NULL`. Set when the run was re-derived from that run's stored evals instead of a new engine analysis |
| created_at     | timestamptz | NOT NULL, default `now()` |

Indexes: `(game_id, created_at DESC)` (V12).

### move_evals (V4, V5)
Engine evaluation per move. **All values are from the mover's perspective** (ADR 0004).

| Column              | Type             | Notes |
|---------------------|------------------|-------|
| id                  | uuid PK          | |
| run_id              | uuid             | NOT NULL → `analysis_runs.id`, cascade |
| move_id             | uuid             | NOT NULL → `moves.id`, cascade |
| eval_before_cp      | integer          | Centipawns before the move |
| eval_after_cp       | integer          | Centipawns after the move |
| mate_before         | integer          | Moves to mate, or null |
| mate_after          | integer          | Moves to mate, or null |
| best_uci            | text             | Engine's best move |
| best_eval_cp        | integer          | |
| second_best_eval_cp | integer          | From multi-PV. Used by the puzzle uniqueness filter |
| pv_json             | jsonb            | Principal variation lines |
| win_pct_before      | double precision | 0–100 |
| win_pct_after       | double precision | 0–100 |
| win_pct_loss        | double precision | `before − after`; positive means the move lost winning chances |
| classification      | text             | `book`, `best`, `good`, `inaccuracy`, `mistake`, `blunder` |

Indexes: `(move_id)`, `(run_id)` (V12).

### mistakes (V4, V5, V10)
A move classified `inaccuracy`, `mistake`, or `blunder`, with a mistake type.

| Column            | Type             | Notes |
|-------------------|------------------|-------|
| id                | uuid PK          | |
| game_id           | uuid             | NOT NULL → `games.id`, cascade |
| user_id           | uuid             | NOT NULL → `users.id`, cascade (the game's owner) |
| move_eval_id      | uuid             | NOT NULL → `move_evals.id`, cascade |
| kind              | text             | NOT NULL. Designed values: `mistake`, `missed_opportunity` (see the warning below) |
| type              | text             | Mistake type (`chess_analysis.md`) |
| tags              | text[]           | e.g. `time_pressure` |
| phase             | text             | `opening`, `middlegame`, `endgame` |
| severity          | double precision | The move's `win_pct_loss` |
| material_swing_cp | integer          | |

Indexes: `(user_id, type)`, `(game_id)`, `(user_id, type, phase)`.

> **Reading mistakes:** always apply both filters.
> 1. **Current run:** `move_evals.run_id = games.current_run_id`. Older runs are history.
> 2. **Owner:** `moves.color = games.user_color`. Runs with `classifier_version` NULL (before
>    commit `dc39e31`) also have rows for the **opponent's** moves, all `kind = 'mistake'`.
>
> `StatsService` and the worker's `db.fetch_mistakes_*` / `classify.users_own_mistakes` do both.
> From classifier version `2`, only the user's moves are written, and `kind` distinguishes
> `missed_opportunity` (see `chess_analysis.md`).

### puzzles (V6, V7, V8, V20, V23, V25)
Generated from mistakes by the `generate_puzzles` job (`source = own_game`), deduplicated by FEN per
user. Since V25 the player can also make one from any own move with **Drill this** (ADR 0036):
`source = own_game`, `origin = player`, with the game, ply and run recorded and no source mistake,
so retirement (ADR 0025) never touches it and its attempts are never rated (ADR 0034). The API also imports bundled puzzles at startup (ADR 0024): course practice positions
(`course`) and the Lichess subset (`lichess`), shared (`user_id` null). Train, sessions, Leitner
boxes, calibration, and statistics use only `own_game` puzzles.

| Column            | Type             | Notes |
|-------------------|------------------|-------|
| id                | uuid PK          | |
| user_id           | uuid             | Nullable → `users.id`, cascade. Null = shared puzzle (`course`, `lichess`) |
| source            | text             | NOT NULL, default `own_game`; `course` or `lichess` for bundled puzzles (ADR 0024) |
| source_mistake_id | uuid             | Nullable → `mistakes.id`, `ON DELETE SET NULL` |
| fen               | text             | NOT NULL. Position before the mistake |
| side_to_move      | text             | NOT NULL. `white` or `black` |
| solution_uci      | jsonb            | NOT NULL, default `[]`. Ordered UCI moves |
| themes            | jsonb            | NOT NULL, default `[]`. Mistake types/tags; for bundled puzzles the course id or the theme id |
| difficulty_est    | double precision | 0–1. `min(win_pct_loss / 15, 1)`. Caps at 1.0 for nearly every puzzle, so it is not used for selection (ADR 0015) |
| difficulty_prior  | double precision | Nullable, 0–1 (V13). Engine prior from mistake type and forcing move (ADR 0015, `chess_analysis.md`) |
| difficulty_version | text            | Nullable (V13). `puzzles.DIFFICULTY_VERSION` that produced `difficulty_prior`. The worker backfills rows that are not current at startup |
| active            | boolean          | NOT NULL, default true. False once retired (ADR 0025) |
| created_at        | timestamptz      | NOT NULL, default `now()` |
| external_id       | text             | Nullable (V20), unique when set. `course:<course>:<step>:<position>` or `lichess:<PuzzleId>`; the key of the idempotent import |
| source_url        | text             | Nullable (V20). The Lichess puzzle page |
| license           | text             | Nullable (V20). `CC0-1.0` (Lichess) or `GPL-3.0-or-later` (course) |
| rating            | integer          | Nullable (V20). The Lichess puzzle rating, as published |
| tactics_rating    | double precision | Nullable (V23). Glicko-2 rating (ADR 0034). Seeded by V23: Lichess from `rating`, own from `difficulty_prior` as `1500 + 400·log10(p/(1−p))`, p in 0.05–0.95. The startup import seeds the Lichess puzzles it adds; own puzzles made later are stored when first rated (shown and selected with the seed until then). Null for course positions. Moves only with rated find-the-move attempts |
| tactics_rd        | double precision | Nullable (V23). Its deviation: seeded 80 (Lichess) or 200 (own) |
| tactics_volatility | double precision | Nullable (V23). Seeded 0.06 |
| tactics_rating_version | text        | Nullable (V23). `glicko2-v1` |
| retired_at        | timestamptz      | Nullable (V20). When the source move stopped being an error (ADR 0025) |
| retired_classifier_version | text    | Nullable (V20). The classifier version that retired the puzzle |
| origin            | text             | NOT NULL, default `generated` (V25). `generated` or `player` (Drill this, ADR 0036). CHECK |
| source_game_id    | uuid             | Nullable (V25) → `games.id`, `ON DELETE SET NULL`. A player-made puzzle's game |
| source_ply        | integer          | Nullable (V25), ≥ 1. The ply of the move it was made from |
| source_run_id     | uuid             | Nullable (V25) → `analysis_runs.id`, `ON DELETE SET NULL`. The run whose best move is the solution |

Indexes: `(user_id, active)`, `(difficulty_version)`, unique `(external_id)` where set,
`(source, active)` where `user_id` is null, `(user_id, fen)` where `source = 'own_game'` (V25).

### puzzle_attempts (V6, V15)

| Column       | Type        | Notes |
|--------------|-------------|-------|
| id           | uuid PK     | |
| puzzle_id    | uuid        | NOT NULL → `puzzles.id`, cascade |
| user_id      | uuid        | NOT NULL → `users.id`, cascade |
| solved       | boolean     | NOT NULL |
| moves_tried  | jsonb       | NOT NULL, default `[]`. UCI moves the user played |
| time_ms      | integer     | |
| hints_used   | integer     | NOT NULL, default 0 |
| attempted_at | timestamptz | NOT NULL, default `now()` |
| account_id   | uuid        | Nullable → `accounts.id`, cascade (V15). The account that trained |
| mode         | text        | NOT NULL, default `move` (V23). `move` (find the move) or `line` (calculation mode) |
| line_result  | text        | Nullable (V23). Calculation mode: `correct`, `first_move`, or `wrong` |
| rated        | boolean     | NOT NULL, default false (V23). The attempt moved tactics ratings: the account's first attempt on the puzzle in that mode, no hint, no time limit, an own or Lichess puzzle (ADR 0034 §4). Earlier attempts stay false |

Indexes: `(puzzle_id)`, `(user_id, attempted_at DESC)`, `(account_id, attempted_at DESC)`.
Since V15, `user_id` is the training account's own player, not the puzzle's player.

### game_reviews (V9)
LLM review per game. Unique per `(game, model, prompt_version, revision)` since V17: regenerating
adds the next revision, so earlier reviews are kept (ADR 0020, AGENTS rule 11). The latest
review is the newest row with content.

| Column            | Type        | Notes |
|-------------------|-------------|-------|
| id                | uuid PK     | |
| game_id           | uuid        | NOT NULL → `games.id`, cascade |
| run_id            | uuid        | Nullable → `analysis_runs.id`, `ON DELETE SET NULL` |
| model             | text        | NOT NULL, e.g. `qwen3:8b` |
| prompt_version    | text        | NOT NULL, default `v1` |
| facts_json        | jsonb       | NOT NULL. Facts package sent to the LLM |
| review_json       | jsonb       | Structured LLM output (raw output when flagged) |
| review_text       | text        | The review's `summary` |
| validation_status | text        | NOT NULL, default `ok`. `ok` or `flagged` |
| created_at        | timestamptz | NOT NULL, default `now()` |
| revision          | integer     | NOT NULL, default 1 (V17). 1, 2, … per (game, model, prompt_version) |
| job_id            | uuid        | Nullable → `analysis_jobs.id`, `ON DELETE SET NULL` (V17). Partial unique index: a retried job writes once |

### self_reviews (V25)
A submitted **Review it yourself** attempt (ADR 0036). Written once, never updated. The result is
stored as computed at submit, so a later re-analysis or `TURNING_POINTS_VERSION` never changes it.

| Column                 | Type        | Notes |
|------------------------|-------------|-------|
| id                     | uuid PK     | |
| account_id             | uuid        | NOT NULL → `accounts.id`, cascade (tenant key) |
| user_id                | uuid        | NOT NULL → `users.id`, cascade. The game's player (the account's own) |
| game_id                | uuid        | NOT NULL → `games.id`, cascade |
| run_id                 | uuid        | → `analysis_runs.id`, `ON DELETE SET NULL`. The run the turning points came from |
| turning_points_version | text        | NOT NULL. `selfreview.TURNING_POINTS_VERSION` |
| marks                  | jsonb       | NOT NULL, default `[]`. `[{ ply, proposedUci }]` as submitted |
| result                 | jsonb       | NOT NULL. `SelfReviewResult`: scored turning points and graded marks |
| found                  | integer     | NOT NULL, ≥ 0. Turning points found |
| total                  | integer     | NOT NULL, ≥ `found`. Turning points in the run |
| created_at             | timestamptz | NOT NULL, default `now()` |

Indexes: unique `(account_id, game_id, run_id)` (one attempt per run), `(account_id, created_at
DESC)`, `(game_id)`.

### endgame_attempts (V26)
One play-out of an endgame position against the engine (ADR 0037). Library positions live in
`content/endgames.json` and game positions are derived from analyzed games, so neither has a table:
`position_key` names them (`lib:<lesson>:<position>` or `game:<gameId>:<ply>`). Rows are never
deleted; restarting a position sets the open attempt to `abandoned`.

| Column       | Type        | Notes |
|--------------|-------------|-------|
| id           | uuid PK     | |
| account_id   | uuid        | NOT NULL → `accounts.id`, cascade (tenant key) |
| user_id      | uuid        | NOT NULL → `users.id`, cascade. The account's own player |
| position_key | text        | NOT NULL |
| source       | text        | NOT NULL. `library` or `game`. CHECK |
| game_id      | uuid        | → `games.id`, `ON DELETE SET NULL`. Game positions only |
| ply          | integer     | ≥ 1. The decisive own move of a game position |
| start_fen    | text        | NOT NULL. The player is to move |
| goal         | text        | NOT NULL. `mate`, `promote`, `win` or `draw`. CHECK |
| move_limit   | integer     | NOT NULL, ≥ 1. The player's moves |
| moves        | jsonb       | NOT NULL, default `[]`. `[{ uci, san, by, fen, playerWinPct }]`, both sides |
| status       | text        | NOT NULL, default `playing`. `playing`, `success`, `failed`, `abandoned`. CHECK |
| end_reason   | text        | `goal`, `impossible`, `move_limit`, `draw_rule`, `mated`, `resigned`, `restarted`. CHECK |
| engine       | text        | The engine service's engine name, from the first reply |
| depth        | integer     | Its search depth |
| created_at   | timestamptz | NOT NULL, default `now()` |
| finished_at  | timestamptz | Set when the attempt ends |

Indexes: unique `(account_id, position_key) WHERE status = 'playing'` (one open attempt),
`(account_id, finished_at DESC)`.

### endgame_schedule (V26)
The spaced repetition of endgame positions, one row per account and position (ADR 0037 §5). It uses
the practice Leitner intervals: a success moves up a box, a failure returns to box 1, due now.
Abandoned attempts do not count.

| Column       | Type        | Notes |
|--------------|-------------|-------|
| account_id   | uuid        | PK part, NOT NULL → `accounts.id`, cascade |
| position_key | text        | PK part |
| box          | integer     | NOT NULL, default 1, 1–5 |
| due_at       | timestamptz | NOT NULL, default `now()` |
| last_result  | text        | `success` or `failed`. CHECK |
| attempts     | integer     | NOT NULL, default 0, ≥ 0. Finished attempts |
| successes    | integer     | NOT NULL, default 0, ≤ `attempts` |
| updated_at   | timestamptz | NOT NULL, default `now()` |

Index: `(account_id, due_at)`.

### practice_games (V28)
A practice game against the engine (ADR 0039), from start to end. A finished game is also stored in
`games` (source `practice`, under the account's practice player) and analyzed; an abandoned one is
not.

| Column            | Type        | Notes |
|-------------------|-------------|-------|
| id                | uuid PK     | |
| account_id        | uuid        | NOT NULL → `accounts.id`, cascade |
| status            | text        | NOT NULL, default `playing`. `playing`, `finished`, `abandoned`. CHECK |
| start_kind        | text        | NOT NULL. `start`, `repertoire`, `course`, `endgame`, `game`. CHECK |
| start_ref         | text        | `repertoire:<move id>`, `course:<id>:<step>:<line>`, `lib:<lesson>:<position>`, `game:<id>:<ply>` |
| start_fen         | text        | NOT NULL. Where the game (and its PGN) begins: the initial position for line starts, whose moves are `book` moves |
| fen               | text        | NOT NULL. The current position |
| player_color      | text        | NOT NULL. `white` or `black`. CHECK |
| level             | integer     | NOT NULL, 800–2400. CHECK |
| engine_name       | text        | The opponent's name as last reported (`Stockfish 17.1 at 1400`, `Maia 1100`) |
| base_seconds      | integer     | NOT NULL, > 0 |
| increment_seconds | integer     | NOT NULL, default 0, ≥ 0 |
| player_clock_ms   | bigint      | NOT NULL. At the start of the current turn |
| engine_clock_ms   | bigint      | NOT NULL. Charged the engine's think time |
| turn_started_at   | timestamptz | NOT NULL, default `now()` |
| moves             | jsonb       | NOT NULL, default `[]`. `{ uci, san, by, clockMs, thinkMs, engine }`; `by` is `player`, `engine` or `book` |
| blunder_check     | boolean     | NOT NULL, default false |
| pending_check     | jsonb       | The open question `{ ply, uci, san, gainPct }` (null `uci`: no threat), never sent to the browser |
| threat_checks     | jsonb       | NOT NULL, default `[]`. Answered questions `{ ply, expectedUci, expectedSan, answerUci, correct }` |
| quiet_moves       | integer     | NOT NULL, default 0. Engine moves without a threat since the last quiet question |
| result            | text        | `win`, `loss`, `draw` (the player's). CHECK |
| end_reason        | text        | `checkmate`, `time`, `resignation`, or the draw |
| game_id           | uuid        | → `games.id`, on delete set null. The stored game |
| created_at        | timestamptz | NOT NULL, default `now()` |
| finished_at       | timestamptz | Also set when abandoned |

Indexes: unique `(account_id) WHERE status = 'playing'` (one game in progress);
`(account_id, created_at DESC)`.

### repertoire_moves (V27)
The opening repertoire (ADR 0038): one row per move per account and colour, keyed by the position
before it (`position_key`, the first four FEN fields, so transpositions meet). A move's children
are the rows whose `position_key` is its `fen_after`'s key. Removing a move sets `removed_at` on
it and every move below it; rows are never deleted.

| Column         | Type             | Notes |
|----------------|------------------|-------|
| id             | uuid PK          | |
| account_id     | uuid             | NOT NULL → `accounts.id`, cascade (tenant key) |
| color          | text             | NOT NULL. The repertoire's colour: `white` or `black`. CHECK |
| position_key   | text             | NOT NULL |
| fen_before     | text             | NOT NULL |
| fen_after      | text             | NOT NULL |
| uci            | text             | NOT NULL |
| san            | text             | NOT NULL |
| by_side        | text             | NOT NULL. `player` (the colour's move) or `opponent` (a prepared reply). CHECK |
| path_uci       | jsonb            | NOT NULL, default `[]`. UCI moves from the initial position to `fen_before` |
| source         | text             | NOT NULL. `course`, `explorer`, `game`, `deviation`, `manual`. CHECK |
| source_ref     | text             | `course:<id>:<step>:<line>`, `game:<id>:<ply>`, `explorer:…`, `deviation:…` |
| check_loss     | double precision | Player moves: the mover's win-percentage loss (engine service, `CHECK_DEPTH`) |
| check_best_uci | text             | The engine's best move there |
| check_best_san | text             | |
| check_verdict  | text             | `ok`, `inaccuracy` (≥ 6) or `mistake` (≥ 11), the club band's thresholds. CHECK |
| flagged        | boolean          | NOT NULL, default false. Saved although a mistake (`acceptFlagged`) |
| engine         | text             | Engine name of the check |
| check_depth    | integer          | Its depth |
| created_at     | timestamptz      | NOT NULL, default `now()` |
| removed_at     | timestamptz      | Set when removed |

Indexes: unique `(account_id, color, position_key, uci) WHERE removed_at IS NULL`; unique
`(account_id, color, position_key) WHERE removed_at IS NULL AND by_side = 'player'` (one player
move per position).

### repertoire_drill_schedule (V27)
Spaced recall per position with a player move (ADR 0038 §3): the practice Leitner intervals; a
miss returns to box 1, due after 20 hours.

| Column       | Type        | Notes |
|--------------|-------------|-------|
| account_id   | uuid        | PK part → `accounts.id`, cascade |
| color        | text        | PK part. `white` or `black` |
| position_key | text        | PK part |
| box          | integer     | NOT NULL, default 1, 1–5 |
| due_at       | timestamptz | NOT NULL, default `now()` |
| last_result  | text        | `correct` or `missed`. CHECK |
| attempts     | integer     | NOT NULL, default 0 |
| correct      | integer     | NOT NULL, default 0, ≤ `attempts` |
| updated_at   | timestamptz | NOT NULL, default `now()` |

Index: `(account_id, due_at)`.

### repertoire_drill_attempts (V27)
Every drill answer, insert-only (ADR 0038 §3): `id`, `account_id` (→ `accounts.id`, cascade),
`color`, `position_key`, `expected_uci`, `played_uci`, `correct` (boolean), `created_at`. Index
`(account_id, created_at DESC)`. The plan's `repertoire` item counts a day's rows.

### tactics_ratings (V23)

The account's Glicko-2 tactics ratings (ADR 0034), one row per mode and motif. Created at the
first rated attempt with 1500 / 350 / 0.06.

| Column         | Type             | Notes |
|----------------|------------------|-------|
| account_id     | uuid             | PK part, → `accounts.id`, cascade |
| mode           | text             | PK part. `move` or `line` |
| motif          | text             | PK part. `*` (overall), a mistake type, or a Lichess theme id without a mistake type |
| rating         | double precision | NOT NULL |
| rd             | double precision | NOT NULL. Deviation, kept within 45–350 |
| volatility     | double precision | NOT NULL |
| attempts       | integer          | NOT NULL, default 0. Rated attempts |
| system_version | text             | NOT NULL. `tactics.RATING_SYSTEM_VERSION` |
| updated_at     | timestamptz      | NOT NULL, default `now()` |

### tactics_rating_history (V23)

One row per rating a rated attempt moved (overall and motif), never updated.

| Column               | Type             | Notes |
|----------------------|------------------|-------|
| id                   | uuid PK          | |
| account_id           | uuid             | NOT NULL → `accounts.id`, cascade |
| attempt_id           | uuid             | NOT NULL → `puzzle_attempts.id`, cascade. Unique with `motif` |
| mode                 | text             | NOT NULL |
| motif                | text             | NOT NULL |
| solved               | boolean          | NOT NULL |
| rating_before        | double precision | NOT NULL |
| rating_after         | double precision | NOT NULL |
| rd_after             | double precision | NOT NULL |
| puzzle_rating_before | double precision | NOT NULL |
| puzzle_rating_after  | double precision | NOT NULL. Equal to before for line attempts |
| system_version       | text             | NOT NULL |
| created_at           | timestamptz      | NOT NULL, default `now()` |

Index: `(account_id, created_at)`.

### training_goals (V24)

The player's rating goal (ADR 0035 §1). A new goal sets `replaced_at` on the old one; rows are never deleted.

| Column        | Type        | Notes |
|---------------|-------------|-------|
| id            | uuid        | PK |
| account_id    | uuid        | NOT NULL, FK `accounts`, cascade |
| time_class    | text        | NOT NULL. `rapid`, `blitz`, `bullet` or `daily` |
| target_rating | integer     | NOT NULL, 400–3200 |
| target_date   | date        | NOT NULL. In the future, within 5 years, when set |
| start_rating  | integer     | Nullable. The latest rating in that time class when the goal was set |
| created_at    | timestamptz | NOT NULL, default `now()` |
| replaced_at   | timestamptz | Nullable. Set when replaced or cleared |

Index: unique `(account_id) WHERE replaced_at IS NULL` (one active goal).

### training_plan_settings (V24)

| Column        | Type        | Notes |
|---------------|-------------|-------|
| account_id    | uuid        | PK, FK `accounts`, cascade |
| daily_minutes | integer     | NOT NULL, one of 15, 30, 60. No row means 30 |
| updated_at    | timestamptz | NOT NULL, default `now()` |

### daily_plans (V24)

Each UTC day's plan, made on the first request of the day and kept as it was made (ADR 0035 §1).
Changing the daily minutes adds the next revision; the newest revision is the day's plan.

| Column        | Type        | Notes |
|---------------|-------------|-------|
| id            | uuid        | PK |
| account_id    | uuid        | NOT NULL, FK `accounts`, cascade |
| day           | date        | NOT NULL. UTC day |
| revision      | integer     | NOT NULL, default 1 |
| minutes       | integer     | NOT NULL. The daily minutes it was made for |
| model_version | text        | NOT NULL. `plan.PLAN_MODEL_VERSION` |
| payload       | jsonb       | NOT NULL. `{ items[], weights[], rating, dueReviews, closedTypes[], measures }` (`PlanPayload`) |
| created_at    | timestamptz | NOT NULL, default `now()` |

Unique: `(account_id, day, revision)`. Done counts are not stored: they are read from `puzzle_attempts` of the day.

### weakness_closures (V24)

A mistake type closed for an account (ADR 0035 §5): at most 0.3 per 100 own moves over the last 20
games. It reopens at 0.6 or more; a later closing is a new row.

| Column         | Type             | Notes |
|----------------|------------------|-------|
| id             | uuid             | PK |
| account_id     | uuid             | NOT NULL, FK `accounts`, cascade |
| type           | text             | NOT NULL. Mistake type |
| closed_at      | timestamptz      | NOT NULL, default `now()` |
| close_rate     | double precision | NOT NULL. Rate per 100 moves when closed |
| reopened_at    | timestamptz      | Nullable |
| reopen_rate    | double precision | Nullable |
| seen_at        | timestamptz      | Nullable. The player dismissed the closing |
| reopen_seen_at | timestamptz      | Nullable. The player dismissed the reopening |

Index: unique `(account_id, type) WHERE reopened_at IS NULL`.

### weekly_reports (V22)

A stored snapshot of the rating-cost diagnosis for an account's own player (ADR 0033). Written
once and never updated except `seen_at`, so later reports can show how costs moved.

| Column             | Type        | Notes |
|--------------------|-------------|-------|
| id                 | uuid PK     | |
| account_id         | uuid        | NOT NULL → `accounts.id`, cascade (tenant key) |
| user_id            | uuid        | NOT NULL → `users.id`, cascade. The account's own player |
| kind               | text        | NOT NULL. `weekly` (a completed ISO week, Monday 00:00 UTC) or `on_demand` (the last 7 days) |
| period_start       | timestamptz | NOT NULL |
| period_end         | timestamptz | NOT NULL, after `period_start` (exclusive end) |
| model_version      | text        | NOT NULL. `diagnosis.COST_MODEL_VERSION` that priced the mistakes |
| classifier_version | text        | The classifier version of the games in the window |
| payload            | jsonb       | NOT NULL. `WeeklyReportPayload`: games by time class, ratings, top costs with movement, practice, conversion, time trouble, priorities; since ADR 0036 also `review` (serious games reviewed, self-reviews) |
| created_at         | timestamptz | NOT NULL, default `now()` |
| seen_at            | timestamptz | Set when the player opens the report (the bell's notification) |

Indexes: partial unique `(account_id, period_start) WHERE kind = 'weekly'` (one weekly report per
week); `(account_id, created_at DESC)`.

### review_requests (V17)
An account's request for one game's review (ADR 0020). Its status is not stored: the API derives
it from the job (`pending` → queued, `running` → writing, `failed` → failed) and, once the job is
done, from the review it wrote (`ok` → ready, `flagged` → flagged, none → failed).

| Column     | Type        | Notes |
|------------|-------------|-------|
| id         | uuid PK     | |
| account_id | uuid        | NOT NULL → `accounts.id`, cascade. The requester (tenant key) |
| game_id    | uuid        | NOT NULL → `games.id`, cascade |
| job_id     | uuid        | Nullable → `analysis_jobs.id`, `ON DELETE SET NULL`. Shared when another request already queued the job |
| regenerate | boolean     | NOT NULL, default false |
| created_at | timestamptz | NOT NULL, default `now()` |
| seen_at    | timestamptz | Set when the player opens or dismisses the finished request |

Indexes: unique `(account_id, game_id) WHERE seen_at IS NULL` (one open request per account and
game), and `(account_id, created_at DESC)`. Rows are never deleted.

Unique: `(game_id, model, prompt_version)`. Index: `(game_id)`. A regenerate under the same
model and prompt version overwrites the row in place (`ON CONFLICT ... DO UPDATE`).

### coach_threads (V19)
One AI-coach conversation per account and context: a move in a game, or a puzzle (ADR 0022).

| Column     | Type        | Notes |
|------------|-------------|-------|
| id         | uuid PK     | |
| account_id | uuid        | NOT NULL → `accounts.id`, cascade (tenant key) |
| game_id    | uuid        | → `games.id`, cascade. Set with `ply` for a game move |
| ply        | integer     | The move asked about (1-based, ≥ 1) |
| puzzle_id  | uuid        | → `puzzles.id`, cascade. Set alone for a puzzle |
| created_at | timestamptz | NOT NULL, default `now()` |

CHECK: exactly one context (`game_id` + `ply`, or `puzzle_id`). Unique partial indexes
`(account_id, game_id, ply)` and `(account_id, puzzle_id)`.

### coach_messages (V19)
Questions and answers. Rows are never deleted or edited.

| Column            | Type        | Notes |
|-------------------|-------------|-------|
| id                | uuid PK     | |
| thread_id         | uuid        | NOT NULL → `coach_threads.id`, cascade |
| role              | text        | `user` or `coach` |
| body              | text        | The question, or the answer shown to the player |
| reply_to          | uuid        | → `coach_messages.id`. Set on an answer: the question it answers. Unique (one answer per question) |
| job_id            | uuid        | → `analysis_jobs.id`, `ON DELETE SET NULL`. The `coach_answer` job (on the question, and on its answer) |
| facts_json        | jsonb       | Answer only: the facts it was checked against, with `facts_version` |
| model             | text        | Answer only: the Ollama model |
| prompt_version    | text        | Answer only: `llm.COACH_PROMPT_VERSION` |
| validation_status | text        | Answer only: `ok` or `flagged`; null on a question (CHECK) |
| created_at        | timestamptz | NOT NULL, default `now()` |

Index `(thread_id, created_at)`. A question's status is derived from its job and answer, like a
review request's (ADR 0022 §5).

### review_schedule (V11, V15)
Five-box Leitner schedule, one row per `(puzzle, account)`. New rows set `user_id` to the account's
own player, so the `(puzzle_id, user_id)` key stays unique per account (ADR 0017). Box intervals live in `PracticeService`:
box 1 = due now, 2 = 1 day, 3 = 3 days, 4 = 8 days, 5 = 16 days. A failed attempt returns the
puzzle to box 1.

| Column      | Type        | Notes |
|-------------|-------------|-------|
| puzzle_id   | uuid        | PK part 1 → `puzzles.id`, cascade |
| user_id     | uuid        | PK part 2 → `users.id`, cascade |
| box         | integer     | NOT NULL, default 1 (1–5) |
| due_at      | timestamptz | NOT NULL, default `now()` |
| last_result | boolean     | |
| streak      | integer     | NOT NULL, default 0 |
| account_id  | uuid        | Nullable → `accounts.id`, cascade (V15) |

Indexes: `(user_id, due_at)`, `(account_id, due_at)`, partial unique `(puzzle_id, account_id)
WHERE account_id IS NOT NULL`.

### practice_sessions (V11, V15)
A completed practice session (ADR 0010), owned by an account (ADR 0017).

| Column         | Type        | Notes |
|----------------|-------------|-------|
| id             | uuid PK     | |
| user_id        | uuid        | NOT NULL → `users.id`, cascade |
| started_at     | timestamptz | NOT NULL, default `now()` |
| finished_at    | timestamptz | |
| puzzles_total  | integer     | NOT NULL, default 0 |
| puzzles_solved | integer     | NOT NULL, default 0 |
| focus_types    | jsonb       | NOT NULL, default `[]`. Mistake types targeted |
| duration_ms    | bigint      | |
| account_id     | uuid        | Nullable → `accounts.id`, cascade (V15) |

Indexes: `(user_id, started_at DESC)`, `(account_id, started_at DESC)`.
