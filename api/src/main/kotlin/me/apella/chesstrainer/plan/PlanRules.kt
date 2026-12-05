package me.apella.chesstrainer.plan

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round
import kotlin.math.sqrt

/*
 * Goals, the daily plan, milestones, and closed weaknesses (ADR 0035). Named constants and pure
 * rules; the services read and write the database.
 */

/** Stored on every daily plan. */
const val PLAN_MODEL_VERSION = "5"

val DAILY_MINUTES_CHOICES = listOf(15, 30, 60)
const val DEFAULT_DAILY_MINUTES = 30

/** Plans are made in blocks of this many minutes; a smaller share is dropped. */
const val BLOCK_MINUTES = 5

/** Due reviews take at most this share of the day (§3). */
const val REVIEW_MAX_SHARE = 0.4
const val MINUTES_PER_REVIEW = 1.0
const val MINUTES_PER_PUZZLE = 1.5
const val MINUTES_PER_COURSE_POSITION = 2.0

/** One repertoire position recalled in the drill (ADR 0038 §5). */
const val MINUTES_PER_REPERTOIRE_POSITION = 0.5

/** One endgame played out against the engine (ADR 0037 §6). */
const val MINUTES_PER_PLAYOUT = 4.0

/** Tactics of at least this many minutes also get a theme item (a third of the time). */
const val THEME_SPLIT_MINUTES = 15

/** How many of the costliest tactical types the puzzle item focuses on. */
const val TACTICS_FOCUS_TYPES = 3

/** Below this rating, opening work counts at [OPENING_WEIGHT_EARLY] (C16). */
const val OPENING_FULL_WEIGHT_RATING = 1600
const val OPENING_WEIGHT_EARLY = 0.5

/** A closed type counts at this share of its cost (§2). */
const val CLOSED_WEIGHT = 0.25

/** §5: a type closes at or below this rate per 100 own moves over the recent games, and reopens at or above the second. */
const val CLOSE_RATE_PER_100 = 0.3
const val REOPEN_RATE_PER_100 = 0.6

/** §4: the forecast window and its minimum sample. */
const val FORECAST_WINDOW_DAYS = 120L
const val MIN_FORECAST_GAMES = 20
const val MIN_FORECAST_SPAN_DAYS = 14

/** Two-sided 80% normal quantile. */
const val Z_80 = 1.2816

/** §7: skill targets that are not per stage. */
const val TIME_TROUBLE_TARGET_PCT = 5.0
const val OPENING_POINTS_TARGET = 0.03

/** The default time class of the milestones when there is no goal. */
const val DEFAULT_TIME_CLASS = "rapid"

const val AREA_REVIEWS = "reviews"
const val AREA_TACTICS = "tactics"
const val AREA_ENDGAME = "endgame"
const val AREA_OPENINGS = "openings"
const val AREA_CLOCK = "clock"
const val AREA_GAME_REVIEW = "game_review"
const val AREA_PRACTICE = "practice"

/** ADR 0040 §3: a 10+5 practice game takes this many minutes, on days of at least [PRACTICE_GAME_MIN_DAY]. */
const val PRACTICE_GAME_MINUTES = 25
const val PRACTICE_GAME_MIN_DAY = 60

/** The practice item's time control and link (`+` encoded for the query string). */
const val PRACTICE_GAME_TIME_CONTROL = "600+5"
const val PRACTICE_GAME_LINK = "/play?tc=600%2B5"

/** ADR 0036 §5: reviewing one queued game takes this many minutes, on days of at least [GAME_REVIEW_MIN_DAY]. */
const val REVIEW_GAME_MINUTES = 10
const val GAME_REVIEW_MIN_DAY = 30

/** ADR 0036 §5: the share of recent serious games to review yourself. */
const val REVIEW_SHARE_TARGET_PCT = 80.0

/** Mistake types trained by tactics puzzles (§2). */
val TACTICAL_TYPES =
    setOf(
        "hanging_piece",
        "missed_capture",
        "missed_fork",
        "missed_pin",
        "missed_skewer",
        "missed_mate",
        "missed_check",
        "back_rank",
        "ignored_threat",
    )

/**
 * A stage on the way to the goal and its targets (§6). Heuristics of this project, not a
 * published standard: puzzle ratings run above game ratings, so the tactics target sits 100
 * above the stage; blunders and conversion step from "rarely hang a piece" to "convert most won
 * positions".
 */
data class Milestone(
    val rating: Int,
    val tacticsRating: Int,
    val blundersPer100: Double,
    val conversionPct: Double,
)

val MILESTONES =
    listOf(
        Milestone(1200, 1300, 4.0, 50.0),
        Milestone(1400, 1500, 3.0, 60.0),
        Milestone(1600, 1700, 2.0, 70.0),
        Milestone(1800, 1900, 1.5, 75.0),
        Milestone(2000, 2100, 1.0, 80.0),
    )

/** One area and its weight in expected points per game. */
data class AreaWeight(
    val area: String,
    val weight: Double,
)

/** Minutes given to an area. */
data class Allocation(
    val area: String,
    val minutes: Int,
)

/** A least-squares forecast (§4); null fields when there are not enough games. */
data class Forecast(
    val status: String,
    val games: Int,
    val spanDays: Int,
    val currentRating: Int?,
    val trendPer30Days: Double?,
    val trendLow: Double?,
    val trendHigh: Double?,
    val projected: Int?,
    val projectedLow: Int?,
    val projectedHigh: Int?,
    val neededPer30Days: Double?,
    val daysLeft: Long,
)

object PlanRules {
    /** The stage to work towards: the first milestone above [rating] (the last one beyond 2000). */
    fun stage(rating: Int?): Milestone = MILESTONES.firstOrNull { rating == null || it.rating > rating } ?: MILESTONES.last()

    private fun floorBlock(minutes: Double) = (floor(minutes / BLOCK_MINUTES) * BLOCK_MINUTES).toInt()

    private fun ceilBlock(minutes: Double) = (ceil(minutes / BLOCK_MINUTES) * BLOCK_MINUTES).toInt()

    /** Minutes for due reviews (§3): 1 each, at least one block, at most 40% of the day. */
    fun reviewMinutes(
        due: Int,
        minutes: Int,
    ): Int {
        if (due <= 0) return 0
        val cap = max(BLOCK_MINUTES, floorBlock(minutes * REVIEW_MAX_SHARE))
        return ceilBlock(due * MINUTES_PER_REVIEW).coerceIn(BLOCK_MINUTES, cap)
    }

    /**
     * Splits the day (§3): reviews first, then a queued game to review yourself (ADR 0036 §5),
     * then the rest in blocks by weight (largest remainder),
     * so an area too small for a block gets none. Tactics take everything when nothing weighs.
     * The result never exceeds [minutes].
     */
    fun allocate(
        minutes: Int,
        dueReviews: Int,
        areas: List<AreaWeight>,
        gamesToReview: Int = 0,
        practiceGame: Boolean = false,
    ): List<Allocation> {
        val reviews = reviewMinutes(dueReviews, minutes)
        val gameReview = if (gamesToReview > 0 && minutes >= GAME_REVIEW_MIN_DAY) REVIEW_GAME_MINUTES else 0
        val practice = if (practiceGame && minutes >= PRACTICE_GAME_MIN_DAY) PRACTICE_GAME_MINUTES else 0
        val blocks = (minutes - reviews - gameReview - practice) / BLOCK_MINUTES
        val weighted = areas.filter { it.weight > 0 }
        val total = weighted.sumOf { it.weight }
        val shares =
            if (total <= 0.0) {
                listOf(AreaWeight(AREA_TACTICS, 1.0) to blocks)
            } else {
                val quotas = weighted.map { it to blocks * it.weight / total }
                val given = quotas.map { (a, q) -> a to floor(q).toInt() }.toMutableList()
                var left = blocks - given.sumOf { it.second }
                val byRemainder = quotas.indices.sortedByDescending { quotas[it].second - floor(quotas[it].second) }
                for (i in byRemainder) {
                    if (left == 0) break
                    given[i] = given[i].first to given[i].second + 1
                    left--
                }
                given
            }
        return buildList {
            if (reviews > 0) add(Allocation(AREA_REVIEWS, reviews))
            if (gameReview > 0) add(Allocation(AREA_GAME_REVIEW, gameReview))
            if (practice > 0) add(Allocation(AREA_PRACTICE, practice))
            shares.filter { it.second > 0 }.sortedByDescending { it.second }.forEach {
                add(
                    Allocation(
                        it.first.area,
                        it.second * BLOCK_MINUTES,
                    ),
                )
            }
        }
    }

    /** Positions an item of [minutes] asks for, at [perPosition] minutes each (at least 1). */
    fun target(
        minutes: Int,
        perPosition: Double,
    ) = max(1, round(minutes / perPosition).toInt())

    /** The opening weight below and above [OPENING_FULL_WEIGHT_RATING] (C16). */
    fun openingWeight(rating: Int?) = if (rating != null && rating >= OPENING_FULL_WEIGHT_RATING) 1.0 else OPENING_WEIGHT_EARLY

    /** `close`, `reopen`, or null (§5). [closed] says whether the type is currently closed. */
    fun closureChange(
        closed: Boolean,
        recentRate: Double,
        enough: Boolean,
    ): String? =
        when {
            !enough -> null
            !closed && recentRate <= CLOSE_RATE_PER_100 -> "close"
            closed && recentRate >= REOPEN_RATE_PER_100 -> "reopen"
            else -> null
        }

    /**
     * A least-squares line through (day, rating) points, oldest to newest, where day is the
     * distance from today in days (0 today, negative before) (§4). [daysAhead] is the target
     * date's distance from today.
     */
    fun forecast(
        points: List<Pair<Double, Int>>,
        target: Int,
        daysAhead: Long,
    ): Forecast {
        val n = points.size
        val span = if (n == 0) 0 else (points.last().first - points.first().first).toInt()
        val current = points.lastOrNull()?.second
        if (n < MIN_FORECAST_GAMES || span < MIN_FORECAST_SPAN_DAYS) {
            return Forecast(
                "not_enough_games",
                n,
                span,
                current,
                null,
                null,
                null,
                null,
                null,
                null,
                needed(current, target, daysAhead),
                daysAhead,
            )
        }
        val xs = points.map { it.first }
        val ys = points.map { it.second.toDouble() }
        val xMean = xs.average()
        val yMean = ys.average()
        val sxx = xs.sumOf { (it - xMean) * (it - xMean) }
        val slope = xs.indices.sumOf { (xs[it] - xMean) * (ys[it] - yMean) } / sxx
        val intercept = yMean - slope * xMean
        val residualSd = sqrt(xs.indices.sumOf { (ys[it] - intercept - slope * xs[it]).let { r -> r * r } } / (n - 2))
        val slopeSe = residualSd / sqrt(sxx)
        val x0 = daysAhead.toDouble()
        val projected = intercept + slope * x0
        val predictionSe = residualSd * sqrt(1 + 1.0 / n + (x0 - xMean) * (x0 - xMean) / sxx)
        val low = projected - Z_80 * predictionSe
        val high = projected + Z_80 * predictionSe
        val status =
            when {
                low >= target -> "on_pace"
                high < target -> "behind"
                else -> "uncertain"
            }
        return Forecast(
            status = status,
            games = n,
            spanDays = span,
            currentRating = current,
            trendPer30Days = round1(slope * 30),
            trendLow = round1((slope - Z_80 * slopeSe) * 30),
            trendHigh = round1((slope + Z_80 * slopeSe) * 30),
            projected = projected.toInt(),
            projectedLow = low.toInt(),
            projectedHigh = high.toInt(),
            neededPer30Days = needed(current, target, daysAhead),
            daysLeft = daysAhead,
        )
    }

    private fun needed(
        current: Int?,
        target: Int,
        daysAhead: Long,
    ): Double? = if (current == null || daysAhead <= 0) null else round1((target - current) * 30.0 / daysAhead)

    private fun round1(v: Double) = round(v * 10) / 10

    /** A bar's fill, 0–1: value over target, or target over value when lower is better. */
    fun progress(
        value: Double,
        target: Double,
        higherIsBetter: Boolean,
    ): Double =
        when {
            higherIsBetter -> min(1.0, max(0.0, value / target))
            value <= target -> 1.0
            else -> min(1.0, target / value)
        }
}
