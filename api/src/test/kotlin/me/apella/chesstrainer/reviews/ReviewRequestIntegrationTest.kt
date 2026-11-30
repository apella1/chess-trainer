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
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import tools.jackson.databind.json.JsonMapper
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

    // ── ADR 0020: recorded requests, derived status, estimates, notifications ──

    private val json = JsonMapper.builder().build()

    private fun postJson(
        url: String,
        who: org.springframework.test.web.servlet.request.RequestPostProcessor = me(),
    ): Map<*, *> = json.readValue(mockMvc.perform(post(url).with(who)).andReturn().response.contentAsString, Map::class.java)

    private fun requests(who: org.springframework.test.web.servlet.request.RequestPostProcessor = me()): List<Map<*, *>> =
        json.readValue(mockMvc.perform(get("/api/review-requests").with(who)).andReturn().response.contentAsString, List::class.java).map { it as Map<*, *> }

    private fun requestFor(
        gameId: UUID,
        who: org.springframework.test.web.servlet.request.RequestPostProcessor = me(),
    ) = requests(who).singleOrNull { it["gameId"] == gameId.toString() }

    private fun jobOf(gameId: UUID): UUID =
        jdbc.queryForObject("SELECT id FROM analysis_jobs WHERE game_id = ? AND kind = 'review_game' ORDER BY created_at DESC LIMIT 1", UUID::class.java, gameId)!!

    private fun finish(
        gameId: UUID,
        validation: String? = "ok",
    ) {
        val job = jobOf(gameId)
        jdbc.update("UPDATE analysis_jobs SET status = 'done', started_at = now() - interval '1 minute', finished_at = now() WHERE id = ?", job)
        if (validation != null) {
            jdbc.update(
                """INSERT INTO game_reviews (game_id, model, prompt_version, facts_json, review_json, validation_status, job_id, revision)
                   VALUES (?, 'm', 'v3', '{}'::jsonb, '{"summary": "s"}'::jsonb, ?, ?,
                           (SELECT COALESCE(MAX(revision), 0) + 1 FROM game_reviews WHERE game_id = ?))""",
                gameId,
                validation,
                job,
                gameId,
            )
        }
    }

    @Test
    fun `a request is recorded with an estimate and listed as queued`() {
        val g = game()
        val body = postJson("/api/games/$g/review")
        val request = body["request"] as Map<*, *>
        assertEquals("QUEUED", request["status"])
        assertTrue((request["estimateSeconds"] as Number).toInt() > 0)
        assertEquals("QUEUED", requestFor(g)!!["status"])
    }

    @Test
    fun `asking again returns the same open request and records nothing more`() {
        val g = game()
        val first = postJson("/api/games/$g/review")["request"] as Map<*, *>
        val second = postJson("/api/games/$g/review")["request"] as Map<*, *>
        assertEquals(first["id"], second["id"])
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM review_requests WHERE game_id = ?", Int::class.java, g))
    }

    @Test
    fun `the status follows the job and the review it wrote`() {
        val ready = game()
        val flagged = game()
        val failed = game()
        val writing = game()
        listOf(ready, flagged, failed, writing).forEach { postJson("/api/games/$it/review") }
        finish(ready)
        finish(flagged, "flagged")
        jdbc.update("UPDATE analysis_jobs SET status = 'failed', finished_at = now() WHERE id = ?", jobOf(failed))
        jdbc.update("UPDATE analysis_jobs SET status = 'running', started_at = now() WHERE id = ?", jobOf(writing))

        assertEquals("READY", requestFor(ready)!!["status"])
        assertEquals("FLAGGED", requestFor(flagged)!!["status"])
        assertEquals("FAILED", requestFor(failed)!!["status"])
        val w = requestFor(writing)!!
        assertEquals("WRITING", w["status"])
        assertEquals(0, (w["queuePosition"] as Number).toInt())
        assertEquals(null, requestFor(ready)!!["estimateSeconds"])
    }

    @Test
    fun `a done job that stored no review is a failure, not ready`() {
        val g = game()
        postJson("/api/games/$g/review")
        finish(g, validation = null)
        assertEquals("FAILED", requestFor(g)!!["status"])
    }

    @Test
    fun `the estimate comes from recent review durations`() {
        // 20 finished reviews of 90 s each, newest of all, set the typical duration.
        repeat(20) {
            jdbc.update(
                """INSERT INTO analysis_jobs (user_id, kind, status, payload, started_at, finished_at)
                   VALUES (?, 'review_game', 'done', '{"on_demand": true}', now() + interval '1 day', now() + interval '1 day 90 seconds')""",
                userId,
            )
        }
        jdbc.update("UPDATE analysis_jobs SET status = 'done' WHERE status = 'running'")
        val g = game()
        val request = postJson("/api/games/$g/review")["request"] as Map<*, *>
        val position = (request["queuePosition"] as Number).toInt()
        assertEquals((position + 1) * 90, (request["estimateSeconds"] as Number).toInt())
        jdbc.update("DELETE FROM analysis_jobs WHERE started_at > now() + interval '12 hours'")
    }

    @Test
    fun `seen requests leave the list, and only their owner can mark them`() {
        val g = game()
        val id = (postJson("/api/games/$g/review")["request"] as Map<*, *>)["id"]
        finish(g)

        mockMvc.perform(post("/api/review-requests/$id/seen").with(signedIn("someone-else-$userId"))).andExpect(status().isNotFound)
        assertEquals("READY", requestFor(g)!!["status"])

        mockMvc.perform(post("/api/review-requests/$id/seen").with(me())).andExpect(status().isNoContent)
        assertEquals(null, requestFor(g))
    }

    @Test
    fun `a second account asking for the same game shares the job and gets its own request`() {
        val g = game()
        postJson("/api/games/$g/review")
        val other = signedIn("follower-$userId")
        jdbc.update(
            "INSERT INTO account_players (account_id, user_id, relation) SELECT account_id, ?, 'following' FROM account_players ap " +
                "JOIN users u ON u.id = ap.user_id WHERE u.chesscom_username = ? AND ap.relation = 'self'",
            userId,
            "follower-$userId",
        )
        val body = postJson("/api/games/$g/review", other)
        assertEquals("PENDING", body["status"])
        assertEquals(1, reviewJobs(g).size)
        assertEquals("QUEUED", requestFor(g, other)!!["status"])
        assertEquals(null, requests(signedIn("stranger-$userId")).firstOrNull { it["gameId"] == g.toString() })
    }

    @Test
    fun `regenerating after a finished request replaces it with a new one`() {
        val g = game()
        val first = (postJson("/api/games/$g/review")["request"] as Map<*, *>)["id"]
        finish(g)
        val second = postJson("/api/games/$g/review/regenerate")["request"] as Map<*, *>
        assertNotEquals(first, second["id"])
        assertEquals(second["id"], requestFor(g)!!["id"])
        assertEquals(true, second["regenerate"])
    }
}
