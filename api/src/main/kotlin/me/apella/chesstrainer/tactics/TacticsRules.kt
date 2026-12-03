package me.apella.chesstrainer.tactics

import me.apella.chesstrainer.puzzles.BAND_HIGH
import me.apella.chesstrainer.puzzles.BAND_LOW
import kotlin.math.log10

/*
 * Tactics ratings and calculation mode (ADR 0034). Named constants and pure rules; the service
 * reads and writes the database.
 */

/** Stored on every rating, history row, and seeded puzzle. */
const val RATING_SYSTEM_VERSION = "glicko2-v1"

const val INITIAL_RATING = 1500.0
const val INITIAL_RD = 350.0
const val INITIAL_VOLATILITY = 0.06
const val TAU = 0.5
const val MIN_RD = 45.0
const val MAX_RD = 350.0

/** No single attempt moves a rating by more than this (ADR 0034 §1). */
const val MAX_RATING_CHANGE = 100.0

/** A rating is provisional while its deviation is above this (Lichess's threshold). */
const val PROVISIONAL_RD = 110.0

/** Seed deviation of a Lichess puzzle (the importer's maximum rating deviation). */
const val LICHESS_SEED_RD = 80.0

/** Seed deviation of an own puzzle, seeded from the engine prior. */
const val OWN_SEED_RD = 200.0

/** Rated find-the-move attempts before selection targets the rating (overall, then per motif). */
const val MIN_RATED_ATTEMPTS = 5

/** How far the target moves when recent success leaves the 70–80% band (6b). */
const val BAND_RATING_STEP = 100.0

/** Calculation mode needs the player's move, a reply, and another move. */
const val CALCULATION_MIN_PLIES = 3

/** Overall rating's motif key. */
const val OVERALL_MOTIF = "*"

const val MODE_MOVE = "move"
const val MODE_LINE = "line"

const val LINE_CORRECT = "correct"
const val LINE_FIRST_MOVE = "first_move"
const val LINE_WRONG = "wrong"

private const val PRIOR_MIN = 0.05
private const val PRIOR_MAX = 0.95
private const val DEFAULT_PRIOR = 0.5

/** The judged line: its result and the first ply (0-based) that differs, null when correct. */
data class LineJudgement(
    val result: String,
    val differsAt: Int?,
)

object TacticsRules {
    /**
     * Seed rating of an own puzzle from its difficulty prior p (ADR 0015): a 1500 player is
     * expected to fail as often as p says. Must match V23 and the SQL in PuzzleRepository.findNewPuzzles.
     */
    fun seedFromPrior(prior: Double?): Double {
        val p = (prior ?: DEFAULT_PRIOR).coerceIn(PRIOR_MIN, PRIOR_MAX)
        return Math.round((INITIAL_RATING + 400 * log10(p / (1 - p))) * 10) / 10.0
    }

    /** Calculation mode: the whole line, the first move only, or wrong. */
    fun judgeLine(
        tried: List<String>,
        solution: List<String>,
    ): LineJudgement {
        if (tried == solution) return LineJudgement(LINE_CORRECT, null)
        val differs = solution.indices.firstOrNull { it >= tried.size || tried[it] != solution[it] } ?: solution.size
        return LineJudgement(if (differs > 0) LINE_FIRST_MOVE else LINE_WRONG, differs)
    }

    /** Clamps the deviation to [MIN_RD]–[MAX_RD]. */
    fun clamp(g: Glicko) = g.copy(rd = g.rd.coerceIn(MIN_RD, MAX_RD))

    /**
     * One rated game: the new rating of [player] after scoring [solved] against [opponent]. The
     * change is capped at [MAX_RATING_CHANGE], so one puzzle never swings a provisional rating by
     * hundreds of points.
     */
    fun rate(
        player: Glicko,
        opponent: Glicko,
        solved: Boolean,
    ): Glicko {
        val next = clamp(Glicko2.update(player, listOf(GlickoResult(opponent, if (solved) 1.0 else 0.0)), TAU))
        val change = (next.rating - player.rating).coerceIn(-MAX_RATING_CHANGE, MAX_RATING_CHANGE)
        return next.copy(rating = player.rating + change)
    }

    /** The seed of a puzzle without a stored rating (§2), or null for unrated sources. */
    fun seed(
        source: String,
        prior: Double?,
        lichessRating: Int?,
    ): Double? =
        when (source) {
            "own_game" -> seedFromPrior(prior)
            "lichess" -> lichessRating?.toDouble()
            else -> null
        }

    /** The band guard of 6b: the target moves down below 70% recent success and up above 80%. */
    fun bandOffset(recentSuccessRate: Double?): Double =
        when {
            recentSuccessRate == null -> 0.0
            recentSuccessRate < BAND_LOW -> -BAND_RATING_STEP
            recentSuccessRate > BAND_HIGH -> BAND_RATING_STEP
            else -> 0.0
        }
}
