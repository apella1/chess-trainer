# Phase 19: Practice play against a human-like engine

**Goal:** the player practises real games and chosen positions against an engine that plays like
a human at an adjustable level, with the habits of serious rapid play.
**Depends on:** Phases 2 (engine), 10b (coach), 15 (plan), 17 (play-out engine path), 18
(repertoire lines as starting points).
**Status:** planned. Gaps C14, C24, C25, C27 in [`coaching_roadmap.md`](../coaching_roadmap.md).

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
- To be fixed by an ADR before work starts (shared with Phase 17's play-out path). It decides:
  - how the browser gets engine moves with low latency (a synchronous engine endpoint in the
    worker, or a new local engine service);
  - human-like move choice;
  - Maia's weights and license against the GPL audit (12f, AGENTS rule 8);
  - storage of practice games (a `source` value or a flag on games, additive);
  - endpoints;
  - the `/play` route;
  - any new env var (engine strength defaults), recorded in `.env.example` and `docs/worker.md`
    with the same default.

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
- [ ] The engine plays at the chosen level; Maia is used only when installed and falls back
  otherwise.
- [ ] Games can start from a repertoire line, an endgame position, or a position from own games.
- [ ] Practice games are analyzed, labelled, and kept out of rated statistics.
- [ ] Engine moves arrive quickly enough to play rapid (target set in the ADR and measured).
- [ ] Works locally with no network calls.
