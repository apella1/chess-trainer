package me.apella.chesstrainer.plan

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** One item of a stored plan, as it was made (ADR 0035 §3). */
data class PlanItemSpec(
    val key: String,
    val area: String,
    /** `reviews`, `tactics`, `theme`, `course`, `clock`, `game_review`, `playout` or `repertoire`: which attempts count towards it. */
    val kind: String,
    val title: String,
    val reason: String,
    val minutes: Int,
    /** Positions to practise. */
    val target: Int,
    val link: String,
    /** `tactics`: the mistake types it focuses on (empty: any). */
    val types: List<String> = emptyList(),
    /** `theme`: the Lichess theme id. */
    val themeId: String? = null,
)

/** The day's measures behind the skill bars, from the diagnosis when the plan was made. */
data class PlanMeasures(
    val scope: String,
    val games: Int,
    val blundersPer100: Double?,
    val blunderMoves: Int,
    val conversionPct: Double?,
    val winningGames: Int,
    val timeTroublePct: Double?,
    val clockGames: Int,
    val openingPointsPerGame: Double?,
)

/** The stored payload of `daily_plans`. */
data class PlanPayload(
    val items: List<PlanItemSpec>,
    val weights: List<AreaWeight>,
    val rating: Int?,
    val dueReviews: Int,
    val closedTypes: List<String>,
    val measures: PlanMeasures,
)

data class PlanItemDto(
    val key: String,
    val area: String,
    val kind: String,
    val title: String,
    val reason: String,
    val minutes: Int,
    val target: Int,
    /** Matching positions practised today, capped at nothing (may exceed the target). */
    val done: Int,
    val complete: Boolean,
    val link: String,
)

data class PlanDayDto(
    val day: LocalDate,
    val minutes: Int,
    val items: Int,
    val completedItems: Int,
    val complete: Boolean,
)

data class ClosureDto(
    val id: UUID,
    val type: String,
    val closedAt: Instant,
    val closeRate: Double,
    val reopenedAt: Instant?,
    val reopenRate: Double?,
    /** The latest event (closing, or reopening) has not been seen yet. */
    val unseen: Boolean,
)

data class PlanDto(
    val day: LocalDate,
    val revision: Int,
    val minutes: Int,
    val minutesChoices: List<Int>,
    val modelVersion: String,
    val items: List<PlanItemDto>,
    val completedItems: Int,
    val complete: Boolean,
    /** Complete plan days in a row, ending today, or yesterday while today is open. */
    val planStreak: Int,
    /** The last 7 days, oldest first, as their plans were made. */
    val week: List<PlanDayDto>,
    /** Where today's time went, in expected points per game (Phase 13). */
    val weights: List<AreaWeight>,
    /** Currently closed types, and reopenings not yet seen. */
    val closures: List<ClosureDto>,
    /** Serious games waiting for a self-review (ADR 0036 §4). */
    val reviewQueue: Int = 0,
)

data class PlanSettingsRequest(
    val dailyMinutes: Int,
)

data class GoalRequest(
    val timeClass: String,
    val targetRating: Int,
    val targetDate: LocalDate,
)

data class GoalSettingDto(
    val id: UUID,
    val timeClass: String,
    val targetRating: Int,
    val targetDate: LocalDate,
    val startRating: Int?,
    val createdAt: Instant,
)

data class MilestoneDto(
    val rating: Int,
    val tacticsRating: Int,
    val blundersPer100: Double,
    val conversionPct: Double,
    val current: Boolean,
    val reached: Boolean,
)

data class SkillDto(
    val key: String,
    val label: String,
    /** Null when there is no data yet: [link] and [linkText] say how to start. */
    val value: Double?,
    val target: Double,
    val unit: String,
    val higherIsBetter: Boolean,
    /** 0–1 towards the target; null without data. */
    val progress: Double?,
    val met: Boolean?,
    /** The sample behind the value, in words. */
    val sample: String?,
    val link: String,
    val linkText: String,
)

data class GoalDto(
    /** Null when the player has not set a goal. */
    val goal: GoalSettingDto?,
    val timeClass: String,
    val currentRating: Int?,
    /** Null without a goal. */
    val forecast: Forecast?,
    val minForecastGames: Int,
    val minForecastSpanDays: Int,
    val forecastWindowDays: Long,
    val milestones: List<MilestoneDto>,
    val skills: List<SkillDto>,
)
