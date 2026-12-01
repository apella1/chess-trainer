# ADR 0028: Lichess account sync

## Status
Accepted (2026-12-01, Phase 12c). Decided under the owner's delegation for the Phase 12
extensions ("handle the phase 12 features"; "make optimal decisions … with the decisions properly
documented"). The Lichess API facts below were checked on 2026-12-01 against the official OpenAPI
spec in `github.com/lichess-org/api` (`doc/specs/lichess-api.yaml`,
`doc/specs/tags/games/api-games-user-username.yaml`, `doc/specs/schemas/PerfType.yaml`);
lichess.org/api itself refused automated fetches (HTTP 403).

## Context
Phase 12c imports a player's Lichess games next to their chess.com games and analyzes them with the
same pipeline. A player row today is a chess.com player (`users.chesscom_username`); games carry a
`source` (`chesscom`, `pgn_upload`, `library`) and are unique on `(user_id, source, external_id)`.
chess.com sync runs in the API (`sync/SyncService`) in a background thread with in-memory progress.

What the Lichess spec says (rule 8):
- `GET https://lichess.org/api/games/user/{username}` streams all of a user's games, newest first
  by default; params include `since`/`until` (ms), `perfType` (comma-separated), `clocks`
  (`[%clk]` PGN comments), `opening` (`[Opening]` tag), `sort` (`dateAsc`/`dateDesc`).
- Throttled to 20 games per second anonymously. "Only make one request at a time." On HTTP 429,
  "waiting one minute before retrying will be sufficient" in most cases.
- "All requests going to lichess.org MUST include a `User-Agent` header with your website URL, or
  the name of your application, or a contact email."
- `perfType` values: `ultraBullet, bullet, blitz, rapid, classical, correspondence` plus the
  variants (`chess960, crazyhouse, antichess, atomic, horde, kingOfTheHill, racingKings,
  threeCheck`). Not documented: the 404 behaviour for unknown users and `fromPosition`.

## Decision

### 1. A Lichess username belongs to an existing player
One person, one player row, one game history. `users` gains a nullable `lichess_username`
(V21, lowercase, unique where set). Lichess games are stored under that player with
`source = 'lichess'`, so the game list, weaknesses, puzzles, progress, reviews, coach, and export
include them with no other change. Only the account's **own** player can be linked (Settings),
because only that player is the account's to claim (ADR 0017). Unlinking clears the column and
keeps the imported games (rule 11; they stay the player's history).

### 2. Sync is part of the existing sync
`POST /api/sync` for a player with a linked Lichess username runs the chess.com sync, then the
Lichess sync, in the same background job and progress object. The Games page keeps one **Sync new
games** button. Progress gains `lichessNewGames` and `lichessError`; a Lichess failure does not
fail the chess.com part.

### 3. The request
- `GET /api/games/user/{name}?perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence&clocks=true&opening=true&sort=dateAsc&since=<ms>`
  with `Accept: application/x-chess-pgn` and the configured User-Agent (`lichess.user-agent`,
  default `ChessTrainer/1.0 (self-hosted chess training app)`). No token: public games only, and no
  secret to store.
- **Incremental and idempotent:** `since` is one millisecond after the newest stored Lichess game
  of the player (none: the whole history). Ascending order means an interrupted sync leaves a gap-
  free prefix, so the next `since` never skips a game. Each game is inserted only if
  `(user_id, 'lichess', GameId)` is new.
- **Standard chess only:** the perfType filter drops variants; a game whose `Variant` header is not
  `Standard` (for example `From Position`) is skipped as well, since the analysis assumes the
  standard start.
- **Rate limits:** one Lichess request at a time across the API (a fair lock). On 429 the sync waits
  60 seconds and retries once; a second 429 or any other error ends the Lichess part with
  `lichessError` set. The stream is read as it arrives, at Lichess's pace.

### 4. Mapping a Lichess game
- `external_id` = `GameId` (or the last part of `Site`), `url` = `Site`, `played_at` = `UTCDate` +
  `UTCTime`, colour by matching `White`/`Black` to the linked name, result from `Result`, ratings
  from `WhiteElo`/`BlackElo`, `eco` and `opening_name` from the headers, `termination` from
  `Termination`, the PGN exactly as received.
- `time_control`: `"300+0"` is stored as `"300"` (the chess.com form); correspondence (`-`) stays.
- `time_class` uses Lichess's own estimate (base + 40 × increment): under 180 s `bullet` (ultra-
  bullet included), under 480 s `blitz`, otherwise `rapid` (Lichess's classical counts as rapid,
  as chess.com files those games); correspondence is `daily`. The values stay within the four the
  app already filters on.
- New games get analysis jobs as they arrive; on a player's first Lichess sync the 10 newest new
  games also get the fast first pass (ADR 0021).

### 5. Contract
- `PUT /api/players/me/lichess` `{username}` links (400 on an invalid name, 409 when another player
  already has it); `DELETE /api/players/me/lichess` unlinks.
- `PlayerDto` gains `lichessUsername` (null unless linked).
- `SyncProgressDto` gains `lichessNewGames` and `lichessError`.
- Web: Settings → Account → **Lichess account**; the Games page names both sources; game rows show
  a small Lichess mark.

## Rationale
- Linking to the existing player keeps every derived view (rates, progress, priority types) about
  one person; separate players would split the evidence that Phase 11 needs.
- Reusing the sync job and button adds no new job kind or polling; `since` plus the unique
  constraint makes re-syncs cheap and safe.
- Ascending order trades "newest first" import for a cursor that cannot skip games; the first pass
  still goes to the newest games.

## Consequences
- Migration V21 (additive, nullable). `make backup` before applying it live.
- Lichess ratings run higher than chess.com's; each game keeps its own rating, and the player's
  `rating_band` cache (ADR 0018) is a median over both. Maia is trained on Lichess games, so
  Lichess ratings are its native scale; no conversion is applied.
- Lichess is not called in tests: the client is mocked and the parsing runs on a fixture PGN.
- Not covered: OAuth sign-in to Lichess, private games, followed players' Lichess accounts
  (follow-up), and the Lichess terms page, which could not be fetched (lichess.org refused
  automated requests); the app makes only the documented public request at the documented rate.
