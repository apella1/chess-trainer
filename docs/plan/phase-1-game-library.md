# Phase 1: Game library

**Goal:** the user's chess.com games are imported and can be browsed and replayed.
**Depends on:** Phase 0.
**Status:** done.

## Deliverables
- **DB:** V2 `games` and V3 `synced_archives`.
- **API:** the chess.com archives client sends a User-Agent with a contact address and fetches
  archives one at a time. Incremental sync skips archives that are already imported, except the
  latest. Also `POST /api/sync`, `GET /api/sync/{id}`, `POST /api/games/upload`, `GET /api/games`
  (filters and paging), `GET /api/games/{id}`, and `GET /api/users`.
- **Web:** Games page (username picker, filters, pagination, PGN upload) and a game viewer that
  replays the stored PGN with chess.js.
- ECO code and opening name come from the PGN headers.

## Out of scope
- Engine analysis (Phase 2).
- Lichess import (Phase 12c).

## Contract changes
- Tables `games` and `synced_archives`.
- The sync, games, and users endpoints (`api_design.md`).
- Env var `CHESSCOM_USER_AGENT`.

## Tests
- `SyncIntegrationTest`: "sync imports games and re-sync is idempotent" and "malformed archive
  is handled gracefully". Both use fixture JSON and make no network calls.
- `Pagination.test.tsx` (added in S2).

## Demo
1. On the Games page, enter a chess.com username and start a sync. Games appear as archives are
   fetched.
2. Open a game and step through it on the board.

## Acceptance checks
- [x] Re-sync adds only new games (`SyncIntegrationTest`).
- [x] Malformed or empty months are handled (`SyncIntegrationTest`).
- [x] A PGN with clock comments loads (`PgnUploadIntegrationTest` uploads
      `fixtures/pgn/clock_game.pgn`; worker `tests/test_clocks.py` checks clocks reach the moves).
- [x] Testcontainers tests cover sync and idempotency with fixture JSON and no live network
      calls.

Known gap: when filters are applied, the paging totals ignore them (S6).
