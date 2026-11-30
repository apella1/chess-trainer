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
            WHERE rs.user_id = :userId AND rs.due_at <= now() AND p.active = true
              AND rs.last_result IS NOT NULL
            ORDER BY rs.box ASC, rs.due_at ASC
            LIMIT :limit
        """,
        nativeQuery = true,
    )
    fun findDue(
        @Param("userId") userId: UUID,
        @Param("limit") limit: Int,
    ): List<ReviewScheduleEntity>

    fun findByPuzzleIdAndUserId(
        puzzleId: UUID,
        userId: UUID,
    ): ReviewScheduleEntity?
}

@Repository
interface PracticeSessionRepository : JpaRepository<PracticeSessionEntity, UUID> {
    fun findFirstByUserIdOrderByStartedAtDesc(userId: UUID): PracticeSessionEntity?

    @Query(
        "SELECT s FROM PracticeSessionEntity s WHERE s.userId = :userId AND s.startedAt >= :since ORDER BY s.startedAt DESC",
    )
    fun findByUserIdSince(
        @Param("userId") userId: UUID,
        @Param("since") since: Instant,
    ): List<PracticeSessionEntity>
}
