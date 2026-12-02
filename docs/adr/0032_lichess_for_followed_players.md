# ADR 0032: Lichess accounts for followed players

## Status
Accepted (2026-12-02). Approved by the owner ("proceed" on the follow-up from Phase 12c). Extends
ADR 0028, which allowed a Lichess account only on the account's own player.

## Context
Scouting a followed opponent only sees their chess.com games. Many players also play on Lichess.
`users.lichess_username` (V21) is a column on the player, and syncing a player already imports the
linked Lichess account's games (`SyncService` → `LichessSyncService`), so the only gap is setting
it on a followed player. A player row is shared: every account that follows the same chess.com
player sees the same row and its games (ADR 0017).

## Decision
- `PUT /api/players/{username}/lichess` (`{ username }`) and `DELETE /api/players/{username}/lichess`
  link and unlink the Lichess account of any player linked to the signed-in account: its own or
  one it follows. They return that player's `PlayerDto`. `/api/players/me/lichess` stays as is.
- Same rules as ADR 0028: names are stored lowercase and must be valid Lichess names (`400`); a
  Lichess account belongs to one player (`409`, unique index); unlinking keeps imported games.
- **Another account's own player is off limits** (`409`): only that player's account may link or
  change its Lichess account, so following someone never lets you rewrite their link. A player
  nobody owns is a shared fact: any account following it may set or clear the link, and every
  follower then sees those games.
- `404` for a player the account is not linked to.
- No migration, no new table or env var. Lichess games of followed players are analyzed and used
  like their chess.com games (scouting, weaknesses, puzzles); the opening explorer keeps to
  chess.com games (ADR 0030), and Progress keeps to the own player (ADR 0026).
- Web: each row on the Players page shows the linked Lichess account and a small link/unlink form.

## Rationale
- The link is a fact about the player, stored once with the player; the sync path needs no change.
- The ownership guard is the one case where a shared row could be changed against its owner.

## Consequences
- A wrong link on a shared, unowned player affects every account following it. With accounts
  being one household today this is acceptable; a public deployment should revisit it
  (per-account links or moderation).
- More Lichess requests per sync run; they go through the same single-request lock and
  rate-limit handling (ADR 0028).
