package me.apella.chesstrainer.plan

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.selfreview.REVIEW_QUEUE_DAYS
import me.apella.chesstrainer.selfreview.SelfReviewService
import me.apella.chesstrainer.tactics.MODE_LINE
import me.apella.chesstrainer.tactics.MODE_MOVE
import me.apella.chesstrainer.tactics.OVERALL_MOTIF
import me.apella.chesstrainer.tactics.TacticsRatingService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.Date
import java.sql.Timestamp
import java.time.Duration
import java.time.temporal.ChronoUnit

/** The longest a goal may look ahead. */
private const val MAX_GOAL_YEARS = 5L

private val TIME_CLASSES = setOf("rapid", "blitz", "bullet", "daily")

/** The goal, its forecast, the milestones, and the skill bars (ADR 0035 §4, §6, §7). */
@Service
class GoalService(
    private val jdbc: JdbcTemplate,
    private val plans: PlanService,
    private val tactics: TacticsRatingService,
    private val selfReviews: SelfReviewService,
) {
    fun goal(trainer: Trainer): GoalDto {
        val goal = active(trainer)
        val timeClass = goal?.timeClass ?: DEFAULT_TIME_CLASS
        val current = plans.currentRating(trainer.selfUserId, timeClass)
        val today = plans.today()
        val forecast =
            goal?.let {
                PlanRules.forecast(ratingPoints(trainer, timeClass), it.targetRating, ChronoUnit.DAYS.between(today, it.targetDate))
            }
        val stage = PlanRules.stage(current)
        val milestones =
            MILESTONES.map {
                MilestoneDto(
                    it.rating,
                    it.tacticsRating,
                    it.blundersPer100,
                    it.conversionPct,
                    it == stage,
                    current != null && current >= it.rating,
                )
            }
        return GoalDto(
            goal = goal,
            timeClass = timeClass,
            currentRating = current,
            forecast = forecast,
            minForecastGames = MIN_FORECAST_GAMES,
            minForecastSpanDays = MIN_FORECAST_SPAN_DAYS,
            forecastWindowDays = FORECAST_WINDOW_DAYS,
            milestones = milestones,
            skills = skills(trainer, stage),
        )
    }

    /** Sets a new goal; the previous one is kept as replaced (§1). */
    @Transactional
    fun setGoal(
        trainer: Trainer,
        request: GoalRequest,
    ): GoalDto {
        require(request.timeClass in TIME_CLASSES) { "timeClass must be one of $TIME_CLASSES" }
        require(request.targetRating in 400..3200) { "targetRating must be between 400 and 3200" }
        val today = plans.today()
        require(request.targetDate.isAfter(today)) { "targetDate must be in the future" }
        require(!request.targetDate.isAfter(today.plusYears(MAX_GOAL_YEARS))) { "targetDate must be within $MAX_GOAL_YEARS years" }
        clear(trainer)
        jdbc.update(
            """
            INSERT INTO training_goals (account_id, time_class, target_rating, target_date, start_rating)
            VALUES (?, ?, ?, ?, ?)
            """,
            trainer.accountId,
            request.timeClass,
            request.targetRating,
            Date.valueOf(request.targetDate),
            plans.currentRating(trainer.selfUserId, request.timeClass),
        )
        return goal(trainer)
    }

    @Transactional
    fun clear(trainer: Trainer) {
        jdbc.update("UPDATE training_goals SET replaced_at = now() WHERE account_id = ? AND replaced_at IS NULL", trainer.accountId)
    }

    private fun active(trainer: Trainer): GoalSettingDto? =
        jdbc
            .query(
                """
                SELECT id, time_class, target_rating, target_date, start_rating, created_at FROM training_goals
                WHERE account_id = ? AND replaced_at IS NULL
                """,
                { rs, _ ->
                    GoalSettingDto(
                        id = rs.getObject(1, java.util.UUID::class.java),
                        timeClass = rs.getString(2),
                        targetRating = rs.getInt(3),
                        targetDate = rs.getDate(4).toLocalDate(),
                        startRating = rs.getObject(5) as Int?,
                        createdAt = rs.getTimestamp(6).toInstant(),
                    )
                },
                trainer.accountId,
            ).firstOrNull()

    /** (days from today, rating) of the window's rated games, oldest first (§4). */
    private fun ratingPoints(
        trainer: Trainer,
        timeClass: String,
    ): List<Pair<Double, Int>> {
        val now = plans.clock.instant()
        return jdbc.query(
            """
            SELECT played_at, user_rating FROM games
            WHERE user_id = ? AND time_class = ? AND user_rating IS NOT NULL AND played_at >= ? AND played_at <= ?
            ORDER BY played_at
            """,
            { rs, _ ->
                val at = rs.getTimestamp(1).toInstant()
                -Duration.between(at, now).toMinutes() / 1440.0 to rs.getInt(2)
            },
            trainer.selfUserId,
            timeClass,
            Timestamp.from(now.minus(Duration.ofDays(FORECAST_WINDOW_DAYS))),
            Timestamp.from(now),
        )
    }

    private fun skills(
        trainer: Trainer,
        stage: Milestone,
    ): List<SkillDto> {
        val m = plans.todaysMeasures(trainer)
        val ratings = tactics.ratings(trainer.accountId).ratings
        val move = ratings.firstOrNull { it.mode == MODE_MOVE && it.motif == OVERALL_MOTIF }
        val line = ratings.firstOrNull { it.mode == MODE_LINE && it.motif == OVERALL_MOTIF }
        val games = "your last ${m.games} ${if (m.scope == "serious") "rapid and daily " else ""}games"

        fun skill(
            key: String,
            label: String,
            value: Double?,
            target: Double,
            unit: String,
            higher: Boolean,
            sample: String?,
            link: String,
            linkText: String,
        ) = SkillDto(
            key = key,
            label = label,
            value = value,
            target = target,
            unit = unit,
            higherIsBetter = higher,
            progress = value?.let { PlanRules.progress(it, target, higher) },
            met = value?.let { if (higher) it >= target else it <= target },
            sample = if (value == null) null else sample,
            link = link,
            linkText = linkText,
        )
        // A bar without data says why: no analyzed games at all, or none of the kind it measures.
        val noGames = "Sync and analyze your games"
        val analyzed = m.games > 0
        return listOf(
            skill(
                "tactics",
                "Tactics rating",
                move?.rating?.toDouble(),
                stage.tacticsRating.toDouble(),
                "",
                true,
                move?.let { "${it.attempts} rated puzzles" },
                if (move == null) "/train" else "/progress#tactics",
                if (move == null) "Solve puzzles on Train" else "Your ratings",
            ),
            skill(
                "calculation",
                "Calculation rating",
                line?.rating?.toDouble(),
                stage.tacticsRating.toDouble(),
                "",
                true,
                line?.let { "${it.attempts} rated lines" },
                "/training/themes/mate-in-two",
                if (line == null) "Calculate a mate in two" else "Calculate more lines",
            ),
            skill(
                "blunders",
                "Blunders per 100 moves",
                m.blundersPer100,
                stage.blundersPer100,
                "",
                false,
                "${m.blunderMoves} moves in $games",
                if (m.blundersPer100 == null) "/games" else "/weaknesses",
                if (m.blundersPer100 == null) noGames else "What they cost",
            ),
            skill(
                "conversion",
                "Won positions converted",
                m.conversionPct,
                stage.conversionPct,
                "%",
                true,
                "${m.winningGames} winning positions in $games",
                if (analyzed) "/training?tab=endgames" else "/games",
                when {
                    !analyzed -> noGames
                    m.conversionPct == null -> "No won positions yet: play out the endgame library"
                    else -> "Play out the positions you did not convert"
                },
            ),
            skill(
                "clock",
                "Moves in time trouble",
                m.timeTroublePct,
                TIME_TROUBLE_TARGET_PCT,
                "%",
                false,
                "${m.clockGames} games with clocks",
                if (m.timeTroublePct == null) "/games" else "/sessions?tag=time_pressure",
                when {
                    !analyzed -> noGames
                    m.timeTroublePct == null -> "No games with clocks yet: sync your timed games"
                    else -> "Drill under time pressure"
                },
            ),
            reviewSkill(trainer, ::skill),
            skill(
                "openings",
                "Opening points lost per game",
                m.openingPointsPerGame,
                OPENING_POINTS_TARGET,
                "",
                false,
                games,
                if (m.openingPointsPerGame == null) "/games" else "/training",
                if (m.openingPointsPerGame == null) noGames else "Opening courses",
            ),
        )
    }

    /** ADR 0036 §5: the share of the last [REVIEW_QUEUE_DAYS] days' serious games reviewed yourself. */
    private fun reviewSkill(
        trainer: Trainer,
        skill: (String, String, Double?, Double, String, Boolean, String?, String, String) -> SkillDto,
    ): SkillDto {
        val now = plans.clock.instant()
        val stats = selfReviews.stats(trainer, now.minus(Duration.ofDays(REVIEW_QUEUE_DAYS)), now)
        val share = if (stats.seriousGames > 0) Math.round(1000.0 * stats.seriousReviewed / stats.seriousGames) / 10.0 else null
        return skill(
            "review",
            "Serious games reviewed",
            share,
            REVIEW_SHARE_TARGET_PCT,
            "%",
            true,
            "${stats.seriousReviewed} of ${stats.seriousGames} rapid and daily games in the last $REVIEW_QUEUE_DAYS days",
            "/games?tab=review",
            if (share == null) "Play a rapid game, then review it yourself" else "Review a game yourself",
        )
    }
}
