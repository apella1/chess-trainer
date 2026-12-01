-- V18: fast first-pass analysis and onboarding state (ADR 0021, Phase 10).
-- analysis_jobs.priority lets a new player's first-pass jobs run ahead of the analysis backlog;
-- every existing job keeps 0, so today's queue order is unchanged.
-- accounts.onboarded_at records that the first-login wizard was finished or skipped. Existing
-- accounts are marked onboarded at their creation time so they never see the wizard.
-- Additive only: no column is dropped or rewritten.

ALTER TABLE analysis_jobs ADD COLUMN priority SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE accounts ADD COLUMN onboarded_at TIMESTAMPTZ;
UPDATE accounts SET onboarded_at = created_at WHERE onboarded_at IS NULL;
