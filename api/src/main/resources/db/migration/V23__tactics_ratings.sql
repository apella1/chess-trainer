-- Tactics ratings and calculation mode (ADR 0034, Phase 14).
-- Additive only: rating columns on puzzles (seeded for existing Lichess and own puzzles, with the
-- seed version recorded), the attempt's mode and line result, and two new tables for the
-- player's Glicko-2 ratings and their history. Existing attempts stay unrated (rated = false).

ALTER TABLE puzzles
    ADD COLUMN tactics_rating double precision,
    ADD COLUMN tactics_rd double precision,
    ADD COLUMN tactics_volatility double precision,
    ADD COLUMN tactics_rating_version text;

-- Lichess puzzles start from their published rating, deviation 80 (ADR 0034 §2).
UPDATE puzzles
SET tactics_rating = rating, tactics_rd = 80, tactics_volatility = 0.06,
    tactics_rating_version = 'glicko2-v1'
WHERE source = 'lichess' AND rating IS NOT NULL;

-- Own puzzles start from the difficulty prior: 1500 + 400 * log10(p / (1 - p)), p in [0.05, 0.95].
-- Must match tactics.TacticsRules.seedFromPrior.
UPDATE puzzles
SET tactics_rating = round((1500 + 400 * log(
        LEAST(GREATEST(COALESCE(difficulty_prior, 0.5), 0.05), 0.95)
        / (1 - LEAST(GREATEST(COALESCE(difficulty_prior, 0.5), 0.05), 0.95))))::numeric, 1),
    tactics_rd = 200, tactics_volatility = 0.06, tactics_rating_version = 'glicko2-v1'
WHERE source = 'own_game';

ALTER TABLE puzzle_attempts
    ADD COLUMN mode text NOT NULL DEFAULT 'move' CHECK (mode IN ('move', 'line')),
    ADD COLUMN line_result text CHECK (line_result IN ('correct', 'first_move', 'wrong')),
    ADD COLUMN rated boolean NOT NULL DEFAULT false;

CREATE TABLE tactics_ratings (
    account_id     uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    mode           text NOT NULL CHECK (mode IN ('move', 'line')),
    motif          text NOT NULL,
    rating         double precision NOT NULL,
    rd             double precision NOT NULL,
    volatility     double precision NOT NULL,
    attempts       integer NOT NULL DEFAULT 0,
    system_version text NOT NULL,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, mode, motif)
);

CREATE TABLE tactics_rating_history (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id           uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    attempt_id           uuid NOT NULL REFERENCES puzzle_attempts(id) ON DELETE CASCADE,
    mode                 text NOT NULL,
    motif                text NOT NULL,
    solved               boolean NOT NULL,
    rating_before        double precision NOT NULL,
    rating_after         double precision NOT NULL,
    rd_after             double precision NOT NULL,
    puzzle_rating_before double precision NOT NULL,
    puzzle_rating_after  double precision NOT NULL,
    system_version       text NOT NULL,
    created_at           timestamptz NOT NULL DEFAULT now(),
    UNIQUE (attempt_id, motif)
);

CREATE INDEX idx_tactics_rating_history_account ON tactics_rating_history (account_id, created_at);
