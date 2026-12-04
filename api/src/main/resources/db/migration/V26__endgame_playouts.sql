-- Endgame play-out attempts and their schedule (ADR 0037, Phase 17).
-- Additive only: two new tables. Library positions live in content/endgames.json and game
-- positions are derived from analyzed games, so neither gets rows of its own; both are named by
-- position_key ('lib:<lesson>:<position>' or 'game:<gameId>:<ply>').

CREATE TABLE endgame_attempts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    position_key  text NOT NULL,
    source        text NOT NULL CHECK (source IN ('library', 'game')),
    game_id       uuid REFERENCES games(id) ON DELETE SET NULL,
    ply           integer CHECK (ply >= 1),
    start_fen     text NOT NULL,
    goal          text NOT NULL CHECK (goal IN ('mate', 'promote', 'win', 'draw')),
    move_limit    integer NOT NULL CHECK (move_limit >= 1),
    moves         jsonb NOT NULL DEFAULT '[]',
    status        text NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'success', 'failed', 'abandoned')),
    end_reason    text CHECK (end_reason IN ('goal', 'impossible', 'move_limit', 'draw_rule', 'mated', 'resigned', 'restarted')),
    engine        text,
    depth         integer,
    created_at    timestamptz NOT NULL DEFAULT now(),
    finished_at   timestamptz
);

-- One open attempt per account and position; starting again abandons the open one.
CREATE UNIQUE INDEX ux_endgame_attempts_open ON endgame_attempts (account_id, position_key) WHERE status = 'playing';
CREATE INDEX idx_endgame_attempts_account_finished ON endgame_attempts (account_id, finished_at DESC);

CREATE TABLE endgame_schedule (
    account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    position_key  text NOT NULL,
    box           integer NOT NULL DEFAULT 1 CHECK (box BETWEEN 1 AND 5),
    due_at        timestamptz NOT NULL DEFAULT now(),
    last_result   text CHECK (last_result IN ('success', 'failed')),
    attempts      integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    successes     integer NOT NULL DEFAULT 0 CHECK (successes >= 0 AND successes <= attempts),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, position_key)
);

CREATE INDEX idx_endgame_schedule_due ON endgame_schedule (account_id, due_at);
