# ADR 0017: Accounts, database sessions, and followed players
## Status
Accepted (2026-11-30, owner chose each option for Phase 8)
## Context
Until now the app had no login. Every endpoint took `?username=<chess.com name>`, and the web app
switched between the six chess.com usernames in the database. Only one of them, `edulifegenius`,
is the owner's own account. The other five are opponents the owner studies: they want to scout
those players' games and weaknesses and train on their mistakes. Training state (puzzle attempts,
Leitner boxes, practice sessions) is keyed by the chess.com user that was selected, so two people
studying the same player would share progress. Phase 8 must add accounts, make every resource
private to its account (ADR 0007: before any public deployment), and schedule jobs fairly.
## Decision
- **Authentication:** Spring Security 7 with local accounts. Passwords are hashed with BCrypt
  (strength 12). Logins are server-side sessions stored in Postgres through Spring Session JDBC
  (`spring-boot-starter-session-jdbc`, managed by Boot 4.1.2, Spring Session 4.1.1). The session
  cookie is `HttpOnly` and `SameSite=Lax`, with `Secure` from configuration (on for Phase 9's
  public deployment). Flyway creates the session tables from Spring Session's own
  `schema-postgresql.sql`, and Spring's schema initializer is turned off (rule 3). Mutating
  requests need a CSRF token: Spring's cookie token repository sets `XSRF-TOKEN`, and the web client
  echoes it as `X-XSRF-TOKEN`.
- **Accounts and players:**
  - New table `accounts` (email, unique case-insensitively; password hash; display name).
  - The existing `users` table keeps meaning "a chess.com player". Its game data is public, so
    one copy is shared by every account that links the player.
  - New table `account_players` links an account to players with `relation` `self` or
    `following`. Registration names the account's own chess.com username (`self`). A username can
    be `self` for at most one account. Following is open: any account can follow any player.
- **Isolation:**
  - An account can read a player's games, moves, mistakes, puzzles, reviews, and weakness stats
    only if it links that player. Anything else is `404`, so existence never leaks.
  - Training rows (`puzzle_attempts`, `review_schedule`, `practice_sessions`) gain a nullable
    `account_id` and are read and written by account. New rows set `user_id` to the account's
    `self` player, so the existing `(puzzle_id, user_id)` key stays unique per account and no
    constraint is dropped. A partial unique index on `(puzzle_id, account_id)` guards it.
  - The `?username=` parameter is replaced by the principal plus an optional `player`, a linked
    chess.com username that defaults to the account's own. Following a player means you can scout
    them (their games, reviews, and weaknesses) and train on their puzzles. Your attempts, boxes,
    and sessions stay on your account.
- **Owner migration (first registration claims):** V15 only adds tables and nullable columns; no
  row changes. The first account ever registered, inside one transaction under an advisory lock:
  - links its own username as `self` when that player exists;
  - links every existing player not yet linked to anyone as `following`;
  - sets `account_id` on all existing training rows where it is null.

  Later registrations claim nothing. Every write has a `WHERE` clause and is additive (rule 11).
  A backup is taken before V15 is applied to the live database.
- **Fair scheduling:** within each kind priority the worker claims the oldest pending job of the
  player served least recently (the latest `started_at` of that player's jobs of the same priority
  in the last 24 hours; never served comes first). That is round-robin across `user_id`, so one
  player's bulk sync cannot starve another player's single game. (The first draft ranked jobs with
  `ROW_NUMBER() OVER (PARTITION BY user_id ...)` over pending jobs only; that forgets who was just
  served, so the bulk player's next job wins again. Changed during implementation.)
- **Public endpoints:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/csrf`,
  and `GET /api/status` (health only, no user data). Everything else under `/api/` returns `401`
  without a session.
## Rationale
- DB sessions survive API restarts and can be revoked (logout, password change). They need no
  signing secret, and they fit the same-origin web proxy. JWT would add a secret and make logout
  hard.
- Sharing public game data across accounts avoids duplicate syncs and analysis of the same
  player. Keeping training per account is what isolation actually requires.
- First-registration claiming keeps passwords out of `.env`. It is safe because the API stays
  local-only until Phase 9, and the owner registers right after the upgrade.
- Reusing `user_id` as the account's own player avoids rewriting primary keys on live tables.
## Consequences
- New dependency: `spring-boot-starter-session-jdbc`. New tables: `accounts`, `account_players`,
  `SPRING_SESSION`, and `SPRING_SESSION_ATTRIBUTES`. New nullable column `account_id` on three
  training tables. No new env vars. The secure-cookie flag is a config property that defaults to
  off and is turned on in Phase 9.
- Every endpoint, DTO, and web client function changes from `username` to `player`, together with
  `api_design.md` (rule 3.1).
- Logged-out visitors see only the public landing, login, and registration pages.
- Per-user severity calibration by `users.rating_band` moves to Phase 8b (owner decision) because
  it changes analysis output.
- Login rate limiting and account lockout belong to Phase 9 (public exposure).
