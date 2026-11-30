package me.apella.chesstrainer.reviews

import me.apella.chesstrainer.common.NotFoundException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Review requests (ADR 0020): who asked for which review, and what became of it. A request's
 * status is derived from its job and review each time it is read, so it cannot drift from them.
 */
@Service
class ReviewRequestService(
    private val repository: ReviewRequestRepository,
    private val jdbc: JdbcTemplate,
) {
    /**
     * Record that [accountId] wants [gameId]'s review from [jobId]. An open request still waiting
     * is returned as is; a finished one is marked seen and replaced, so the account gets one
     * notification per request.
     */
    @Transactional
    fun record(
        accountId: UUID,
        gameId: UUID,
        jobId: UUID,
        regenerate: Boolean,
    ): ReviewRequestDto {
        val open = repository.findByAccountIdAndGameIdAndSeenAtIsNull(accountId, gameId)
        if (open != null) {
            val current = find(accountId, open.id!!)
            if (current != null && current.status in OPEN_STATUSES) return current
            open.seenAt = Instant.now()
            repository.saveAndFlush(open)
        }
        val saved =
            repository.saveAndFlush(
                ReviewRequestEntity(accountId = accountId, gameId = gameId, jobId = jobId, regenerate = regenerate),
            )
        return find(accountId, saved.id!!)!!
    }

    /** Open requests, and finished ones from the last [NOTIFY_DAYS] days not yet seen; newest first. */
    fun list(accountId: UUID): List<ReviewRequestDto> {
        val typical = typicalSeconds()
        return jdbc.query(
            "$SELECT WHERE r.account_id = ? AND r.seen_at IS NULL $RECENT ORDER BY r.created_at DESC",
            { rs, _ -> rs.toDto(typical) },
            accountId,
        )
    }

    /** Mark a finished request seen (the player opened or dismissed it). Another account's: 404. */
    @Transactional
    fun markSeen(
        accountId: UUID,
        requestId: UUID,
    ) {
        val request =
            repository.findByIdAndAccountId(requestId, accountId) ?: throw NotFoundException("Review request $requestId not found")
        if (request.seenAt == null) {
            request.seenAt = Instant.now()
            repository.save(request)
        }
    }

    private fun find(
        accountId: UUID,
        requestId: UUID,
    ): ReviewRequestDto? {
        val typical = typicalSeconds()
        return jdbc.query("$SELECT WHERE r.account_id = ? AND r.id = ?", { rs, _ -> rs.toDto(typical) }, accountId, requestId).firstOrNull()
    }

    /** Median seconds of the last finished review jobs, or [DEFAULT_REVIEW_SECONDS] with no history. */
    private fun typicalSeconds(): Double =
        jdbc.queryForObject(
            """
            SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY secs) FROM (
                SELECT EXTRACT(EPOCH FROM finished_at - started_at) AS secs FROM analysis_jobs
                WHERE kind = 'review_game' AND status = 'done' AND started_at IS NOT NULL AND finished_at IS NOT NULL
                ORDER BY finished_at DESC LIMIT $TYPICAL_SAMPLE
            ) recent
            """,
            Double::class.java,
        ) ?: DEFAULT_REVIEW_SECONDS

    private fun ResultSet.toDto(typical: Double): ReviewRequestDto {
        val status = status(getString("job_status"), getString("review_status"))
        var position: Int? = null
        var estimate: Int? = null
        if (status == ReviewRequestState.QUEUED) {
            val running = getInt("running_jobs")
            position = getInt("reviews_ahead") + running
            val runningLeft = running * max(typical - getDouble("running_elapsed") / max(running, 1), 0.0)
            estimate = ((getInt("reviews_ahead") + 1) * typical + runningLeft).roundToInt()
        } else if (status == ReviewRequestState.WRITING) {
            position = 0
            estimate = max(typical - getDouble("job_elapsed"), MIN_REMAINING_SECONDS).roundToInt()
        }
        return ReviewRequestDto(
            id = getObject("id", UUID::class.java),
            gameId = getObject("game_id", UUID::class.java),
            opponent = getString("opp_username"),
            playedAt = getTimestamp("played_at")?.toInstant(),
            status = status,
            regenerate = getBoolean("regenerate"),
            createdAt = getTimestamp("created_at").toInstant(),
            finishedAt = getTimestamp("finished_at")?.toInstant(),
            queuePosition = position,
            estimateSeconds = estimate,
        )
    }

    companion object {
        /** Used for estimates until some review jobs have finished. */
        const val DEFAULT_REVIEW_SECONDS = 60.0

        /** How many recent review jobs the typical duration is taken from. */
        const val TYPICAL_SAMPLE = 20

        /** A running review is never estimated at less than this. */
        const val MIN_REMAINING_SECONDS = 5.0

        /** Finished, unseen requests are listed for this long. */
        const val NOTIFY_DAYS = 7

        private val OPEN_STATUSES = setOf(ReviewRequestState.QUEUED, ReviewRequestState.WRITING)

        /** The derived status (ADR 0020 §1). A done job with no stored review is a failure. */
        fun status(
            jobStatus: String?,
            reviewStatus: String?,
        ): ReviewRequestState =
            when (jobStatus) {
                "pending" -> ReviewRequestState.QUEUED
                "running" -> ReviewRequestState.WRITING
                "done" ->
                    when (reviewStatus) {
                        null -> ReviewRequestState.FAILED
                        "flagged" -> ReviewRequestState.FLAGGED
                        else -> ReviewRequestState.READY
                    }
                else -> ReviewRequestState.FAILED
            }

        // The review that answers a request: the one its job wrote, or (for a job that found a
        // review already there) the newest review with content written since the request.
        private val SELECT =
            """
            SELECT r.id, r.game_id, r.regenerate, r.created_at, g.opp_username, g.played_at,
                   j.status AS job_status, j.finished_at,
                   COALESCE(EXTRACT(EPOCH FROM now() - j.started_at), 0) AS job_elapsed,
                   rv.validation_status AS review_status,
                   (SELECT count(*) FROM analysis_jobs a
                     WHERE a.kind = 'review_game' AND a.status = 'pending' AND a.payload->>'on_demand' = 'true'
                       AND a.created_at < j.created_at AND a.created_at <= now()) AS reviews_ahead,
                   (SELECT count(*) FROM analysis_jobs a WHERE a.status = 'running') AS running_jobs,
                   (SELECT COALESCE(sum(EXTRACT(EPOCH FROM now() - a.started_at)), 0) FROM analysis_jobs a
                     WHERE a.status = 'running') AS running_elapsed
            FROM review_requests r
            JOIN games g ON g.id = r.game_id
            LEFT JOIN analysis_jobs j ON j.id = r.job_id
            LEFT JOIN LATERAL (
                SELECT gr.validation_status FROM game_reviews gr
                WHERE gr.game_id = r.game_id
                  AND gr.review_json IS NOT NULL AND gr.review_json NOT IN ('null'::jsonb, '{}'::jsonb)
                  AND (gr.job_id = r.job_id OR (gr.created_at >= r.created_at AND NOT r.regenerate))
                ORDER BY (gr.job_id IS NOT DISTINCT FROM r.job_id) DESC, gr.created_at DESC
                LIMIT 1
            ) rv ON true
            """
        private val RECENT =
            "AND (j.status IN ('pending', 'running') OR COALESCE(j.finished_at, r.created_at) > now() - interval '$NOTIFY_DAYS days')"
    }
}
