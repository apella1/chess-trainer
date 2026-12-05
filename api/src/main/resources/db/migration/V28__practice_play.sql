-- V28: practice play against a human-like engine (ADR 0039).
-- Practice games belong to a per-account practice player (users.kind = 'practice', linked with
-- account_players.relation = 'practice'), so every rated statistic, which reads the account's own
-- player, leaves them out by construction. The two CHECK constraints are widened (a superset of
-- the old values: every existing row stays valid). practice_games holds each game while it is
-- played; a finished game is also stored in games (source 'practice') and analyzed.

ALTER TABLE users DROP CONSTRAINT users_kind_check;
ALTER TABLE users ADD CONSTRAINT users_kind_check CHECK (kind IN ('chesscom', 'library', 'practice'));

ALTER TABLE account_players DROP CONSTRAINT account_players_relation_check;
ALTER TABLE account_players ADD CONSTRAINT account_players_relation_check
    CHECK (relation IN ('self', 'following', 'practice'));

-- One practice player per account.
CREATE UNIQUE INDEX idx_account_players_one_practice ON account_players (account_id) WHERE relation = 'practice';

CREATE TABLE practice_games (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id        uuid        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    status            text        NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'finished', 'abandoned')),
    start_kind        text        NOT NULL CHECK (start_kind IN ('start', 'repertoire', 'course', 'endgame', 'game')),
    start_ref         text,
    start_fen         text        NOT NULL,
    fen               text        NOT NULL,
    player_color      text        NOT NULL CHECK (player_color IN ('white', 'black')),
    level             integer     NOT NULL CHECK (level BETWEEN 800 AND 2400),
    engine_name       text,
    base_seconds      integer     NOT NULL CHECK (base_seconds > 0),
    increment_seconds integer     NOT NULL DEFAULT 0 CHECK (increment_seconds >= 0),
    player_clock_ms   bigint      NOT NULL,
    engine_clock_ms   bigint      NOT NULL,
    turn_started_at   timestamptz NOT NULL DEFAULT now(),
    moves             jsonb       NOT NULL DEFAULT '[]',
    blunder_check     boolean     NOT NULL DEFAULT false,
    pending_check     jsonb,
    threat_checks     jsonb       NOT NULL DEFAULT '[]',
    quiet_moves       integer     NOT NULL DEFAULT 0 CHECK (quiet_moves >= 0),
    result            text        CHECK (result IN ('win', 'loss', 'draw')),
    end_reason        text,
    game_id           uuid        REFERENCES games (id) ON DELETE SET NULL,
    created_at        timestamptz NOT NULL DEFAULT now(),
    finished_at       timestamptz
);

-- One game in progress per account.
CREATE UNIQUE INDEX idx_practice_games_one_playing ON practice_games (account_id) WHERE status = 'playing';
CREATE INDEX idx_practice_games_account ON practice_games (account_id, created_at DESC);
