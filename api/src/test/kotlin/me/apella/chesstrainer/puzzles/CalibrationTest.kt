package me.apella.chesstrainer.puzzles

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** ADR 0015: the band rule and the blend, at the edges. */
class CalibrationTest {
    /** [solved] of [CALIBRATION_WINDOW] attempts, all at difficulty 0.5. */
    private fun window(solved: Int) = List(CALIBRATION_WINDOW) { RecentAttempt(solved = it < solved, difficulty = 0.5) }

    @Test
    fun `below the band the target is one step easier`() {
        val c = calibrate(window(13)) // 65%
        assertEquals(0.5 - DIFFICULTY_STEP, c.targetDifficulty!!, 1e-9)
    }

    @Test
    fun `exactly at the lower edge the target holds`() {
        assertEquals(0.5, calibrate(window(14)).targetDifficulty!!, 1e-9) // 70%
    }

    @Test
    fun `exactly at the upper edge the target holds`() {
        assertEquals(0.5, calibrate(window(16)).targetDifficulty!!, 1e-9) // 80%
    }

    @Test
    fun `above the band the target is one step harder`() {
        val c = calibrate(window(17)) // 85%
        assertEquals(0.5 + DIFFICULTY_STEP, c.targetDifficulty!!, 1e-9)
        assertEquals(0.85, c.recentSuccessRate!!, 1e-9)
    }

    @Test
    fun `the target stays within 0 to 1`() {
        assertEquals(0.0, calibrate(List(10) { RecentAttempt(false, 0.02) }).targetDifficulty!!, 1e-9)
        assertEquals(1.0, calibrate(List(10) { RecentAttempt(true, 0.97) }).targetDifficulty!!, 1e-9)
    }

    @Test
    fun `too few attempts means no calibration`() {
        val c = calibrate(List(CALIBRATION_MIN_ATTEMPTS - 1) { RecentAttempt(true, 0.5) })
        assertNull(c.targetDifficulty)
        assertNull(c.level)
        assertEquals(1.0, c.recentSuccessRate!!, 1e-9)
    }

    @Test
    fun `only the most recent window counts`() {
        val c = calibrate(window(20) + List(30) { RecentAttempt(false, 0.5) })
        assertEquals(CALIBRATION_WINDOW, c.recentAttempts)
        assertEquals(1.0, c.recentSuccessRate!!, 1e-9)
    }

    @Test
    fun `effective difficulty is the prior with no attempts and approaches the failure rate`() {
        assertEquals(0.3, effectiveDifficulty(0.3, 0, 0), 1e-9)
        assertEquals(DEFAULT_PRIOR, effectiveDifficulty(null, 0, 0), 1e-9)
        // 10 pseudo-attempts at 0.3 plus 10 real attempts with 8 failures: (3 + 8) / 20
        assertEquals(0.55, effectiveDifficulty(0.3, 10, 8), 1e-9)
        assertEquals(0.8, effectiveDifficulty(0.3, 100_000, 80_000), 1e-3)
    }
}
