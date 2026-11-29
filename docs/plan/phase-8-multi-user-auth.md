# Phase 8: Multi-user authentication and tenant isolation

**Goal:** anyone can register and train privately. Nobody can see or affect another user's data.
**Depends on:** Phase 7. Must ship before Phase 9 (ADR 0007).
**Status:** planned. This was Phase 9 before 2026-11-29.

## Deliverables
- **Auth:** Spring Security with local accounts, BCrypt password hashing, and session-based or
  JWT authentication. The choice is made in an ADR at the start of this phase.
- **Accounts:**
  - Registration and login endpoints with input validation.
  - An account links to one or more chess.com usernames.
  - Existing data is attached to the owner's account through an **additive** migration. No
    existing rows are dropped or rewritten destructively (AGENTS rule 11), and a backup is taken
    first.
- **Isolation:**
  - Replace the `?username=` parameter with the authenticated principal.
  - Every repository query and every job is scoped by `user_id`.
- **Fair scheduling:** one user's bulk sync must not starve another user's single game. For
  example, the claim query alternates between users.
- **Per-user calibration:** severity thresholds depend on `users.rating_band`.
- **Web:** login, registration, password change, and an account settings modal. Logged-out users
  see public pages only.

## Out of scope
- The public deployment itself (Phase 9).
- OAuth and social login.

## Contract changes
- New account tables and a migration that links existing `users` to them.
- Every `/api/*` endpoint except public ones requires authentication. `username` parameters are
  removed (update `api_design.md` and `web/src/api/*` together).
- New env vars for secrets.

## Tests
- API (Testcontainers):
  - Unauthenticated requests to protected endpoints return 401.
  - User A cannot read or modify User B's games, moves, mistakes, puzzles, reviews, or sessions.
  - Passwords are never returned or logged.
- Worker: fair claiming across two users.

## Demo
1. Register two accounts in separate browsers and import games in both.
2. Neither user can see the other's data.

## Acceptance checks
- [ ] Unauthenticated requests to protected `/api/*` endpoints return 401.
- [ ] Automated tests prove cross-user isolation for every resource.
- [ ] The worker processes jobs fairly across users.
- [ ] Credentials are hashed and never appear in logs or responses.
- [ ] The existing personal data is intact and owned by the original user after migration.
