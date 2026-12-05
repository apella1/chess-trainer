# Phase 19a: Practice play follow-ups

**Goal:** close the follow-ups Phase 19 left open, so practice levels mean real ratings, games
end on time when the flag falls, the daily plan suggests practice games, and two repertoire
loose ends are tightened.
**Depends on:** Phases 15 (plan), 18 (repertoire), 19 (practice play).
**Status:** Done (2026-12-05, ADR 0040). Requested by the owner on 2026-12-05 ("take all of them on").

## Deliverables
- **Calibrated levels:** practice levels map to a Stockfish `UCI_Elo` and a mistake rate,
  measured against this database's chess.com rapid games (ADR 0040 §1).
- **Flag sweep:** the API ends practice games whose player clock ran out every 30 s, dated when
  the flag fell (§2).
- **Plan item:** 60-minute days suggest a 10+5 practice game unless one was played the day before
  or that day (§3).
- **Repertoire:** game sources stop at ply 24 (§4); removal is one statement (§5).

## Out of scope
- Bundling Maia or lc0 (they stay owner-installed, ADR 0039).
- Calibrating levels above 1300, where the database has too few rapid moves.

## Contract changes
- Plan items gain the area `practice` and the kind `practice_game` (`PLAN_MODEL_VERSION` 5).
- `POST /api/repertoire/lines` and the preview reject game plies 25 to 48.
- `/play` takes `?tc=`.
- No new endpoint, table, migration, env var, dependency or job kind.

## Tests
- Worker: the calibration table is monotonic, within Stockfish's range, and hits its anchors;
  the lowest level makes mistakes at its rate.
- API: the sweep ends a flagged game dated at the flag and leaves a running one; a late
  resignation is a time loss; the plan item's minutes, link and counting; game plies above 24
  are rejected.
- Web: the plan item's unit; the Play page takes `?tc=`.

## Demo
1. **Plan** → set 60 minutes: the plan shows **Play a practice game (10+5)**, which opens Play
   with 10+5 chosen.
2. Start a 10+0 game and leave it: within 30 s of the flag, the game is lost on time, analyzed,
   and listed with the time the flag fell.

## Acceptance checks
Verified 2026-12-05 on an isolated stack cold-started from a clean clone of `7a7787d`, then live.
- [x] Each level's setting comes from the measured table; the measurement is recorded in ADR 0040.
  - 480 human rapid positions (160 per band), measured against Stockfish at 1320–2100 and the
    deliberate mistake: anchors 900 → floor + 0.20, 1100 → 1440, 1300 → 1870 (ADR 0040 §1).
  - Worker tests: the table is monotonic, within 1320–3190, and hits its anchors. Live engine:
    800 → (1320, 0.30), 1000 → (1380, 0.10), 1200 → 1655, 1400 → 1970, 2400 → 2970.
  - End to end: opponents named "Stockfish 17.1 (level 900/1300/1800)"; engine reply p95 0.65 s
    over 24 moves with the blunder check on.
- [x] A game left alone ends on time without a read, dated when the flag fell.
  - End to end: a 10+0 game left untouched; the sweep ended it at 16:02:59 for a flag at
    16:02:44, with `finished_at` and `played_at` both 16:02:44 and the analysis done. The
    database was polled directly, so no API read could end it.
  - API test: a running game is untouched; a resignation after the flag is a time loss.
- [x] 60-minute days show the practice item; it counts finished games only.
  - End to end: `modelVersion` 5, `practice_game` 25 min linking `/play?tc=600%2B5`.
  - API test: abandoned 0, finished 1; no item after a game the day before.
- [x] Repertoire game sources reject plies above 24 (API test, with the message).
- [x] `make test` (API 224, worker 304 + 51 db, web 214) and `make lint` pass. The cold start had
  all 6 services healthy. Live: backup `chess_trainer_20261205_190322.dump`, then
  `make prod-up`; migration version 28, 49,268 games, all services healthy.
