# Phase 12c: Lichess account sync

**Goal:** a player who also plays on Lichess sees those games in the same history, analyzed and
trained on exactly like their chess.com games.
**Depends on:** Phase 8 (accounts and own player), Phase 10 (first pass).
**Status:** In progress. Decisions: [ADR 0028](../adr/0028_lichess_account_sync.md).

## Deliverables
- Link a Lichess username to the account's own player (Settings → Account → Lichess account);
  unlink keeps the imported games.
- **Sync new games** also imports the linked Lichess account's standard games (`source =
  'lichess'`), incrementally, and queues them for analysis like chess.com games.
- Games list and Games page show where games come from.

## Out of scope
Lichess OAuth or private games; Lichess accounts for followed players; variants and games from a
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
- [ ] It respects the Lichess API terms and rate limits (User-Agent, one request at a time, 429
  backoff).
- [ ] Imports are idempotent.
- [ ] Tests use fixtures; no live Lichess calls.
- [ ] Lichess games go through the same analysis pipeline.
