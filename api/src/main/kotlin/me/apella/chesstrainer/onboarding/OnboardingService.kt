package me.apella.chesstrainer.onboarding

import me.apella.chesstrainer.accounts.AccountRepository
import me.apella.chesstrainer.jobs.FIRST_PASS_PRIORITY
import me.apella.chesstrainer.sync.SyncService
import me.apella.chesstrainer.users.UserRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Onboarding progress (ADR 0021 §4), derived on every read from the sync, the first-pass jobs,
 * and the analysis of the account's own games, so it cannot drift from them.
 */
@Service
class OnboardingService(
    private val accounts: AccountRepository,
    private val users: UserRepository,
    private val syncService: SyncService,
    private val jdbc: JdbcTemplate,
) {
    fun progress(
        accountId: UUID,
        selfUserId: UUID,
    ): OnboardingResponse {
        val account = accounts.findById(accountId).orElseThrow { IllegalStateException("Account missing") }
        val username = users.findById(selfUserId).orElseThrow { IllegalStateException("Player missing") }.chesscomUsername
        val syncing = syncService.isSyncing(username)
        val games = jdbc.queryForObject("SELECT count(*) FROM games WHERE user_id = ?", Int::class.java, selfUserId) ?: 0
        val firstPass = firstPass(selfUserId)
        val game = if (games > 0) mostInstructive(selfUserId) else null
        val stage =
            when {
                games == 0 -> if (syncing) OnboardingStage.SYNCING else OnboardingStage.NO_GAMES
                firstPass.estimateSeconds != null -> OnboardingStage.ANALYZING
                game != null -> OnboardingStage.READY
                analysisOpen(selfUserId) -> OnboardingStage.ANALYZING
                syncing -> OnboardingStage.SYNCING
                else -> OnboardingStage.NO_MISTAKES
            }
        return OnboardingResponse(account.onboardedAt != null, stage, username, syncing, games, firstPass, game)
    }

    /** The wizard was finished or skipped. Idempotent: the first time is kept. */
    @Transactional
    fun complete(accountId: UUID) {
        val account = accounts.findById(accountId).orElseThrow { IllegalStateException("Account missing") }
        if (account.onboardedAt == null) {
            account.onboardedAt = Instant.now()
            accounts.save(account)
        }
    }

    private fun firstPass(userId: UUID): FirstPassDto {
        val row =
            jdbc.queryForMap(
                """
                SELECT count(*) AS total,
                       count(*) FILTER (WHERE status IN ('done', 'failed')) AS finished,
                       count(*) FILTER (WHERE status = 'pending') AS pending,
                       count(*) FILTER (WHERE status = 'running') AS running,
                       COALESCE(sum(EXTRACT(EPOCH FROM now() - started_at)) FILTER (WHERE status = 'running'), 0) AS elapsed
                FROM analysis_jobs
                WHERE user_id = ? AND kind = 'analyze_game' AND priority = ?
                """,
                userId,
                FIRST_PASS_PRIORITY,
            )
        val pending = (row["pending"] as Number).toInt()
        val running = (row["running"] as Number).toInt()
        val estimate =
            if (pending + running == 0) {
                null
            } else {
                val typical = typicalSeconds()
                val runningLeft = running * max(typical - (row["elapsed"] as Number).toDouble() / max(running, 1), MIN_REMAINING_SECONDS)
                max(pending * typical + runningLeft, MIN_REMAINING_SECONDS).roundToInt()
            }
        return FirstPassDto((row["finished"] as Number).toInt(), (row["total"] as Number).toInt(), estimate)
    }

    /** Median seconds of the last finished first-pass jobs, or [DEFAULT_FIRST_PASS_SECONDS]. */
    private fun typicalSeconds(): Double =
        jdbc.queryForObject(
            """
            SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY secs) FROM (
                SELECT EXTRACT(EPOCH FROM finished_at - started_at) AS secs FROM analysis_jobs
                WHERE kind = 'analyze_game' AND priority = ? AND status = 'done'
                  AND started_at IS NOT NULL AND finished_at IS NOT NULL
                ORDER BY finished_at DESC LIMIT $TYPICAL_SAMPLE
            ) recent
            """,
            Double::class.java,
            FIRST_PASS_PRIORITY,
        ) ?: DEFAULT_FIRST_PASS_SECONDS

    private fun analysisOpen(userId: UUID): Boolean =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM analysis_jobs WHERE user_id = ? AND kind = 'analyze_game' AND status IN ('pending', 'running'))",
            Boolean::class.java,
            userId,
        ) == true

    /**
     * The analyzed game whose worst user mistake in its current run loses the most win
     * percentage, preferring games that already have a puzzle (data_model.md: current run and
     * owner filters).
     */
    private fun mostInstructive(userId: UUID): InstructiveGameDto? =
        jdbc
            .query(
                """
                SELECT g.id, g.opp_username, g.played_at, mv.ply,
                       EXISTS (SELECT 1 FROM puzzles p JOIN mistakes pm ON pm.id = p.source_mistake_id
                               WHERE pm.game_id = g.id AND p.user_id = g.user_id) AS has_puzzle
                FROM games g
                JOIN move_evals e ON e.run_id = g.current_run_id
                JOIN moves mv ON mv.id = e.move_id AND mv.color = g.user_color
                JOIN mistakes m ON m.move_eval_id = e.id
                WHERE g.user_id = ? AND g.analysis_status = 'done'
                ORDER BY has_puzzle DESC, m.severity DESC NULLS LAST, g.played_at DESC NULLS LAST
                LIMIT 1
                """,
                { rs, _ ->
                    InstructiveGameDto(
                        id = rs.getObject("id", UUID::class.java),
                        opponent = rs.getString("opp_username"),
                        playedAt = rs.getTimestamp("played_at")?.toInstant(),
                        ply = rs.getInt("ply"),
                        hasPuzzle = rs.getBoolean("has_puzzle"),
                    )
                },
                userId,
            ).firstOrNull()

    companion object {
        /** Used for the estimate until some first-pass jobs have finished (measured: about 2 s). */
        const val DEFAULT_FIRST_PASS_SECONDS = 3.0

        /** How many recent first-pass jobs the typical duration is taken from. */
        const val TYPICAL_SAMPLE = 20

        /** A running job, or the whole first pass, is never estimated at less than this. */
        const val MIN_REMAINING_SECONDS = 1.0
    }
}
