package me.apella.chesstrainer.tactics

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class TacticsRulesTest {
    @Test
    fun `Glicko-2 matches the worked example of Glickman's paper`() {
        // http://www.glicko.net/glicko/glicko2.pdf, steps 1–8: 1500/200/0.06, tau 0.5.
        val after =
            Glicko2.update(
                Glicko(1500.0, 200.0, 0.06),
                listOf(
                    GlickoResult(Glicko(1400.0, 30.0, 0.06), 1.0),
                    GlickoResult(Glicko(1550.0, 100.0, 0.06), 0.0),
                    GlickoResult(Glicko(1700.0, 300.0, 0.06), 0.0),
                ),
                0.5,
            )
        assertEquals(1464.06, after.rating, 0.01)
        assertEquals(151.52, after.rd, 0.01)
        assertEquals(0.05999, after.volatility, 0.00001)
    }

    @Test
    fun `a solve raises the rating and a miss lowers it, more for an unexpected result`() {
        val player = Glicko(1500.0, 200.0, 0.06)
        val easy = Glicko(1200.0, 80.0, 0.06)
        val hard = Glicko(1800.0, 80.0, 0.06)
        val solvedEasy = TacticsRules.rate(player, easy, solved = true).rating - 1500
        val solvedHard = TacticsRules.rate(player, hard, solved = true).rating - 1500
        val missedEasy = TacticsRules.rate(player, easy, solved = false).rating - 1500
        assertTrue(solvedEasy > 0 && solvedHard > solvedEasy, "$solvedEasy $solvedHard")
        assertTrue(missedEasy < 0 && -missedEasy > solvedEasy, "$missedEasy")
    }

    @Test
    fun `one attempt moves a rating by at most the cap`() {
        // Pure Glicko-2 takes a new player from 1500 to about 912 for missing an 899 puzzle.
        val raw = Glicko2.update(Glicko(1500.0, 350.0, 0.06), listOf(GlickoResult(Glicko(899.0, 80.0, 0.06), 0.0)), TAU)
        assertTrue(raw.rating < 1000, "${raw.rating}")
        val capped = TacticsRules.rate(Glicko(1500.0, 350.0, 0.06), Glicko(899.0, 80.0, 0.06), solved = false)
        assertEquals(1500.0 - MAX_RATING_CHANGE, capped.rating)
        assertEquals(raw.rd, capped.rd)
    }

    @Test
    fun `puzzles without a stored rating are seeded by source`() {
        assertEquals(1740.8, TacticsRules.seed("own_game", 0.8, null))
        assertEquals(1234.0, TacticsRules.seed("lichess", null, 1234))
        assertEquals(null, TacticsRules.seed("course", null, null))
    }

    @Test
    fun `the deviation stays within its bounds`() {
        var g = Glicko(INITIAL_RATING, INITIAL_RD, INITIAL_VOLATILITY)
        repeat(300) { g = TacticsRules.rate(g, Glicko(1500.0, 50.0, 0.06), solved = it % 2 == 0) }
        assertTrue(g.rd >= MIN_RD && g.rd < PROVISIONAL_RD, "${g.rd}")
        assertEquals(MAX_RD, TacticsRules.clamp(Glicko(1500.0, 900.0, 0.06)).rd)
    }

    @Test
    fun `own puzzles are seeded from the difficulty prior`() {
        assertEquals(1500.0, TacticsRules.seedFromPrior(null))
        assertEquals(1500.0, TacticsRules.seedFromPrior(0.5))
        assertEquals(1740.8, TacticsRules.seedFromPrior(0.8))
        assertEquals(1259.2, TacticsRules.seedFromPrior(0.2))
        // Clamped to 0.05–0.95.
        assertEquals(TacticsRules.seedFromPrior(0.95), TacticsRules.seedFromPrior(1.0))
        assertEquals(TacticsRules.seedFromPrior(0.05), TacticsRules.seedFromPrior(0.0))
    }

    @Test
    fun `a line is correct, right only on the first move, or wrong`() {
        val solution = listOf("e2e4", "e7e5", "g1f3")
        assertEquals(LineJudgement(LINE_CORRECT, null), TacticsRules.judgeLine(solution, solution))
        assertEquals(LineJudgement(LINE_FIRST_MOVE, 2), TacticsRules.judgeLine(listOf("e2e4", "e7e5", "f1c4"), solution))
        assertEquals(LineJudgement(LINE_FIRST_MOVE, 1), TacticsRules.judgeLine(listOf("e2e4"), solution))
        assertEquals(LineJudgement(LINE_WRONG, 0), TacticsRules.judgeLine(listOf("d2d4", "e7e5", "g1f3"), solution))
        assertEquals(LineJudgement(LINE_WRONG, 0), TacticsRules.judgeLine(emptyList(), solution))
        assertEquals(LineJudgement(LINE_FIRST_MOVE, 3), TacticsRules.judgeLine(solution + "e8e7", solution))
    }

    @Test
    fun `the success band moves the target`() {
        assertEquals(0.0, TacticsRules.bandOffset(null))
        assertEquals(-BAND_RATING_STEP, TacticsRules.bandOffset(0.5))
        assertEquals(0.0, TacticsRules.bandOffset(0.75))
        assertEquals(BAND_RATING_STEP, TacticsRules.bandOffset(0.9))
    }
}
