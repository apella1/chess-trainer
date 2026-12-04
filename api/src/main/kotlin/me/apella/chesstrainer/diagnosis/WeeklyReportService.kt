package me.apella.chesstrainer.diagnosis

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.selfreview.ReviewStats
import me.apella.chesstrainer.selfreview.SelfReviewService
import me.apella.chesstrainer.training.TrainingService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue
import java.sql.Timestamp
import java.time.Clock
import java.time.DayOfWeek
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.time.temporal.TemporalAdjusters
import java.util.UUID
import kotlin.math.abs

/** A cost group in a report, with how it moved since the previous report: `new`, `worse`, `better`, or `same`. */
data class ReportCostDto(
    val key: String,
    val pointsPerGame: Double,
    val resultTurningGames: Int,
    val previousPointsPerGame: Double?,
    val movement: String,
)

/** Rating in one time class over the period: from the last game before it (or its first) to its last. */
data class ReportRatingDto(
    val timeClass: String,
    val games: Int,
    val from: Int?,
    val to: Int?,
    val change: Int?,
)

data class ReportPracticeDto(
    val attempts: Int,
    val solved: Int,
)

/** Next week's priority: a costly mistake type and, when one trains it, a theme to practise. */
data class ReportPriorityDto(
    val type: String,
    val pointsPerGame: Double,
    val themeId: String?,
    val themeTitle: String?,
)

/** The stored snapshot (ADR 0033 §6). Kept as written; never recomputed. */
data class WeeklyReportPayload(
    val scope: String,
    val windowGames: Int,
    val gamesByTimeClass: Map<String, Int>,
    val ratings: List<ReportRatingDto>,
    val topCosts: List<ReportCostDto>,
    val practice: ReportPracticeDto,
    val conversion: ConversionDto,
    val timeTroubleMovesPct: Double?,
    val priorities: List<ReportPriorityDto>,
    /** Serious games reviewed and self-reviews in the period (ADR 0036 §5); null in reports made before. */
    val review: ReviewStats? = null,
)

data class WeeklyReportDto(
    val id: UUID,
    val kind: String,
    val periodStart: Instant,
    val periodEnd: Instant,
    val createdAt: Instant,
    val seen: Boolean,
    val modelVersion: String,
    val classifierVersion: String?,
    val report: WeeklyReportPayload,
)

data class WeeklyReportSummaryDto(
    val id: UUID,
    val kind: String,
    val periodStart: Instant,
    val periodEnd: Instant,
    val createdAt: Instant,
    val seen: Boolean,
    val games: Int,
    val topCost: String?,
)

/**
 * Weekly reports (Phase 13, ADR 0033 §6): a stored snapshot of the diagnosis per account. The last
 * completed ISO week's report is created lazily, at most once, when the account lists its reports;
 * on-demand reports cover the last 7 days and never replace an earlier one.
 */
@Service
class WeeklyReportService(
    private val jdbc: JdbcTemplate,
    private val diagnosis: DiagnosisService,
    private val training: TrainingService,
    private val selfReviews: SelfReviewService,
) {
    /** Replaced in tests to move "now". */
    var clock: Clock = Clock.systemUTC()

    private val mapper = jacksonObjectMapper()

    @Transactional
    fun list(trainer: Trainer): List<WeeklyReportSummaryDto> {
        ensureLastWeek(trainer)
        return jdbc.query(
            """
            SELECT id, kind, period_start, period_end, created_at, seen_at IS NOT NULL, payload::text
            FROM weekly_reports WHERE account_id = ? ORDER BY period_end DESC, created_at DESC
            """,
            { rs, _ ->
                val payload = read(rs.getString(7))
                WeeklyReportSummaryDto(
                    id = rs.getObject(1, UUID::class.java),
                    kind = rs.getString(2),
                    periodStart = rs.getTimestamp(3).toInstant(),
                    periodEnd = rs.getTimestamp(4).toInstant(),
                    createdAt = rs.getTimestamp(5).toInstant(),
                    seen = rs.getBoolean(6),
                    games = payload.gamesByTimeClass.values.sum(),
                    topCost = payload.topCosts.firstOrNull { it.key != OTHER_COST_TYPE }?.key,
                )
            },
            trainer.accountId,
        )
    }

    fun get(
        trainer: Trainer,
        id: UUID,
    ): WeeklyReportDto =
        jdbc
            .query(
                """
                SELECT id, kind, period_start, period_end, created_at, seen_at IS NOT NULL, model_version, classifier_version, payload::text
                FROM weekly_reports WHERE id = ? AND account_id = ?
                """,
                { rs, _ ->
                    WeeklyReportDto(
                        id = rs.getObject(1, UUID::class.java),
                        kind = rs.getString(2),
                        periodStart = rs.getTimestamp(3).toInstant(),
                        periodEnd = rs.getTimestamp(4).toInstant(),
                        createdAt = rs.getTimestamp(5).toInstant(),
                        seen = rs.getBoolean(6),
                        modelVersion = rs.getString(7),
                        classifierVersion = rs.getString(8),
                        report = read(rs.getString(9)),
                    )
                },
                id,
                trainer.accountId,
            ).firstOrNull() ?: throw NotFoundException("Report $id not found")

    /** A report of the last 7 days, now. Earlier reports are kept. */
    @Transactional
    fun createOnDemand(trainer: Trainer): WeeklyReportDto {
        val end = clock.instant()
        val id = create(trainer, "on_demand", end.minus(Duration.ofDays(7)), end)!!
        return get(trainer, id)
    }

    @Transactional
    fun markSeen(
        trainer: Trainer,
        id: UUID,
    ) {
        val updated =
            jdbc.update(
                "UPDATE weekly_reports SET seen_at = COALESCE(seen_at, now()) WHERE id = ? AND account_id = ?",
                id,
                trainer.accountId,
            )
        if (updated == 0) throw NotFoundException("Report $id not found")
    }

    /** Creates the last completed ISO week's report once, if the player has analyzed games by then. */
    private fun ensureLastWeek(trainer: Trainer) {
        val thisMonday =
            clock
                .instant()
                .atZone(ZoneOffset.UTC)
                .toLocalDate()
                .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant()
        val start = thisMonday.minus(Duration.ofDays(7))
        val exists =
            jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM weekly_reports WHERE account_id = ? AND kind = 'weekly' AND period_start = ?)",
                Boolean::class.java,
                trainer.accountId,
                Timestamp.from(start),
            )!!
        if (exists) return
        val analyzed =
            jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM games WHERE user_id = ? AND current_run_id IS NOT NULL AND played_at < ?)",
                Boolean::class.java,
                trainer.selfUserId,
                Timestamp.from(thisMonday),
            )!!
        if (analyzed) create(trainer, "weekly", start, thisMonday)
    }

    /** Inserts a snapshot; null when a concurrent request already created this week's report. */
    private fun create(
        trainer: Trainer,
        kind: String,
        start: Instant,
        end: Instant,
    ): UUID? {
        val d = diagnosis.diagnose(trainer, end)
        val previous = previousCosts(trainer, end)
        val topCosts =
            d.byType.take(REPORT_TOP_COSTS).map { g ->
                val before = previous[g.key]
                ReportCostDto(g.key, g.pointsPerGame, g.resultTurningGames, before, movement(before, g.pointsPerGame))
            }
        val themes = training.themeProgress(trainer)
        val priorities =
            d.byType
                .filter { it.key != OTHER_COST_TYPE }
                .take(REPORT_PRIORITIES)
                .map { g ->
                    val theme =
                        themes.firstOrNull { g.key in it.mistakeTypes && it.mastery != "mastered" }
                            ?: themes.firstOrNull { g.key in it.mistakeTypes }
                    ReportPriorityDto(g.key, g.pointsPerGame, theme?.id, theme?.title)
                }
        val payload =
            WeeklyReportPayload(
                scope = d.scope,
                windowGames = d.games,
                gamesByTimeClass = gamesByTimeClass(trainer.selfUserId, start, end),
                ratings = ratings(trainer.selfUserId, start, end),
                topCosts = topCosts,
                practice = practice(trainer.accountId, start, end),
                conversion = d.conversion,
                timeTroubleMovesPct = d.clock.timeTroubleMovesPct,
                priorities = priorities,
                review = selfReviews.stats(trainer, start, end),
            )
        return jdbc
            .query(
                """
                INSERT INTO weekly_reports (account_id, user_id, kind, period_start, period_end, model_version, classifier_version, payload)
                VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb))
                ON CONFLICT (account_id, period_start) WHERE kind = 'weekly' DO NOTHING
                RETURNING id
                """,
                { rs, _ -> rs.getObject(1, UUID::class.java) },
                trainer.accountId,
                trainer.selfUserId,
                kind,
                Timestamp.from(start),
                Timestamp.from(end),
                COST_MODEL_VERSION,
                d.classifierVersion,
                mapper.writeValueAsString(payload),
            ).firstOrNull()
    }

    /** Cost per game of each type in the account's latest report that ended no later than [end]. */
    private fun previousCosts(
        trainer: Trainer,
        end: Instant,
    ): Map<String, Double> =
        jdbc
            .query(
                """
                SELECT payload::text FROM weekly_reports WHERE account_id = ? AND period_end <= ?
                ORDER BY period_end DESC, created_at DESC LIMIT 1
                """,
                { rs, _ -> read(rs.getString(1)) },
                trainer.accountId,
                Timestamp.from(end),
            ).firstOrNull()
            ?.topCosts
            ?.associate { it.key to it.pointsPerGame }
            .orEmpty()

    private fun movement(
        before: Double?,
        now: Double,
    ): String =
        when {
            before == null -> "new"
            abs(now - before) < SAME_COST -> "same"
            now > before -> "worse"
            else -> "better"
        }

    private fun gamesByTimeClass(
        userId: UUID,
        start: Instant,
        end: Instant,
    ): Map<String, Int> =
        jdbc
            .query(
                """
                SELECT COALESCE(time_class, 'unknown'), count(*) FROM games
                WHERE user_id = ? AND played_at >= ? AND played_at < ? GROUP BY 1 ORDER BY 1
                """,
                { rs, _ -> rs.getString(1) to rs.getInt(2) },
                userId,
                Timestamp.from(start),
                Timestamp.from(end),
            ).toMap()

    private fun ratings(
        userId: UUID,
        start: Instant,
        end: Instant,
    ): List<ReportRatingDto> {
        data class Row(
            val timeClass: String,
            val playedAt: Instant,
            val rating: Int,
        )
        val rows =
            jdbc.query(
                """
                SELECT time_class, played_at, user_rating FROM games
                WHERE user_id = ? AND played_at >= ? AND played_at < ? AND user_rating IS NOT NULL AND time_class IS NOT NULL
                ORDER BY played_at
                """,
                { rs, _ -> Row(rs.getString(1), rs.getTimestamp(2).toInstant(), rs.getInt(3)) },
                userId,
                Timestamp.from(start),
                Timestamp.from(end),
            )
        return rows.groupBy { it.timeClass }.map { (timeClass, inPeriod) ->
            val before =
                jdbc
                    .query(
                        """
                        SELECT user_rating FROM games
                        WHERE user_id = ? AND time_class = ? AND played_at < ? AND user_rating IS NOT NULL
                        ORDER BY played_at DESC LIMIT 1
                        """,
                        { rs, _ -> rs.getInt(1) },
                        userId,
                        timeClass,
                        Timestamp.from(start),
                    ).firstOrNull()
            val from = before ?: inPeriod.first().rating
            val to = inPeriod.last().rating
            ReportRatingDto(timeClass, inPeriod.size, from, to, to - from)
        }
    }

    private fun practice(
        accountId: UUID,
        start: Instant,
        end: Instant,
    ): ReportPracticeDto =
        jdbc
            .query(
                """
                SELECT count(*), count(*) FILTER (WHERE solved) FROM puzzle_attempts
                WHERE account_id = ? AND attempted_at >= ? AND attempted_at < ?
                """,
                { rs, _ -> ReportPracticeDto(rs.getInt(1), rs.getInt(2)) },
                accountId,
                Timestamp.from(start),
                Timestamp.from(end),
            ).first()

    private fun read(json: String): WeeklyReportPayload = mapper.readValue(json)

    private companion object {
        /** Cost changes smaller than this (points per game) count as the same. */
        const val SAME_COST = 0.01
    }
}
