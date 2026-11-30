package me.apella.chesstrainer.practice

import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.time.Instant
import java.util.UUID

@Repository
interface ReviewScheduleRepository : JpaRepository<ReviewScheduleEntity, ReviewScheduleId> {
    /**
     * Puzzles due for review now, ordered by box ascending (lowest box = most urgent).
     * Capped at limit. Only attempted puzzles count: the daily queue creates schedule rows for
     * the new puzzles it hands out, and those stay "new" until they are attempted.
     */
    @Query(
        value = """
            SELECT rs.* FROM review_schedule rs
            JOIN puzzles p ON p.id = rs.puzzle_id
            WHERE rs.account_id = :accountId AND p.user_id = :playerId
              AND rs.due_at <= now() AND p.active = true
              AND rs.last_result IS NOT NULL
              AND (:anyType = true OR EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(p.themes) AS t(theme) WHERE t.theme IN (:types)
              ))
              AND (CAST(:tag AS text) IS NULL OR EXISTS (
                SELECT 1 FROM mistakes m WHERE m.id = p.source_mistake_id AND CAST(:tag AS text) = ANY(m.tags)
              ))
              AND (CAST(:gameId AS uuid) IS NULL OR EXISTS (
                SELECT 1 FROM mistakes mg WHERE mg.id = p.source_mistake_id AND mg.game_id = CAST(:gameId AS uuid)
              ))
            ORDER BY rs.box ASC, rs.due_at ASC
            LIMIT :limit
        """,
        nativeQuery = true,
    )
    fun findDue(
        @Param("accountId") accountId: UUID,
        @Param("playerId") playerId: UUID,
        @Param("limit") limit: Int,
        @Param("anyType") anyType: Boolean,
        @Param("types") types: List<String>,
        @Param("tag") tag: String?,
        @Param("gameId") gameId: UUID?,
    ): List<ReviewScheduleEntity>

    /** Attempted, active puzzles per Leitner box. Boxes with no puzzles are absent. */
    @Query(
        value = """
            SELECT rs.box AS box, count(*) AS count FROM review_schedule rs
            JOIN puzzles p ON p.id = rs.puzzle_id
            WHERE rs.account_id = :accountId AND p.user_id = :playerId AND p.active = true
              AND rs.last_result IS NOT NULL
            GROUP BY rs.box
        """,
        nativeQuery = true,
    )
    fun countByBox(
        @Param("accountId") accountId: UUID,
        @Param("playerId") playerId: UUID,
    ): List<BoxCountRow>

    fun findByPuzzleIdAndAccountId(
        puzzleId: UUID,
        accountId: UUID,
    ): ReviewScheduleEntity?
}

@Repository
interface PracticeSessionRepository : JpaRepository<PracticeSessionEntity, UUID> {
    @Query(
        "SELECT s FROM PracticeSessionEntity s WHERE s.accountId = :accountId AND s.startedAt >= :since ORDER BY s.startedAt DESC",
    )
    fun findByAccountIdSince(
        @Param("accountId") accountId: UUID,
        @Param("since") since: Instant,
    ): List<PracticeSessionEntity>

    /** Distinct UTC days (ISO `yyyy-mm-dd`, newest first) with a session of at least one puzzle. */
    @Query(
        value = """
            SELECT DISTINCT to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day
            FROM practice_sessions
            WHERE account_id = :accountId AND puzzles_total > 0 AND started_at >= :since
            ORDER BY day DESC
        """,
        nativeQuery = true,
    )
    fun findPracticeDays(
        @Param("accountId") accountId: UUID,
        @Param("since") since: Instant,
    ): List<String>
}

interface BoxCountRow {
    val box: Int
    val count: Long
}
