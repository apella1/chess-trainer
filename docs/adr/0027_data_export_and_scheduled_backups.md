# ADR 0027: Data export and scheduled backups

## Status
Accepted (2026-12-01, Phase 12e). Decided under the owner's delegation ("handle the phase 12
features").

## Context
Phase 12e asks for a one-click export of a user's PGNs, analysis, and attempt history, and for
scheduled backups that build on `make backup`. The live database holds the only copy of the
owner's training history (AGENTS rule 11), and so far it is backed up only when someone runs
`make backup` (12 manual dumps, 2.1 GB, on 2026-12-01). Everything must stay local and free.

## Decision

### Export
- `GET /api/export` returns `chess-trainer-export-<username>-<date>.zip`, streamed (no temporary
  file, no size limit), for the signed-in account:
  - `games.pgn`: the own player's games, each exactly as stored (chess.com PGN with clocks, or the
    uploaded PGN), separated by blank lines. Library master games and followed players' games
    are not included.
  - `analysis.json`: per analyzed game, the current run (engine, depth, classifier version) with
    every move's evaluation and classification and the player's mistakes.
  - `attempts.json`, `schedule.json`, `sessions.json`: the account's puzzle attempts (with the
    puzzle's position, solution, source, and license), Leitner schedule, and sessions.
  - `reviews.json` (reviews of the own player's games), `coach.json` (the account's
    conversations), `account.json` (email, display name, own and followed players; never the
    password hash), and `README.txt` (what each file holds; bundled puzzles keep their CC0 or GPL
    license).
- JSON is written with Jackson's streaming generator from JDBC rows, so a large history does not
  sit in memory.
- Web: Settings → "Your data" has a plain download link (no fetch, so no change to rule 13); the
  URL lives in `web/src/api/export.ts`.

### Scheduled backups
- A `backup` Compose service on the `postgres:16` image (the same `pg_dump` version as the
  server) runs `scripts/backup_loop.sh`, mounted read-only, with `./backups` mounted.
- Every 10 minutes it checks the newest dump in `backups/scheduled/`; if it is older than
  `BACKUP_INTERVAL_HOURS` (default 24), it writes `<db>_<UTC timestamp>.dump` with `pg_dump -Fc`
  (the same format and naming as `make backup`) through a `.partial` file, then keeps the newest
  `BACKUP_KEEP` (default 7) dumps in `backups/scheduled/`. A failed dump leaves no partial file
  and is retried at the next check.
- Pruning only ever lists `backups/scheduled/*.dump`. Manual dumps in `backups/` are never
  touched; their cleanup stays the owner's decision.
- `BACKUP_INTERVAL_HOURS=0` turns scheduling off. Restarts do not cause extra dumps, because a
  dump is only due by the age of the newest one.
- `make test-scripts` (part of `make test`) runs `scripts/test_backup_loop.sh` in the
  `postgres:16` image against a temporary directory.

## Rationale
- A sidecar container needs nothing on the host (no cron or launchd), starts with the stack, and
  uses the server's own `pg_dump`.
- A separate directory makes automatic pruning safe: it cannot reach a dump someone took on
  purpose.
- Streaming keeps the export cheap for a player with thousands of analyzed games.

## Consequences
- New service `backup`, env vars `BACKUP_INTERVAL_HOURS` and `BACKUP_KEEP`, endpoint
  `GET /api/export`, make target `test-scripts`.
- About 7 × 315 MB of scheduled dumps on the current data; lower `BACKUP_KEEP` to use less.
- The cold-start verification must mount a throwaway backups directory so it never writes into
  the live one.
