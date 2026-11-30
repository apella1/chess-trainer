package me.apella.chesstrainer.practice

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/**
 * Phase 6a: the daily practice queue (`GET /api/sessions/today`).
 */
class PracticeQueueIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private fun newUser(): Pair<UUID, String> {
        val id = UUID.randomUUID()
        val username = "queue-$id"
        jdbc.update(
            "INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)",
            id,
            username,
            username,
        )
        return id to username
    }

    private fun newPuzzle(
        userId: UUID,
        vararg themes: String,
    ): UUID {
        val id = UUID.randomUUID()
        val themesJson = themes.joinToString(",", "[", "]") { "\"$it\"" }
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, themes) VALUES (?, ?, ?, 'white', CAST(? AS jsonb))",
            id,
            userId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $id",
            themesJson,
        )
        return id
    }

    private fun attempt(
        puzzleId: UUID,
        username: String,
        solved: Boolean,
    ) = mockMvc
        .perform(
            post("/api/puzzles/$puzzleId/attempts")
                .param("username", username)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"solved": $solved, "movesTried": ["e2e4"], "hintsUsed": 0}"""),
        ).andExpect(status().isOk)

    @Test
    fun `puzzles handed out but never attempted are not counted as due reviews`() {
        val (userId, username) = newUser()
        newPuzzle(userId)
        newPuzzle(userId)

        // The first call creates box-1 schedule rows for the new puzzles; the second must still
        // see them as new, not as due reviews.
        repeat(2) {
            mockMvc
                .perform(get("/api/sessions/today").param("username", username))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.dueReviews").value(0))
                .andExpect(jsonPath("$.newPuzzles").value(2))
        }
    }

    @Test
    fun `due reviews come before new puzzles`() {
        val (userId, username) = newUser()
        val failed = newPuzzle(userId)
        attempt(failed, username, solved = false) // box 1, due now
        val fresh = newPuzzle(userId)

        mockMvc
            .perform(get("/api/sessions/today").param("username", username))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.dueReviews").value(1))
            .andExpect(jsonPath("$.newPuzzles").value(1))
            .andExpect(jsonPath("$.puzzleIds[0]").value(failed.toString()))
            .andExpect(jsonPath("$.puzzleIds[1]").value(fresh.toString()))
    }
}
