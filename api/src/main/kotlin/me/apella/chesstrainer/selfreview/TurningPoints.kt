package me.apella.chesstrainer.selfreview

import me.apella.chesstrainer.diagnosis.CONVERSION_WIN_PCT
import me.apella.chesstrainer.diagnosis.SAVE_WIN_PCT
import kotlin.math.exp

/** Bumped whenever the rules below change; stored with each self-review (ADR 0036 §1). */
const val TURNING_POINTS_VERSION = "1"

/** A swing is a move losing at least this many win-percentage points (the standard mistake threshold). */
const val SWING_MIN_PCT = 10.0

/** The largest swings kept per game. */
const val MAX_SWINGS = 3

/** Missed wins kept per game. */
const val MAX_MISSED_WINS = 3

/** A mark finds a turning point within this many plies of it (ADR 0036 §2). */
const val MATCH_WINDOW_PLIES = 1

/** Standard grading thresholds for a proposed move, in win-percentage points lost (winprob.py). */
const val GOOD_MAX_LOSS = 5.0
const val INACCURACY_MAX_LOSS = 10.0
const val MISTAKE_MAX_LOSS = 15.0

/** The best move is clear when the second line is at least this much worse (puzzles.UNIQUENESS_THRESHOLD). */
const val CLEAR_BEST_GAP = 15.0

/** Coefficient of the Lichess win-probability formula, as in the worker's winprob.py. */
const val CP_COEFF = 0.00368208

const val KIND_SWING = "swing"
const val KIND_DECISIVE = "decisive"
const val KIND_MISSED_WIN = "missed_win"

/** One analyzed ply. Win percentages are from the mover's perspective (ADR 0004). */
data class PlyFacts(
    val ply: Int,
    val color: String,
    val san: String,
    val winPctBefore: Double?,
    val winPctAfter: Double?,
    val winPctLoss: Double?,
)

data class TurningPoint(
    val ply: Int,
    val color: String,
    val san: String,
    val kinds: List<String>,
    val winPctLoss: Double,
    /** The player's own win percentage before and after this ply. */
    val playerWinPctBefore: Double,
    val playerWinPctAfter: Double,
    val ownMove: Boolean,
)

/** Win percentage (0–100) of a score from the mover's perspective, as the worker computes it. */
fun winPct(
    cp: Int?,
    mate: Int?,
): Double =
    when {
        mate != null -> if (mate > 0) 100.0 else 0.0
        cp == null -> 50.0
        else -> 50.0 + 50.0 * (2.0 / (1.0 + exp(-CP_COEFF * cp)) - 1.0)
    }

/** The verdict for a loss in win-percentage points against the best move. */
fun grade(loss: Double): String =
    when {
        loss <= 0.0 -> "best"
        loss < GOOD_MAX_LOSS -> "good"
        loss < INACCURACY_MAX_LOSS -> "inaccuracy"
        loss < MISTAKE_MAX_LOSS -> "mistake"
        else -> "blunder"
    }

/** Engine-derived turning points of one game (ADR 0036 §1). Pure: the same plies give the same points. */
object TurningPoints {
    fun of(
        plies: List<PlyFacts>,
        userColor: String?,
        result: String?,
    ): List<TurningPoint> {
        val analyzed = plies.filter { it.winPctBefore != null && it.winPctAfter != null && it.winPctLoss != null }
        if (analyzed.isEmpty() || userColor == null) return emptyList()

        fun own(p: PlyFacts) = p.color == userColor

        fun playerAfter(p: PlyFacts) = if (own(p)) p.winPctAfter!! else 100.0 - p.winPctAfter!!

        fun playerBefore(p: PlyFacts) = if (own(p)) p.winPctBefore!! else 100.0 - p.winPctBefore!!

        val kinds = sortedMapOf<Int, MutableList<String>>()

        analyzed
            .filter { it.winPctLoss!! >= SWING_MIN_PCT }
            .sortedWith(compareByDescending<PlyFacts> { it.winPctLoss!! }.thenBy { it.ply })
            .take(MAX_SWINGS)
            .forEach { kinds.getOrPut(it.ply) { mutableListOf() }.add(KIND_SWING) }

        decisive(analyzed, result, ::own, ::playerBefore, ::playerAfter)?.let {
            kinds.getOrPut(it.ply) { mutableListOf() }.add(KIND_DECISIVE)
        }

        analyzed
            .filter {
                own(it) &&
                    it.winPctBefore!! >= CONVERSION_WIN_PCT &&
                    it.winPctAfter!! < CONVERSION_WIN_PCT &&
                    it.winPctLoss!! >= SWING_MIN_PCT
            }.sortedWith(compareByDescending<PlyFacts> { it.winPctLoss!! }.thenBy { it.ply })
            .take(MAX_MISSED_WINS)
            .forEach { kinds.getOrPut(it.ply) { mutableListOf() }.add(KIND_MISSED_WIN) }

        val byPly = analyzed.associateBy { it.ply }
        return kinds.map { (ply, k) ->
            val p = byPly.getValue(ply)
            TurningPoint(
                ply = ply,
                color = p.color,
                san = p.san,
                kinds = k,
                winPctLoss = p.winPctLoss!!,
                playerWinPctBefore = playerBefore(p),
                playerWinPctAfter = playerAfter(p),
                ownMove = own(p),
            )
        }
    }

    /**
     * The move that lost (or drew) the game: the last own move that crossed the threshold down,
     * after which the player never crossed it back up.
     */
    private fun decisive(
        plies: List<PlyFacts>,
        result: String?,
        own: (PlyFacts) -> Boolean,
        before: (PlyFacts) -> Double,
        after: (PlyFacts) -> Double,
    ): PlyFacts? {
        val stillAbove: (Double) -> Boolean =
            when (result) {
                "loss" -> { w -> w > SAVE_WIN_PCT }
                "draw" -> { w -> w >= CONVERSION_WIN_PCT }
                else -> return null
            }
        val crossing = plies.lastOrNull { own(it) && stillAbove(before(it)) && !stillAbove(after(it)) } ?: return null
        val recovered = plies.any { it.ply > crossing.ply && stillAbove(after(it)) }
        return if (recovered) null else crossing
    }
}
