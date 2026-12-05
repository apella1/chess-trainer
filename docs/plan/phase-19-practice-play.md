# Phase 19: Practice play against a human-like engine

**Goal:** the player practises real games and chosen positions against an engine that plays like
a human at an adjustable level, with the habits of serious rapid play.
**Depends on:** Phases 2 (engine), 10b (coach), 15 (plan), 17 (play-out engine path), 18
(repertoire lines as starting points).
**Status:** Done (2026-12-05, ADR 0039). Gaps C14, C24, C25, C27 in [`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Opponent (C24):** an engine at a chosen strength that makes human-like choices.
  - Default: Stockfish with `UCI_LimitStrength` and `UCI_Elo`, plus a small random choice among
    near-equal moves.
  - Maia (via lc0) is used at the matching band only when it is installed. It falls back
    gracefully, like `maia.py` today.
  - Strength is set from the player's rating by default.
- **Starting points (C14, C25):**
  - the normal start position;
  - a repertoire or course line (Phase 18, 10c);
  - an endgame library position (17);
  - a position from the player's own games.
- **Rapid habits (C27):** rapid time controls by default (10+0 and slower), and no bullet. An
  optional **blunder check** asks the player to name the opponent's threat before some moves and
  scores it. Clocks are kept so Phase 13's clock profile can include practice games, labelled
  apart from rated games.
- **After the game:** it is analyzed by the existing pipeline, shown in the game view as a
  practice game (never mixed into rating trends or rated-game weakness statistics unless the ADR
  decides otherwise), and offered for **Review it yourself** (Phase 16).
- **Web:** a **Play** page: pick the level, time control and starting point, play with the clock,
  then review. Keyboard and screen-reader support through the existing board components.

## Out of scope
- Playing other people, online or local.
- Engine-versus-engine play or opening books for the engine beyond the chosen start.

## Contract changes
Fixed by [ADR 0039](../adr/0039_practice_play.md):
- V28: a per-account practice player (`users.kind = 'practice'`, `account_players.relation =
  'practice'`), so practice games stay out of rated statistics by construction; `practice_games`.
- Engine service `POST /practice/move`: Maia at its band when installed, Stockfish with
  `UCI_LimitStrength`/`UCI_Elo` from 1320, below that Stockfish at 1320 plus rating-shaped
  mistakes (amended during verification, see ADR 0039 §2); the blunder check's threat.
- Endpoints under `/api/practice`; `GameDetailDto.practice`; the `/play` route.
- Env vars `PRACTICE_MOVETIME_MS`, `PRACTICE_DEPTH`, `THREAT_DEPTH`, `THREAT_MOVETIME_MS`.
- Latency target: an engine reply within 1.5 s at the 95th percentile, measured end to end.

## Tests
- Worker: limited-strength settings are sent to Stockfish; Maia falls back when missing; move
  choice stays legal from every starting point (`@pytest.mark.engine` where Stockfish is needed).
- API: a game from a repertoire or endgame start keeps its start position; practice games are
  analyzed and excluded from rated statistics; the blunder check is scored; no other account can
  see the game.
- Web: the play loop with the clock, the start-point picker, the post-game links.

## Demo
1. **Play** → level 1400, 15+10, start from your London repertoire: play a game.
2. Turn on **blunder check**: name the threat when asked.
3. After the game: **Review it yourself**, then the engine and coach.

## Acceptance checks
Verified 2026-12-05 on an isolated stack cold-started from a clean clone of `1d6ddef`, then on
the live stack after `make backup` and `make prod-up`.
- [x] The engine plays at the chosen level; Maia is used only when installed and falls back
  otherwise.
  - Worker tests: the limited strength is sent (`UCI_Elo` = level from 1320, 1320 below);
    the pooled engine returns to full strength on its next command (engine test, real
    Stockfish); Maia plays only within 150 of 1100 and Stockfish plays when Maia gives nothing.
  - Level matches, 10 games each (alternating colours, adjudicated at move 70): 1400–1200 8–2,
    1200–1000 5.5–4.5, 1000–800 6.5–3.5. The first below-floor design lost 1400–1200 1–9 and was
    replaced (`1d6ddef`). Levels below 1320 are ordered but not calibrated against people.
- [x] Games can start from a repertoire line, an endgame position, or a position from own games.
  - API integration tests: repertoire (book moves, then the engine), endgame (the library FEN and
    side to move) and own-game starts keep their start position and colour.
  - End to end: the endgame start `4k3/8/4K3/4P3/8/8/8/8 w` played as White.
- [x] Practice games are analyzed, labelled, and kept out of rated statistics.
  - End to end: the resigned game was stored with `practice: true`, opponent "Stockfish 17.1 at
    1000", analysis `done`, 36 moves, self review available. The players list showed only the
    account's own player and the games list stayed empty.
  - API tests: another account gets 404; the blunder check is scored; the explorer and players
    list skip the practice player.
- [x] Engine moves arrive quickly enough to play rapid: target 1.5 s at p95 (ADR 0039 §7).
  Measured end to end through the web proxy over 46 moves at 1000, 1600 and 2000 with the blunder
  check on: median 0.62 s, p95 0.65 s, max 0.71 s. With the engine service stopped, moves answer
  503 with a clear message.
- [x] Works locally with no network calls. Stockfish runs in the engine container; no Maia
  weights are bundled; tests use fakes and fixtures.
