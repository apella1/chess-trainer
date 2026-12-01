-- V19: AI coach conversations (ADR 0022, Phase 10b).
-- coach_threads: one conversation per account and context (a move in a game, or a puzzle).
-- coach_messages: the player's questions and the coach's answers. An answer records the facts it
-- was checked against, the model, the prompt version, and its validation status. Rows are never
-- deleted or edited (AGENTS rule 11). Additive only.

CREATE TABLE coach_threads (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    game_id     UUID REFERENCES games(id) ON DELETE CASCADE,
    ply         INTEGER,
    puzzle_id   UUID REFERENCES puzzles(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT coach_threads_one_context CHECK (
        (game_id IS NOT NULL AND ply IS NOT NULL AND ply >= 1 AND puzzle_id IS NULL)
        OR (puzzle_id IS NOT NULL AND game_id IS NULL AND ply IS NULL)
    )
);
CREATE UNIQUE INDEX ux_coach_threads_game ON coach_threads (account_id, game_id, ply) WHERE game_id IS NOT NULL;
CREATE UNIQUE INDEX ux_coach_threads_puzzle ON coach_threads (account_id, puzzle_id) WHERE puzzle_id IS NOT NULL;

CREATE TABLE coach_messages (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id          UUID NOT NULL REFERENCES coach_threads(id) ON DELETE CASCADE,
    role               TEXT NOT NULL CHECK (role IN ('user', 'coach')),
    body               TEXT NOT NULL,
    reply_to           UUID REFERENCES coach_messages(id) ON DELETE CASCADE,
    job_id             UUID REFERENCES analysis_jobs(id) ON DELETE SET NULL,
    facts_json         JSONB,
    model              TEXT,
    prompt_version     TEXT,
    validation_status  TEXT CHECK (validation_status IN ('ok', 'flagged')),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT coach_messages_answer_shape CHECK (
        (role = 'user' AND reply_to IS NULL AND validation_status IS NULL)
        OR (role = 'coach' AND reply_to IS NOT NULL AND validation_status IS NOT NULL)
    )
);
CREATE INDEX idx_coach_messages_thread ON coach_messages (thread_id, created_at);
-- One answer per question: a retried job finds the answer already stored (AGENTS 3.2).
CREATE UNIQUE INDEX ux_coach_messages_reply ON coach_messages (reply_to) WHERE reply_to IS NOT NULL;
