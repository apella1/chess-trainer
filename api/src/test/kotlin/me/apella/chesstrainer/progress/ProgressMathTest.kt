package me.apella.chesstrainer.progress

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** ADR 0026 §3–4: rates per 100 moves, the gates, and the test behind a direction. */
class ProgressMathTest {
    @Test
    fun `rates are mistakes per 100 of the player's moves`() {
        assertEquals(5.0, Counts(games = 30, moves = 600, mistakes = 30).ratePerHundred)
        assertEquals(1.33, Counts(games = 10, moves = 300, mistakes = 4).ratePerHundred)
        assertEquals(0.0, Counts(games = 0, moves = 0, mistakes = 0).ratePerHundred)
    }

    @Test
    fun `a window needs both enough games and enough moves`() {
        assertTrue(Counts(MIN_GAMES, MIN_MOVES, 0).enough)
        assertFalse(Counts(MIN_GAMES - 1, 10_000, 0).enough)
        assertFalse(Counts(100, MIN_MOVES - 1, 0).enough)
    }

    @Test
    fun `no direction below the gates or without practice`() {
        val baseline = Counts(30, 600, 30)
        assertEquals(Direction.NOT_PRACTISED, direction(null, null))
        assertEquals(Direction.NOT_ENOUGH_DATA, direction(baseline, Counts(3, 60, 0)))
        assertEquals(Direction.NOT_ENOUGH_DATA, direction(Counts(5, 100, 5), Counts(30, 600, 0)))
    }

    @Test
    fun `only a clear change gets a direction`() {
        val baseline = Counts(30, 600, 30) // 5 per 100
        assertEquals(Direction.FEWER, direction(baseline, Counts(15, 300, 0)))
        assertEquals(Direction.MORE, direction(baseline, Counts(15, 300, 40)))
        // 4 per 100 against 5 per 100 on these samples is within noise.
        assertEquals(Direction.NO_CLEAR_CHANGE, direction(baseline, Counts(15, 300, 12)))
        assertEquals(Direction.NO_CLEAR_CHANGE, direction(Counts(30, 600, 0), Counts(15, 300, 0)))
    }

    @Test
    fun `eco codes match single codes and ranges`() {
        assertTrue(ecoMatches("C65", listOf("C60-C99")))
        assertTrue(ecoMatches("C99", listOf("C60-C99")))
        assertFalse(ecoMatches("C59", listOf("C60-C99")))
        assertFalse(ecoMatches("D60", listOf("C60-C99")))
        assertTrue(ecoMatches("B01", listOf("B01")))
        assertFalse(ecoMatches(null, listOf("C60-C99")))
    }
}
