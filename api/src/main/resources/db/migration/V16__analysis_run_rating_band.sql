-- V16: record the rating band a run was judged at, and the run it was re-derived from (ADR 0018).
--
-- Additive only: two nullable columns, no row changes. Existing runs keep NULL (they used the
-- standard thresholds and were computed by the engine).

-- Lowest rating of the band whose thresholds produced the run's classifications.
-- NULL = the standard thresholds (no rating known, or a run from before classifier version 6).
ALTER TABLE analysis_runs ADD COLUMN rating_band INTEGER;

-- For runs re-derived from stored evals instead of a new engine analysis: the source run.
ALTER TABLE analysis_runs ADD COLUMN derived_from_run_id UUID REFERENCES analysis_runs(id) ON DELETE SET NULL;
