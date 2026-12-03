package me.apella.chesstrainer.diagnosis

import kotlin.math.round

/** Version of the cost model and its thresholds (ADR 0033). Bump on any change below. */
const val COST_MODEL_VERSION = "1"

/** Games in the diagnosis window. */
const val DIAGNOSIS_GAMES = 50

/** Serious games needed before the window uses only serious time classes. */
const val MIN_SERIOUS_GAMES = 10

/** The time classes the roadmap's goal is about (a rapid rating). */
val SERIOUS_TIME_CLASSES = setOf("rapid", "daily")

/** Expected-result bands, from the player's win percentage. */
const val WIN_BAND_PCT = 66.7
const val LOSS_BAND_PCT = 33.3

/** A move is made in time trouble with less than this share of the base time left. */
const val TIME_TROUBLE_SHARE = 0.10

/** Plies counted as the opening for the clock profile (the explorer's window, ADR 0030). */
const val CLOCK_OPENING_PLIES = 24

/** At or below this much non-pawn material per side (Q 9, R 5, B/N 3), a position is an endgame. */
const val ENDGAME_MATERIAL = 13

/** An own move that leaves the player at or above this win percentage reached a winning position. */
const val CONVERSION_WIN_PCT = 75.0

/** An own move that leaves the player at or below this win percentage reached a losing position. */
const val SAVE_WIN_PCT = 25.0

/** Example games attached to each cost group. */
const val COST_EVIDENCE_GAMES = 3

/** Cost groups kept in a weekly report, and priorities named for next week. */
const val REPORT_TOP_COSTS = 5
const val REPORT_PRIORITIES = 3

/** Games an accuracy or conversion trend reads (newest first). */
const val TREND_GAMES = 300

/** An own move losing this many win-percentage points or more is a blunder (the standard threshold, winprob.py). */
const val BLUNDER_PCT = 15.0

/** The catch-all mistake type: reported, never ranked first. */
const val OTHER_COST_TYPE = "other"

private val LOSS_ON_TIME = Regex("(?i)\\bon time\\b|time forfeit|outoftime|timeout")

object DiagnosisMath {
    /** 2 = win band, 1 = draw band, 0 = loss band. */
    fun band(winPct: Double): Int =
        when {
            winPct >= WIN_BAND_PCT -> 2
            winPct <= LOSS_BAND_PCT -> 0
            else -> 1
        }

    fun resultRank(result: String?): Int? =
        when (result) {
            "win" -> 2
            "draw" -> 1
            "loss" -> 0
            else -> null
        }

    /** The mistake moved the expected result to a worse band and the game ended no better than that band. */
    fun isResultTurning(
        winPctBefore: Double?,
        winPctAfter: Double?,
        result: String?,
    ): Boolean {
        if (winPctBefore == null || winPctAfter == null) return false
        val rank = resultRank(result) ?: return false
        val after = band(winPctAfter)
        return after < band(winPctBefore) && rank <= after
    }

    /** Expected points a mistake cost: its win-percentage loss as a share of one game point. */
    fun points(winPctLoss: Double?): Double = (winPctLoss ?: 0.0).coerceAtLeast(0.0) / 100.0

    /** Base and increment in ms from `600` or `600+5`; null for daily (`1/86400`) and unknown controls. */
    fun timeControl(control: String?): Pair<Long, Long>? {
        if (control.isNullOrBlank() || '/' in control) return null
        val parts = control.split('+')
        val base = parts[0].toLongOrNull() ?: return null
        val inc = if (parts.size > 1) parts[1].toLongOrNull() ?: return null else 0L
        if (base <= 0) return null
        return base * 1000 to inc * 1000
    }

    /** Non-pawn material of each side, from a FEN's placement field. */
    fun nonPawnMaterial(fen: String): Pair<Int, Int> {
        var white = 0
        var black = 0
        for (c in fen.substringBefore(' ')) {
            val value =
                when (c.lowercaseChar()) {
                    'q' -> 9
                    'r' -> 5
                    'b', 'n' -> 3
                    else -> 0
                }
            if (c.isUpperCase()) white += value else black += value
        }
        return white to black
    }

    fun phase(
        ply: Int,
        fenAfter: String?,
    ): String {
        if (ply <= CLOCK_OPENING_PLIES) return "opening"
        if (fenAfter == null || fenAfter.count { it == '/' } != 7) return "middlegame"
        val (white, black) = nonPawnMaterial(fenAfter)
        return if (white <= ENDGAME_MATERIAL && black <= ENDGAME_MATERIAL) "endgame" else "middlegame"
    }

    fun isLossOnTime(
        result: String?,
        termination: String?,
    ): Boolean = result == "loss" && termination != null && LOSS_ON_TIME.containsMatchIn(termination)

    fun median(values: List<Double>): Double? {
        if (values.isEmpty()) return null
        val sorted = values.sorted()
        val mid = sorted.size / 2
        return if (sorted.size % 2 == 1) sorted[mid] else (sorted[mid - 1] + sorted[mid]) / 2
    }

    fun round2(value: Double): Double = round(value * 100) / 100

    fun round1(value: Double): Double = round(value * 10) / 10

    fun share(
        part: Int,
        whole: Int,
    ): Double? = if (whole == 0) null else round(part * 1000.0 / whole) / 10
}
