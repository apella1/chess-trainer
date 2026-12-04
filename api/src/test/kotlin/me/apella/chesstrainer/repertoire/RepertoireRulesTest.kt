package me.apella.chesstrainer.repertoire

import me.apella.chesstrainer.plan.OPENING_FULL_WEIGHT_RATING
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** ADR 0038 §2: verdicts at the club thresholds, depth by band, position keys. */
class RepertoireRulesTest {
    @Test
    fun `verdicts use the club band's thresholds`() {
        assertEquals(VERDICT_OK, RepertoireRules.verdict(REPERTOIRE_INACCURACY_LOSS - 0.1))
        assertEquals(VERDICT_INACCURACY, RepertoireRules.verdict(REPERTOIRE_INACCURACY_LOSS))
        assertEquals(VERDICT_MISTAKE, RepertoireRules.verdict(REPERTOIRE_MISTAKE_LOSS))
    }

    @Test
    fun `lines are shorter below the full opening weight rating`() {
        assertEquals(REPERTOIRE_PLAYER_MOVES_EARLY, RepertoireRules.maxPlayerMoves(null))
        assertEquals(REPERTOIRE_PLAYER_MOVES_EARLY, RepertoireRules.maxPlayerMoves(OPENING_FULL_WEIGHT_RATING - 1))
        assertEquals(REPERTOIRE_PLAYER_MOVES_FULL, RepertoireRules.maxPlayerMoves(OPENING_FULL_WEIGHT_RATING))
    }

    @Test
    fun `the move counters do not change the position key`() {
        val a = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
        val b = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 4 9"
        assertEquals(RepertoireRules.positionKey(a), RepertoireRules.positionKey(b))
        assertEquals("black", RepertoireRules.toMove(a))
    }
}
