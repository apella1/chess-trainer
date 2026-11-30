package me.apella.chesstrainer.puzzles

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/**
 * F16: a puzzle can be attempted more than once (spaced-repetition re-reviews), and each
 * attempt moves the Leitner schedule. F19: state conflicts are 409, not 500.
 */
class PuzzleAttemptIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private fun newUser(): Pair<UUID, String> {
        val id = UUID.randomUUID()
        val username = "attempt-$id"
        jdbc.update(
            "INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)",
            id,
            username,
            username,
        )
        return id to username
    }

    private fun attempt(
        puzzleId: UUID,
        username: String,
        solved: Boolean,
    ) = mockMvc.perform(
        post("/api/puzzles/$puzzleId/attempts")
            .with(signedIn(username))
            .contentType(MediaType.APPLICATION_JSON)
            .content("""{"solved": $solved, "movesTried": ["e2e4"], "hintsUsed": 0}"""),
    )

    @Test
    fun `repeat attempts are recorded and advance the Leitner box`() {
        val (userId, username) = newUser()
        val puzzleId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move) VALUES (?, ?, ?, 'white')",
            puzzleId,
            userId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzleId",
        )

        attempt(puzzleId, username, solved = true).andExpect(status().isOk)
        attempt(puzzleId, username, solved = true).andExpect(status().isOk)

        val attempts =
            jdbc.queryForObject(
                "SELECT count(*) FROM puzzle_attempts WHERE puzzle_id = ? AND user_id = ?",
                Int::class.java,
                puzzleId,
                userId,
            )
        val box =
            jdbc.queryForObject(
                "SELECT box FROM review_schedule WHERE puzzle_id = ? AND user_id = ?",
                Int::class.java,
                puzzleId,
                userId,
            )
        assertEquals(2, attempts)
        assertEquals(3, box) // new schedule starts at 1; two solves → 3
    }

    @Test
    fun `regenerating a review for an unanalyzed game is a 409 conflict`() {
        val (userId, username) = newUser()
        val gameId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn) VALUES (?, ?, ?, '*')",
            gameId,
            userId,
            "ext-$gameId",
        )

        mockMvc
            .perform(post("/api/games/$gameId/review/regenerate").with(signedIn(username)))
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.status").value(409))
            .andExpect(jsonPath("$.error").value("Conflict"))
    }
}
