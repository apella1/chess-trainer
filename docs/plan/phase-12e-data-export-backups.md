# Phase 12e: Data export and scheduled backups

**Goal:** a player can download everything the app holds about their own training in open
formats, and the database is backed up on a schedule without anyone remembering to run
`make backup`.
**Depends on:** Phase 8 (accounts), Phase 11 (all training data exists).
**Status:** in progress. Decisions: [ADR 0027](../adr/0027_data_export_and_scheduled_backups.md).

## Deliverables
- **Export:** `GET /api/export` streams a zip of the signed-in account's data: the own player's
  games as PGN, their analysis (current run: evals, classifications, mistakes) as JSON, and the
  account's puzzle attempts, schedule, sessions, game reviews, coach conversations, and followed
  players as JSON, with a README describing each file and its licenses.
- **Settings → Your data:** a download link with what it contains.
- **Scheduled backups:** a `backup` Compose service (the `postgres:16` image) runs
  `scripts/backup_loop.sh`: a `pg_dump -Fc` into `backups/scheduled/` whenever the newest scheduled
  dump is older than `BACKUP_INTERVAL_HOURS` (default 24), keeping the newest `BACKUP_KEEP`
  (default 7). Manual `make backup` dumps in `backups/` are never touched.

## Out of scope
- Restore tooling (restoring stays a manual owner decision, `local_development.md`).
- Off-machine copies (local only, no cost).
- Exporting followed players' games (they are shared, not the account's own).

## Contract changes
- Endpoint `GET /api/export` (`api_design.md`).
- Compose service `backup`; env vars `BACKUP_INTERVAL_HOURS`, `BACKUP_KEEP` (`.env.example`,
  `local_development.md`); make target `test-scripts` (part of `make test`).

## Tests
- API: the export's PGN is the stored PGN of the own player's games only; every JSON file parses;
  another account's attempts and coach messages never appear; the password hash never appears.
- Script: retention keeps the newest N scheduled dumps and never touches other files; no dump is
  taken while the newest one is younger than the interval.
- Web: Settings shows the download link.

## Demo
1. Settings → **Your data → Download**: open the zip; `games.pgn` opens in any chess program.
2. `ls backups/scheduled/` after `docker compose up`: one dump, and a new one each day.

## Acceptance checks
- [ ] Exports are valid PGN and JSON.
- [ ] Backups build on `make backup` (same format and naming) and are scheduled.
- [ ] Scheduled pruning never deletes a manual backup.
- [ ] The export holds only the account's own data.
