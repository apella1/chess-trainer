# ADR 0009: Incremental chess.com Sync via `synced_archives`

## Status
Accepted (2026-11-29, retroactive: records migration V3 from Phase 1).

## Context
chess.com serves games as monthly archives: `/pub/player/{user}/games/{YYYY}/{MM}`. A full re-sync
fetches every month the player has ever played. Games are already deduplicated by the
`(user_id, source, external_id)` constraint, but re-downloading old archives wastes time and puts
unnecessary load on chess.com.

## Decision
- The `synced_archives (user_id, archive_url, synced_at)` table records each archive that has been
  fully imported.
- On sync, archives already in the table are skipped, **except the most recent synced one**,
  because the current month can still gain games.
- Archives are processed newest first, so recent games show up early.
- An archive is marked synced only after all its games have been processed. A failure inside one
  archive leaves it unmarked, so it is fetched again next time.

## Rationale
- Re-sync costs one archives request plus one or two monthly requests, instead of the whole
  history.
- It is safe by construction. Game-level idempotency still prevents duplicates if an archive is
  fetched again.
- It is cheap: one small table, with no change to the games model.

## Consequences
- Choosing the "most recent" archive relies on comparing URL strings, which works because chess.com
  zero-pads months (`2024/01`). If the URL format changes, this must change too.
- A month that was marked synced and later gains games will not be refetched unless it is the most
  recent one. That doesn't happen for past months on chess.com.
- A full re-import of a user means deleting that user's `synced_archives` rows. That is a
  deliberate, scoped action (`SyncedArchiveRepository` has a method for it), never a table-wide
  delete.
- Sync progress itself is held in memory and is lost when the API restarts. Re-running the sync is
  safe.
