package me.apella.chesstrainer.progress

import kotlin.math.abs
import kotlin.math.round
import kotlin.math.sqrt

/** Games in the baseline window (before practice) and in the since-practice window (ADR 0026 §3). */
const val WINDOW_GAMES = 50

/** Games that make up "recent" (evidence in recommendations, focus order). */
const val RECENT_GAMES = 20

/** Games searched for openings that match a course. */
const val COURSE_LOOKBACK_GAMES = 100

/** A window counts only with at least this many games … */
const val MIN_GAMES = 10

/** … and this many of the player's moves (ADR 0026 §4). */
const val MIN_MOVES = 300

/** |z| at or above this is a clear change (two-sided, about 95%). */
const val Z_THRESHOLD = 1.96

/** Attempts on a type's puzzles before it counts as practised. */
const val MIN_PRACTICE = 5

/** Recent attempts per type that puzzle accuracy is read from. */
const val PRACTICE_RECENT = 20

/** Below this share solved (with at least [MIN_PRACTICE] attempts) a type is struggling. */
const val STRUGGLING_ACCURACY = 0.6

/** At most this many priority types. */
const val MAX_PRIORITY_TYPES = 3

/** Mistakes of a type in the last [RECENT_GAMES] games before a theme or master game is recommended. */
const val MIN_RECENT_MISTAKES = 3

/** Games in an opening's ECO range before its course is recommended. */
const val MIN_COURSE_GAMES = 2

/** Example games attached to each recommendation. */
const val EVIDENCE_GAMES = 3

/** Followed players' most recent analyzed games searched for the same mistake. */
const val FOLLOWED_LOOKBACK_GAMES = 500

/** At most this many recommendations. */
const val MAX_RECOMMENDATIONS = 8

/** The catch-all type: never a focus, never recommended. */
const val OTHER_TYPE = "other"

/** Mistakes and moves in one window of games. */
data class Counts(
    val games: Int,
    val moves: Int,
    val mistakes: Int,
) {
    val enough: Boolean get() = games >= MIN_GAMES && moves >= MIN_MOVES

    /** Mistakes per 100 of the player's moves, two decimals. */
    val ratePerHundred: Double get() = if (moves == 0) 0.0 else round(mistakes * 10_000.0 / moves) / 100.0
}

enum class Direction(
    val wire: String,
) {
    FEWER("fewer"),
    MORE("more"),
    NO_CLEAR_CHANGE("no_clear_change"),
    NOT_ENOUGH_DATA("not_enough_data"),
    NOT_PRACTISED("not_practised"),
}

/**
 * Direction of the since-practice rate against the baseline (ADR 0026 §4): only when both
 * windows pass the gates, and only "fewer" or "more" when a two-proportion z-test of mistakes per
 * move reaches [Z_THRESHOLD].
 */
fun direction(
    baseline: Counts?,
    since: Counts?,
): Direction {
    if (baseline == null || since == null) return Direction.NOT_PRACTISED
    if (!baseline.enough || !since.enough) return Direction.NOT_ENOUGH_DATA
    val z = zScore(baseline, since) ?: return Direction.NO_CLEAR_CHANGE
    return when {
        abs(z) < Z_THRESHOLD -> Direction.NO_CLEAR_CHANGE
        z < 0 -> Direction.FEWER
        else -> Direction.MORE
    }
}

/** z of (since − baseline) for two proportions, or null when there is no variance. */
internal fun zScore(
    baseline: Counts,
    since: Counts,
): Double? {
    val n1 = baseline.moves.toDouble()
    val n2 = since.moves.toDouble()
    if (n1 == 0.0 || n2 == 0.0) return null
    val pooled = (baseline.mistakes + since.mistakes) / (n1 + n2)
    val se = sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2))
    if (se == 0.0) return null
    return (since.mistakes / n2 - baseline.mistakes / n1) / se
}

/** True when [eco] (e.g. `C65`) lies in one of [ranges] (`C60-C99` or a single code). */
fun ecoMatches(
    eco: String?,
    ranges: List<String>,
): Boolean {
    if (eco == null || eco.length < 3) return false
    val code = eco.take(3).uppercase()
    return ranges.any { r ->
        val (from, to) = r.uppercase().split("-").let { it[0] to (it.getOrNull(1) ?: it[0]) }
        code >= from && code <= to
    }
}
