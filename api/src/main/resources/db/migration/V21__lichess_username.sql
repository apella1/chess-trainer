-- V21: link a Lichess account to a player (Phase 12c, ADR 0028).
-- Additive and nullable: existing players have no Lichess account. Lichess games are stored under
-- the same player with games.source = 'lichess'. Usernames are lowercase and belong to one player.
ALTER TABLE users ADD COLUMN lichess_username text;

CREATE UNIQUE INDEX idx_users_lichess_username ON users (lichess_username) WHERE lichess_username IS NOT NULL;
