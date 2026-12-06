package me.apella.chesstrainer.status

import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.Instant

data class WorkerStatus(
    val status: String, // "ok" | "stale" | "down"
    val lastSeenSeconds: Long?,
    val details: Map<String, Any>,
)

/**
 * The AI model that writes reviews and coach answers (ADR 0043), from the worker's heartbeat.
 * `status`: "ok" | "down" | "model_not_ready" | "blocked" (a remote server that
 * LLM_ALLOW_REMOTE does not allow, so nothing is sent) | "unknown".
 */
data class AiStatus(
    val status: String,
    val provider: String?,
    val model: String?,
    val coachModel: String?,
    val host: String?,
    val remote: Boolean,
    val detail: String?,
)

data class StatusResponse(
    val api: String,
    val database: String,
    val worker: WorkerStatus,
    val ai: AiStatus,
)

@Service
class StatusService(
    private val heartbeatRepository: HeartbeatRepository,
    private val jdbcTemplate: JdbcTemplate,
) {
    fun getStatus(): StatusResponse {
        val dbStatus = checkDatabase()
        val workerStatus = checkWorker()
        val aiStatus = deriveAiStatus(workerStatus)

        return StatusResponse(
            api = "ok",
            database = dbStatus,
            worker = workerStatus,
            ai = aiStatus,
        )
    }

    private fun checkDatabase(): String =
        try {
            jdbcTemplate.queryForObject("SELECT 1", Int::class.java)
            "ok"
        } catch (ex: Exception) {
            "down"
        }

    private fun checkWorker(): WorkerStatus {
        val heartbeat =
            heartbeatRepository.findLatestForService("worker")
                ?: return WorkerStatus(status = "down", lastSeenSeconds = null, details = emptyMap())

        val age = Duration.between(heartbeat.lastSeen, Instant.now())
        val ageSeconds = age.seconds

        val status =
            when {
                ageSeconds <= 30 -> "ok"
                ageSeconds <= 300 -> "stale"
                else -> "down"
            }

        return WorkerStatus(
            status = status,
            lastSeenSeconds = ageSeconds,
            details = heartbeat.details,
        )
    }
}

/**
 * The AI row of the Status page from the worker's heartbeat (`llm*` fields, ADR 0043). The worker
 * never contacts a blocked server, so blocked wins over reachability.
 */
fun deriveAiStatus(worker: WorkerStatus): AiStatus {
    val d = worker.details
    val unknown = AiStatus("unknown", null, null, null, null, false, null)
    if (worker.status == "down") return unknown.copy(detail = "The worker is down, so the AI model cannot be checked")
    (d["llmError"] as? String)?.let { return unknown.copy(status = "down", detail = "The AI settings are wrong: $it") }
    val provider = d["llmProvider"] as? String ?: return unknown.copy(detail = "No AI model data in the heartbeat yet")
    val base =
        AiStatus(
            status = "ok",
            provider = provider,
            model = d["llmModel"] as? String,
            coachModel = d["llmCoachModel"] as? String,
            host = d["llmHost"] as? String,
            remote = d["llmRemote"] as? Boolean ?: false,
            detail = null,
        )
    val sendsTo = if (base.remote) "Reviews and coach answers are sent to ${base.host}" else null
    return when {
        d["llmBlocked"] == true ->
            base.copy(
                status = "blocked",
                detail = "${base.host} is not on this computer, so nothing is sent. Set LLM_ALLOW_REMOTE=true to use it.",
            )
        d["llmReachable"] != true -> base.copy(status = "down", detail = "The AI model server is not reachable at ${base.host}")
        d["llmModelReady"] != true ->
            base.copy(
                status = "model_not_ready",
                detail = "The server is running but the model is not available yet (still downloading, or not loaded).",
            )
        else -> base.copy(detail = sendsTo)
    }
}
