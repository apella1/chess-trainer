-- V12: keep analysis history and record which classifier produced it (F9, F20; plan decision 7).
--
-- Before V12 the worker deleted a game's previous analysis before re-analyzing it, and
-- reclassification left no version behind. From V12:
--   * every analysis adds a new analysis_runs row; old runs, evals, and mistakes are kept;
--   * analysis_runs.classifier_version records the classify.py version (NULL = before versioning);
--   * games.current_run_id points at the run readers should use (latest completed run).
-- Additive only: two nullable columns, two indexes, and a backfill of current_run_id.

ALTER TABLE analysis_runs
    ADD COLUMN classifier_version TEXT;

ALTER TABLE games
    ADD COLUMN current_run_id UUID REFERENCES analysis_runs (id) ON DELETE SET NULL;

-- Runs per game, newest first (current-run lookup, history).
CREATE INDEX idx_analysis_runs_game ON analysis_runs (game_id, created_at DESC);

-- Evals per run (readers now filter move_evals by run_id).
CREATE INDEX idx_move_evals_run ON move_evals (run_id);

-- Backfill: point each game at its latest completed run. Games without one stay NULL.
UPDATE games g
SET    current_run_id = r.id
FROM   (
    SELECT DISTINCT ON (game_id) id, game_id
    FROM   analysis_runs
    WHERE  status = 'done'
    ORDER  BY game_id, created_at DESC
) r
WHERE  r.game_id = g.id;
