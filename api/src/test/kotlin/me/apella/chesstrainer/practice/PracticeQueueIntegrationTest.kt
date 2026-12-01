package me.apella.chesstrainer.practice

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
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
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, themes, solution_uci) VALUES (?, ?, ?, 'white', CAST(? AS jsonb), '[\"e2e4\"]')",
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
                .with(signedIn(username))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"movesTried": ["${if (solved) "e2e4" else "a2a3"}"], "hintsUsed": 0}"""),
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
                .perform(get("/api/sessions/today").with(signedIn(username)))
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
            .perform(get("/api/sessions/today").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.dueReviews").value(1))
            .andExpect(jsonPath("$.newPuzzles").value(1))
            .andExpect(jsonPath("$.puzzleIds[0]").value(failed.toString()))
            .andExpect(jsonPath("$.puzzleIds[1]").value(fresh.toString()))
            // The full puzzles come back in the same order, so the runner needs no extra fetch.
            .andExpect(jsonPath("$.puzzles[0].id").value(failed.toString()))
            .andExpect(jsonPath("$.puzzles[0].fen").exists())
            .andExpect(jsonPath("$.puzzles[1].id").value(fresh.toString()))
    }

    private fun schedule(
        puzzleId: UUID,
        userId: UUID,
    ): Pair<Int, Boolean> =
        jdbc.queryForObject(
            "SELECT box, due_at <= now() AS due FROM review_schedule WHERE puzzle_id = ? AND user_id = ?",
            { rs, _ -> rs.getInt("box") to rs.getBoolean("due") },
            puzzleId,
            userId,
        )

    @Test
    fun `Leitner boxes advance on solves, cap at 5, and reset to 1 on a fail across repeat attempts`() {
        val (userId, username) = newUser()
        val puzzle = newPuzzle(userId)

        attempt(puzzle, username, solved = false)
        assertEquals(1 to true, schedule(puzzle, userId)) // failed: box 1, due again now

        for (expectedBox in listOf(2, 3, 4, 5, 5)) {
            attempt(puzzle, username, solved = true)
            assertEquals(expectedBox to false, schedule(puzzle, userId)) // later interval
        }

        attempt(puzzle, username, solved = false)
        assertEquals(1 to true, schedule(puzzle, userId))
    }

    @Test
    fun `a focused queue draws only puzzles of the focus types`() {
        val (userId, username) = newUser()
        val dueFork = newPuzzle(userId, "missed_fork", "blunder")
        attempt(dueFork, username, solved = false)
        val dueOther = newPuzzle(userId, "conversion", "mistake")
        attempt(dueOther, username, solved = false)
        val newHanging = newPuzzle(userId, "hanging_piece", "blunder")
        newPuzzle(userId, "opening_error", "inaccuracy")

        mockMvc
            .perform(
                get("/api/sessions/today")
                    .with(signedIn(username))
                    .param("focus", "missed_fork,hanging_piece"),
            ).andExpect(status().isOk)
            .andExpect(jsonPath("$.focusTypes.length()").value(2))
            .andExpect(jsonPath("$.dueReviews").value(1))
            .andExpect(jsonPath("$.newPuzzles").value(1))
            .andExpect(jsonPath("$.puzzleIds.length()").value(2))
            .andExpect(jsonPath("$.puzzleIds[0]").value(dueFork.toString()))
            .andExpect(jsonPath("$.puzzleIds[1]").value(newHanging.toString()))
    }

    @Test
    fun `box distribution counts attempted puzzles per box`() {
        val (userId, username) = newUser()
        attempt(newPuzzle(userId), username, solved = false) // box 1
        attempt(newPuzzle(userId), username, solved = true) // box 2
        newPuzzle(userId) // never attempted: not in any box

        mockMvc
            .perform(get("/api/sessions/today").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.boxes.length()").value(5))
            .andExpect(jsonPath("$.boxes[0].box").value(1))
            .andExpect(jsonPath("$.boxes[0].count").value(1))
            .andExpect(jsonPath("$.boxes[1].count").value(1))
            .andExpect(jsonPath("$.boxes[2].count").value(0))
    }

    @Test
    fun `a recorded session appears in the history and starts the streak`() {
        val (_, username) = newUser()

        mockMvc
            .perform(
                post("/api/sessions")
                    .with(signedIn(username))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"puzzlesTotal": 4, "puzzlesSolved": 3, "focusTypes": ["missed_fork"], "durationMs": 60000}"""),
            ).andExpect(status().isCreated)
            .andExpect(jsonPath("$.successRate").value(75.0))
            .andExpect(jsonPath("$.focusTypes[0]").value("missed_fork"))

        mockMvc
            .perform(get("/api/sessions").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].puzzlesSolved").value(3))

        mockMvc
            .perform(get("/api/sessions/today").with(signedIn(username)))
            .andExpect(jsonPath("$.streakDays").value(1))
    }

    @Test
    fun `a session with more solved than total puzzles is rejected`() {
        val (_, username) = newUser()

        mockMvc
            .perform(
                post("/api/sessions")
                    .with(signedIn(username))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"puzzlesTotal": 2, "puzzlesSolved": 3, "focusTypes": []}"""),
            ).andExpect(status().isBadRequest)
    }
}
