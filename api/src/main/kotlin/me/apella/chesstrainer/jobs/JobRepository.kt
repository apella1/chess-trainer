package me.apella.chesstrainer.jobs

import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.util.UUID

@Repository
interface JobRepository : JpaRepository<JobEntity, UUID> {
    /**
     * Count jobs grouped by status and kind.
     * Returns rows of [status, kind, count].
     */
    @Query(
        // Pending review jobs not requested on demand (queued automatically before ADR 0014) are
        // never claimed, so they are not reported as pending work.
        value = """
        SELECT j.status, j.kind, COUNT(*)
        FROM analysis_jobs j
        WHERE j.user_id IN (:userIds)
          AND NOT (j.kind = 'review_game' AND j.status = 'pending'
                   AND COALESCE(j.payload->>'on_demand', '') <> 'true')
        GROUP BY j.status, j.kind
        """,
        nativeQuery = true,
    )
    fun countByStatusAndKind(
        @Param("userIds") userIds: Collection<UUID>,
    ): List<Array<Any>>

    /** True if an on-demand review job for the game is pending or running (ADR 0014). */
    @Query(
        value = """
        SELECT EXISTS (
            SELECT 1 FROM analysis_jobs
            WHERE game_id = :gameId AND kind = 'review_game'
              AND status IN ('pending', 'running')
              AND payload->>'on_demand' = 'true'
        )
        """,
        nativeQuery = true,
    )
    fun hasActiveReviewRequest(
        @Param("gameId") gameId: UUID,
    ): Boolean

    /** The pending or running on-demand review job for the game, if any (ADR 0020). */
    @Query(
        value = """
        SELECT id FROM analysis_jobs
        WHERE game_id = :gameId AND kind = 'review_game'
          AND status IN ('pending', 'running')
          AND payload->>'on_demand' = 'true'
        ORDER BY created_at
        LIMIT 1
        """,
        nativeQuery = true,
    )
    fun findActiveReviewJobId(
        @Param("gameId") gameId: UUID,
    ): UUID?

    /**
     * Check if an analyze_game job already exists for a game.
     * Used by sync to avoid enqueuing duplicate jobs.
     */
    fun existsByGameIdAndKind(
        gameId: UUID,
        kind: String,
    ): Boolean

    /** Failed jobs, newest first, optionally of one kind (ADR 0016). */
    @Query(
        "SELECT j FROM JobEntity j WHERE j.status = 'failed' AND j.userId IN :userIds AND (:kind IS NULL OR j.kind = :kind) " +
            "ORDER BY COALESCE(j.finishedAt, j.createdAt) DESC, j.id",
    )
    fun findFailed(
        @Param("userIds") userIds: Collection<UUID>,
        @Param("kind") kind: String?,
        pageable: Pageable,
    ): Page<JobEntity>

    /**
     * Get job counts grouped by status and kind.
     */
    fun getSummary(userIds: Collection<UUID>): List<Array<Any>> = countByStatusAndKind(userIds)
}
