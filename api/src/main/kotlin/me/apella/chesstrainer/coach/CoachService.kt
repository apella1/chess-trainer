package me.apella.chesstrainer.coach

import me.apella.chesstrainer.accounts.PlayerAccess
import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.jobs.JobService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/** What a conversation is about: a move in a game, or a puzzle (ADR 0022 §1). */
data class CoachContext(
    val gameId: UUID?,
    val ply: Int?,
    val puzzleId: UUID?,
) {
    fun require(access: PlayerAccess) {
        if (gameId != null) access.requireGame(gameId) else access.requirePuzzle(puzzleId!!)
    }

    companion object {
        fun of(
            gameId: UUID?,
            ply: Int?,
            puzzleId: UUID?,
        ): CoachContext {
            val isMove = gameId != null && ply != null && puzzleId == null
            val isPuzzle = puzzleId != null && gameId == null && ply == null
            require(isMove || isPuzzle) { "Give gameId and ply, or puzzleId" }
            require(ply == null || ply >= 1) { "ply must be at least 1" }
            return CoachContext(gameId, ply, puzzleId)
        }
    }
}

/**
 * Coach conversations (ADR 0022). Asking stores the question and queues one `coach_answer` job;
 * the worker writes the answer. A question's status is derived from its job and answer each time
 * it is read.
 */
@Service
class CoachService(
    private val jdbc: JdbcTemplate,
    private val jobs: JobService,
) {
    fun thread(
        accountId: UUID,
        context: CoachContext,
    ): CoachThreadDto {
        val threadId = findThread(accountId, context)
        val messages = if (threadId == null) emptyList() else messages(threadId)
        return CoachThreadDto(
            id = threadId,
            gameId = context.gameId,
            ply = context.ply,
            puzzleId = context.puzzleId,
            messages = messages,
            pending = messages.any { it.status in OPEN_STATUSES },
        )
    }

    @Transactional
    fun ask(
        trainer: Trainer,
        context: CoachContext,
        question: String,
    ): CoachThreadDto {
        val text = question.trim()
        require(text.isNotEmpty()) { "Ask a question" }
        require(text.length <= MAX_QUESTION_CHARS) { "Questions are at most $MAX_QUESTION_CHARS characters" }
        requireAnswerable(trainer.accountId, context)

        val threadId = findOrCreateThread(trainer.accountId, context)
        // Serialise asks on one conversation, so two quick clicks cannot both pass the open check.
        jdbc.queryForList("SELECT id FROM coach_threads WHERE id = ? FOR UPDATE", threadId)
        if (thread(trainer.accountId, context).pending) {
            throw ConflictException("The coach is still answering your last question")
        }
        val messageId = UUID.randomUUID()
        val jobId = jobs.enqueueCoachAnswer(trainer.selfUserId, context.gameId, messageId)
        jdbc.update(
            "INSERT INTO coach_messages (id, thread_id, role, body, job_id) VALUES (?, ?, 'user', ?, ?)",
            messageId,
            threadId,
            text,
            jobId,
        )
        return thread(trainer.accountId, context)
    }

    /** 409 unless the stored analysis can answer: an analyzed move, or a puzzle already attempted. */
    private fun requireAnswerable(
        accountId: UUID,
        context: CoachContext,
    ) {
        if (context.gameId != null) {
            val analyzed =
                jdbc
                    .queryForList(
                        """
                        SELECT 1 FROM games g JOIN moves m ON m.game_id = g.id AND m.ply = ?
                        JOIN move_evals me ON me.move_id = m.id AND me.run_id = g.current_run_id
                        WHERE g.id = ?
                        """,
                        context.ply,
                        context.gameId,
                    ).isNotEmpty()
            if (!analyzed) throw ConflictException("This move has no engine analysis yet")
        } else {
            val attempted =
                jdbc
                    .queryForList(
                        "SELECT 1 FROM puzzle_attempts WHERE puzzle_id = ? AND account_id = ? LIMIT 1",
                        context.puzzleId,
                        accountId,
                    ).isNotEmpty()
            if (!attempted) throw ConflictException("Try the puzzle first; the coach would give the answer away")
        }
    }

    private fun findThread(
        accountId: UUID,
        context: CoachContext,
    ): UUID? =
        if (context.gameId != null) {
            jdbc
                .queryForList(
                    "SELECT id FROM coach_threads WHERE account_id = ? AND game_id = ? AND ply = ?",
                    UUID::class.java,
                    accountId,
                    context.gameId,
                    context.ply,
                ).firstOrNull()
        } else {
            jdbc
                .queryForList(
                    "SELECT id FROM coach_threads WHERE account_id = ? AND puzzle_id = ?",
                    UUID::class.java,
                    accountId,
                    context.puzzleId,
                ).firstOrNull()
        }

    private fun findOrCreateThread(
        accountId: UUID,
        context: CoachContext,
    ): UUID {
        jdbc.update(
            "INSERT INTO coach_threads (account_id, game_id, ply, puzzle_id) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
            accountId,
            context.gameId,
            context.ply,
            context.puzzleId,
        )
        return findThread(accountId, context)!!
    }

    private fun messages(threadId: UUID): List<CoachMessageDto> {
        val typical = typicalSeconds()
        return jdbc.query(MESSAGES, { rs, _ -> rs.toMessage(typical) }, threadId)
    }

    /** Median seconds of the last finished coach jobs, or [DEFAULT_ANSWER_SECONDS] with no history. */
    private fun typicalSeconds(): Double =
        jdbc.queryForObject(
            """
            SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY secs) FROM (
                SELECT EXTRACT(EPOCH FROM finished_at - started_at) AS secs FROM analysis_jobs
                WHERE kind = 'coach_answer' AND status = 'done' AND started_at IS NOT NULL AND finished_at IS NOT NULL
                ORDER BY finished_at DESC LIMIT $TYPICAL_SAMPLE
            ) recent
            """,
            Double::class.java,
        ) ?: DEFAULT_ANSWER_SECONDS

    private fun ResultSet.toMessage(typical: Double): CoachMessageDto {
        val role = getString("role")
        if (role == "coach") {
            return CoachMessageDto(
                id = getObject("id", UUID::class.java),
                role = role,
                body = getString("body"),
                createdAt = getTimestamp("created_at").toInstant(),
                validationStatus = getString("validation_status"),
            )
        }
        val status = status(getString("job_status"), getString("answer_status"))
        val estimate =
            when (status) {
                CoachQuestionState.QUEUED -> {
                    // Coach answers are claimed first (ADR 0022 §5): only earlier questions and
                    // whatever job is running are ahead.
                    val running = getInt("running_jobs")
                    val runningLeft = max(running * typical - getDouble("running_elapsed"), 0.0)
                    ((getInt("answers_ahead") + 1) * typical + runningLeft).roundToInt()
                }
                CoachQuestionState.WRITING -> max(typical - getDouble("job_elapsed"), MIN_REMAINING_SECONDS).roundToInt()
                else -> null
            }
        return CoachMessageDto(
            id = getObject("id", UUID::class.java),
            role = role,
            body = getString("body"),
            createdAt = getTimestamp("created_at").toInstant(),
            status = status,
            estimateSeconds = estimate,
        )
    }

    companion object {
        const val MAX_QUESTION_CHARS = 500

        /** Used for estimates until some coach jobs have finished. */
        const val DEFAULT_ANSWER_SECONDS = 20.0

        const val TYPICAL_SAMPLE = 20

        /** A question being answered is never estimated at less than this. */
        const val MIN_REMAINING_SECONDS = 3.0

        private val OPEN_STATUSES = setOf(CoachQuestionState.QUEUED, CoachQuestionState.WRITING)

        /** A question's status from its job and answer. A done job with no answer is a failure. */
        fun status(
            jobStatus: String?,
            answerStatus: String?,
        ): CoachQuestionState =
            when {
                answerStatus == "flagged" -> CoachQuestionState.FLAGGED
                answerStatus != null -> CoachQuestionState.ANSWERED
                jobStatus == "pending" -> CoachQuestionState.QUEUED
                jobStatus == "running" -> CoachQuestionState.WRITING
                else -> CoachQuestionState.FAILED
            }

        private val MESSAGES =
            """
            SELECT m.id, m.role, m.body, m.created_at, m.validation_status,
                   j.status AS job_status,
                   COALESCE(EXTRACT(EPOCH FROM now() - j.started_at), 0) AS job_elapsed,
                   a.validation_status AS answer_status,
                   (SELECT count(*) FROM analysis_jobs x
                     WHERE x.kind = 'coach_answer' AND x.status = 'pending'
                       AND x.created_at < j.created_at AND x.created_at <= now()) AS answers_ahead,
                   (SELECT count(*) FROM analysis_jobs x WHERE x.status = 'running') AS running_jobs,
                   (SELECT COALESCE(sum(EXTRACT(EPOCH FROM now() - x.started_at)), 0) FROM analysis_jobs x
                     WHERE x.status = 'running') AS running_elapsed
            FROM coach_messages m
            LEFT JOIN analysis_jobs j ON j.id = m.job_id AND m.role = 'user'
            LEFT JOIN coach_messages a ON a.reply_to = m.id
            WHERE m.thread_id = ?
            ORDER BY m.created_at, m.role DESC
            """
    }
}
