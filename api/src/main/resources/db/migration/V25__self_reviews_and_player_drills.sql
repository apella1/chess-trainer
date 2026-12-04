-- Self-review attempts and player-made puzzles (ADR 0036, Phase 16).
-- Additive only: one new table, and four columns on puzzles. Every existing puzzle gets
-- origin = 'generated'; the source columns stay null for it. Turning points are not stored.

CREATE TABLE self_reviews (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id             uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    user_id                uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id                uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    run_id                 uuid REFERENCES analysis_runs(id) ON DELETE SET NULL,
    turning_points_version text NOT NULL,
    marks                  jsonb NOT NULL DEFAULT '[]',
    result                 jsonb NOT NULL,
    found                  integer NOT NULL CHECK (found >= 0),
    total                  integer NOT NULL CHECK (total >= 0 AND found <= total),
    created_at             timestamptz NOT NULL DEFAULT now()
);

-- One attempt per account, game and analysis run; a re-analysis allows a new attempt.
CREATE UNIQUE INDEX ux_self_reviews_account_game_run ON self_reviews (account_id, game_id, run_id);
CREATE INDEX idx_self_reviews_account_created ON self_reviews (account_id, created_at DESC);
CREATE INDEX idx_self_reviews_game ON self_reviews (game_id);

ALTER TABLE puzzles ADD COLUMN origin text NOT NULL DEFAULT 'generated'
    CHECK (origin IN ('generated', 'player'));
ALTER TABLE puzzles ADD COLUMN source_game_id uuid REFERENCES games(id) ON DELETE SET NULL;
ALTER TABLE puzzles ADD COLUMN source_ply integer CHECK (source_ply >= 1);
ALTER TABLE puzzles ADD COLUMN source_run_id uuid REFERENCES analysis_runs(id) ON DELETE SET NULL;

CREATE INDEX idx_puzzles_user_fen ON puzzles (user_id, fen) WHERE source = 'own_game';
