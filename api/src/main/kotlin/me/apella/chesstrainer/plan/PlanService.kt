package me.apella.chesstrainer.plan

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.diagnosis.DiagnosisDto
import me.apella.chesstrainer.diagnosis.DiagnosisService
import me.apella.chesstrainer.endgames.EndgameService
import me.apella.chesstrainer.play.PlayService
import me.apella.chesstrainer.practice.practiceStreak
import me.apella.chesstrainer.progress.ProgressService
import me.apella.chesstrainer.repertoire.RepertoireService
import me.apella.chesstrainer.selfreview.SelfReviewService
import me.apella.chesstrainer.training.TrainingService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue
import java.sql.Date
import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** Days of plans read back for the plan streak. */
private const val STREAK_LOOKBACK_DAYS = 60L

/** Days in the weekly view. */
private const val WEEK_DAYS = 7L

/** The daily training plan and closed weaknesses (ADR 0035). */
@Service
class PlanService(
    private val jdbc: JdbcTemplate,
    private val diagnosis: DiagnosisService,
    private val progress: ProgressService,
    private val training: TrainingService,
    private val selfReviews: SelfReviewService,
    private val endgames: EndgameService,
    private val repertoire: RepertoireService,
    private val play: PlayService,
) {
    private val mapper = jacksonObjectMapper()

    /** Replaced in tests to fix "today". */
    var clock: Clock = Clock.systemUTC()

    fun today(): LocalDate = LocalDate.now(clock.withZone(ZoneOffset.UTC))

    private data class StoredPlan(
        val day: LocalDate,
        val revision: Int,
        val minutes: Int,
        val payload: PlanPayload,
    )

    /** Today's plan, made on the first request of the day (§1). */
    @Transactional
    fun plan(trainer: Trainer): PlanDto {
        val today = today()
        val stored = latest(trainer.accountId, today) ?: make(trainer, today, 1)
        return toDto(trainer, stored)
    }

    /** Saves the daily minutes and makes the next revision of today's plan (§1). */
    @Transactional
    fun setMinutes(
        trainer: Trainer,
        minutes: Int,
    ): PlanDto {
        require(minutes in DAILY_MINUTES_CHOICES) { "dailyMinutes must be one of $DAILY_MINUTES_CHOICES" }
        jdbc.update(
            """
            INSERT INTO training_plan_settings (account_id, daily_minutes) VALUES (?, ?)
            ON CONFLICT (account_id) DO UPDATE SET daily_minutes = EXCLUDED.daily_minutes, updated_at = now()
            """,
            trainer.accountId,
            minutes,
        )
        val today = today()
        val revision = (latest(trainer.accountId, today)?.revision ?: 0) + 1
        return toDto(trainer, make(trainer, today, revision))
    }

    @Transactional
    fun markClosureSeen(
        trainer: Trainer,
        id: UUID,
    ) {
        val n =
            jdbc.update(
                """
                UPDATE weakness_closures
                SET seen_at = COALESCE(seen_at, now()),
                    reopen_seen_at = CASE WHEN reopened_at IS NULL THEN reopen_seen_at ELSE COALESCE(reopen_seen_at, now()) END
                WHERE id = ? AND account_id = ?
                """,
                id,
                trainer.accountId,
            )
        if (n == 0) throw NotFoundException("Closure $id not found")
    }

    /** The measures stored with today's plan (making it if needed), for the skill bars. */
    @Transactional
    fun todaysMeasures(trainer: Trainer): PlanMeasures = (latest(trainer.accountId, today()) ?: make(trainer, today(), 1)).payload.measures

    /** The player's latest rating in [timeClass], or null. */
    fun currentRating(
        userId: UUID,
        timeClass: String,
    ): Int? =
        jdbc
            .query(
                """
                SELECT user_rating FROM games WHERE user_id = ? AND time_class = ? AND user_rating IS NOT NULL
                AND played_at IS NOT NULL ORDER BY played_at DESC LIMIT 1
                """,
                { rs, _ -> rs.getInt(1) },
                userId,
                timeClass,
            ).firstOrNull()

    fun goalTimeClass(accountId: UUID): String =
        jdbc
            .query(
                "SELECT time_class FROM training_goals WHERE account_id = ? AND replaced_at IS NULL",
                { rs, _ -> rs.getString(1) },
                accountId,
            ).firstOrNull() ?: DEFAULT_TIME_CLASS

    // --- Making a plan -------------------------------------------------------------------------

    private fun make(
        trainer: Trainer,
        day: LocalDate,
        revision: Int,
    ): StoredPlan {
        val closed = updateClosures(trainer)
        val diag = diagnosis.diagnose(trainer)
        val rating = currentRating(trainer.selfUserId, goalTimeClass(trainer.accountId))
        val minutes = settingsMinutes(trainer.accountId)
        val due = dueReviews(trainer)
        val cost = diag.byType.associate { it.key to it.pointsPerGame }

        fun weight(type: String) = (cost[type] ?: 0.0) * if (type in closed) CLOSED_WEIGHT else 1.0
        val weights =
            listOfNotNull(
                AreaWeight(AREA_TACTICS, TACTICAL_TYPES.sumOf { weight(it) }),
                AreaWeight(AREA_ENDGAME, weight("conversion")),
                AreaWeight(AREA_OPENINGS, weight("opening_error") * PlanRules.openingWeight(rating)),
                if (hasClockDrill(trainer)) AreaWeight(AREA_CLOCK, diag.clock.timeTroublePointsPerGame) else null,
            ).map { it.copy(weight = Math.round(it.weight * 1000) / 1000.0) }
        val toReview = selfReviews.queueCount(trainer)
        // ADR 0040 §3: a practice game unless one was finished yesterday or today.
        val practiceGame = !play.finishedSince(trainer.accountId, day.minusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant())
        val allocations = PlanRules.allocate(minutes, due, weights, toReview, practiceGame)
        val items = allocations.flatMap { items(trainer, it, due, cost, closed, toReview) }
        val payload = PlanPayload(items, weights, rating, due, closed.sorted(), measures(diag))
        jdbc.update(
            """
            INSERT INTO daily_plans (account_id, day, revision, minutes, model_version, payload)
            VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb)) ON CONFLICT (account_id, day, revision) DO NOTHING
            """,
            trainer.accountId,
            Date.valueOf(day),
            revision,
            minutes,
            PLAN_MODEL_VERSION,
            mapper.writeValueAsString(payload),
        )
        // A concurrent request may have made it first: read back what is stored.
        return latest(trainer.accountId, day)!!
    }

    private fun items(
        trainer: Trainer,
        a: Allocation,
        due: Int,
        cost: Map<String, Double>,
        closed: Set<String>,
        toReview: Int,
    ): List<PlanItemSpec> {
        fun costText(points: Double?) =
            if (points == null || points <= 0) "No costly mistakes here yet" else "Costs you %.2f points per game".format(points)
        return when (a.area) {
            AREA_REVIEWS ->
                listOf(
                    PlanItemSpec(
                        "reviews",
                        a.area,
                        "reviews",
                        "Due reviews",
                        "$due ${if (due == 1) "puzzle is" else "puzzles are"} due again",
                        a.minutes,
                        minOf(due, PlanRules.target(a.minutes, MINUTES_PER_REVIEW)),
                        "/sessions",
                    ),
                )
            AREA_GAME_REVIEW ->
                listOf(
                    PlanItemSpec(
                        "game_review",
                        a.area,
                        "game_review",
                        "Review one of your games yourself",
                        "$toReview serious ${if (toReview == 1) "game is" else "games are"} waiting for your review",
                        a.minutes,
                        1,
                        "/games?tab=review",
                    ),
                )
            AREA_PRACTICE ->
                listOf(
                    PlanItemSpec(
                        "practice",
                        a.area,
                        "practice_game",
                        "Play a practice game (10+5)",
                        "Rapid habits come from playing: use your time, and look for the threat before each move",
                        a.minutes,
                        1,
                        PRACTICE_GAME_LINK,
                    ),
                )
            AREA_TACTICS -> tacticsItems(trainer, a.minutes, cost, closed)
            AREA_ENDGAME ->
                listOf(
                    PlanItemSpec(
                        "endgame",
                        a.area,
                        "playout",
                        "Endgames: play out positions",
                        "Won positions not converted: ${costText(cost["conversion"]).lowercase()}",
                        a.minutes,
                        PlanRules.target(a.minutes, MINUTES_PER_PLAYOUT),
                        "/training?tab=endgames",
                    ),
                )
            AREA_OPENINGS -> {
                val due = repertoire.dueCount(trainer)
                if (due > 0) {
                    return listOf(
                        PlanItemSpec(
                            "openings",
                            a.area,
                            "repertoire",
                            "Drill your repertoire",
                            "$due ${if (due == 1) "position is" else "positions are"} due · opening mistakes: " +
                                costText(cost["opening_error"]).lowercase(),
                            a.minutes,
                            PlanRules.target(a.minutes, MINUTES_PER_REPERTOIRE_POSITION),
                            "/repertoire?tab=drill",
                        ),
                    )
                }
                val course = progress.recommendations(trainer).recommendations.firstOrNull { it.kind == "course" && it.courseId != null }
                listOf(
                    PlanItemSpec(
                        "openings",
                        a.area,
                        "course",
                        course?.courseTitle?.let { "Opening course: $it" } ?: "Opening courses",
                        "Opening mistakes: ${costText(cost["opening_error"]).lowercase()}",
                        a.minutes,
                        PlanRules.target(a.minutes, MINUTES_PER_COURSE_POSITION),
                        course?.courseId?.let { "/training/courses/$it" } ?: "/training",
                    ),
                )
            }
            AREA_CLOCK ->
                listOf(
                    PlanItemSpec(
                        "clock",
                        a.area,
                        "clock",
                        "Timed drill: positions you missed in time trouble",
                        "Time trouble costs you points; practise deciding faster",
                        a.minutes,
                        PlanRules.target(a.minutes, MINUTES_PER_PUZZLE),
                        "/sessions?tag=time_pressure",
                    ),
                )
            else -> emptyList()
        }
    }

    private fun tacticsItems(
        trainer: Trainer,
        minutes: Int,
        cost: Map<String, Double>,
        closed: Set<String>,
    ): List<PlanItemSpec> {
        val focus =
            TACTICAL_TYPES
                .filter { (cost[it] ?: 0.0) > 0 && it !in closed }
                .sortedByDescending { cost[it] }
                .take(TACTICS_FOCUS_TYPES)
        val ownAvailable = hasNewOwnPuzzles(trainer, focus)
        val catalogue = training.themes(trainer)
        val theme =
            focus.firstNotNullOfOrNull { t -> catalogue.themes.firstOrNull { t in it.mistakeTypes } }
                ?: catalogue.themes.firstOrNull { it.id == catalogue.learnNextId }
                ?: catalogue.themes.first()
        val themeMinutes =
            when {
                !ownAvailable -> minutes
                minutes >= THEME_SPLIT_MINUTES -> (minutes / 3 / BLOCK_MINUTES) * BLOCK_MINUTES
                else -> 0
            }
        val ownMinutes = minutes - themeMinutes
        val reason =
            if (focus.isEmpty()) {
                "Tactics decide most games at every level"
            } else {
                "Costs you %.2f points per game".format(focus.sumOf { cost[it] ?: 0.0 })
            }
        return listOfNotNull(
            if (ownMinutes > 0) {
                PlanItemSpec(
                    "tactics",
                    AREA_TACTICS,
                    "tactics",
                    if (focus.isEmpty()) {
                        "Puzzles from your games"
                    } else {
                        "Puzzles from your games: ${focus.joinToString(
                            ", ",
                        ) { it.replace('_', ' ') }}"
                    },
                    reason,
                    ownMinutes,
                    PlanRules.target(ownMinutes, MINUTES_PER_PUZZLE),
                    if (focus.isEmpty()) "/sessions" else "/sessions?focus=${focus.joinToString(",")}",
                    types = focus,
                )
            } else {
                null
            },
            if (themeMinutes > 0) {
                PlanItemSpec(
                    "theme",
                    AREA_TACTICS,
                    "theme",
                    "Theme: ${theme.title}",
                    "Learn the pattern; try Calculate the line on the longer ones",
                    themeMinutes,
                    PlanRules.target(themeMinutes, MINUTES_PER_PUZZLE),
                    "/training/themes/${theme.id}",
                    themeId = theme.id,
                )
            } else {
                null
            },
        )
    }

    private fun measures(d: DiagnosisDto) =
        PlanMeasures(
            scope = d.scope,
            games = d.games,
            blundersPer100 = d.blunders.ratePerHundred,
            blunderMoves = d.blunders.moves,
            conversionPct = d.conversion.conversionPct,
            winningGames = d.conversion.winningGames,
            timeTroublePct = d.clock.timeTroubleMovesPct,
            clockGames = d.clock.games,
            openingPointsPerGame = if (d.games == 0) null else d.byType.firstOrNull { it.key == "opening_error" }?.pointsPerGame ?: 0.0,
        )

    private fun settingsMinutes(accountId: UUID): Int =
        jdbc
            .query("SELECT daily_minutes FROM training_plan_settings WHERE account_id = ?", { rs, _ -> rs.getInt(1) }, accountId)
            .firstOrNull() ?: DEFAULT_DAILY_MINUTES

    private fun dueReviews(trainer: Trainer): Int =
        jdbc.queryForObject(
            """
            SELECT count(*) FROM review_schedule rs JOIN puzzles p ON p.id = rs.puzzle_id
            WHERE rs.account_id = ? AND rs.due_at <= now() AND p.active AND p.source = 'own_game'
              AND (p.user_id = ? OR p.user_id IS NULL)
            """,
            Int::class.java,
            trainer.accountId,
            trainer.selfUserId,
        ) ?: 0

    private fun hasNewOwnPuzzles(
        trainer: Trainer,
        types: List<String>,
    ): Boolean =
        jdbc.queryForObject(
            """
            SELECT EXISTS (
                SELECT 1 FROM puzzles p
                WHERE p.active AND p.source = 'own_game' AND p.user_id = ?
                  AND (CAST(? AS text[]) IS NULL OR p.themes->>0 = ANY(CAST(? AS text[])))
                  AND NOT EXISTS (SELECT 1 FROM puzzle_attempts a WHERE a.puzzle_id = p.id AND a.account_id = ?)
            )
            """,
            Boolean::class.java,
            trainer.selfUserId,
            types.takeIf { it.isNotEmpty() }?.toTypedArray(),
            types.takeIf { it.isNotEmpty() }?.toTypedArray(),
            trainer.accountId,
        ) ?: false

    private fun hasClockDrill(trainer: Trainer): Boolean =
        jdbc.queryForObject(
            """
            SELECT EXISTS (
                SELECT 1 FROM puzzles p JOIN mistakes m ON m.id = p.source_mistake_id
                WHERE p.active AND p.source = 'own_game' AND p.user_id = ? AND 'time_pressure' = ANY(m.tags)
            )
            """,
            Boolean::class.java,
            trainer.selfUserId,
        ) ?: false

    // --- Closed weaknesses (§5) ------------------------------------------------------------------

    /** Applies the close and reopen rule to the recent windows; returns the closed types. */
    private fun updateClosures(trainer: Trainer): Set<String> {
        val open =
            jdbc
                .query(
                    "SELECT type FROM weakness_closures WHERE account_id = ? AND reopened_at IS NULL",
                    { rs, _ -> rs.getString(1) },
                    trainer.accountId,
                ).toMutableSet()
        for (w in progress.report(trainer).weaknesses) {
            if (w.type == "other") continue
            when (PlanRules.closureChange(w.type in open, w.recent.ratePerHundred, w.recent.enough)) {
                "close" -> {
                    jdbc.update(
                        """
                        INSERT INTO weakness_closures (account_id, type, close_rate) VALUES (?, ?, ?)
                        ON CONFLICT (account_id, type) WHERE reopened_at IS NULL DO NOTHING
                        """,
                        trainer.accountId,
                        w.type,
                        w.recent.ratePerHundred,
                    )
                    open += w.type
                }
                "reopen" -> {
                    jdbc.update(
                        """
                        UPDATE weakness_closures SET reopened_at = now(), reopen_rate = ?
                        WHERE account_id = ? AND type = ? AND reopened_at IS NULL
                        """,
                        w.recent.ratePerHundred,
                        trainer.accountId,
                        w.type,
                    )
                    open -= w.type
                }
            }
        }
        return open
    }

    private fun closures(accountId: UUID): List<ClosureDto> =
        jdbc.query(
            """
            SELECT id, type, closed_at, close_rate, reopened_at, reopen_rate, seen_at, reopen_seen_at
            FROM weakness_closures
            WHERE account_id = ? AND (reopened_at IS NULL OR reopen_seen_at IS NULL)
            ORDER BY COALESCE(reopened_at, closed_at) DESC
            """,
            { rs, _ ->
                val reopened = rs.getTimestamp("reopened_at")?.toInstant()
                ClosureDto(
                    id = rs.getObject("id", UUID::class.java),
                    type = rs.getString("type"),
                    closedAt = rs.getTimestamp("closed_at").toInstant(),
                    closeRate = rs.getDouble("close_rate"),
                    reopenedAt = reopened,
                    reopenRate = rs.getObject("reopen_rate") as Double?,
                    unseen = if (reopened == null) rs.getTimestamp("seen_at") == null else rs.getTimestamp("reopen_seen_at") == null,
                )
            },
            accountId,
        )

    // --- Reading plans back --------------------------------------------------------------------

    private fun latest(
        accountId: UUID,
        day: LocalDate,
    ): StoredPlan? = plans(accountId, day, day).firstOrNull()

    /** The newest revision of each day's plan from [from] to [to], oldest first. */
    private fun plans(
        accountId: UUID,
        from: LocalDate,
        to: LocalDate,
    ): List<StoredPlan> =
        jdbc.query(
            """
            SELECT DISTINCT ON (day) day, revision, minutes, payload::text FROM daily_plans
            WHERE account_id = ? AND day BETWEEN ? AND ? ORDER BY day, revision DESC
            """,
            {
                rs,
                _,
                ->
                StoredPlan(rs.getDate(1).toLocalDate(), rs.getInt(2), rs.getInt(3), mapper.readValue<PlanPayload>(rs.getString(4)))
            },
            accountId,
            Date.valueOf(from),
            Date.valueOf(to),
        )

    private fun toDto(
        trainer: Trainer,
        plan: StoredPlan,
    ): PlanDto {
        val items = plan.payload.items.map { spec -> spec to doneCount(trainer, plan.day, spec) }
        val itemDtos =
            items.map { (s, done) ->
                PlanItemDto(s.key, s.area, s.kind, s.title, s.reason, s.minutes, s.target, done, done >= s.target, s.link)
            }
        val recent = plans(trainer.accountId, plan.day.minusDays(STREAK_LOOKBACK_DAYS), plan.day)
        val completeByDay =
            recent.associate { p ->
                p.day to
                    (p.day == plan.day && itemDtos.all { it.complete } || p.day != plan.day && isComplete(trainer, p))
            }
        val week =
            recent.filter { it.day > plan.day.minusDays(WEEK_DAYS) }.map { p ->
                val done =
                    if (p.day ==
                        plan.day
                    ) {
                        itemDtos.count { it.complete }
                    } else {
                        p.payload.items.count { doneCount(trainer, p.day, it) >= it.target }
                    }
                PlanDayDto(p.day, p.minutes, p.payload.items.size, done, completeByDay[p.day] == true)
            }
        return PlanDto(
            day = plan.day,
            revision = plan.revision,
            minutes = plan.minutes,
            minutesChoices = DAILY_MINUTES_CHOICES,
            modelVersion = PLAN_MODEL_VERSION,
            items = itemDtos,
            completedItems = itemDtos.count { it.complete },
            complete = itemDtos.isNotEmpty() && itemDtos.all { it.complete },
            planStreak = practiceStreak(completeByDay.filterValues { it }.keys, plan.day),
            week = week,
            weights = plan.payload.weights,
            closures = closures(trainer.accountId),
            reviewQueue = selfReviews.queueCount(trainer),
        )
    }

    private fun isComplete(
        trainer: Trainer,
        p: StoredPlan,
    ) = p.payload.items.isNotEmpty() && p.payload.items.all { doneCount(trainer, p.day, it) >= it.target }

    /** Today's attempts that count towards an item (§3). */
    private fun doneCount(
        trainer: Trainer,
        day: LocalDate,
        item: PlanItemSpec,
    ): Int {
        val start = Timestamp.from(day.atStartOfDay(ZoneOffset.UTC).toInstant())
        val end = Timestamp.from(day.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant())
        if (item.kind == "game_review") return selfReviews.submittedBetween(trainer.accountId, start.toInstant(), end.toInstant())
        if (item.kind == "playout") return endgames.finishedBetween(trainer.accountId, start.toInstant(), end.toInstant())
        if (item.kind == "repertoire") return repertoire.answersBetween(trainer.accountId, start.toInstant(), end.toInstant())
        if (item.kind == "practice_game") return play.finishedBetween(trainer.accountId, start.toInstant(), end.toInstant())
        val earlier =
            "EXISTS (SELECT 1 FROM puzzle_attempts e WHERE e.puzzle_id = a.puzzle_id " +
                "AND e.account_id = a.account_id AND e.attempted_at < a.attempted_at)"
        val (condition, args) =
            when (item.kind) {
                "reviews" -> "p.source = 'own_game' AND $earlier" to emptyList()
                "tactics" ->
                    "p.source = 'own_game' AND NOT $earlier AND (CAST(? AS text[]) IS NULL OR p.themes->>0 = ANY(CAST(? AS text[])))" to
                        List(2) { item.types.takeIf { it.isNotEmpty() }?.toTypedArray() }
                "theme" -> "p.source = 'lichess' AND p.themes->>0 = ?" to listOf(item.themeId)
                "course" -> "p.source = 'course'" to emptyList()
                "clock" ->
                    "p.source = 'own_game' AND EXISTS (SELECT 1 FROM mistakes m " +
                        "WHERE m.id = p.source_mistake_id AND 'time_pressure' = ANY(m.tags))" to emptyList()
                else -> return 0
            }
        return jdbc.queryForObject(
            """
            SELECT count(DISTINCT a.puzzle_id) FROM puzzle_attempts a JOIN puzzles p ON p.id = a.puzzle_id
            WHERE a.account_id = ? AND a.attempted_at >= ? AND a.attempted_at < ? AND $condition
            """,
            Int::class.java,
            trainer.accountId,
            start,
            end,
            *args.toTypedArray(),
        ) ?: 0
    }
}
