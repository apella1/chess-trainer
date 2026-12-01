package me.apella.chesstrainer.jobs

import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.common.PagedResponse
import org.slf4j.LoggerFactory
import org.springframework.data.domain.PageRequest
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/** analysis_jobs.priority of a first-pass job (ADR 0021); every other job is 0. */
const val FIRST_PASS_PRIORITY: Short = 1

@Service
class JobService(
    private val jobRepository: JobRepository,
) {
    private val log = LoggerFactory.getLogger(JobService::class.java)

    /**
     * Get a job summary: counts by status and kind.
     */
    fun getSummary(userIds: Collection<UUID>): JobSummaryResponse {
        val rows = if (userIds.isEmpty()) emptyList() else jobRepository.getSummary(userIds)

        var pending = 0
        var running = 0
        var done = 0
        var failed = 0
        val byKind = mutableMapOf<String, MutableMap<String, Int>>()

        for (row in rows) {
            val status = row[0] as String
            val kind = row[1] as String
            val count = (row[2] as Number).toInt()

            when (status) {
                "pending" -> pending += count
                "running" -> running += count
                "done" -> done += count
                "failed" -> failed += count
            }
            byKind.getOrPut(kind) { mutableMapOf() }[status] = count
        }

        return JobSummaryResponse(
            total =
                JobSummary(
                    pending = pending,
                    running = running,
                    done = done,
                    failed = failed,
                    byKind = byKind.mapValues { it.value.toMap() },
                ),
        )
    }

    /** Failed jobs, newest first (ADR 0016). */
    fun listFailed(
        userIds: Collection<UUID>,
        kind: String?,
        page: Int,
        size: Int,
    ): PagedResponse<FailedJobDto> {
        require(page >= 0) { "page must not be negative" }
        require(size in 1..MAX_PAGE_SIZE) { "size must be between 1 and $MAX_PAGE_SIZE" }
        if (userIds.isEmpty()) return PagedResponse.of(emptyList(), page, size, 0)
        val result = jobRepository.findFailed(userIds, kind?.takeIf { it.isNotBlank() }, PageRequest.of(page, size))
        return PagedResponse.of(result.content.map { it.toFailedDto() }, page, size, result.totalElements)
    }

    /**
     * Put a failed job back in the queue (ADR 0016): pending, attempts reset, lock and timing
     * cleared. last_error stays until the next attempt replaces it. A retried review_game job is
     * marked on_demand, because a retry is an explicit request (ADR 0014).
     */
    @Transactional
    fun retry(id: UUID): RetryJobResponse {
        val job = jobRepository.findById(id).orElseThrow { NotFoundException("Job $id not found") }
        if (job.status != "failed") {
            throw ConflictException("Job $id is ${job.status}; only failed jobs can be retried")
        }
        job.status = "pending"
        job.attempts = 0
        job.lockedBy = null
        job.lockedAt = null
        job.startedAt = null
        job.finishedAt = null
        if (job.kind == "review_game") {
            job.payload = job.payload + ("on_demand" to true)
        }
        jobRepository.save(job)
        log.info("Retrying job id={} kind={}", id, job.kind)
        return RetryJobResponse(id, job.status)
    }

    /**
     * Enqueue an analyze_game job for a game if one doesn't already exist.
     * Idempotent: safe to call multiple times for the same game.
     */
    @Transactional
    fun enqueueAnalysis(
        userId: UUID,
        gameId: UUID,
    ) {
        if (jobRepository.existsByGameIdAndKind(gameId, "analyze_game")) {
            return
        }
        val job = JobEntity(userId = userId, gameId = gameId, kind = "analyze_game")
        jobRepository.save(job)
        log.info("Enqueued analyze_game job for game {}", gameId)
    }

    /**
     * Enqueue a first-pass analyze_game job (ADR 0021): priority 1, analyzed by the worker at
     * FIRST_PASS_DEPTH ahead of the backlog. The game's full-depth job is queued separately.
     */
    @Transactional
    fun enqueueFirstPass(
        userId: UUID,
        gameId: UUID,
    ) {
        jobRepository.save(
            JobEntity(
                userId = userId,
                gameId = gameId,
                kind = "analyze_game",
                payload = mapOf("first_pass" to true),
                priority = FIRST_PASS_PRIORITY,
            ),
        )
    }

    /**
     * Enqueue an on-demand review_game job (ADR 0014); the worker claims only these.
     * Returns false, and enqueues nothing, if one is already pending or running for the game.
     * `regenerate` asks the worker for a new review even if one exists.
     */
    @Transactional
    fun enqueueReview(
        userId: UUID,
        gameId: UUID,
        regenerate: Boolean,
    ): EnqueuedReview {
        jobRepository.findActiveReviewJobId(gameId)?.let { return EnqueuedReview(queued = false, jobId = it) }
        val payload = mutableMapOf<String, Any>("on_demand" to true)
        if (regenerate) payload["regenerate"] = true
        val job = jobRepository.save(JobEntity(userId = userId, gameId = gameId, kind = "review_game", payload = payload))
        log.info("Enqueued on-demand review_game job for game {} (regenerate={})", gameId, regenerate)
        return EnqueuedReview(queued = true, jobId = job.id!!)
    }

    /**
     * Enqueue a coach_answer job for the question [messageId] (ADR 0022). The worker builds the
     * facts and stores one answer per question.
     */
    @Transactional
    fun enqueueCoachAnswer(
        userId: UUID,
        gameId: UUID?,
        messageId: UUID,
    ): UUID {
        val job =
            jobRepository.saveAndFlush(
                JobEntity(userId = userId, gameId = gameId, kind = "coach_answer", payload = mapOf("message_id" to messageId.toString())),
            )
        log.info("Enqueued coach_answer job for question {}", messageId)
        return job.id!!
    }
}

/** The review job a request waits on: a new one ([queued]), or one already pending or running. */
data class EnqueuedReview(
    val queued: Boolean,
    val jobId: UUID,
)

private const val MAX_PAGE_SIZE = 100

private fun JobEntity.toFailedDto() =
    FailedJobDto(
        id = id!!,
        kind = kind,
        gameId = gameId,
        attempts = attempts,
        maxAttempts = maxAttempts,
        lastError = lastError,
        createdAt = createdAt,
        finishedAt = finishedAt,
    )
