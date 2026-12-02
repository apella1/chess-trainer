# Phase 12c: Lichess account sync

**Goal:** a player who also plays on Lichess sees those games in the same history, analyzed and
trained on exactly like their chess.com games.
**Depends on:** Phase 8 (accounts and own player), Phase 10 (first pass).
**Status:** Done (2026-12-01). Decisions: [ADR 0028](../adr/0028_lichess_account_sync.md).

## Deliverables
- Link a Lichess username to the account's own player (Settings → Account → Lichess account);
  unlink keeps the imported games.
- **Sync new games** also imports the linked Lichess account's standard games (`source =
  'lichess'`), incrementally, and queues them for analysis like chess.com games.
- Games list and Games page show where games come from.

## Out of scope
Lichess OAuth or private games; Lichess accounts for followed players (added later, ADR 0032); variants and games from a
custom position.

## Contract changes
- Migration V21: `users.lichess_username` (`data_model.md`).
- Endpoints `PUT`/`DELETE /api/players/me/lichess`; `PlayerDto.lichessUsername`;
  `SyncProgressDto.lichessNewGames`, `lichessError`; `GameSummary.source` (`api_design.md`).
- Config property `lichess.user-agent` (not an env var).

## Tests
- API: Lichess PGN parsing and mapping on a fixture stream (colour, result, time class, time
  control, variant skipped); sync idempotency (same stream twice imports once); `since` from the
  newest stored game; 429 waits and retries once; link/unlink rules (own player only, 409 on a
  taken name, 400 on an invalid one); export and stats include Lichess games.
- Web: Settings link/unlink; Games page copy with a linked account.

## Demo
1. Settings → Account → **Lichess account**: enter your Lichess username → Link.
2. Games → **Sync new games**: the progress counts Lichess games; they appear with a Lichess mark
   and are analyzed.
3. Sync again: no duplicates.

## Acceptance checks
- [x] It respects the Lichess API terms and rate limits (User-Agent, one request at a time, 429
  backoff). *Checked against the lichess-org/api OpenAPI spec (ADR 0028). `LichessClient` sends the
  configured User-Agent and only the documented public request; `LichessSyncService` holds one fair
  lock for every Lichess request; API test `a 429 waits and retries once…` (one retry, then
  `lichessError`, sync still `done`). The Lichess terms page could not be fetched (lichess.org
  refused automated requests); recorded in ADR 0028.*
- [x] Imports are idempotent. *API test: the same stream twice imports 3 games once, and the second
  request starts one millisecond after the newest stored game. Clean stack against the real
  Lichess API (a public account, `since` two weeks back): sync 1 imported 5 games in 4.1 s,
  sync 2 imported 0.*
- [x] Tests use fixtures; no live Lichess calls. *`fixtures/lichess/games.pgn` drives
  `LichessPgnTest` (split, colour, result, ratings, time class and control, a game from a position
  skipped) and `LichessSyncIntegrationTest` through a fake client; the one real request was a
  manual check on the throwaway stack.*
- [x] Lichess games go through the same analysis pipeline. *Clean stack: all 5 real games reached
  `done`, every move has its clock time from `[%clk]`, and mistakes were found in 3.*
- Live: `make backup` (`backups/chess_trainer_20261201_222833.dump`, 320 MB) before V21; after the
  rebuild Flyway is at 21 and games (49,266), players (11), and attempts (22) are unchanged.
  `make test` (API 121, worker 269 + 50 DB, web 147, scripts 5) and `make lint` pass.

## Follow-up (2026-12-02)
Followed players can have a Lichess account too ([ADR 0032](../adr/0032_lichess_for_followed_players.md)):
`PUT`/`DELETE /api/players/{username}/lichess` and a link form on each followed player's row of the
Players page. Another account's own player cannot be changed. Tested in
`LichessSyncIntegrationTest` (linking, syncing into the followed player, unlinking, and every
refusal) and `PlayersPage.test.tsx`.
