# Phase 8: Multi-user authentication and tenant isolation

**Goal:** anyone can register and train privately. Nobody can see or affect another user's data.
**Depends on:** Phase 7. Must ship before Phase 9 (ADR 0007).
**Status:** done 2026-11-30 (ADR 0017). This was Phase 9 before 2026-11-29.

## Deliverables
- **Auth:** Spring Security with local accounts, BCrypt password hashing, and server-side sessions
  in Postgres (Spring Session JDBC), with CSRF protection (ADR 0017).
- **Accounts:**
  - Registration and login endpoints with input validation.
  - An account links to one or more chess.com usernames: its own (`self`, named at registration)
    and players it **follows**, the opponents the owner studies (ADR 0017).
  - Following a player gives a scouting view (their games, reviews, and weakness profile) and
    training on their puzzles. Attempts, boxes, and sessions stay on the account.
  - Existing data is attached to the owner's account through an **additive** migration. No
    existing rows are dropped or rewritten destructively (AGENTS rule 11), and a backup is taken
    first. The first registration claims it: `edulifegenius` becomes `self`, the other five
    players become `following`, and existing training rows get the account (ADR 0017).
- **Isolation:**
  - Replace the `?username=` parameter with the authenticated principal, plus an optional
    `player` (a linked username, defaulting to the account's own).
  - Every repository query and every job is scoped by `user_id`.
- **Fair scheduling:** one user's bulk sync must not starve another user's single game. For
  example, the claim query alternates between users.
- **Web:** login, registration, password change, and an account settings modal. A player
  switcher (you, or a player you follow) and a Players page to follow and unfollow. Logged-out
  users see public pages only.

## Out of scope
- The public deployment itself (Phase 9).
- OAuth and social login.
- Per-user severity calibration by `users.rating_band` (Phase 8b).
- Login rate limiting and lockout (Phase 9).

## Contract changes
- V15: `accounts`, `account_players`, the Spring Session tables, and nullable `account_id` on
  `puzzle_attempts`, `review_schedule`, and `practice_sessions`.
- `/api/auth/*` (register, login, logout, me, password, csrf) and `/api/players` (list, follow,
  unfollow).
- Every `/api/*` endpoint except public ones requires authentication. `username` parameters are
  removed (update `api_design.md` and `web/src/api/*` together).
- No new env vars (DB sessions need no signing secret). The cookie's `Secure` flag is Spring
  Boot's standard `server.servlet.session.cookie.secure` in `application.yaml` (off for local
  HTTP); Phase 9 turns it on. A separate `chesstrainer.*` property was not needed.
- `/api/users` is removed (`GET /api/players` replaces it). Unknown routes are `404`, malformed
  JSON bodies `400`.

## Tests
- API (Testcontainers):
  - Unauthenticated requests to protected endpoints return 401.
  - User A cannot read or modify User B's games, moves, mistakes, puzzles, reviews, or sessions.
  - Passwords are never returned or logged.
- Worker: fair claiming across two users.

## Demo
1. Register two accounts in separate browsers and import games in both.
2. Neither user can see the other's data.
3. Account A follows a player, scouts their weaknesses, and trains on their puzzles; account B's
   training is unaffected. (Full steps: README, Phase 8.)

## Acceptance checks
- [x] Unauthenticated requests to protected `/api/*` endpoints return 401.
  `AuthIntegrationTest`; curl against the cold-started stack (`/api/games`, `/api/players`,
  `/api/jobs/summary`, `/api/sessions/today` → 401; `/api/status` → 200; POST without CSRF → 403).
- [x] Automated tests prove cross-user isolation for every resource. `IsolationIntegrationTest`:
  games and moves (game detail), mistakes and weaknesses, puzzles (next, solution, attempts),
  reviews (read, request), sessions (queue by game, history), jobs (list, retry), PGN upload into
  a followed player, follow and unfollow. Every miss is a 404.
- [x] The worker processes jobs fairly across users. `test_db.py::TestClaim::test_players_take_turns_within_a_kind`;
  on the cold-started stack, analyses alternated between two players although one player's jobs
  were all queued first.
- [x] Credentials are hashed and never appear in logs or responses. BCrypt `$2a$12$` checked in
  tests and the verify database; responses have no password fields; request DTOs override
  `toString()`; the API log of the browser demo contains no password text.
- [x] The existing personal data is intact and owned by the original user after migration.
  V15 is additive and changed no rows on the live database (backup
  `backups/chess_trainer_20261130_204023.dump`; counts unchanged apart from ongoing analysis).
  The claim is tested (`AuthIntegrationTest`, including registration through the endpoint) and was
  rehearsed on the cold-started stack: the first account got its player as `self`, the other
  player as `following`, and its earlier practice session. On the live database it runs when the
  owner registers as `edulifegenius`.
