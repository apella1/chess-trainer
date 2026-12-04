package me.apella.chesstrainer.endgames

import me.apella.chesstrainer.diagnosis.CONVERSION_WIN_PCT
import me.apella.chesstrainer.diagnosis.SAVE_WIN_PCT
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** ADR 0037 §4: the play-out rules end on the goal, an impossible goal, or the move limit. */
class PlayoutRulesTest {
    private fun facts(
        pct: Double? = 90.0,
        cp: Int? = 500,
        mate: Int? = null,
        overAfterPlayer: String? = null,
        overAfterEngine: String? = null,
        promoted: Boolean = false,
        bareKing: Boolean = false,
        canMate: Boolean = true,
    ) = PlayoutFacts(
        legal = true,
        playerMove = MoveRef("e1d2", "Kd2"),
        promoted = promoted,
        fenAfterPlayer = "f",
        gameOverAfterPlayer = overAfterPlayer,
        defenderBareKing = bareKing,
        playerCanMate = canMate,
        playerScore = if (overAfterPlayer == null) ScoreFacts(cp, mate) else null,
        playerWinPct = if (overAfterPlayer == null) pct else null,
        engineMove = if (overAfterPlayer == null) MoveRef("e5f5", "Kf5") else null,
        fen = "f",
        gameOverAfterEngine = overAfterEngine,
    )

    private fun judge(
        goal: String,
        f: PlayoutFacts,
        moves: Int = 1,
        limit: Int = 10,
    ) = PlayoutRules.judge(goal, limit, moves, f)

    @Test
    fun `checkmate reaches every goal before the engine replies`() {
        for (goal in GOALS) {
            assertEquals(PlayoutOutcome(STATUS_SUCCESS, REASON_GOAL, true), judge(goal, facts(overAfterPlayer = "checkmate")))
        }
    }

    @Test
    fun `a mate goal goes on while winning and fails on a draw by rule`() {
        assertNull(judge(GOAL_MATE, facts(mate = 5)))
        assertEquals(STATUS_FAILED to REASON_DRAW_RULE, judge(GOAL_MATE, facts(overAfterPlayer = "stalemate"))!!.let { it.status to it.reason })
        assertEquals(REASON_DRAW_RULE, judge(GOAL_MATE, facts(overAfterEngine = "threefold_repetition"))!!.reason)
    }

    @Test
    fun `a promote goal needs the promotion and a winning position`() {
        assertEquals(STATUS_SUCCESS, judge(GOAL_PROMOTE, facts(promoted = true, pct = CONVERSION_WIN_PCT))!!.status)
        // Promoting into a lost or drawn position does not count, and here the goal is gone.
        assertEquals(REASON_IMPOSSIBLE, judge(GOAL_PROMOTE, facts(promoted = true, pct = 50.0))!!.reason)
        assertNull(judge(GOAL_PROMOTE, facts(promoted = false, pct = 95.0)))
    }

    @Test
    fun `a win goal is reached by a bare king, a mate score or a decisive score`() {
        assertEquals(STATUS_SUCCESS, judge(GOAL_WIN, facts(bareKing = true, cp = 500))!!.status)
        // A bare king the defender can answer by taking the last piece is not a win.
        assertEquals(REASON_IMPOSSIBLE, judge(GOAL_WIN, facts(bareKing = true, pct = 50.0, cp = 0))!!.reason)
        assertEquals(STATUS_SUCCESS, judge(GOAL_WIN, facts(mate = 7, cp = null))!!.status)
        assertEquals(STATUS_SUCCESS, judge(GOAL_WIN, facts(cp = WIN_SECURED_CP))!!.status)
        assertNull(judge(GOAL_WIN, facts(cp = WIN_SECURED_CP - 1)))
    }

    @Test
    fun `a win goal fails below the lost threshold, when mated, or at the move limit`() {
        assertEquals(REASON_IMPOSSIBLE, judge(GOAL_MATE, facts(pct = WIN_GOAL_LOST_PCT - 0.1, cp = 50))!!.reason)
        assertNull(judge(GOAL_MATE, facts(pct = WIN_GOAL_LOST_PCT, cp = 60)))
        assertEquals(STATUS_FAILED to REASON_MATED, judge(GOAL_MATE, facts(overAfterEngine = "checkmate"))!!.let { it.status to it.reason })
        assertEquals(STATUS_FAILED to REASON_MOVE_LIMIT, judge(GOAL_MATE, facts(), moves = 10)!!.let { it.status to it.reason })
        assertNull(judge(GOAL_MATE, facts(), moves = 9))
    }

    @Test
    fun `a draw goal holds by rule or to the move limit and fails when lost`() {
        assertEquals(STATUS_SUCCESS, judge(GOAL_DRAW, facts(overAfterPlayer = "stalemate"))!!.status)
        assertEquals(STATUS_SUCCESS, judge(GOAL_DRAW, facts(overAfterEngine = "insufficient_material", pct = 50.0))!!.status)
        assertEquals(STATUS_SUCCESS to REASON_MOVE_LIMIT, judge(GOAL_DRAW, facts(pct = 50.0, cp = 0), moves = 10)!!.let { it.status to it.reason })
        assertEquals(REASON_IMPOSSIBLE, judge(GOAL_DRAW, facts(pct = SAVE_WIN_PCT, cp = -300))!!.reason)
        assertEquals(REASON_IMPOSSIBLE, judge(GOAL_DRAW, facts(pct = 40.0, cp = null, mate = -12))!!.reason)
        assertEquals(REASON_MATED, judge(GOAL_DRAW, facts(overAfterEngine = "checkmate"))!!.reason)
        assertNull(judge(GOAL_DRAW, facts(pct = 45.0, cp = -60)))
    }
}
