package me.apella.chesstrainer.puzzles

import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.util.UUID

@Repository
interface PuzzleRepository : JpaRepository<PuzzleEntity, UUID> {
    /**
     * Distinct themes across all active puzzles from a user's games (never the bundled ones).
     * Uses a native query to unnest the JSONB array.
     */
    @Query(
        value = """
            SELECT DISTINCT jsonb_array_elements_text(themes) as theme
            FROM puzzles
            WHERE active = true AND source = 'own_game' AND (user_id = :userId OR user_id IS NULL)
            ORDER BY theme
        """,
        nativeQuery = true,
    )
    fun findThemesByUserId(
        @Param("userId") userId: UUID,
    ): List<String>

    /**
     * Where each puzzle came from: the game and the ply of the source mistake, or the game and
     * ply a player-made puzzle records (ADR 0036). Puzzles with neither are absent.
     */
    @Query(
        value = """
            SELECT p.id AS puzzleId, m.game_id AS gameId, mv.ply AS ply
            FROM puzzles p
            JOIN mistakes m ON m.id = p.source_mistake_id
            JOIN move_evals me ON me.id = m.move_eval_id
            JOIN moves mv ON mv.id = me.move_id
            WHERE p.id IN (:ids)
            UNION ALL
            SELECT p.id, p.source_game_id, p.source_ply
            FROM puzzles p
            WHERE p.id IN (:ids) AND p.source_mistake_id IS NULL AND p.source_game_id IS NOT NULL AND p.source_ply IS NOT NULL
        """,
        nativeQuery = true,
    )
    fun findSources(
        @Param("ids") ids: Collection<UUID>,
    ): List<PuzzleSourceRow>

    /**
     * New (never attempted) puzzles, optionally limited to puzzles whose type is any of [types]
     * (anyType = true ignores [types]) and to puzzles whose source mistake carries [tag].
     *
     * With calibrate = true, they are ordered by distance from [target] using the effective
     * difficulty of ADR 0015: (prior * k + failures on the type) / (k + attempts on the type).
     * This must match [effectiveDifficulty]. Ties, and all rows when not calibrating, go newest
     * first. With rated = true (ADR 0034 §6), the distance from the motif rating (else [overall])
     * plus [offset] comes first; unseeded puzzles use the seed of TacticsRules.seedFromPrior.
     */
    @Query(
        value = """
            WITH type_stats AS (
                SELECT pa.themes->>0 AS type,
                       count(*) AS attempts,
                       count(*) FILTER (WHERE NOT a.solved) AS failures
                FROM puzzle_attempts a JOIN puzzles pa ON pa.id = a.puzzle_id
                WHERE a.account_id = :accountId AND pa.source = 'own_game'
                GROUP BY pa.themes->>0
            )
            SELECT p.* FROM puzzles p
            LEFT JOIN type_stats ts ON ts.type = p.themes->>0
            LEFT JOIN tactics_ratings tr ON tr.account_id = :accountId AND tr.mode = 'move'
                AND tr.motif = p.themes->>0 AND tr.attempts >= :minMotif
            WHERE p.active = true
              AND p.source = 'own_game'  -- course and Lichess puzzles live in Training (ADR 0024)
              AND (p.user_id = :playerId OR p.user_id IS NULL)
              AND (:anyType = true OR EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(p.themes) AS t(theme) WHERE t.theme IN (:types)
              ))
              AND (CAST(:tag AS text) IS NULL OR EXISTS (
                SELECT 1 FROM mistakes m WHERE m.id = p.source_mistake_id AND CAST(:tag AS text) = ANY(m.tags)
              ))
              AND (CAST(:gameId AS uuid) IS NULL OR EXISTS (
                SELECT 1 FROM mistakes mg WHERE mg.id = p.source_mistake_id AND mg.game_id = CAST(:gameId AS uuid)
              ))
              AND p.id NOT IN (
                SELECT a.puzzle_id FROM puzzle_attempts a WHERE a.account_id = :accountId
              )
            ORDER BY
              CASE WHEN :rated THEN
                abs(COALESCE(p.tactics_rating, round((1500 + 400 * log(
                      LEAST(GREATEST(COALESCE(p.difficulty_prior, 0.5), 0.05), 0.95)
                      / (1 - LEAST(GREATEST(COALESCE(p.difficulty_prior, 0.5), 0.05), 0.95))))::numeric, 1))
                    - (COALESCE(tr.rating, :overall) + :offset))
              END ASC,
              CASE WHEN :calibrate THEN
                abs((COALESCE(p.difficulty_prior, :defaultPrior) * :k + COALESCE(ts.failures, 0))
                    / (:k + COALESCE(ts.attempts, 0)) - :target)
              END ASC,
              p.created_at DESC
        """,
        nativeQuery = true,
    )
    fun findNewPuzzles(
        @Param("accountId") accountId: UUID,
        @Param("playerId") playerId: UUID,
        @Param("anyType") anyType: Boolean,
        @Param("types") types: List<String>,
        @Param("tag") tag: String?,
        @Param("gameId") gameId: UUID?,
        @Param("calibrate") calibrate: Boolean,
        @Param("rated") rated: Boolean,
        @Param("overall") overall: Double,
        @Param("offset") offset: Double,
        @Param("minMotif") minMotif: Int,
        @Param("target") target: Double,
        @Param("k") k: Double,
        @Param("defaultPrior") defaultPrior: Double,
        pageable: Pageable,
    ): List<PuzzleEntity>
}

interface PuzzleSourceRow {
    val puzzleId: UUID
    val gameId: UUID
    val ply: Int
}

/** Puzzles as DTOs, each with its source game and ply when it has one. */
fun PuzzleRepository.toDtos(puzzles: List<PuzzleEntity>): List<PuzzleDto> {
    val ids = puzzles.mapNotNull { it.id }
    val sources = if (ids.isEmpty()) emptyMap() else findSources(ids).associateBy { it.puzzleId }
    return puzzles.map { it.toDto(sources[it.id]) }
}

@Repository
interface PuzzleAttemptRepository : JpaRepository<PuzzleAttemptEntity, UUID> {
    fun existsByPuzzleIdAndAccountId(
        puzzleId: UUID,
        accountId: UUID,
    ): Boolean
}
