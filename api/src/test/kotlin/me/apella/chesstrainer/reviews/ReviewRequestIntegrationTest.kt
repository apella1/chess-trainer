package me.apella.chesstrainer.reviews

import me.apella.chesstrainer.IntegrationTestBase
import me.apella.chesstrainer.jobs.JobRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/** ADR 0014: reviews are generated only when explicitly requested. */
class ReviewRequestIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var jobRepository: JobRepository

    private lateinit var userId: UUID

    @BeforeEach
    fun seedUser() {
        userId = UUID.randomUUID()
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", userId, "rv-$userId", "rv")
    }

    private fun me() = signedIn("rv-$userId")

    private fun game(analysisStatus: String = "done"): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color, analysis_status) VALUES (?, ?, ?, '*', 'white', ?)",
            id,
            userId,
            "ext-$id",
            analysisStatus,
        )
        return id
    }

    private fun review(
        gameId: UUID,
        json: String?,
    ) {
        jdbc.update(
            """INSERT INTO game_reviews (game_id, model, prompt_version, facts_json, review_json, validation_status)
               VALUES (?, 'm', 'v3', '{}'::jsonb, ?::jsonb, 'ok')""",
            gameId,
            json,
        )
    }

    private fun reviewJobs(gameId: UUID): List<String?> =
        jdbc.queryForList(
            "SELECT payload::text FROM analysis_jobs WHERE game_id = ? AND kind = 'review_game' ORDER BY created_at",
            String::class.java,
            gameId,
        )

    private fun pendingReviewsInSummary(): Long =
        jobRepository
            .countByStatusAndKind(listOf(userId))
            .filter { it[0] == "pending" && it[1] == "review_game" }
            .sumOf { (it[2] as Number).toLong() }

    @Test
    fun `requesting a review queues one on-demand job, and repeats do not add more`() {
        val g = game()

        mockMvc.perform(post("/api/games/$g/review").with(me())).andExpect(status().isAccepted).andExpect(jsonPath("$.status").value("QUEUED"))
        mockMvc.perform(post("/api/games/$g/review").with(me())).andExpect(status().isAccepted).andExpect(jsonPath("$.status").value("PENDING"))

        val jobs = reviewJobs(g)
        assertEquals(1, jobs.size)
        assertEquals(true, jobs[0]!!.contains("\"on_demand\": true"))
    }

    @Test
    fun `an existing review is returned as EXISTS and nothing is queued`() {
        val g = game()
        review(g, """{"summary": "done"}""")

        mockMvc.perform(post("/api/games/$g/review").with(me())).andExpect(status().isOk).andExpect(jsonPath("$.status").value("EXISTS"))
        assertEquals(0, reviewJobs(g).size)
    }

    @Test
    fun `an empty outage row is not a review, so a request queues one`() {
        val g = game()
        review(g, "{}")

        mockMvc.perform(get("/api/games/$g/review").with(me())).andExpect(status().isNoContent)
        mockMvc.perform(post("/api/games/$g/review").with(me())).andExpect(jsonPath("$.status").value("QUEUED"))
    }

    @Test
    fun `an old automatic review job does not block a request`() {
        val g = game()
        jdbc.update("INSERT INTO analysis_jobs (user_id, game_id, kind) VALUES (?, ?, 'review_game')", userId, g)

        mockMvc.perform(post("/api/games/$g/review").with(me())).andExpect(jsonPath("$.status").value("QUEUED"))
    }

    @Test
    fun `regenerate queues a regenerate job even when a review exists`() {
        val g = game()
        review(g, """{"summary": "old"}""")

        mockMvc.perform(post("/api/games/$g/review/regenerate").with(me())).andExpect(status().isAccepted).andExpect(jsonPath("$.status").value("QUEUED"))

        val payload = reviewJobs(g).single()!!
        assertEquals(true, payload.contains("\"regenerate\": true") && payload.contains("\"on_demand\": true"))
    }

    @Test
    fun `an unanalyzed game cannot be reviewed`() {
        mockMvc.perform(post("/api/games/${game("pending")}/review").with(me())).andExpect(status().isConflict)
    }

    @Test
    fun `old automatic review jobs are not reported as pending work`() {
        val before = pendingReviewsInSummary()
        val g = game()
        jdbc.update("INSERT INTO analysis_jobs (user_id, game_id, kind) VALUES (?, ?, 'review_game')", userId, g)
        assertEquals(before, pendingReviewsInSummary())

        mockMvc.perform(post("/api/games/$g/review").with(me()))
        assertEquals(before + 1, pendingReviewsInSummary())
    }
}
