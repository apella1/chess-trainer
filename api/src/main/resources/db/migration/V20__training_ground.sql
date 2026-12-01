-- V20: training ground content and retiring stale puzzles (ADR 0024, ADR 0025, Phase 10c).
--
-- users.kind marks the one library player that owns the bundled master games; every existing
-- player is a chess.com player ('chesscom', the default).
-- games.license records the license of a bundled game (NULL for the player's own games).
-- puzzles gains the source record of bundled puzzles (course practice positions and Lichess
-- puzzles: external_id, source_url, license, rating) and the record of a retirement
-- (retired_at, retired_classifier_version).
-- Additive only: new columns are nullable or have a default; no existing row changes here.

ALTER TABLE users ADD COLUMN kind TEXT NOT NULL DEFAULT 'chesscom'
    CHECK (kind IN ('chesscom', 'library'));

ALTER TABLE games ADD COLUMN license TEXT;

ALTER TABLE puzzles ADD COLUMN external_id TEXT;
ALTER TABLE puzzles ADD COLUMN source_url TEXT;
ALTER TABLE puzzles ADD COLUMN license TEXT;
ALTER TABLE puzzles ADD COLUMN rating INTEGER;
ALTER TABLE puzzles ADD COLUMN retired_at TIMESTAMPTZ;
ALTER TABLE puzzles ADD COLUMN retired_classifier_version TEXT;

-- One row per bundled item, so the startup import is idempotent.
CREATE UNIQUE INDEX idx_puzzles_external_id ON puzzles (external_id) WHERE external_id IS NOT NULL;
-- Bundled puzzles are looked up by source (course, lichess) and theme.
CREATE INDEX idx_puzzles_source_active ON puzzles (source, active) WHERE user_id IS NULL;
