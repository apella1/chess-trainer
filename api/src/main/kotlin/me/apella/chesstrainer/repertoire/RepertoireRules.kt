package me.apella.chesstrainer.repertoire

import me.apella.chesstrainer.plan.OPENING_FULL_WEIGHT_RATING

/*
 * Repertoire rules (ADR 0038). Named constants and pure functions.
 */

const val SIDE_PLAYER = "player"
const val SIDE_OPPONENT = "opponent"
val COLORS = setOf("white", "black")
val SOURCES = setOf("course", "explorer", "game", "deviation", "manual")

/** The club band's thresholds (1200–1599, worker `winprob.RATING_BANDS`): win-percentage loss. */
const val REPERTOIRE_INACCURACY_LOSS = 6.0
const val REPERTOIRE_MISTAKE_LOSS = 11.0

const val VERDICT_OK = "ok"
const val VERDICT_INACCURACY = "inaccuracy"
const val VERDICT_MISTAKE = "mistake"

/** Player moves a line keeps below [OPENING_FULL_WEIGHT_RATING], and from it on (C16). */
const val REPERTOIRE_PLAYER_MOVES_EARLY = 6
const val REPERTOIRE_PLAYER_MOVES_FULL = 10

/** A missed drill position comes back after this many hours: the next day. */
const val DRILL_MISSED_RETRY_HOURS = 20L

/** Due positions served per drill request. */
const val DRILL_BATCH = 20

/** Deviations are looked for in own games of this window, at most this many, newest first. */
const val DEVIATION_WINDOW_DAYS = 90L
const val DEVIATION_MAX_GAMES = 200

object RepertoireRules {
    fun verdict(loss: Double): String =
        when {
            loss >= REPERTOIRE_MISTAKE_LOSS -> VERDICT_MISTAKE
            loss >= REPERTOIRE_INACCURACY_LOSS -> VERDICT_INACCURACY
            else -> VERDICT_OK
        }

    /** The player moves a line may hold for a player of [rating] (no rating: the shorter lines). */
    fun maxPlayerMoves(rating: Int?): Int =
        if (rating != null && rating >= OPENING_FULL_WEIGHT_RATING) REPERTOIRE_PLAYER_MOVES_FULL else REPERTOIRE_PLAYER_MOVES_EARLY

    /** Placement, side to move, castling, en passant (the explorer's key, ADR 0030). */
    fun positionKey(fen: String): String = fen.split(" ").take(4).joinToString(" ")

    /** The colour to move in [fen]. */
    fun toMove(fen: String): String = if (fen.split(" ").getOrNull(1) == "b") "black" else "white"
}
