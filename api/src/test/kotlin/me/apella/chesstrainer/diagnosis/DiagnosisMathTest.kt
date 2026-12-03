package me.apella.chesstrainer.diagnosis

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** ADR 0033: bands, result-turning mistakes, clocks, phases, losses on time. */
class DiagnosisMathTest {
    @Test
    fun `a mistake turns the result only when the game ends no better than its new band`() {
        // Winning to losing, game lost: turned.
        assertTrue(DiagnosisMath.isResultTurning(80.0, 20.0, "loss"))
        // Winning to drawn, game drawn: turned.
        assertTrue(DiagnosisMath.isResultTurning(80.0, 50.0, "draw"))
        // Winning to losing, but the player came back and won: not turned.
        assertFalse(DiagnosisMath.isResultTurning(80.0, 20.0, "win"))
        // A loss inside the same band: not turned.
        assertFalse(DiagnosisMath.isResultTurning(60.0, 40.0, "loss"))
        assertFalse(DiagnosisMath.isResultTurning(null, 20.0, "loss"))
        assertFalse(DiagnosisMath.isResultTurning(80.0, 20.0, null))
    }

    @Test
    fun `band edges follow the named thresholds`() {
        assertEquals(2, DiagnosisMath.band(WIN_BAND_PCT))
        assertEquals(1, DiagnosisMath.band(WIN_BAND_PCT - 0.1))
        assertEquals(0, DiagnosisMath.band(LOSS_BAND_PCT))
        assertEquals(1, DiagnosisMath.band(LOSS_BAND_PCT + 0.1))
    }

    @Test
    fun `points are the win-percentage loss as a share of a game point, never negative`() {
        assertEquals(0.25, DiagnosisMath.points(25.0))
        assertEquals(0.0, DiagnosisMath.points(-3.0))
        assertEquals(0.0, DiagnosisMath.points(null))
    }

    @Test
    fun `time controls parse base and increment, and daily or unknown controls are null`() {
        assertEquals(600_000L to 0L, DiagnosisMath.timeControl("600"))
        assertEquals(180_000L to 2_000L, DiagnosisMath.timeControl("180+2"))
        assertNull(DiagnosisMath.timeControl("1/86400"))
        assertNull(DiagnosisMath.timeControl("-"))
        assertNull(DiagnosisMath.timeControl("0"))
        assertNull(DiagnosisMath.timeControl(null))
    }

    @Test
    fun `phases come from the ply and the non-pawn material left`() {
        val start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        val rookEnding = "8/5pk1/6p1/8/8/6P1/r4PK1/R7 w - - 0 40"
        assertEquals("opening", DiagnosisMath.phase(CLOCK_OPENING_PLIES, start))
        assertEquals("middlegame", DiagnosisMath.phase(CLOCK_OPENING_PLIES + 1, start))
        assertEquals("endgame", DiagnosisMath.phase(60, rookEnding))
        assertEquals(31 to 31, DiagnosisMath.nonPawnMaterial(start))
    }

    @Test
    fun `losses on time are read from chess-com and Lichess terminations`() {
        assertTrue(DiagnosisMath.isLossOnTime("loss", "opponent won on time"))
        assertTrue(DiagnosisMath.isLossOnTime("loss", "Time forfeit"))
        assertFalse(DiagnosisMath.isLossOnTime("win", "player won on time"))
        assertFalse(DiagnosisMath.isLossOnTime("loss", "opponent won by resignation"))
    }

    @Test
    fun `median and share`() {
        assertEquals(2.0, DiagnosisMath.median(listOf(3.0, 1.0, 2.0)))
        assertEquals(2.5, DiagnosisMath.median(listOf(1.0, 2.0, 3.0, 4.0)))
        assertNull(DiagnosisMath.median(emptyList()))
        assertEquals(33.3, DiagnosisMath.share(1, 3))
        assertNull(DiagnosisMath.share(1, 0))
    }
}
