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

/** Phase 6b timed drills: the tag filter, and the server-enforced time limit. */
class DrillIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private fun newUser(): Pair<UUID, String> {
        val id = UUID.randomUUID()
        val username = "drill-$id"
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", id, username, username)
        return id to username
    }

    /** A puzzle whose source mistake carries [tags] (the mistake → eval → move → game chain). */
    private fun puzzleWithMistakeTags(
        userId: UUID,
        vararg tags: String,
    ): UUID {
        val gameId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color) VALUES (?, ?, ?, '*', 'white')",
            gameId,
            userId,
            "ext-$gameId",
        )
        val moveId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after) VALUES (?, ?, 1, 'white', 'e4', 'a', 'b')",
            moveId,
            gameId,
        )
        val runId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status) VALUES (?, ?, 'sf', 5, 3, 'done')",
            runId,
            gameId,
        )
        val evalId = UUID.randomUUID()
        jdbc.update("INSERT INTO move_evals (id, run_id, move_id) VALUES (?, ?, ?)", evalId, runId, moveId)
        val mistakeId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO mistakes (id, game_id, user_id, move_eval_id, kind, type, tags) VALUES (?, ?, ?, ?, 'mistake', 'hanging_piece', ?)",
            mistakeId,
            gameId,
            userId,
            evalId,
            tags as Array<*>,
        )
        val puzzleId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, source_mistake_id, fen, side_to_move, themes, solution_uci) " +
                "VALUES (?, ?, ?, ?, 'white', CAST('[\"hanging_piece\", \"blunder\"]' AS jsonb), '[\"e2e4\"]')",
            puzzleId,
            userId,
            mistakeId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzleId",
        )
        return puzzleId
    }

    private fun attempt(
        puzzleId: UUID,
        username: String,
        body: String,
    ) = mockMvc.perform(
        post("/api/puzzles/$puzzleId/attempts")
            .with(signedIn(username))
            .contentType(MediaType.APPLICATION_JSON)
            .content(body),
    )

    private fun storedSolved(puzzleId: UUID): Boolean =
        jdbc.queryForObject("SELECT solved FROM puzzle_attempts WHERE puzzle_id = ?", Boolean::class.java, puzzleId)!!

    private fun storedTimeMs(puzzleId: UUID): Int =
        jdbc.queryForObject("SELECT time_ms FROM puzzle_attempts WHERE puzzle_id = ?", Int::class.java, puzzleId)!!

    private fun box(puzzleId: UUID): Int =
        jdbc.queryForObject("SELECT box FROM review_schedule WHERE puzzle_id = ?", Int::class.java, puzzleId)!!

    @Test
    fun `a tag drill draws only puzzles whose source mistake has the tag`() {
        val (userId, username) = newUser()
        val dueTagged = puzzleWithMistakeTags(userId, "time_pressure")
        attempt(dueTagged, username, """{"movesTried": ["a2a3"], "hintsUsed": 0}""").andExpect(status().isOk)
        val dueUntagged = puzzleWithMistakeTags(userId)
        attempt(dueUntagged, username, """{"movesTried": ["a2a3"], "hintsUsed": 0}""").andExpect(status().isOk)
        val newTagged = puzzleWithMistakeTags(userId, "rating_characteristic", "time_pressure")
        puzzleWithMistakeTags(userId, "rating_characteristic")

        mockMvc
            .perform(get("/api/sessions/today").with(signedIn(username)).param("tag", "time_pressure"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.tag").value("time_pressure"))
            .andExpect(jsonPath("$.dueReviews").value(1))
            .andExpect(jsonPath("$.newPuzzles").value(1))
            .andExpect(jsonPath("$.puzzleIds.length()").value(2))
            .andExpect(jsonPath("$.puzzleIds[0]").value(dueTagged.toString()))
            .andExpect(jsonPath("$.puzzleIds[1]").value(newTagged.toString()))
    }

    @Test
    fun `an answer within the limit is solved and its response time is stored`() {
        val (userId, username) = newUser()
        val puzzle = puzzleWithMistakeTags(userId, "time_pressure")

        attempt(puzzle, username, """{"movesTried": ["e2e4"], "timeMs": 12000, "timeLimitMs": 20000, "hintsUsed": 0}""")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.solved").value(true))

        assertEquals(true, storedSolved(puzzle))
        assertEquals(12000, storedTimeMs(puzzle))
        assertEquals(2, box(puzzle))
    }

    @Test
    fun `a correct answer after the limit is stored as a failure`() {
        val (userId, username) = newUser()
        val puzzle = puzzleWithMistakeTags(userId, "time_pressure")

        attempt(puzzle, username, """{"movesTried": ["e2e4"], "timeMs": 20001, "timeLimitMs": 20000, "hintsUsed": 0}""")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.solved").value(false))

        assertEquals(false, storedSolved(puzzle))
        assertEquals(20001, storedTimeMs(puzzle))
        assertEquals(1, box(puzzle)) // a timeout fails the Leitner schedule too
    }

    @Test
    fun `a timed attempt without a response time is a failure`() {
        val (userId, username) = newUser()
        val puzzle = puzzleWithMistakeTags(userId)

        attempt(puzzle, username, """{"movesTried": ["e2e4"], "timeLimitMs": 20000, "hintsUsed": 0}""")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.solved").value(false))
    }

    @Test
    fun `a non-positive limit is rejected`() {
        val (userId, username) = newUser()
        val puzzle = puzzleWithMistakeTags(userId)

        attempt(puzzle, username, """{"movesTried": ["e2e4"], "timeMs": 10, "timeLimitMs": 0, "hintsUsed": 0}""")
            .andExpect(status().isBadRequest)
    }
}
