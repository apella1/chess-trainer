# API Design

This document owns the description of every endpoint, parameter, and response shape (see
AGENTS §4). It mirrors the controllers and DTOs in `api/src/main/kotlin/me/apella/chesstrainer/`.
When a DTO or endpoint changes, update this file, `web/src/types/*`, and `web/src/api/*` in the same
change (AGENTS §3.1).

## Principles

- All application endpoints live under `/api`. Spring Boot Actuator stays at `/actuator`
  (only `health` and `info` are exposed).
- JSON field names are camelCase. Timestamps are ISO-8601 UTC strings.
- Collections that can grow use `PagedResponse` (below). Small bounded lists are returned as plain
  JSON arrays.
- "Nothing yet" for a single resource is `204 No Content` (next puzzle, latest review), not 404.
- Long-running work returns `202 Accepted` and is tracked by polling (sync progress, job summary).

## Accounts, sessions, and players (ADR 0017)

- **Sign-in.** An *account* (email + password) signs in with `POST /api/auth/login` and gets a
  server-side session (Spring Session JDBC). The `SESSION` cookie is `HttpOnly`, `SameSite=Lax`, and
  lasts 14 days of inactivity. Logout and password changes delete sessions server side.
- **Public endpoints:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/csrf`,
  `GET /api/status`, and `/actuator/health`. Every other `/api` route returns `401` with no body
  when there is no session.
- **CSRF.** Every `POST`/`PUT`/`DELETE` needs the `X-XSRF-TOKEN` header set to the value of the
  `XSRF-TOKEN` cookie (Spring Security SPA mode). `GET /api/auth/csrf` sets the cookie. A missing
  or wrong token is `403`.
- **Players.** A chess.com player (a `users` row) is linked to an account as `self` (the
  account's own chess.com username, set at registration) or `following` (a player it studies).
  Player endpoints take an optional **`player` query parameter**, a linked chess.com username, which
  defaults to the account's own. A player, game, puzzle, review, sync, or job of a player the
  account does not link is `404`, never `403`, so other accounts' data cannot be probed.
- **Training is the account's.** Attempts, the Leitner schedule, sessions, streaks, and difficulty
  calibration belong to the signed-in account, whichever player's puzzles it trains on.

## Paged responses

```json
{ "content": [ ... ], "page": 0, "size": 20, "totalElements": 134, "totalPages": 7 }
```

`page` is 0-based. Query parameters are `page` (default 0) and `size` (default 20).

## Error body

Every error produced by `GlobalExceptionHandler` has this shape:

```json
{
  "status": 404,
  "error": "Not Found",
  "message": "Game 3f0c... not found",
  "path": "/api/games/3f0c...",
  "timestamp": "2026-11-29T12:00:00Z"
}
```

| Exception | Status |
|---|---|
| `NotFoundException`, unknown route | 404 |
| `UnauthorizedException` (wrong credentials or current password) | 401 |
| `ConflictException` | 409 (the request conflicts with current state, for example a review for an unanalyzed game) |
| `IllegalArgumentException`, malformed JSON body | 400 |
| `EngineUnavailableException` (the engine service is down or busy, ADR 0037, ADR 0038, ADR 0039) | 503 |
| anything else | 500, with the generic message "An unexpected error occurred" |

## Endpoints

### Status

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/actuator/health` | | Spring Boot health |
| GET | `/api/status` | | `StatusResponse` |

```json
{
  "api": "ok",
  "database": "ok",
  "worker": { "status": "ok", "lastSeenSeconds": 3, "details": { "llmProvider": "ollama", "llmModel": "qwen3:8b", "llmReachable": true, "llmModelReady": true } },
  "ai": { "status": "ok", "provider": "ollama", "model": "qwen3:8b", "coachModel": "qwen3:8b",
          "host": "host.docker.internal", "remote": false, "detail": null }
}
```

- `database`: `ok` or `down`.
- `worker.status`: `ok` (latest heartbeat ≤ 30 s old), `stale` (≤ 300 s), or `down` (older,
  or no heartbeat at all).
- `ai` (ADR 0043; was `ollama` before Phase 22) is derived from the worker heartbeat's `llm*`
  fields.
  - `status` is one of:
    - `ok`;
    - `down` (unreachable, or the AI settings are wrong);
    - `model_not_ready`;
    - `blocked`: a remote server that `LLM_ALLOW_REMOTE` does not allow, so nothing is sent;
    - `unknown`: the worker is down or sent no AI data.
  - `remote` is true when the server is not on this computer; `detail` then names the host.
  - `coachModel` is the coach's model, which can differ from `model`.

### Auth

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/api/auth/register` | `{ email, password, chesscomUsername, displayName? }` | `201` `MeResponse`, signed in. `409` if the email or the chess.com username already has an account; `400` for an invalid email, a password under 10 characters or over 72 bytes, or an invalid username |
| POST | `/api/auth/login` | `{ email, password }` | `MeResponse`, signed in (a new session id). `401` `"Invalid email or password"` |
| POST | `/api/auth/logout` | | `204`; the session is deleted |
| GET | `/api/auth/me` | | `MeResponse` |
| POST | `/api/auth/password` | `{ currentPassword, newPassword }` | `204`; the account's other sessions are deleted. `401` if `currentPassword` is wrong |
| GET | `/api/auth/csrf` | | `204`; sets the `XSRF-TOKEN` cookie |

`MeResponse` is `{ email, displayName, players: [PlayerDto], onboarded }`, own player first.
`onboarded` is false until the welcome wizard is finished or skipped (ADR 0021). Passwords and
hashes are never returned or logged. The **first** account ever registered also claims the data
from before accounts: every existing player becomes `following`, and unowned training rows
become the account's (`data_model.md`, `account_players`).

### Players

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/players` | | `[PlayerDto]`: own player first, then followed players by username |
| POST | `/api/players` | `{ username }` | `201` `PlayerDto`. Follows the player (creating the player row); idempotent. `400` for an invalid username |
| DELETE | `/api/players/{username}` | | `204`. `409` for your own player, `404` if not linked. The player's games stay |
| PUT | `/api/players/me/lichess` | `{ username }` | `PlayerDto` of your own player. Links a Lichess account (ADR 0028); stored lowercase. `400` for an invalid name (2–30 letters, digits, `_`, `-`), `409` when another player has linked it |
| DELETE | `/api/players/me/lichess` | | `PlayerDto` of your own player. Unlinks; the imported Lichess games stay |
| PUT | `/api/players/{username}/lichess` | `{ username }` | `PlayerDto` of that player. Links the Lichess account of a player you follow (or your own); syncing that player imports its games (ADR 0032). Same `400`/`409` as above, plus `409` when the player is another account's own player and `404` for a player not linked to your account |
| DELETE | `/api/players/{username}/lichess` | | `PlayerDto` of that player. Unlinks; the imported games stay. `409`/`404` as for `PUT` |

`PlayerDto` is `{ username, displayName, relation: "self" | "following", gameCount, lichessUsername }` (`lichessUsername` is null unless linked).

### Sync (chess.com and Lichess)

| Method | Path | Body / params | Response |
|---|---|---|---|
| POST | `/api/sync` | `{ "username": "..." }` | `202` `{ syncId, username, status }`. Syncing a player the account does not link yet follows it |
| GET | `/api/sync/{id}` | | `{ id, username, status, archivesTotal, archivesProcessed, gamesFound, newGames, error, lichessNewGames, lichessError }`, or 404 (also for a sync of an unlinked player) |

A sync of a player with a linked Lichess account imports its standard games after the chess.com
archives (ADR 0028): `newGames` counts both, `lichessNewGames` the Lichess part. A Lichess failure
(rate limit after one retry, unknown user, network) sets `lichessError` and leaves `status`
`done`.

- `status` is `running`, `done`, or `failed`.
- Sync progress is held **in memory** (`SyncProgress`). It is lost if the API restarts. Re-running
  the sync is safe because it is idempotent.
- Already-imported monthly archives are skipped, except the most recent one (`synced_archives`).
- Each new game gets one `analyze_game` job.
- A player's **first** sync (no archives synced yet) also gives its `FIRST_PASS_GAMES` (10) most
  recent new games a first-pass job (`{"first_pass": true}`, priority 1), analyzed quickly before
  the backlog (ADR 0021). Archives and the games in each are imported newest first.

### Onboarding (ADR 0021)

| Method | Path | Response |
|---|---|---|
| GET | `/api/onboarding` | `OnboardingResponse` for the account's own player |
| POST | `/api/onboarding/complete` | `204`. The wizard was finished or skipped; idempotent (the first time is kept) |

`OnboardingResponse` is `{ onboarded, stage, username, syncing, games, firstPass: { done, total,
estimateSeconds }, game: { id, opponent, playedAt, ply, hasPuzzle } | null }`. Nothing is stored;
it is derived on each read:
- `stage`: `SYNCING` (a sync of the player is running and no games yet), `ANALYZING` (first-pass
  jobs still pending or running, or no analyzed mistake yet while analysis runs), `READY` (`game`
  is set), `NO_GAMES` (no games and no sync running), `NO_MISTAKES` (analyzed, no user mistake).
- `firstPass.done` counts finished (done or failed) first-pass jobs. `estimateSeconds` is null when
  none is left; otherwise remaining jobs × the median of the last 20 finished first-pass jobs (3 s
  with no history), counting what is left of a running one.
- `game` is the analyzed game whose worst user mistake in its current run has the largest
  `severity`, preferring games that have a puzzle; `ply` is that mistake's.

### Games

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/games` | optional `player`, `result`, `color`, `timeClass`, `page`, `size` | `PagedResponse<GameSummaryDto>` |
| GET | `/api/games/{id}` | | `GameDetailDto`, or 404 |
| POST | `/api/games/upload` | `file` (multipart PGN, one or more games) | `{ imported, skipped, message }`. Always into your own player: followed players are shared, so their games come only from chess.com |

- `GameSummaryDto` fields: `id`, `playedAt`, `timeClass`, `timeControl`, `userColor`, `result`,
  `userRating`, `oppRating`, `oppUsername`, `eco`, `openingName`, `analysisStatus`, `source`
  (`chesscom`, `lichess`, `pgn_upload`, `library`).
- `GameDetailDto` has the same fields, plus `termination`, `pgn`, and `moves[]`. `moves` is
  filled when the game has a current analysis run, with that run's evals. A failed re-analysis
  keeps showing the previous run.
- Each element of `moves` is `{ ply, color, san, fenAfter, classification, winPctBefore,
  winPctAfter, winPctLoss, bestUci, isMistake, pvUci }`. `pvUci` is the engine's best line from
  the position before the move (up to 10 UCI moves; empty without analysis). ADR 0022.
- Uploads are stored with `source = pgn_upload` and are deduplicated the same way as synced
  games.
- Master games of the training library (ADR 0024) are readable by every account at
  `/api/games/{id}`; their `GameDetailDto` has `userColor` null and `master` set:
  `{ white, black, event, year, result, theme, sourceUrl, license }` (null for a player's games).
  Reviews (`/api/games/{id}/review`) are for a linked player's games only: a master game is 404.
- `totalElements` and `totalPages` count only the games that match the filters.
- `GameDetailDto.turningPoints` (ADR 0036) is `{ runId, version, points[] }`, or null when the game
  has no current run. Each point is `{ ply, color, san, kinds[], winPctLoss, playerWinPctBefore,
  playerWinPctAfter, ownMove }`; `kinds` holds `swing`, `decisive` and/or `missed_win`. They are
  derived on read from the current run, so they need no LLM review.
- `GameDetailDto.practice` (ADR 0039) is true for a practice game against the engine. Practice
  games belong to the account's practice player: they are not in the own player's game list or
  any rated statistic, and they can be self-reviewed and drilled like own games.

### Self-review, drills and the review queue (ADR 0036)

| Method | Path | Params / body | Response |
|---|---|---|---|
| GET | `/api/games/{id}/self-review` | | `{ canReview, reason, attempt }`. `attempt` is the account's latest `SelfReviewDto` or null; no turning points are sent before a submit |
| POST | `/api/games/{id}/self-review` | body `{ marks: [{ ply, proposedUci? }] }` | `SelfReviewDto` (the reveal). 400 for a game that is not your own player's, not analyzed, a ply outside the game, a malformed UCI move, or a proposed move on an opponent's ply; 409 when already reviewed on this analysis run |
| POST | `/api/games/{id}/drills` | body `{ ply }` | `DrillDto`. 400 unless it is your own player's analyzed game and your own move with a best move; 404 for an unknown ply |
| GET | `/api/review-queue` | `page`, `size` (1–100) | `PagedResponse<{ game: GameSummaryDto, turningPoints }>`: your own player's analyzed rapid and daily games of the last 30 days with no self-review, newest first |

- `SelfReviewDto` is `{ id, gameId, runId, turningPointsVersion, createdAt, found, total,
  turningPoints[], marks[], stale }`. `turningPoints[]` is `{ point, found, foundBy }`.
  `marks[]` is `{ ply, san, color, ownMove, turningPointPly, playedClassification, playedLoss,
  bestUci, proposal }`. `proposal` is `{ uci, verdict, loss, atLeastLoss, bestUci }`: `verdict` is
  `best`, `good`, `inaccuracy`, `mistake`, `blunder` or `unchecked` (not in the stored engine lines).
  `stale` is true when the game was re-analyzed since.
- `DrillDto` is `{ puzzleId, created, solutionUci, clearBest, gapToSecond, themes }`. `created` is
  false when an active own puzzle of that position was reused. The puzzle is due now.

### Jobs

| Method | Path | Response |
|---|---|---|
| GET | `/api/jobs/summary` | `{ total: { pending, running, done, failed, byKind: { <kind>: { <status>: count } } } }` |
| GET | `/api/jobs/failed` | Optional `kind`, `page` (default 0), `size` (default 20, max 100). `PagedResponse<FailedJobDto>`, newest first |
| POST | `/api/jobs/{id}/retry` | `{ id, status: "pending" }`. `409` if the job is not `failed`, `404` if unknown |

These counts and lists cover the players the account links (own and followed). Retrying a job of
another player is `404`.

- `FailedJobDto` is `{ id, kind, gameId, attempts, maxAttempts, lastError, createdAt, finishedAt }`.
- Retry sets the job `pending` with `attempts = 0` and clears the lock and timing columns.
  `last_error` stays until the next attempt replaces it. Retrying a `review_game` job adds
  `"on_demand": true` to its payload, so the worker claims it (ADR 0014, ADR 0016).
- The worker deletes `done` jobs older than `JOB_RETENTION_DAYS` (ADR 0016), so `done` counts only
  cover the retention window.

### Puzzles

| Method | Path | Params / body | Response |
|---|---|---|---|
| GET | `/api/puzzles/next` | optional `player`, optional `theme` | `PuzzleDto` from that player's mistakes, or 204 when none is left. Course and Lichess puzzles are never served here (ADR 0024) |
| GET | `/api/puzzles/themes` | optional `player` | `["hanging_piece", ...]` |
| GET | `/api/puzzles/{id}/hint` | | `{ puzzleId, square }`: the square of the piece to move (ADR 0023) |
| GET | `/api/puzzles/{id}/solution` | | `{ puzzleId, solutionUci: [...] }`. `409` until the account has attempted the puzzle (ADR 0023) |
| POST | `/api/puzzles/{id}/attempts` | body `{ movesTried: [], timeMs?, hintsUsed, timeLimitMs?, mode? }` | `{ id, puzzleId, solved, attemptedAt, solutionUci, mode, lineResult, differsAt, rating }`, recorded on the signed-in account |

- `PuzzleDto` is `{ id, fen, sideToMove, solutionLength, themes, source, gameId, ply, rating,
  sourceUrl, license, tacticsRating, origin }`. `origin` is `generated`, or `player` for a puzzle
  made with Drill this (ADR 0036). `tacticsRating` is the puzzle's Glicko-2 rating, rounded
  (ADR 0034); null for course positions. `source` is `own_game`, `course`, or `lichess`; the last three fields are
  set on bundled puzzles (ADR 0024). The
  solution is withheld until the attempt is recorded. `gameId` and `ply` locate the source mistake (the
  web app links to `/games/{gameId}?ply={ply}`). A player-made puzzle gives its recorded game and
  ply. Both are null for a puzzle with neither.
- **The server judges the attempt** (ADR 0023): it is solved when the first move of `movesTried`
  is the solution's first move. A `solved` field in the request is ignored (older clients may
  still send it). The response carries the solution so the board can show it.
- Recording an attempt also updates the Leitner schedule (`review_schedule`), for puzzles from
  the player's games only. Attempts on course and Lichess puzzles are kept and drive Training
  progress, but are never scheduled, calibrated, or counted in statistics (ADR 0024).
- `timeLimitMs` (timed drills) makes the server decide whether the answer was in time. The attempt
  is stored, and returned, as `solved` only if the move is right and `timeMs <= timeLimitMs`. A
  late answer, or one without `timeMs`, is a failure and resets the Leitner box. `time_ms` is
  stored either way. It returns `400` if `timeLimitMs <= 0` or `timeMs < 0`.
- A puzzle can be attempted any number of times. Every attempt is kept, and each one moves the
  schedule. `/next` still offers only puzzles the user has never attempted; re-reviews come from
  `/api/sessions/today`.
- `/next` chooses among them by the same difficulty calibration as `/api/sessions/today`
  (ADR 0015). Once the account has 5 rated find-the-move attempts, both order new puzzles by
  distance from the player's rating for the puzzle's motif (else the overall rating), moved 100
  down below 70% recent success and 100 up above 80% (ADR 0034 §6).
- `mode` (ADR 0034 §7) is `move` (default, judged on the first move) or `line` (calculation
  mode). In `line` mode `movesTried` is the whole line with the replies, and the attempt is solved
  only when it equals the solution. `lineResult` is `correct`, `first_move` or `wrong`, and
  `differsAt` the first ply (0-based) that differs, null when correct. `line` returns `400` for a
  solution shorter than 3 plies or an unknown mode.
- `rating` is `{ mode, motif, before, after, motifRating, provisional, puzzleRating }` when the
  attempt was rated, else null. Rated: the account's first attempt on an own or Lichess puzzle in
  that mode, without a hint or `timeLimitMs`. `before`/`after` are the overall rating in the mode.

### Tactics rating (ADR 0034)

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/tactics/rating` | none | `TacticsRatingDto` of the signed-in account |

- `TacticsRatingDto` is `{ systemVersion, minAttempts, ratings[], history[] }`.
- `ratings[]` is `{ mode, motif, rating, rd, attempts, provisional }`, rows with at least one
  rated attempt. `motif` `*` is the overall rating. `provisional` means a deviation above 110.
- `history[]` is `{ mode, motif, rating, solved, at }`, the newest 2,000 points, oldest first.

### Reviews

| Method | Path | Response |
|---|---|---|
| GET | `/api/games/{gameId}/review` | `ReviewDto` (latest review with content), or 204 if there is none yet. No side effects |
| POST | `/api/games/{gameId}/review` | Request the review (ADR 0014, ADR 0020). `200` `{ status: "EXISTS", request: null }` if a review exists; otherwise `202` `{ status: "QUEUED" \| "PENDING", request: ReviewRequestDto }`: `QUEUED` enqueued a `review_game` job (`{"on_demand": true}`), `PENDING` joined the one already pending or running. The account's request is recorded; asking again while it is open returns the same request. `409` if the game is not analyzed yet |
| POST | `/api/games/{gameId}/review/regenerate` | Ask for a new review even if one exists (`{"on_demand": true, "regenerate": true}`). `202` with `QUEUED` or `PENDING` and the request. The earlier review is kept as a lower revision. `409` if the game is not analyzed yet |
| GET | `/api/review-requests` | The account's open requests, and finished ones from the last 7 days not yet seen, newest first: `ReviewRequestDto[]` |
| POST | `/api/review-requests/{id}/seen` | Mark a request seen (opened or dismissed). `204`; `404` for another account's request |

Reviews are generated only through these two POSTs; analysis does not queue them. The web app
calls the first from the game page's **Get an AI review** button and from "Train this game's
mistakes", never on page load (ADR 0020). Empty review rows left by Ollama outages (F26) count as
no review.

`ReviewRequestDto` is `{ id, gameId, opponent, playedAt, status, regenerate, createdAt,
finishedAt, queuePosition, estimateSeconds }`. `status` is derived when read, never stored:
`QUEUED` (job pending), `WRITING` (running), `READY` or `FLAGGED` (done; the review's validation
status), `FAILED` (job failed, or done without a stored review). `queuePosition` and
`estimateSeconds` are null once finished. The estimate is `(review jobs ahead + 1) × typical`
plus what is left of any running job, where `typical` is the median duration of the last 20
finished review jobs (60 s with no history).

`ReviewDto` is `{ id, gameId, model, promptVersion, reviewText, reviewJson, validationStatus,
createdAt }`. `reviewJson` follows the schema in `llm_reviews.md`.

### Coach (ADR 0022)

| Method | Path | Params / body | Response |
|---|---|---|---|
| GET | `/api/coach/thread` | `gameId` + `ply`, or `puzzleId` | `CoachThreadDto` (an empty one, `id: null`, before the first question) |
| POST | `/api/coach/questions` | body `{ gameId, ply, question }` or `{ puzzleId, question }` | `201` `CoachThreadDto` with the question queued. `409` if a question is still open, the move has no analysis in the game's current run, or the puzzle has not been attempted by the account. `400` for a bad context or a question that is empty or over 500 characters. `404` for a game or puzzle the account cannot see |

- `CoachThreadDto` is `{ id, gameId, ply, puzzleId, messages: CoachMessageDto[], pending }`.
  `pending` is true while the last question waits for its answer.
- `CoachMessageDto` is `{ id, role, body, createdAt, status, estimateSeconds, validationStatus }`.
  A question (`role: "user"`) has a derived `status`: `QUEUED` (job pending), `WRITING` (running),
  `ANSWERED` or `FLAGGED` (its answer's validation status), `FAILED` (job failed or done without an
  answer). `estimateSeconds` is set while queued or writing: `(coach jobs ahead + 1) × typical`
  plus what is left of running jobs, `typical` being the median of the last 20 `coach_answer`
  jobs (20 s with no history). An answer (`role: "coach"`) has `validationStatus` `ok` or
  `flagged`; a flagged answer is shown with a notice.
- Asking queues one `coach_answer` job (payload `{"message_id": ...}`) on the account's own player.
  Messages are never deleted.

### Training (ADR 0024)

| Method | Path | Response |
|---|---|---|
| GET | `/api/training/today` | `{ kind, courseId, courseTitle, stepId, stepTitle, stepNumber, stepCount, themeId, themeTitle, themeLevel }`: `kind` is `course` (continue the course practised most recently that is not complete), `theme` (the learn-next theme), or null |
| GET | `/api/training/courses` | `[{ id, title, level, summary, stepCount, completedSteps, nextStepId, nextStepTitle, lastPractisedAt }]` |
| GET | `/api/training/courses/{courseId}` | `{ id, title, level, summary, license, linesSource, currentStepId, steps: [{ id, kind, title, paragraphs, lines: [{ id, name, moves }], practice: [{ id, prompt, puzzle: PuzzleDto, attempted, solved }], complete }] }`, or 404 |
| GET | `/api/training/themes` | `{ levels: [{ id, title }], themes: [ThemeDto], learnNextId, source, license }` |
| GET | `/api/training/themes/{themeId}/puzzles` | `{ theme: ThemeDto, puzzles: [PuzzleDto], solved, total }`, or 404 |
| GET | `/api/training/master-games` | `[{ gameId, white, black, event, year, result, level, theme, sourceUrl, license, analysisStatus }]` |

- Progress is derived from the account's puzzle attempts: a step is `complete` when each of its
  practice positions has a solved attempt; `currentStepId` is the first incomplete step (null
  when the course is done).
- `ThemeDto` is `{ id, title, level, description, puzzleCount, attempts, solvedRecent,
  recentAttempts, mastery, learnNext, mistakeTypes, ownMistakes }`. `mastery` is `new` (no
  attempt), `learning`, or `mastered` (8 of the last 10 attempts solved); `learnNext` marks the
  first theme that is not mastered, in catalogue order (level, then place). `ownMistakes` counts
  the player's mistakes of the theme's `mistakeTypes` in the current analysis of their games.
- Theme practice hands out up to 10 Lichess puzzles of the theme: never attempted first (easiest
  first), then attempted but not yet solved. Solved ones are not handed out again.
- `moves` in a course line is movetext (`1.e4 e5 2.Nf3`); a move marked `?` is a mistake and `?!`
  an inaccuracy, as the engine judged them (`worker/tests/test_content.py`).

### Stats

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/stats/weaknesses` | optional `player`, optional `phase` (`opening`, `middlegame`, `endgame`) | `WeaknessesResponse` |
| GET | `/api/stats/trends` | optional `player`, `periods` (default 6) | `TrendsResponse` |

- `WeaknessesResponse` is `{ username, totalUserMoves, analyzedGames, weaknesses[] }`. Each
  weakness is `{ type, count, ratePerHundred, frequencyPct, phases: {phase: count},
  severity: { blunders, mistakes, inaccuracies } }`.
- Weaknesses are ranked by `ratePerHundred` (mistakes per 100 of the user's own moves).
- `TrendsResponse` is `{ username, periods, trends[] }`. Each trend point is
  `{ period, type, count, totalMoves, ratePerHundred }`. Periods are calendar months by
  `played_at`.
- Only the user's own moves are counted (`moves.color = games.user_color`), and only mistakes from
  each game's current analysis run (`games.current_run_id`). A game counts as analyzed when it has
  a current run.

### Opening explorer (ADR 0030)

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/explorer` | none | `{ bandMin, bandMax, classifierVersion, gameSides, otherSourceGames, minGames, minRepeats, openingPlies, families: [{ name, gameSides, moves, mistakes, mistakesPer100, variations: [{ name, gameSides, moves, mistakes, mistakesPer100 }], commonMistakes: [{ fen, ply, san, uci, bestUci, times, reached, avgWinPctLoss, exampleGameId }] }] }` |

- Counts only opening moves (plies ≤ `openingPlies`) whose mover was rated `bandMin` to
  `bandMax - 1` at the time, in the analyzed chess.com games of the account's own and followed
  players, current runs of the newest numeric classifier version. A game shared by two linked
  players counts once. A mistake is an engine `mistake` or `blunder`.
- Families (opening name before `:`) and variations need `minGames` game-sides; a common mistake
  needs `minRepeats`. `bandMax` is exclusive. `401` without a session.

### Export (ADR 0027)

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/export` | none | `application/zip`, `Content-Disposition: attachment; filename="chess-trainer-export-<username>-<date>.zip"` |

- Streams the signed-in account's data, read in one repeatable-read snapshot: `games.pgn` (the
  own player's games as stored), `analysis.json` (per analyzed game: `gameId, externalId, url,
  playedAt, userColor, run { engineName, engineVersion, depth, multipv, classifierVersion,
  ratingBand }, moves[], mistakes[]`), `attempts.json`, `schedule.json`, `sessions.json`,
  `reviews.json`, `coach.json`, `account.json` (`exportedAt, account { email, displayName,
  createdAt }, players[]`), and `README.txt`. JSON keys are camelCase column names; `json`/`jsonb`
  columns stay JSON; times are ISO 8601 UTC.
- Followed players' games and the library master games are not exported; the password hash never is.
- `401` without a session. The request may run up to 10 minutes (`spring.mvc.async.request-timeout`).

### Progress (ADR 0026)

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/progress` | none | `ProgressReportDto` of the signed-in account's own player |
| GET | `/api/progress/recommendations` | none | `RecommendationsDto` |

- No `player` parameter: progress compares the account's own player's games with the account's
  practice. Followed players appear only as example moves in recommendations.
- Every rate uses one classifier version: the newest among the player's current runs.
  `ProgressReportDto` is `{ username, classifierVersion, includedGames, excludedGames, gates,
  weaknesses[], priorityTypes[], focusOrder[] }`; `excludedGames` counts analyzed games with
  another version. `gates` is `{ minGames, minMoves, windowGames, recentGames, minPractice,
  strugglingAccuracy, zThreshold }` (10, 300, 50, 20, 5, 0.6, 1.96).
- Each weakness (types in the player's mistakes, `other` excluded, in focus order) is
  `{ type, practiceStartedAt, attempts, recentAttempts, recentSolved, recent, baseline, since,
  direction, persistent, struggling }`. `recent`, `baseline`, `since` are
  `{ games, moves, mistakes, ratePerHundred, enough, from, to }`: the last 20 games, up to 50
  games before the first own-game puzzle attempt of the type, and up to 50 after. `baseline` and
  `since` are null when the type was never practised. `ratePerHundred` is mistakes per 100 of the
  player's moves.
- `direction` is `not_practised`, `not_enough_data` (a window below `minGames` or `minMoves`),
  `fewer` or `more` (two-proportion z-test, |z| ≥ 1.96), or `no_clear_change`.
- `persistent`: at least 5 attempts, enough data, direction not `fewer`. `struggling`: under 60%
  solved of at least 5 of the last 20 attempts. `priorityTypes`: persistent, then struggling, at
  most 3. `focusOrder`: priority types, then the rest by `recent.ratePerHundred`.
- `RecommendationsDto` is `{ username, recommendations[] }`, at most 8. Each is `{ kind, type,
  themeId, themeTitle, courseId, courseTitle, gameId, gameTitle, followedUsername, evidence }`;
  `kind` is `session`, `theme`, `course`, `master_game`, or `followed_position`. `evidence` is
  `{ reason, count, windowGames, attempts, solved, baselineRate, sinceRate, games[] }` with
  `reason` `persistent`, `struggling`, `recent_mistakes`, or `opening_games`; each game is
  `{ gameId, ply, playedAt, player, opponent }`. Rules for each kind: ADR 0026 §6
  (`followed_position`: one move per game, from followed players' 500 most recent analyzed games).

### Diagnosis and weekly reports (ADR 0033)

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/diagnosis` | none | `DiagnosisDto` of the signed-in account's own player |
| GET | `/api/diagnosis/trends` | none | `TrendsDto` |
| GET | `/api/reports/weekly` | none | `WeeklyReportSummaryDto[]`, newest period first. Creates the last completed week's report first when it is due and the player has analyzed games before that week ended |
| GET | `/api/reports/weekly/{id}` | none | `WeeklyReportDto`, or 404 for another account's report |
| POST | `/api/reports/weekly` | none | `201` `WeeklyReportDto` of the last 7 days (`kind = on_demand`); earlier reports are kept |
| POST | `/api/reports/weekly/{id}/seen` | none | `204`; 404 for another account's report |

- `DiagnosisDto` is `{ username, scope, games, classifierVersion, modelVersion, byType[],
  byPhase[], byOpening[], clock, conversion, blunders }`.
  - `scope` is `serious` (the last 50 analyzed `rapid`/`daily` games) or `all` (fewer than 10
    serious games: the last 50 of any time class). Only the newest classifier version counts.
  - Each group is `{ key, mistakes, games, pointsLost, pointsPerGame, resultTurningGames,
    evidence[] }`, ranked by `pointsLost`. `byType` puts `other` last.
  - Points are expected points: win-percentage loss / 100 of the player's own moves.
  - Evidence is the 3 costliest moves (one per game): `{ gameId, ply, playedAt, opponent,
    pointsLost }`.
- `clock` is `{ games, excludedGames, moves, medianSecondsPerMove { opening, middlegame, endgame },
  timeTroubleMovesPct, timeTroublePointsPerGame, lossesOnTime, lossesInTimeTrouble, losses }`.
  Games without a parsable time control or clocks are excluded and counted.
- `conversion` is `{ winningGames, converted, conversionPct, losingGames, saved, savePct }`:
  - winning: an own move left the player at 75% or more, and converted means the game was won;
  - losing: an own move left the player at 25% or less, and saved means the game was not lost.
- `blunders` is `{ moves, blunders, ratePerHundred }`: the player's evaluated own moves in scope,
  those losing 15 or more win-percentage points, and the rate per 100 (null without moves; ADR 0035 §7).
- `TrendsDto` is `{ ratings[], accuracy[], conversionByMonth[] }`:
  - `ratings`: every rated game, `{ playedAt, timeClass, rating }`;
  - `accuracy`: the last 300 analyzed games, oldest first, `{ gameId, playedAt, timeClass,
    avgLossPct }`;
  - `conversionByMonth`: `{ month, winningGames, converted, losingGames, saved }`, in the same
    scope rule.
- `WeeklyReportSummaryDto` is `{ id, kind, periodStart, periodEnd, createdAt, seen, games,
  topCost }`.
- `WeeklyReportDto` is `{ id, kind, periodStart, periodEnd, createdAt, seen, modelVersion,
  classifierVersion, report }`.
  - `report` is the stored payload `{ scope, windowGames, gamesByTimeClass, ratings[], topCosts[],
    practice { attempts, solved }, conversion, timeTroubleMovesPct, priorities[], review }`.
  - `review` (ADR 0036; null in reports stored before it) is `{ seriousGames, seriousReviewed,
    selfReviews, turningPointsFound, turningPointsTotal }`: the period's analyzed rapid and daily
    games, how many of them the account self-reviewed, and the self-reviews submitted in the period.
  - `topCosts[]` is `{ key, pointsPerGame, resultTurningGames, previousPointsPerGame, movement }`.
    `movement` is `new`, `worse`, `better` or `same`, against the account's previous report.
  - `priorities[]` is `{ type, pointsPerGame, themeId, themeTitle }`, the 3 costliest types
    excluding `other`.

### Endgames and play-out (ADR 0037)

| Method | Path | Params / body | Response |
|---|---|---|---|
| GET | `/api/endgames` | | `EndgamesDto`: the library with the account's progress |
| GET | `/api/endgames/conversions` | | `{ positions[], windowDays }`: Convert it / Save it positions from your own player's lost or drawn analyzed games of the last 90 days (not bullet), newest first, at most one per game |
| POST | `/api/endgames/attempts` | body `{ positionKey }` | `201` `AttemptDto`. An open attempt on the same position becomes `abandoned` (`restarted`). 400 for an unknown key, a game that is not your own player's, or a ply that is not the game's decisive own move; 404 for an unknown game |
| GET | `/api/endgames/attempts/{id}` | | `AttemptDto`; 404 for another account's attempt |
| POST | `/api/endgames/attempts/{id}/moves` | body `{ uci }` | `AttemptDto` after the player's move and the engine's reply. 400 for a malformed or illegal move (nothing stored); 409 once the attempt has ended; 503 when the engine service is unavailable |
| POST | `/api/endgames/attempts/{id}/resign` | | `AttemptDto` (`failed`, `resigned`); 409 once ended |

- Position keys are `lib:<lesson>:<position>` (from `content/endgames.json`) or
  `game:<gameId>:<ply>`.
- `EndgamesDto` is `{ lessons[], due[], learned, total }`.
  - `lessons[]` is `{ id, title, summary, paragraphs, positions[], learned }`; `positions[]` is
    `{ key, id, title, prompt, fen, goal, moveLimit, keyMoveSan, progress }`.
  - `due[]` is `{ key, source, title, goal, dueAt, gameId }`: positions whose last play-out failed
    and that are due again (library or game).
  - `progress` (null before the first finished attempt) is `{ box, dueAt, due, lastResult,
    attempts, successes, learned }`. `learned` means at least one success.
- `goal` is `mate`, `promote`, `win` or `draw`.
- `positions[]` of conversions is `{ key, gameId, ply, kind, goal, moveLimit, fen, playedSan,
  playerWinPctBefore, playerWinPctAfter, playedAt, timeClass, opponent, result, progress }`.
  `kind` is `convert` (goal `win`, 40 moves) or `save` (goal `draw`, 30 moves).
- `AttemptDto` is `{ id, positionKey, source, title, prompt, gameId, ply, startFen, fen,
  playerColor, goal, moveLimit, playerMoves, moves[], status, endReason, engine, depth, createdAt,
  finishedAt, progress }`.
  - `moves[]` is `{ uci, san, by, fen, playerWinPct }`; `by` is `player` or `engine`.
  - `status` is `playing`, `success`, `failed` or `abandoned`. `endReason` is `goal`, `impossible`,
    `move_limit`, `draw_rule`, `mated`, `resigned` or `restarted`. The rules are in
    `endgames/PlayoutRules.kt` (ADR 0037 §4).
  - `progress` is the position's schedule after the attempt ended (null while playing).

### Practice play (ADR 0039)

| Method | Path | Params / body | Response |
|---|---|---|---|
| GET | `/api/practice` | | `PracticeOverviewDto`; ends a current game whose clock ran out |
| POST | `/api/practice/games` | `StartPracticeRequest` | `201` `PracticeGameDto`. Abandons a game in progress. 400 for an unknown start, course, step, line or endgame position, a level outside 800–2400 or off the 100 steps, a time control not offered, or a ply not in the game; 404 for a repertoire move or game you cannot read; 503 when the engine service is unavailable |
| GET | `/api/practice/games/{id}` | | `PracticeGameDto`; a read after your time ran out ends the game, lost on time. The API also ends such games every 30 s without a read; either way the game is dated when the flag fell (ADR 0040 §2). 404 for another account's game |
| POST | `/api/practice/games/{id}/moves` | `{ uci }` | `PracticeGameDto` after your move and the engine's reply. 400 for an illegal move; 409 when the game has ended, it is not your move, or a blunder-check question is open; 503 as above |
| POST | `/api/practice/games/{id}/threat` | `{ uci }` (null: no direct threat) | `{ correct, expectedUci, expectedSan, game }`; 409 when no question is open |
| POST | `/api/practice/games/{id}/resign` | | `PracticeGameDto`, lost by resignation |

- `PracticeOverviewDto` is `{ levels[], defaultLevel, rating, timeControls[], defaultTimeControl,
  current, recent[], clock }`. `timeControls[]` is `{ id, label, base, increment }` (`900+10`,
  `15+10`). `recent[]` is `{ id, gameId, result, endReason, level, opponent, startKind,
  timeControl, score, analysisStatus, finishedAt }` (the last 10 finished games). `clock` is the
  diagnosis `ClockProfileDto` of analyzed practice games, or null before any.
- `StartPracticeRequest` is `{ kind, level?, timeControl, blunderCheck, color?, repertoireMoveId?,
  courseId?, stepId?, lineId?, endgameKey?, gameId?, ply? }`. `kind` is:
  - `start` (`color`, default white);
  - `repertoire` (`repertoireMoveId`: its path and move, played as book moves; your colour is the
    repertoire's);
  - `course` (`courseId`, `stepId`, `lineId`; `color`);
  - `endgame` (`endgameKey`, `lib:<lesson>:<position>`; you are the side to move);
  - `game` (`gameId`, `ply`: an own game's position before that ply; you keep your colour).

  `level` defaults to your latest rating in the goal's time class (rapid without a goal), rounded
  to 100, or 1200. The engine moves first when it is its turn.
- `PracticeGameDto` is `{ id, status, startKind, startRef, startFen, fen, playerColor, level,
  opponent, timeControl, playerClockMs, engineClockMs, turn, turnStartedAt, serverNow, moves[],
  blunderCheck, question, checks[], score, result, endReason, gameId, analysisStatus, createdAt,
  finishedAt }`.
  - `status`: `playing`, `finished` or `abandoned`. `turn`: `player`, `engine`, or null once ended.
  - The running clock is the stored one minus `serverNow − turnStartedAt`.
  - `moves[]` is `{ uci, san, by, clockMs, thinkMs, engine }`, with `by` `player`, `engine` or `book`.
  - `question` is true while a blunder-check question waits; its answer is never sent before it is
    answered. `checks[]` is `{ ply, expectedUci, expectedSan, answerUci, correct }`; `score` is
    `{ asked, correct }`.
  - `endReason`: `checkmate`, `time`, `resignation`, or the draw (`stalemate`,
    `insufficient_material`, `threefold_repetition`, `fifty_moves`, …).
  - `gameId` is the stored game, analyzed by the worker (`analysisStatus`).

### Repertoire (ADR 0038)

| Method | Path | Params / body | Response |
|---|---|---|---|
| GET | `/api/repertoire` | `color` (`white`, `black`) | `RepertoireDto` |
| POST | `/api/repertoire/lines/preview` | `LineRequest` | `LinePreviewDto`; nothing is saved |
| POST | `/api/repertoire/lines` | `LineRequest` | `201` `{ preview, repertoire }`. 409 when a player move conflicts with a stored one, or when a new player move is a mistake without `acceptFlagged`; 400 when every move is already stored, for an unknown source, course, step, line or colour, a game ply outside 1–24, or an illegal line; 404 for a game you cannot read; 503 when the engine service is unavailable |
| DELETE | `/api/repertoire/moves/{id}` | | `RepertoireDto`; the move and everything below it get `removed_at`. 404 for another account's move |
| GET | `/api/repertoire/drill` | `color` (optional) | `{ items[], dueCount, positions }`: up to 20 due positions, oldest due first |
| POST | `/api/repertoire/drill/answers` | `{ color, positionKey, uci }` | `{ correct, expectedUci, expectedSan, progress, plan }`; 404 when the repertoire has no move there |
| POST | `/api/repertoire/drill/due` | `{ color, positionKey }` | `204`: the position is due now (Drill this); 404 as above |
| GET | `/api/repertoire/deviations` | `color` | `{ color, windowDays, gamesExamined, deviations[] }` |

- `RepertoireDto` is `{ color, rating, maxPlayerMoves, moves[], positions, due }`. `moves[]` is
  `{ id, positionKey, afterKey, fenBefore, fenAfter, uci, san, by, ply, path, source, sourceRef,
  check, flagged, createdAt }`. A move's children are the moves whose `positionKey` is its
  `afterKey`. `by` is `player` or `opponent`. `check` (player moves) is
  `{ loss, bestUci, bestSan, verdict }`, where `verdict` is `ok`, `inaccuracy` or `mistake`.
- `LineRequest` is `{ color, source, moves?, courseId?, stepId?, lineId?, gameId?, ply?,
  acceptFlagged }`. Each source is a line from the initial position. For the `game`, `explorer`
  and `deviation` sources, `ply` is 1 to 24, the opening (ADR 0040 §4):
  - `manual`: `moves` (SAN or UCI);
  - `course`: `courseId`, `stepId`, `lineId`;
  - `game`: an accessible game's moves through `ply`;
  - `explorer`: the game's moves before `ply`, then the engine's best move at `ply` (a common
    mistake's example game);
  - `deviation`: an own game's moves through `ply` (the opponent's unprepared reply), then the
    stored best move of the next ply.
- `LinePreviewDto` is `{ color, source, sourceRef, moves[], maxPlayerMoves, cutAt, conflicts,
  mistakes, added, canSave, engine }`. `moves[]` is `{ uci, san, by, ply, fenBefore, fenAfter,
  status, check, conflictWith }`, where `status` is `new`, `existing`, `conflict` or `cut`.
- Drill `items[]` is `{ color, positionKey, fen, path, box, dueAt }`. `path` is the UCI moves from
  the initial position. `progress` is `{ box, dueAt, attempts, correct }`. `plan` is
  `{ courseId, courseTitle, stepId, stepTitle, text }` when the move came from a course, else null.
- `deviations[]` is `{ gameId, ply, by, playedUci, playedSan, expected[], positionKey, fen,
  costPoints, winPctLoss, bestReplyUci, playedAt, opponent, timeClass }`, costliest first. The list
  covers the colour's own analyzed games of the last 90 days (at most 200), within 24 plies.

### Plan and goal (ADR 0035)

| Method | Path | Params | Response |
|---|---|---|---|
| GET | `/api/plan` | none | `PlanDto`: today's plan (UTC day), made on the first request of the day |
| PUT | `/api/plan/settings` | body `{ dailyMinutes }` (15, 30 or 60) | `PlanDto` of today's next revision; 400 for other minutes |
| POST | `/api/plan/closures/{id}/seen` | none | `204`; 404 for another account's closure |
| GET | `/api/goal` | none | `GoalDto` |
| PUT | `/api/goal` | body `{ timeClass, targetRating, targetDate }` | `GoalDto`; the previous goal is kept as replaced. 400 for an unknown time class, a rating outside 400–3200, or a date not in the next 5 years |
| DELETE | `/api/goal` | none | `204` |

- `PlanDto` is `{ day, revision, minutes, minutesChoices, modelVersion, items[], completedItems,
  complete, planStreak, week[], weights[], closures[], reviewQueue }`. `reviewQueue` counts the
  games in `/api/review-queue` (ADR 0036).
  - `items[]` is `{ key, area, kind, title, reason, minutes, target, done, complete, link }`.
    `area` is `reviews`, `game_review`, `practice`, `tactics`, `endgame`, `openings` or `clock`; `kind` is
    `reviews`, `game_review`, `practice_game`, `tactics`, `theme`, `course`, `clock`, `playout` or `repertoire`. `done` counts the
    day's distinct puzzles attempted that match the item (ADR 0035 §3), for `game_review` the
    self-reviews submitted that day (ADR 0036 §5), and for `playout` (the endgame item since
    `modelVersion` 3) the play-outs finished that day (ADR 0037 §6). Since `modelVersion` 4 the
    openings item is `repertoire` (Drill your repertoire, counting the day's drill answers) when
    repertoire positions are due (ADR 0038 §5). Since `modelVersion` 5, days of 60 minutes get a
    `practice_game` item (25 minutes, link `/play?tc=600%2B5`) unless a practice game was finished
    the day before or that day; `done` counts the practice games finished that day, not abandoned
    ones (ADR 0040 §3).
  - `week[]` is `{ day, minutes, items, completedItems, complete }` for the last 7 days with a plan.
  - `planStreak` counts consecutive complete days ending today or yesterday.
  - `weights[]` is `{ area, weight }`, the expected points per game behind each area's time.
  - `closures[]` is `{ id, type, closedAt, closeRate, reopenedAt, reopenRate, unseen }`: open
    closures and reopenings not yet seen.
- `GoalDto` is `{ goal, timeClass, currentRating, forecast, minForecastGames, minForecastSpanDays,
  forecastWindowDays, milestones[], skills[] }`.
  - `goal` is `{ id, timeClass, targetRating, targetDate, startRating, createdAt }` or null.
  - `forecast` (null without a goal) is `{ status, games, spanDays, currentRating, trendPer30Days,
    trendLow, trendHigh, projected, projectedLow, projectedHigh, neededPer30Days, daysLeft }`.
    `status` is `on_pace`, `behind`, `uncertain` or `not_enough_games` (below 20 rated games over
    14 days in the last 120); the low and high values are 80% intervals.
  - `milestones[]` is `{ rating, tacticsRating, blundersPer100, conversionPct, current, reached }`.
  - `skills[]` is `{ key, label, value, target, unit, higherIsBetter, progress, met, sample, link,
    linkText }`. `value` is null without data, and then `link` says where to start. Since ADR 0036
    a `review` bar gives the share of the last 30 days' serious games reviewed yourself (target 80%).

### Practice sessions

| Method | Path | Params / body | Response |
|---|---|---|---|
| GET | `/api/sessions/today` | optional `player`, optional `focus` (comma-separated mistake types), optional `tag` (source-mistake tag, for example `time_pressure`), optional `gameId` | `DailyQueueResponse`: due reviews first, then new puzzles, up to 10 |
| POST | `/api/sessions` | body `{ puzzlesTotal, puzzlesSolved, focusTypes: [], durationMs? }` | `201` `PracticeSessionDto`, on the signed-in account |
| GET | `/api/sessions` | `days` (default 14) | `[PracticeSessionDto]` of the account, newest first |

- The queue trains the signed-in account on the `player`'s puzzles: due reviews and new puzzles
  come from that player, while boxes, calibration, and the streak are the account's.
- `DailyQueueResponse` is `{ username, puzzleIds: [...], puzzles: [PuzzleDto], dueReviews,
  newPuzzles, focusTypes: [...], tag, gameId, boxes: [{ box, count }], streakDays, calibration,
  priorityTypes: [...] }`. `puzzles` holds the same puzzles as `puzzleIds`, in the same order.
- Without `focus`, `tag`, or `gameId`, for the account's own player, up to half of the new-puzzle
  slots go first to new puzzles of the priority types (`/api/progress`, ADR 0026 §5);
  `priorityTypes` names them when any were added, and is empty otherwise.
- New puzzles are ordered by difficulty calibration (ADR 0015). `calibration` is
  `{ recentAttempts, recentSuccessRate, level, targetDifficulty }`, with rates and difficulties
  between 0 and 1. `targetDifficulty` is null until the user has `CALIBRATION_MIN_ATTEMPTS` (5)
  attempts, and then new puzzles come newest first. Due reviews are not reordered.
- A due review is an attempted puzzle whose `due_at` has passed. The call creates box-1 schedule
  rows for the new puzzles it returns. Those stay new, not due, until they are attempted.
- With `focus`, both due reviews and new puzzles are limited to puzzles tagged with any of the
  given types. The web app passes the first three of `/api/progress` `focusOrder` for the own
  player, otherwise the top three types from `/api/stats/weaknesses`.
- With `tag`, both parts are limited to puzzles whose source mistake (`mistakes.tags`) carries
  the tag. `focus` and `tag` combine (AND). Timed drills use `tag=time_pressure`, or `focus` with
  one type.
- With `gameId`, both parts are limited to puzzles from that game's mistakes ("train this game's
  mistakes"). It combines with `focus` and `tag` (AND). A malformed `gameId` is `400`, like every
  malformed UUID parameter.
- `boxes` always has five entries (boxes 1–5) and counts attempted, active puzzles.
- `streakDays` counts consecutive UTC days with a recorded session of at least one puzzle, ending
  today, or yesterday if there is no session yet today.
- `POST /api/sessions` is called once when a session ends. `startedAt` is derived as
  `finishedAt - durationMs`. It returns `400` if `puzzlesSolved` is outside `0..puzzlesTotal` or
  `durationMs` is negative.

`PracticeSessionDto` is `{ id, startedAt, finishedAt, puzzlesTotal, puzzlesSolved, focusTypes,
durationMs, successRate }`. `successRate` is a percentage, or null when `puzzlesTotal = 0`.

## Package structure

Each feature is a self-contained package under `me.apella.chesstrainer` (package by feature, not
by layer):

```
config/    CORS, security (sessions, CSRF, 401 entry point)
common/    error body + handler, PagedResponse, PGN header parsing
accounts/  accounts, followed players, auth and players endpoints, PlayerAccess (isolation)
users/     chess.com player entity, repository, service
status/    heartbeat repository, status service and controller
sync/      chess.com client and config, sync service, synced_archives
games/     game and move entities, service, controller, DTOs
jobs/      job entity, enqueue service, summary endpoint
puzzles/   puzzles and attempts
practice/  Leitner schedule and practice sessions
reviews/   review read and regenerate, review requests (ADR 0020)
onboarding/ welcome wizard progress and completion (ADR 0021)
explorer/  the rating-band opening explorer (ADR 0030)
export/    the account's data export as a streamed zip (ADR 0027)
progress/  progress report, priority types, and recommendations, derived from games and attempts (ADR 0026)
diagnosis/ rating-cost diagnosis, clock profile, conversion, trends, and weekly report snapshots (ADR 0033)
tactics/   Glicko-2 tactics ratings of accounts and puzzles, calculation-mode judging (ADR 0034)
plan/      goals and forecasts, the daily training plan, milestones, skill bars, closed weaknesses (ADR 0035)
selfreview/ turning points, review it yourself, Drill this, the review queue (ADR 0036)
repertoire/ opening repertoire tree, checked lines, drill schedule, deviations (ADR 0038)
play/      practice games against the engine service: starts, server clocks, blunder check, the practice player (ADR 0039)
endgames/  endgame library, Convert it / Save it positions, play-out rules, engine service client (ADR 0037)
stats/     weakness and trend queries (JdbcTemplate)
training/  bundled content (courses, themes, Lichess puzzles, master games), its startup import, progress (ADR 0024)
```

## CORS

`CorsConfig.kt` allows `http://localhost:5176` for direct browser-to-API calls. In normal
development the Vite proxy makes requests same-origin anyway (`vite_proxy.md`). Production origins
are configured in Phase 9b.
