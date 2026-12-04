-- Opening repertoire, its drill schedule and drill attempts (ADR 0038, Phase 18).
-- Additive only: three new tables. Removing a repertoire move sets removed_at; rows are never
-- deleted, and drill attempts are insert-only.

CREATE TABLE repertoire_moves (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id     uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    color          text NOT NULL CHECK (color IN ('white', 'black')),
    position_key   text NOT NULL,
    fen_before     text NOT NULL,
    fen_after      text NOT NULL,
    uci            text NOT NULL,
    san            text NOT NULL,
    by_side        text NOT NULL CHECK (by_side IN ('player', 'opponent')),
    path_uci       jsonb NOT NULL DEFAULT '[]',
    source         text NOT NULL CHECK (source IN ('course', 'explorer', 'game', 'deviation', 'manual')),
    source_ref     text,
    check_loss     double precision,
    check_best_uci text,
    check_best_san text,
    check_verdict  text CHECK (check_verdict IN ('ok', 'inaccuracy', 'mistake')),
    flagged        boolean NOT NULL DEFAULT false,
    engine         text,
    check_depth    integer,
    created_at     timestamptz NOT NULL DEFAULT now(),
    removed_at     timestamptz
);

-- One active row per move in a position, and one active player move per position.
CREATE UNIQUE INDEX ux_repertoire_moves_active ON repertoire_moves (account_id, color, position_key, uci) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX ux_repertoire_moves_player ON repertoire_moves (account_id, color, position_key)
    WHERE removed_at IS NULL AND by_side = 'player';

CREATE TABLE repertoire_drill_schedule (
    account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    color         text NOT NULL CHECK (color IN ('white', 'black')),
    position_key  text NOT NULL,
    box           integer NOT NULL DEFAULT 1 CHECK (box BETWEEN 1 AND 5),
    due_at        timestamptz NOT NULL DEFAULT now(),
    last_result   text CHECK (last_result IN ('correct', 'missed')),
    attempts      integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    correct       integer NOT NULL DEFAULT 0 CHECK (correct >= 0 AND correct <= attempts),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, color, position_key)
);

CREATE INDEX idx_repertoire_drill_due ON repertoire_drill_schedule (account_id, due_at);

CREATE TABLE repertoire_drill_attempts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    color         text NOT NULL CHECK (color IN ('white', 'black')),
    position_key  text NOT NULL,
    expected_uci  text NOT NULL,
    played_uci    text NOT NULL,
    correct       boolean NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_repertoire_drill_attempts_account ON repertoire_drill_attempts (account_id, created_at DESC);
