# Phase 17: Endgames and conversion

**Goal:** the player can reliably win won endgames and hold drawn ones. They practise the
essential theoretical positions and the positions they failed to convert in their own games, by
playing them out against the engine.
**Depends on:** Phases 2 (engine), 10c (training content format), 13 (conversion rate), 15 (plan
areas).
**Status:** planned. Gaps C17, C18 in [`coaching_roadmap.md`](../coaching_roadmap.md).

## Deliverables
- **Endgame library (C17):** essential positions in ordered lessons, in the course format of ADR
  0024 (text written for this project, positions checked with python-chess and Stockfish):
  - king and pawn against king, and the opposition;
  - the square of the pawn;
  - Lucena and Philidor;
  - rook against pawn;
  - queen against pawn;
  - basic bishop and knight endings;
  - mating with queen and with rook.

  Each position has a goal (win or draw) and is played out to that result.
- **Play-out:** the player moves and the engine defends (or attacks) at full strength. The
  position ends when the goal is reached, the result becomes impossible (engine facts), or a move
  limit is hit. Spaced repetition brings failed positions back.
- **Convert and save from your games (C18):** positions from the player's own games where the
  engine saw a win and the game was not won (**Convert it**), or a draw and the game was lost
  (**Save it**). They are played out the same way and linked to the game.
- **Web:** an **Endgames** section in Training with lessons and progress. The play-out board shows
  the goal, a move counter and the coach after the attempt. Conversion positions are reachable
  from the game view and from Phase 13's conversion rate.

## Out of scope
- Tablebases unless the ADR accepts a local copy; online tablebase lookups are not allowed (local
  only).
- Complex endgames beyond the essential list (later content).

## Contract changes
- To be fixed by an ADR before work starts. The expected changes are:
  - content files for the library;
  - tables for play-out attempts and their schedule;
  - an interactive engine path for play-out moves, shared with Phase 19's decision (the job queue
    is too slow for move-by-move play);
  - endpoints;
  - possibly local Syzygy tablebases (size, license, mount; AGENTS rule 8).

## Tests
- Worker: every library position is legal, its goal is what the engine (or tablebase) says, and
  the stated winning or drawing method holds at the test depth (`@pytest.mark.engine`).
- API: play-out ends on the goal, on an impossible result, and on the move limit; failed positions
  return on schedule; convert positions come only from the player's own games, with no duplicates.
- Web: the play-out board, the goal and end states, lesson progress.

## Demo
1. **Training → Endgames → Lucena**: read the idea, then win the position against the engine.
2. **Convert it** on a won position from your own game: play it out to the win.
3. **Progress**: the conversion rate over time.

## Acceptance checks
- [ ] Every library position is legal and its goal is confirmed by the engine (or local
  tablebase).
- [ ] Play-out ends correctly in all three ways, and failed positions return.
- [ ] Convert and save positions come from the player's own games and link back to them.
- [ ] Works locally with no network calls.
