package me.apella.chesstrainer.practice

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import java.util.UUID

/**
 * F14 follow-through: puzzles deactivated because they came from opponent moves
 * (active = false) must not reappear in the spaced-repetition queue.
 */
class ReviewScheduleRepositoryTest : IntegrationTestBase() {
    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var reviewScheduleRepository: ReviewScheduleRepository

    private fun insertPuzzle(
        userId: UUID,
        accountId: UUID,
        active: Boolean,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, active) VALUES (?, ?, ?, 'white', ?)",
            id,
            userId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $id",
            active,
        )
        jdbc.update(
            "INSERT INTO review_schedule (puzzle_id, user_id, account_id, box, due_at, last_result) " +
                "VALUES (?, ?, ?, 1, now() - interval '1 hour', false)",
            id,
            userId,
            accountId,
        )
        return id
    }

    @Test
    fun `findDue excludes inactive puzzles`() {
        val userId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)",
            userId,
            "due-test-$userId",
            "Due Test",
        )
        val accountId = UUID.randomUUID()
        jdbc.update("INSERT INTO accounts (id, email, password_hash, display_name) VALUES (?, ?, 'x', 'Due')", accountId, "due-$accountId@test.local")
        val active = insertPuzzle(userId, accountId, active = true)
        insertPuzzle(userId, accountId, active = false)

        val due = reviewScheduleRepository.findDue(accountId, userId, 10, true, listOf(""), null, null).map { it.puzzleId }

        assertEquals(listOf(active), due)
    }
}
