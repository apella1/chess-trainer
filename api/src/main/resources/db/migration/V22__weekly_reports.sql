-- V22: weekly report snapshots (Phase 13, ADR 0033).
-- A dated JSON snapshot of the rating-cost diagnosis for an account's own player, so later reports
-- can show how priorities moved even after games are re-analyzed. 'weekly' covers a completed ISO
-- week (one per account and week); 'on_demand' covers the last 7 days and never replaces an earlier
-- report (AGENTS rule 11). New table only; nothing existing changes.

CREATE TABLE weekly_reports (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id          UUID        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    user_id             UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind                TEXT        NOT NULL CHECK (kind IN ('weekly', 'on_demand')),
    period_start        TIMESTAMPTZ NOT NULL,
    period_end          TIMESTAMPTZ NOT NULL,
    model_version       TEXT        NOT NULL,
    classifier_version  TEXT,
    payload             JSONB       NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at             TIMESTAMPTZ,
    CHECK (period_end > period_start)
);

-- At most one weekly report per account and week.
CREATE UNIQUE INDEX ux_weekly_reports_week ON weekly_reports (account_id, period_start) WHERE kind = 'weekly';
CREATE INDEX idx_weekly_reports_account ON weekly_reports (account_id, created_at DESC);
