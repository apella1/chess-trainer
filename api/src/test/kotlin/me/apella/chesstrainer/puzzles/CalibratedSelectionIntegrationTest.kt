package me.apella.chesstrainer.puzzles

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/**
 * Phase 6b acceptance: new-puzzle selection moves toward the 70–80% band (ADR 0015), through
 * the real SQL ordering, at both band edges.
 */
class CalibratedSelectionIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private val mapper = JsonMapper()

    private val candidatePriors = listOf(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9)

    private fun puzzle(
        userId: UUID,
        type: String,
        prior: Double?,
        createdMinutesAgo: Int = 0,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, themes, difficulty_prior, created_at) " +
                "VALUES (?, ?, ?, 'white', CAST(? AS jsonb), ?, now() - make_interval(mins => ?))",
            id,
            userId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $id",
            """["$type", "blunder"]""",
            prior,
            createdMinutesAgo,
        )
        return id
    }

    /**
     * A user with [solved] of 20 recent attempts solved, on "history" puzzles (prior 0.5), plus
     * one unattempted candidate per prior in [candidatePriors], of a type never attempted.
     */
    private fun userWithHistory(solved: Int): Pair<String, Map<String, Double>> {
        val userId = UUID.randomUUID()
        val username = "calib-$userId"
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", userId, username, username)
        repeat(CALIBRATION_WINDOW) { i ->
            val pid = puzzle(userId, "history", 0.5)
            jdbc.update(
                "INSERT INTO puzzle_attempts (puzzle_id, user_id, solved, attempted_at) VALUES (?, ?, ?, now() - make_interval(mins => ?))",
                pid,
                userId,
                i < solved,
                i + 1,
            )
        }
        // Newest-first ordering would pick the 0.9 candidate; calibration must override it.
        val candidates =
            candidatePriors.withIndex().associate { (i, prior) ->
                puzzle(userId, "candidate", prior, createdMinutesAgo = 100 - i).toString() to prior
            }
        return username to candidates
    }

    private fun today(username: String): JsonNode =
        mapper.readTree(
            mockMvc
                .perform(get("/api/sessions/today").param("username", username))
                .andExpect(status().isOk)
                .andReturn()
                .response.contentAsString,
        )

    /** Prior of the first new puzzle in today's queue, with the calibration it reported. */
    private fun firstNewPick(solved: Int): Triple<Double, JsonNode, Double> {
        val (username, candidates) = userWithHistory(solved)
        val body = today(username)
        val firstNew = body["puzzles"].values().map { it["id"].asString() }.first { it in candidates }
        val next = mapper.readTree(mockMvc.perform(get("/api/puzzles/next").param("username", username)).andReturn().response.contentAsString)
        assertEquals(firstNew, next["id"].asString(), "/next must use the same calibration")
        val calibration = body["calibration"]
        return Triple(candidates.getValue(firstNew), calibration, calibration["level"].asDouble())
    }

    @Test
    fun `below the band the first new puzzle is easier than the recent level`() {
        val (picked, calibration, level) = firstNewPick(solved = 13) // 65%
        assertEquals(0.65, calibration["recentSuccessRate"].asDouble(), 1e-9)
        assertTrue(calibration["targetDifficulty"].asDouble() < level)
        assertTrue(picked < level, "picked $picked, level $level")
    }

    @Test
    fun `above the band the first new puzzle is harder than the recent level`() {
        val (picked, calibration, level) = firstNewPick(solved = 17) // 85%
        assertTrue(calibration["targetDifficulty"].asDouble() > level)
        assertTrue(picked > level, "picked $picked, level $level")
    }

    @Test
    fun `inside the band the first new puzzle stays nearest the recent level`() {
        for (solved in listOf(14, 16)) { // 70% and 80%: the band edges are inside the band
            val (picked, calibration, level) = firstNewPick(solved)
            assertEquals(level, calibration["targetDifficulty"].asDouble(), 1e-9)
            val nearest = candidatePriors.minBy { kotlin.math.abs(it - level) }
            assertEquals(nearest, picked, 1e-9)
        }
    }

    @Test
    fun `without enough attempts the newest puzzle comes first`() {
        val userId = UUID.randomUUID()
        val username = "calib-new-$userId"
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", userId, username, username)
        puzzle(userId, "candidate", 0.1, createdMinutesAgo = 10)
        val newest = puzzle(userId, "candidate", 0.9, createdMinutesAgo = 1)

        val body = today(username)
        assertTrue(body["calibration"]["targetDifficulty"].isNull)
        assertEquals(newest.toString(), body["puzzles"][0]["id"].asString())
    }
}
