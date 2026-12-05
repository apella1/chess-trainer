package me.apella.chesstrainer.play

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

/** ADR 0039: levels, rapid time controls, clocks, results, the blunder check's rhythm, and the PGN. */
class PlayRulesTest {
    @Test
    fun `the default level follows the rating, rounded and within range`() {
        assertEquals(DEFAULT_LEVEL, PlayRules.defaultLevel(null))
        assertEquals(1300, PlayRules.defaultLevel(1262))
        assertEquals(MIN_LEVEL, PlayRules.defaultLevel(420))
        assertEquals(MAX_LEVEL, PlayRules.defaultLevel(2900))
        assertThrows<IllegalArgumentException> { PlayRules.requireLevel(1250) }
        assertThrows<IllegalArgumentException> { PlayRules.requireLevel(700) }
    }

    @Test
    fun `only rapid time controls are offered`() {
        assertEquals(TimeControl(900, 10), PlayRules.timeControl(DEFAULT_TIME_CONTROL))
        assertEquals("15+10", PlayRules.timeControl("900+10").label)
        assertThrows<IllegalArgumentException> { PlayRules.timeControl("180+2") }
        assertThrows<IllegalArgumentException> { PlayRules.timeControl("60+0") }
    }

    @Test
    fun `a move deducts the time it took and adds the increment, unless the flag fell`() {
        assertEquals(600_000L - 12_000 + 10_000, PlayRules.clockAfterMove(600_000, 12_000, 10))
        assertNull(PlayRules.clockAfterMove(5_000, 5_000, 10))
    }

    @Test
    fun `checkmate decides the result, every other ending is a draw`() {
        assertEquals(Outcome("win", "checkmate"), PlayRules.outcome("checkmate", byPlayer = true))
        assertEquals(Outcome("loss", "checkmate"), PlayRules.outcome("checkmate", byPlayer = false))
        assertEquals(Outcome("draw", "stalemate"), PlayRules.outcome("stalemate", byPlayer = false))
    }

    @Test
    fun `the blunder check asks at every threat and after every few quiet moves`() {
        assertEquals(true to 2, PlayRules.ask(threat = true, quietMoves = 2))
        var quiet = 0
        val asks =
            (1..QUIET_CHECK_EVERY * 2).map {
                val (ask, next) = PlayRules.ask(threat = false, quietMoves = quiet)
                quiet = next
                ask
            }
        assertEquals(2, asks.count { it })
        assertTrue(PlayRules.correct(null, null))
        assertTrue(!PlayRules.correct("h5f7", null))
    }

    @Test
    fun `the PGN has clocks, a set-up position when needed, and the result`() {
        assertEquals("[%clk 0:14:58.3]", PlayRules.clk(898_340))
        val pgn =
            PlayRules.pgn(
                listOf("Event" to "Practice game", "White" to "me \"x\""),
                INITIAL_FEN,
                listOf(PlayRules.PgnMove("e4", 900_000), PlayRules.PgnMove("e5", 899_500), PlayRules.PgnMove("Nf3", null)),
                "1-0",
            )
        assertTrue(pgn.contains("[White \"me \\\"x\\\"\"]"))
        assertTrue(pgn.endsWith("1. e4 {[%clk 0:15:00.0]} e5 {[%clk 0:14:59.5]} 2. Nf3 1-0\n"), pgn)
        assertTrue(!pgn.contains("SetUp"))
        val endgame = PlayRules.pgn(emptyList(), "4k3/8/4K3/4P3/8/8/8/8 b - - 0 40", listOf(PlayRules.PgnMove("Kd8", 1000)), "*")
        assertTrue(endgame.contains("[SetUp \"1\"]\n[FEN \"4k3/8/4K3/4P3/8/8/8/8 b - - 0 40\"]"))
        assertTrue(endgame.contains("40... Kd8"))
        assertEquals("0-1", PlayRules.pgnResult("win", "black"))
        assertEquals("1/2-1/2", PlayRules.pgnResult("draw", "white"))
    }
}
