# ADR 0030: Rating-band opening explorer from the app's own analyzed games

## Status
Accepted (2026-12-01, Phase 12b). Decided under the owner's delegation for the Phase 12
extensions, within the standing directive that the app stays self-contained and free to run.

## Context
Phase 12b asks for "common amateur mistakes by opening variation for 1000–1400 games", with the
statistics aggregated only within that band and the data source documented. Mistakes must come
from the engine pipeline (rule 5).

Candidate sources, checked on 2026-12-01:
1. **The app's own analyzed games.** Every analyzed move has a Stockfish evaluation, best move,
   win-chance loss, and classification, for both sides. Live: 10,742 analyzed games of the
   account's players (49,266 imported; the rest are queued). Games with a mover rated 1000–1399:
   about 670 on the players' side and 589 on the opponents' side. Only 4 variations have 10 or
   more such games today; 7 ECO families have 20 or more.
2. **The Lichess opening explorer API.** Move popularity and results by Lichess rating group, but
   no evaluations or mistakes; it would need a new external service at run time and engine work on
   top. Not chosen: it contradicts "self contained locally", and rule 9 would require approval.
3. **The Lichess game database.** Population scale, but monthly files are tens of gigabytes and
   would need offline engine analysis; out of proportion for a local app.

## Decision
- **Source:** the analyzed games of the players the signed-in account links (its own and followed
  players), current analysis run, only runs of the newest numeric classifier version (as ADR 0026),
  and only `source = 'chesscom'` games, so every rating is on one scale (Lichess and uploaded
  games use other scales and are left out and counted as such).
- **Band:** a move counts only when its **mover's** rating at the time of the game is
  1000–1399 (`BAND_MIN`, `BAND_MAX` exclusive): the player's rating for the player's moves, the
  opponent's for the opponent's. Statistics never mix movers outside the band.
- **Window:** the opening, plies 1–24 (`OPENING_PLY_LIMIT`, the classifier's opening window).
- **Mistake:** a move classified `mistake` or `blunder` by the engine pipeline; `book` moves are
  never mistakes. Every number shown is a count of these, never LLM output.
- **Grouping:** opening **family** (the PGN opening name before `:`; chess.com names have no colon, so else the name up to its first family word: Opening, Defense/Defence, Gambit, Game, Attack, System; "Undefined" is not an opening) and **variation** (the full
  name). A game played between two linked players is counted once (by source and game id).
- **Evidence gate:** a family or variation is shown only with at least 10 band game-sides
  (`MIN_GAMES`); a "common mistake" is a position and move that at least 2 band game-sides played
  as a mistake (`MIN_REPEATS`). It shows how often the band reached that position and played that
  move, the average win-chance loss, the engine's best move, and the most recent game with it.
- **Endpoint:** `GET /api/explorer` (signed in; acts on the account's players; no parameters). It
  returns the sample sizes (analyzed band game-sides, and what was left out) so the page can say
  how much data stands behind each number.
- **Web:** `/explorer` ("Openings" in the sidebar, `g` then `o`): families by sample size, their
  variations, and common mistakes on a small board (played move and best move as arrows), each
  linked to a game at that move and to opening practice.

## Rationale
- Local data gives exactly what the phase asks for (engine-classified mistakes, both sides, real
  ratings) with no new service, cost, or network call, and it grows with every synced and analyzed
  game.
- The gates keep two or three games from being shown as a "common" mistake; the page says the
  sample is the account's own players and their opponents, not a population.

## Consequences
- Today the explorer shows only a few families; it fills in as the analysis backlog completes.
  The empty state says how many band game-sides exist and what to do (sync, follow players).
- No migration; read-only queries. A Lichess-population view (source 2) stays a follow-up that
  would need the owner's approval for the external service.
