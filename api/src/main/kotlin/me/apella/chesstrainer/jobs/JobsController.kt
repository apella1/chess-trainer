package me.apella.chesstrainer.jobs

import me.apella.chesstrainer.accounts.PlayerAccess
import me.apella.chesstrainer.common.PagedResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class JobSummary(
    val pending: Int,
    val running: Int,
    val done: Int,
    val failed: Int,
    val byKind: Map<String, Map<String, Int>>,
)

data class JobSummaryResponse(
    val total: JobSummary,
)

/** A failed job with its last error (ADR 0016). */
data class FailedJobDto(
    val id: UUID,
    val kind: String,
    val gameId: UUID?,
    val attempts: Int,
    val maxAttempts: Int,
    val lastError: String?,
    val createdAt: Instant,
    val finishedAt: Instant?,
)

data class RetryJobResponse(
    val id: UUID,
    val status: String,
)

/**
 * Thin HTTP layer. All business logic is in JobService.
 */
@RestController
@RequestMapping("/api/jobs")
class JobsController(
    private val jobService: JobService,
    private val access: PlayerAccess,
) {
    /**
     * GET /api/jobs/summary — counts by status and kind.
     */
    @GetMapping("/summary")
    fun getSummary(): JobSummaryResponse = jobService.getSummary(access.linkedUserIds())

    /**
     * GET /api/jobs/failed?kind=&page=&size= — failed jobs, newest first.
     */
    @GetMapping("/failed")
    fun getFailed(
        @RequestParam(required = false) kind: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ): PagedResponse<FailedJobDto> = jobService.listFailed(access.linkedUserIds(), kind, page, size)

    /**
     * POST /api/jobs/{id}/retry — put a failed job back in the queue. 409 if it is not failed.
     */
    @PostMapping("/{id}/retry")
    fun retry(
        @PathVariable id: UUID,
    ): RetryJobResponse {
        access.requireJob(id)
        return jobService.retry(id)
    }
}
