package me.apella.chesstrainer.reviews

import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.util.UUID

@Repository
interface ReviewRepository : JpaRepository<ReviewEntity, UUID> {
    /**
     * Latest review that has content. Rows with no review content (left by Ollama outages before
     * F26) are not reviews and are ignored.
     */
    @Query(
        value = """
        SELECT * FROM game_reviews
        WHERE game_id = :gameId
          AND review_json IS NOT NULL
          AND review_json NOT IN ('null'::jsonb, '{}'::jsonb)
        ORDER BY created_at DESC
        LIMIT 1
        """,
        nativeQuery = true,
    )
    fun findLatestWithContent(
        @Param("gameId") gameId: UUID,
    ): ReviewEntity?
}
