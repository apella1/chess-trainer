-- V13: add a versioned engine difficulty prior to puzzles (ADR 0015, Phase 6b).
--
-- puzzles.difficulty_est caps at 1.0 for nearly every puzzle, because puzzles come only from
-- losses of 15+ points, so it cannot drive difficulty calibration. The worker now stores a
-- prior from the mistake type and whether the solution is a forcing move. The API blends that
-- prior with the user's own results.
--
-- Additive and nullable: existing rows keep their difficulty_est unchanged. The worker backfills
-- the prior at startup for rows whose difficulty_version is not current, which records the
-- version that produced each value (AGENTS rule 11).

ALTER TABLE puzzles ADD COLUMN difficulty_prior double precision;
ALTER TABLE puzzles ADD COLUMN difficulty_version text;

-- The startup backfill scans for rows that are not on the current version.
CREATE INDEX idx_puzzles_difficulty_version ON puzzles (difficulty_version);
