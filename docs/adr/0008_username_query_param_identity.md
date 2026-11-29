# ADR 0008: Username Query Parameter as Interim Identity

## Status
Accepted (2026-11-29, retroactive: records a decision made in Phase 1). Superseded when Phase 8
(multi-user auth) ships.

## Context
The plan aimed to be "multi-user ready" from the start, but authentication was deferred.
`api_design.md` once described an `X-User-Id` header or a default user. What was actually built is
simpler: every endpoint that acts on a user's data takes the chess.com username as a `username`
query parameter. The API resolves it to a `users` row, creating one on the first sync or upload.

## Decision
Until Phase 8, the chess.com username **is** the identity.
- User-scoped endpoints take `?username=` (see `api_design.md`).
- The web app keeps the current username in localStorage (`tempo-username`) and offers a switcher
  built from `GET /api/users`.
- There is no authentication; Spring Security permits all requests (`SecurityConfig.kt`).

## Rationale
- It needs no account system, so single-user local use has zero setup.
- The username is already the natural key for importing from chess.com.
- It keeps every service and query user-scoped (`user_id` everywhere), so adding real auth later
  replaces only how the user is *resolved*, not the data model.

## Consequences
- **Anyone who can reach the API can read or act on any user's data**, and can start syncs (and
  therefore Stockfish and LLM work) for any chess.com username. The API must stay on a private
  network until Phase 8 (ADR 0007, AGENTS rule 15).
- `GET /api/users` and `GET /api/jobs/summary` are global, not per user.
- Phase 8 removes the `username` parameters and resolves the user from the authenticated
  principal. The API, `web/src/api/*`, and `api_design.md` change together. Existing rows are
  attached to the owner's account through an additive migration.
