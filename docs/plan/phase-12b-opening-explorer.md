# Phase 12b: Rating-band opening explorer

**Goal:** show the common opening mistakes of 1000–1400 players, by opening family and variation,
from engine-analyzed games.
**Depends on:** Phase 3 (analysis), Phase 8 (accounts and followed players), Phase 11.
**Status:** Done (2026-12-01). Decisions: [ADR 0030](../adr/0030_rating_band_opening_explorer.md).

## Deliverables
- `GET /api/explorer`: sample sizes, families and variations with band game-sides, opening moves,
  mistakes per 100 opening moves, and common mistakes (position, played move, best move, how often,
  average win-chance loss, an example game).
- `/explorer` page ("Openings", `g` then `o`) with loading, error, and empty states; bridges to the
  example game at the move and to opening practice.

## Out of scope
Population data (Lichess explorer or database), other rating bands, Lichess-rated games.

## Contract changes
- Endpoint `GET /api/explorer` (`api_design.md`); route `/explorer` (`frontend.md`). No migration.

## Tests
- API: only movers rated 1000–1399 count (player and opponent side); outside the opening window and
  book moves are not mistakes; another account's players are never included; a game between two
  linked players counts once; only the newest classifier version; gates (10 games, 2 repeats).
- Web: the page renders families, a common mistake with its links, and the empty state.

## Demo
1. Open **Openings** in the sidebar: families played by 1000–1400 players, with their sample size.
2. Open a family: its variations and the moves those players most often get wrong, on a board with
   the played and the best move; **See it in a game** opens that move.

## Acceptance checks
- [x] Statistics are aggregated only within the target rating band. *`ExplorerIntegrationTest`:
  a 1700 opponent's moves and a 1800 player's moves are never counted while their 1100–1200
  opponents' are; plies past 24, book moves, inaccuracies, older classifier versions, Lichess
  games, and another account's players stay out; a game shared by two linked players counts once;
  the 10-game and 2-repeat gates hold. `ExplorerRulesTest` groups real chess.com names into
  families. On a throwaway copy of the live data (restored from the 2026-12-01 backup into the
  verify stack's tmpfs database, then removed): 1,239 band game-sides, 27 families (Queen's Pawn
  Opening 182, Caro-Kann 173 with 6 variations, Sicilian 143, …), 2 repeated mistakes so far; the
  endpoint answered in 0.7–1.3 s. That run found and fixed a grouping bug (chess.com names have
  no colon).*
- [x] The data source is documented in an ADR. *ADR 0030: the app's own engine-analyzed games,
  with the Lichess explorer API and database considered and why they were not chosen.*
- Verification: `make test` (API, worker 269 + 50 DB, web 151, scripts) and `make lint` passed
  before the grouping fix; after it `make test-api` (127) and `make lint-api` pass, and nothing
  else changed. Clean-clone stack: a new account gets the empty state (200, 0 families). Live
  rebuilt with no migration; `/api/explorer` without a session is 401.
