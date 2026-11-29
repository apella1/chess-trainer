# ADR 0010: `practice_sessions` Table

## Status
Accepted (2026-11-29, retroactive: records migration V11 from Phase 6). The original plan listed
`review_schedule` but not this table, so it was added without the ADR that AGENTS rule 9 requires.

## Context
Phase 6 needs a session history ("20 minutes on the top 3 weaknesses", solve accuracy per session)
and, later, evidence that practice happened before a change in game performance (Phase 11).
Individual `puzzle_attempts` rows record single attempts but not the session they belonged to,
what it focused on, or how long it took.

## Decision
Add `practice_sessions (id, user_id, started_at, finished_at, puzzles_total, puzzles_solved,
focus_types jsonb, duration_ms)` with an index on `(user_id, started_at DESC)`. A session is
recorded when it ends (`POST /api/sessions`). The history comes from `GET /api/sessions`.

## Rationale
- It is a summary table: it makes history and success-rate queries cheap and keeps them simple.
- `focus_types` records *what* was practised. Phase 11 needs that to compare practised and
  unpractised weaknesses.
- It is additive and independent of every existing table except `users`.

## Consequences
- Attempts are not linked to a session. Per-session accuracy relies on the totals the client
  sends. If Phase 6b or Phase 11 needs attempt-level detail per session, add a nullable
  `session_id` to `puzzle_attempts` in an additive migration, and record that in a new ADR.
- The client is trusted for `puzzles_total` and `puzzles_solved` until Phase 8 adds authentication.
