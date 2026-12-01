# Phase 12b: Rating-band opening explorer

**Goal:** show the common opening mistakes of 1000–1400 players, by opening family and variation,
from engine-analyzed games.
**Depends on:** Phase 3 (analysis), Phase 8 (accounts and followed players), Phase 11.
**Status:** In progress. Decisions: [ADR 0030](../adr/0030_rating_band_opening_explorer.md).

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
- [ ] Statistics are aggregated only within the target rating band.
- [ ] The data source is documented in an ADR.
