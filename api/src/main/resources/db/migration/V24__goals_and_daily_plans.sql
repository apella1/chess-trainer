-- Goals, the daily training plan, and closed weaknesses (ADR 0035, Phase 15).
-- Additive only: four new tables. Goals are replaced, never deleted; each day's plan is kept as
-- it was made, with a revision when the daily minutes change; closures keep their history.

CREATE TABLE training_goals (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    time_class    text NOT NULL CHECK (time_class IN ('rapid', 'blitz', 'bullet', 'daily')),
    target_rating integer NOT NULL CHECK (target_rating BETWEEN 400 AND 3200),
    target_date   date NOT NULL,
    start_rating  integer,
    created_at    timestamptz NOT NULL DEFAULT now(),
    replaced_at   timestamptz
);

-- One active goal per account.
CREATE UNIQUE INDEX ux_training_goals_active ON training_goals (account_id) WHERE replaced_at IS NULL;

CREATE TABLE training_plan_settings (
    account_id    uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    daily_minutes integer NOT NULL CHECK (daily_minutes IN (15, 30, 60)),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE daily_plans (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    day           date NOT NULL,
    revision      integer NOT NULL DEFAULT 1,
    minutes       integer NOT NULL,
    model_version text NOT NULL,
    payload       jsonb NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, day, revision)
);

CREATE TABLE weakness_closures (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    type          text NOT NULL,
    closed_at     timestamptz NOT NULL DEFAULT now(),
    close_rate    double precision NOT NULL,
    reopened_at   timestamptz,
    reopen_rate   double precision,
    -- When the player saw the closing, and the reopening.
    seen_at        timestamptz,
    reopen_seen_at timestamptz
);

-- At most one open (not reopened) closure per account and type.
CREATE UNIQUE INDEX ux_weakness_closures_open ON weakness_closures (account_id, type) WHERE reopened_at IS NULL;
