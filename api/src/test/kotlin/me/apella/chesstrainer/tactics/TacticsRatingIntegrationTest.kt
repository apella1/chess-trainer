package me.apella.chesstrainer.tactics

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.AfterEach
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

/** ADR 0034: tactics ratings, which attempts count, calculation mode, and rating-targeted selection. */
class TacticsRatingIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    /** Bundled-source fixtures would skew TrainingIntegrationTest's counts of the real content. */
    @AfterEach
    fun removeBundledFixtures() {
        jdbc.update("DELETE FROM puzzles WHERE external_id LIKE 'test:%'")
    }

    private fun user(): Pair<UUID, String> {
        val name = "tactics-${UUID.randomUUID()}"
        signedIn(name)
        val userId = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!!
        return userId to name
    }

    private fun accountOf(userId: UUID) =
        jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)!!

    /** An own puzzle of [userId]; [rating] null leaves it unseeded. */
    private fun ownPuzzle(
        userId: UUID,
        type: String = "hanging_piece",
        rating: Double? = 1500.0,
        prior: Double? = null,
        solution: String = "[\"e2e4\"]",
    ): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO puzzles (id, user_id, fen, side_to_move, solution_uci, themes, difficulty_prior,
                tactics_rating, tactics_rd, tactics_volatility)
            VALUES (?, ?, ?, 'white', CAST(? AS jsonb), CAST(? AS jsonb), ?, ?, ?, ?)
            """,
            id,
            userId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $id",
            solution,
            "[\"$type\"]",
            prior,
            rating,
            rating?.let { OWN_SEED_RD },
            rating?.let { INITIAL_VOLATILITY },
        )
        return id
    }

    private fun lichessPuzzle(rating: Int = 1400): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO puzzles (id, external_id, fen, side_to_move, solution_uci, themes, source, license, rating,
                tactics_rating, tactics_rd, tactics_volatility)
            VALUES (?, ?, ?, 'white', '["e2e4", "e7e5", "g1f3"]', '["mate-in-two"]', 'lichess', 'CC0-1.0', ?, ?, 80, 0.06)
            """,
            id,
            "test:lichess-$id",
            "8/8/8/8/8/8/8/K6k w - - 0 1 $id",
            rating,
            rating.toDouble(),
        )
        return id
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

    private fun puzzleRating(id: UUID) = jdbc.queryForObject("SELECT tactics_rating FROM puzzles WHERE id = ?", Double::class.java, id)!!

    @Test
    fun `a solve raises the player and lowers the puzzle, with history and versions`() {
        val (userId, name) = user()
        val solvedId = ownPuzzle(userId)
        val missedId = ownPuzzle(userId)

        attempt(solvedId, name, """{"movesTried": ["e2e4"]}""")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.rating.before").value(1500))
            .andExpect(jsonPath("$.rating.motif").value("hanging_piece"))
            .andExpect(jsonPath("$.rating.provisional").value(true))
            .andExpect(jsonPath("$.rating.puzzleRating").value(1500))
        assertTrue(puzzleRating(solvedId) < 1500.0)

        attempt(missedId, name, """{"movesTried": ["a2a3"]}""").andExpect(status().isOk)
        assertTrue(puzzleRating(missedId) > 1500.0)

        val account = accountOf(userId)
        val rows =
            jdbc.queryForList(
                "SELECT motif, attempts, system_version FROM tactics_ratings WHERE account_id = ? AND mode = 'move' ORDER BY motif",
                account,
            )
        assertEquals(listOf("*", "hanging_piece"), rows.map { it["motif"] })
        assertTrue(rows.all { it["attempts"] == 2 && it["system_version"] == RATING_SYSTEM_VERSION })
        assertEquals(4, jdbc.queryForObject("SELECT count(*) FROM tactics_rating_history WHERE account_id = ?", Int::class.java, account))
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM puzzle_attempts WHERE account_id = ? AND rated", Int::class.java, account))

        mockMvc
            .perform(get("/api/tactics/rating").with(signedIn(name)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.systemVersion").value(RATING_SYSTEM_VERSION))
            .andExpect(jsonPath("$.ratings.length()").value(2))
            .andExpect(jsonPath("$.history.length()").value(4))
            .andExpect(jsonPath("$.history[0].solved").value(true))
    }

    @Test
    fun `hints, timed drills, repeat attempts, and course positions do not count`() {
        val (userId, name) = user()
        val hinted = ownPuzzle(userId)
        val timed = ownPuzzle(userId)
        val repeated = ownPuzzle(userId)
        val course = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO puzzles (id, external_id, fen, side_to_move, solution_uci, themes, source)
            VALUES (?, ?, ?, 'white', '["e2e4"]', '["course"]', 'course')
            """,
            course,
            "test:course-$course",
            "8/8/8/8/8/8/8/K6k w - - 0 1 $course",
        )

        attempt(hinted, name, """{"movesTried": ["e2e4"], "hintsUsed": 1}""").andExpect(jsonPath("$.rating").doesNotExist())
        attempt(timed, name, """{"movesTried": ["e2e4"], "timeMs": 1000, "timeLimitMs": 5000}""")
            .andExpect(jsonPath("$.solved").value(true))
            .andExpect(jsonPath("$.rating").doesNotExist())
        attempt(repeated, name, """{"movesTried": ["e2e4"]}""").andExpect(jsonPath("$.rating.before").value(1500))
        attempt(repeated, name, """{"movesTried": ["e2e4"]}""").andExpect(jsonPath("$.rating").doesNotExist())
        attempt(course, name, """{"movesTried": ["e2e4"]}""").andExpect(jsonPath("$.rating").doesNotExist())

        val account = accountOf(userId)
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM puzzle_attempts WHERE account_id = ? AND rated", Int::class.java, account))
        assertEquals(1500.0, puzzleRating(hinted))
        assertEquals(1500.0, puzzleRating(timed))
    }

    @Test
    fun `calculation mode judges the whole line and is rated separately`() {
        val (userId, name) = user()
        val puzzle = lichessPuzzle()
        val second = lichessPuzzle()
        val third = lichessPuzzle()

        attempt(puzzle, name, """{"mode": "line", "movesTried": ["e2e4", "e7e5", "f1c4"]}""")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.solved").value(false))
            .andExpect(jsonPath("$.mode").value("line"))
            .andExpect(jsonPath("$.lineResult").value("first_move"))
            .andExpect(jsonPath("$.differsAt").value(2))
            .andExpect(jsonPath("$.rating.mode").value("line"))
            // A Lichess theme's motif is its first mistake type.
            .andExpect(jsonPath("$.rating.motif").value("missed_mate"))
        // Line attempts never move the puzzle's rating.
        assertEquals(1400.0, puzzleRating(puzzle))

        attempt(second, name, """{"mode": "line", "movesTried": ["e2e4", "e7e5", "g1f3"]}""")
            .andExpect(jsonPath("$.solved").value(true))
            .andExpect(jsonPath("$.lineResult").value("correct"))
            .andExpect(jsonPath("$.differsAt").doesNotExist())
        attempt(third, name, """{"mode": "line", "movesTried": ["d2d4"]}""").andExpect(jsonPath("$.lineResult").value("wrong"))

        // The same puzzle can still be rated once in find-the-move mode.
        attempt(puzzle, name, """{"movesTried": ["e2e4"]}""")
            .andExpect(jsonPath("$.solved").value(true))
            .andExpect(jsonPath("$.rating.mode").value("move"))

        val account = accountOf(userId)
        val modes =
            jdbc.queryForList(
                "SELECT mode, attempts FROM tactics_ratings WHERE account_id = ? AND motif = '*' ORDER BY mode",
                account,
            )
        assertEquals(listOf(mapOf("mode" to "line", "attempts" to 3), mapOf("mode" to "move", "attempts" to 1)), modes)

        // A one-move puzzle has no line to calculate.
        attempt(ownPuzzle(userId), name, """{"mode": "line", "movesTried": ["e2e4"]}""").andExpect(status().isBadRequest)
        attempt(puzzle, name, """{"mode": "sideways", "movesTried": ["e2e4"]}""").andExpect(status().isBadRequest)
    }

    @Test
    fun `an unseeded own puzzle is seeded from its prior when rated`() {
        val (userId, name) = user()
        val puzzle = ownPuzzle(userId, rating = null, prior = 0.8)
        // Shown with its seed before it is stored.
        mockMvc.perform(get("/api/puzzles/next").with(signedIn(name))).andExpect(jsonPath("$.tacticsRating").value(1741))
        attempt(puzzle, name, """{"movesTried": ["e2e4"]}""").andExpect(jsonPath("$.rating.puzzleRating").value(1741))
        val before =
            jdbc.queryForObject(
                "SELECT puzzle_rating_before FROM tactics_rating_history WHERE account_id = ? AND motif = '*'",
                Double::class.java,
                accountOf(userId),
            )
        assertEquals(TacticsRules.seedFromPrior(0.8), before)
        assertFalse(puzzleRating(puzzle) == before)
    }

    @Test
    fun `once rated, the next puzzle is the one nearest the motif rating, else the overall rating`() {
        val (userId, name) = user()
        val account = accountOf(userId)
        jdbc.update(
            "INSERT INTO tactics_ratings (account_id, mode, motif, rating, rd, volatility, attempts, system_version) VALUES (?, 'move', '*', 1800, 100, 0.06, 10, ?)",
            account,
            RATING_SYSTEM_VERSION,
        )
        ownPuzzle(userId, type = "missed_fork", rating = 1200.0)
        val near = ownPuzzle(userId, type = "missed_fork", rating = 1790.0)
        ownPuzzle(userId, type = "missed_fork", rating = 2400.0)
        mockMvc
            .perform(get("/api/puzzles/next").with(signedIn(name)))
            .andExpect(jsonPath("$.id").value(near.toString()))
            .andExpect(jsonPath("$.tacticsRating").value(1790))

        // A motif rated often enough is targeted by its own rating.
        jdbc.update(
            "INSERT INTO tactics_ratings (account_id, mode, motif, rating, rd, volatility, attempts, system_version) VALUES (?, 'move', 'missed_fork', 1210, 100, 0.06, 5, ?)",
            account,
            RATING_SYSTEM_VERSION,
        )
        mockMvc
            .perform(get("/api/puzzles/next").with(signedIn(name)))
            .andExpect(jsonPath("$.tacticsRating").value(1200))
    }
}
