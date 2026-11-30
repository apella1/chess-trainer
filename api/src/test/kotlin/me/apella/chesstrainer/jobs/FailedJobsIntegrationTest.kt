package me.apella.chesstrainer.jobs

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/** ADR 0016: the failed-jobs list, retry, and the scope of the V14 data migration. */
class FailedJobsIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private fun newUser(): UUID {
        val id = UUID.randomUUID()
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", id, "jobs-$id", "jobs")
        return id
    }

    private fun job(
        userId: UUID,
        kind: String,
        status: String,
        payload: String = "{}",
        lastError: String? = null,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO analysis_jobs (id, user_id, kind, status, attempts, payload, last_error, locked_by, finished_at) " +
                "VALUES (?, ?, ?, ?, 3, CAST(? AS jsonb), ?, 'worker-x', now())",
            id,
            userId,
            kind,
            status,
            payload,
            lastError,
        )
        return id
    }

    private fun row(id: UUID): Map<String, Any?> =
        jdbc.queryForMap(
            "SELECT status, attempts, locked_by, finished_at, last_error, payload->>'on_demand' AS on_demand " +
                "FROM analysis_jobs WHERE id = ?",
            id,
        )

    @Test
    fun `failed jobs are listed with their last error and can be filtered by kind`() {
        val user = newUser()
        val kind = "test_kind_${UUID.randomUUID()}"
        val failed = job(user, kind, "failed", lastError = "engine crashed")
        job(user, kind, "done")

        mockMvc
            .perform(get("/api/jobs/failed").param("kind", kind).with(signedIn("jobs-$user")))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.totalElements").value(1))
            .andExpect(jsonPath("$.content[0].id").value(failed.toString()))
            .andExpect(jsonPath("$.content[0].lastError").value("engine crashed"))
            .andExpect(jsonPath("$.content[0].attempts").value(3))
    }

    @Test
    fun `retry puts a failed job back in the queue`() {
        val user = newUser()
        val id = job(user, "analyze_game", "failed", lastError = "boom")

        mockMvc
            .perform(post("/api/jobs/$id/retry").with(signedIn("jobs-$user")))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("pending"))

        val r = row(id)
        assertEquals("pending", r["status"])
        assertEquals(0, r["attempts"])
        assertNull(r["locked_by"])
        assertNull(r["finished_at"])
        assertEquals("boom", r["last_error"]) // kept until the next attempt replaces it
    }

    @Test
    fun `retrying a review job marks it on demand so the worker claims it`() {
        val user = newUser()
        val id = job(user, "review_game", "failed")

        mockMvc.perform(post("/api/jobs/$id/retry").with(signedIn("jobs-$user"))).andExpect(status().isOk)

        assertEquals("true", row(id)["on_demand"])
    }

    @Test
    fun `only failed jobs can be retried`() {
        val user = newUser()
        for (s in listOf("pending", "running", "done")) {
            mockMvc.perform(post("/api/jobs/${job(user, "analyze_game", s)}/retry").with(signedIn("jobs-$user"))).andExpect(status().isConflict)
        }
        mockMvc.perform(post("/api/jobs/${UUID.randomUUID()}/retry").with(signedIn("jobs-$user"))).andExpect(status().isNotFound)
    }

    @Test
    fun `an oversized page is rejected`() {
        mockMvc.perform(get("/api/jobs/failed").param("size", "1000").with(signedIn("jobs-${newUser()}"))).andExpect(status().isBadRequest)
    }

    @Test
    fun `V14 fails only pending review jobs that were not requested on demand`() {
        val user = newUser()
        val stale = job(user, "review_game", "pending")
        val requested = job(user, "review_game", "pending", payload = """{"on_demand": true}""")
        val runningReview = job(user, "review_game", "running")
        val pendingAnalysis = job(user, "analyze_game", "pending")

        // Re-run the migration's own SQL (an idempotent UPDATE) against these rows.
        jdbc.execute(ClassPathResource("db/migration/V14__fail_stale_review_jobs.sql").getContentAsString(Charsets.UTF_8))

        assertEquals("failed", row(stale)["status"])
        assertTrue((row(stale)["last_error"] as String).startsWith("superseded by ADR 0014"))
        assertEquals("pending", row(requested)["status"])
        assertEquals("running", row(runningReview)["status"])
        assertEquals("pending", row(pendingAnalysis)["status"])
    }
}
