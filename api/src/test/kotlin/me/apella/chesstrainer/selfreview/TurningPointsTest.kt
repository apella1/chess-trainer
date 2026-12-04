package me.apella.chesstrainer.selfreview

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

/** ADR 0036 §1: turning points from the engine facts of one run. */
class TurningPointsTest {
    /** Plies alternating white/black; [own] gives the player's (white) win% before and after each own move. */
    private fun game(vararg own: Pair<Double, Double>): List<PlyFacts> =
        own.flatMapIndexed { i, (before, after) ->
            val whitePly = 2 * i + 1
            listOf(
                PlyFacts(whitePly, "white", "W$whitePly", before, after, (before - after).coerceAtLeast(0.0)),
                // The opponent keeps the evaluation: their win% is the complement of the player's.
                PlyFacts(whitePly + 1, "black", "B${whitePly + 1}", 100 - after, 100 - after, 0.0),
            )
        }

    @Test
    fun `a lost game names the last own move that crossed into a lost position`() {
        // 55 → 50 → 45 (a small loss), then a blunder 45 → 12, never recovered.
        val plies = game(55.0 to 50.0, 50.0 to 45.0, 45.0 to 12.0, 12.0 to 10.0)
        val points = TurningPoints.of(plies, "white", "loss")
        val decisive = points.single { KIND_DECISIVE in it.kinds }
        assertEquals(5, decisive.ply)
        assertTrue(KIND_SWING in decisive.kinds, "the blunder is also the largest swing")
        assertTrue(decisive.ownMove)
        assertEquals(12.0, decisive.playerWinPctAfter)
    }

    @Test
    fun `a recovered position has no decisive move`() {
        val plies = game(50.0 to 20.0, 20.0 to 60.0, 60.0 to 10.0).toMutableList()
        // The last own move drops to 10, but the opponent then blunders back to 40 (> SAVE_WIN_PCT).
        plies += PlyFacts(7, "white", "W7", 40.0, 40.0, 0.0)
        plies[5] = PlyFacts(6, "black", "B6", 90.0, 60.0, 30.0)
        val points = TurningPoints.of(plies, "white", "loss")
        assertTrue(points.none { KIND_DECISIVE in it.kinds })
    }

    @Test
    fun `missed wins are own moves that leave a winning position`() {
        val plies = game(80.0 to 78.0, 85.0 to 60.0, 60.0 to 55.0)
        val points = TurningPoints.of(plies, "white", "draw")
        val missed = points.filter { KIND_MISSED_WIN in it.kinds }
        assertEquals(listOf(3), missed.map { it.ply })
        // In a draw the same move let the win go for good.
        assertTrue(KIND_DECISIVE in missed.single().kinds)
    }

    @Test
    fun `swings keep the largest few, from either side`() {
        val plies =
            listOf(
                PlyFacts(1, "white", "a", 50.0, 38.0, 12.0),
                PlyFacts(2, "black", "b", 62.0, 30.0, 32.0),
                PlyFacts(3, "white", "c", 70.0, 50.0, 20.0),
                PlyFacts(4, "black", "d", 50.0, 39.0, 11.0),
                PlyFacts(5, "white", "e", 61.0, 51.0, 10.0),
                PlyFacts(6, "black", "f", 49.0, 45.0, 4.0),
            )
        val swings = TurningPoints.of(plies, "white", "win").filter { KIND_SWING in it.kinds }
        assertEquals(listOf(1, 2, 3), swings.map { it.ply })
        assertEquals(MAX_SWINGS, swings.size)
        assertTrue(!swings.single { it.ply == 2 }.ownMove)
    }

    @Test
    fun `the same plies give the same points, and an unanalyzed game gives none`() {
        val plies = game(55.0 to 50.0, 50.0 to 10.0)
        assertEquals(TurningPoints.of(plies, "white", "loss"), TurningPoints.of(plies, "white", "loss"))
        val unanalyzed = plies.map { it.copy(winPctBefore = null, winPctAfter = null, winPctLoss = null) }
        assertTrue(TurningPoints.of(unanalyzed, "white", "loss").isEmpty())
        assertTrue(TurningPoints.of(plies, null, "loss").isEmpty())
    }

    @Test
    fun `win percentages match the worker's formula`() {
        assertEquals(59.10258971916128, winPct(100, null), 1e-9)
        assertEquals(28.485195256375974, winPct(-250, null), 1e-9)
        assertEquals(100.0, winPct(null, 3))
        assertEquals(0.0, winPct(-50, -2))
        assertEquals(50.0, winPct(null, null))
        // The coefficient is the worker's (winprob.py), read from the source when it is mounted.
        val source = File("../worker/src/worker/winprob.py")
        if (source.exists()) {
            val coeff = Regex("_CP_COEFF = ([0-9.]+)").find(source.readText())!!.groupValues[1].toDouble()
            assertEquals(coeff, CP_COEFF)
        }
    }

    @Test
    fun `grades use the standard thresholds`() {
        assertEquals("best", grade(0.0))
        assertEquals("good", grade(4.9))
        assertEquals("inaccuracy", grade(GOOD_MAX_LOSS))
        assertEquals("mistake", grade(INACCURACY_MAX_LOSS))
        assertEquals("blunder", grade(MISTAKE_MAX_LOSS))
    }
}
