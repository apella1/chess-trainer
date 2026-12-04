package me.apella.chesstrainer.endgames

import me.apella.chesstrainer.diagnosis.CONVERSION_WIN_PCT
import me.apella.chesstrainer.diagnosis.SAVE_WIN_PCT

/*
 * Play-out rules (ADR 0037 §4). The engine service gives facts; these rules decide whether the
 * goal was reached or became impossible. Pure functions, tested without Stockfish.
 */

const val GOAL_MATE = "mate"
const val GOAL_PROMOTE = "promote"
const val GOAL_WIN = "win"
const val GOAL_DRAW = "draw"
val GOALS = setOf(GOAL_MATE, GOAL_PROMOTE, GOAL_WIN, GOAL_DRAW)
val WIN_GOALS = setOf(GOAL_MATE, GOAL_PROMOTE, GOAL_WIN)

/** A `win` goal is reached at this engine score for the player (centipawns). */
const val WIN_SECURED_CP = 1000

/** A win goal is lost when the player's win percentage falls below this. */
const val WIN_GOAL_LOST_PCT = 60.0

const val STATUS_PLAYING = "playing"
const val STATUS_SUCCESS = "success"
const val STATUS_FAILED = "failed"
const val STATUS_ABANDONED = "abandoned"

const val REASON_GOAL = "goal"
const val REASON_IMPOSSIBLE = "impossible"
const val REASON_MOVE_LIMIT = "move_limit"
const val REASON_DRAW_RULE = "draw_rule"
const val REASON_MATED = "mated"
const val REASON_RESIGNED = "resigned"
const val REASON_RESTARTED = "restarted"

private const val CHECKMATE = "checkmate"

data class PlayoutOutcome(
    val status: String,
    val reason: String,
    /** True when the attempt ended on the player's move, before the engine's reply counts. */
    val beforeReply: Boolean,
)

object PlayoutRules {
    /**
     * The outcome after the player's [playerMoves]-th move, or null while play goes on.
     * [facts] must be legal.
     */
    fun judge(
        goal: String,
        moveLimit: Int,
        playerMoves: Int,
        facts: PlayoutFacts,
    ): PlayoutOutcome? {
        require(facts.legal) { "Only legal moves are judged" }
        val win = goal in WIN_GOALS

        // The player's own move ended the game.
        facts.gameOverAfterPlayer?.let { over ->
            return when {
                over == CHECKMATE -> PlayoutOutcome(STATUS_SUCCESS, REASON_GOAL, true)
                win -> PlayoutOutcome(STATUS_FAILED, REASON_DRAW_RULE, true)
                else -> PlayoutOutcome(STATUS_SUCCESS, REASON_GOAL, true)
            }
        }

        val pct = facts.playerWinPct ?: 50.0
        val score = facts.playerScore
        // Goals reached with the player's move.
        val reached =
            when (goal) {
                GOAL_PROMOTE -> facts.promoted && pct >= CONVERSION_WIN_PCT
                GOAL_WIN ->
                    (facts.defenderBareKing && facts.playerCanMate && pct >= CONVERSION_WIN_PCT) ||
                        (score?.mate ?: 0) > 0 ||
                        (score?.cp ?: Int.MIN_VALUE) >= WIN_SECURED_CP
                else -> false
            }
        if (reached) return PlayoutOutcome(STATUS_SUCCESS, REASON_GOAL, true)

        // The engine's reply ended the game.
        facts.gameOverAfterEngine?.let { over ->
            return when {
                over == CHECKMATE -> PlayoutOutcome(STATUS_FAILED, REASON_MATED, false)
                win -> PlayoutOutcome(STATUS_FAILED, REASON_DRAW_RULE, false)
                else -> PlayoutOutcome(STATUS_SUCCESS, REASON_GOAL, false)
            }
        }

        // The goal became impossible.
        val lost =
            if (win) {
                pct < WIN_GOAL_LOST_PCT
            } else {
                pct <= SAVE_WIN_PCT || (score?.mate ?: 0) < 0
            }
        if (lost) return PlayoutOutcome(STATUS_FAILED, REASON_IMPOSSIBLE, false)

        if (playerMoves >= moveLimit) {
            return PlayoutOutcome(if (win) STATUS_FAILED else STATUS_SUCCESS, REASON_MOVE_LIMIT, false)
        }
        return null
    }
}
