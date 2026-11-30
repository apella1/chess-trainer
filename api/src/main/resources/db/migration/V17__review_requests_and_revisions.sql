-- V17: explicit review requests and review history (ADR 0020).
-- review_requests records who asked for which game's review and whether they have seen the
-- result; the request's status is derived from its job and review when read, never stored.
-- game_reviews gains a revision number and the job that wrote it, so regenerating a review keeps
-- the earlier one (AGENTS rule 11) and a retried job never writes twice. Existing rows become
-- revision 1 and satisfy the new unique index; no column is dropped.

CREATE TABLE review_requests (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    game_id     UUID        NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    job_id      UUID        REFERENCES analysis_jobs(id) ON DELETE SET NULL,
    regenerate  BOOLEAN     NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at     TIMESTAMPTZ
);

-- At most one open (unseen) request per account and game.
CREATE UNIQUE INDEX ux_review_requests_open ON review_requests (account_id, game_id) WHERE seen_at IS NULL;
CREATE INDEX idx_review_requests_account ON review_requests (account_id, created_at DESC);

ALTER TABLE game_reviews ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE game_reviews ADD COLUMN job_id UUID REFERENCES analysis_jobs(id) ON DELETE SET NULL;

-- Replace "one review per (game, model, prompt)" with "one per revision".
ALTER TABLE game_reviews DROP CONSTRAINT game_reviews_game_id_model_prompt_version_key;
CREATE UNIQUE INDEX ux_game_reviews_revision ON game_reviews (game_id, model, prompt_version, revision);
CREATE UNIQUE INDEX ux_game_reviews_job ON game_reviews (job_id) WHERE job_id IS NOT NULL;
