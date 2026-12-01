package me.apella.chesstrainer.explorer

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** ADR 0030: opening families from chess.com names (no colon) and Lichess-style names. */
class ExplorerRulesTest {
    @Test
    fun `chess com names group into their family`() {
        val cases =
            mapOf(
                "Caro Kann Defense" to "Caro Kann Defense",
                "Caro Kann Defense Advance Short Variation with 4 Nf3" to "Caro Kann Defense",
                "Caro Kann Defense 2.d4 d5 3.Nc3" to "Caro Kann Defense",
                "Queens Pawn Opening Accelerated London System" to "Queens Pawn Opening",
                "Queens Gambit Declined Three Knights Vienna Quiet Variation" to "Queens Gambit",
                "Queens Gambit Accepted 3.Nc3" to "Queens Gambit",
                "Sicilian Defense Bowdler Attack 2...e6" to "Sicilian Defense",
                "Kings Pawn Opening Leonardis Variation" to "Kings Pawn Opening",
                "Englund Gambit 2.dxe5 Nc6 3.Nf3 Qe7" to "Englund Gambit",
                "Ruy Lopez Opening Morphy Defense" to "Ruy Lopez Opening",
                "Nimzo Larsen Attack Modern Variation" to "Nimzo Larsen Attack",
                "Four Knights Game Scotch Variation" to "Four Knights Game",
                "Philidors Defence" to "Philidors Defence",
                "Italian Game: Two Knights Defense" to "Italian Game",
                "Ruy Lopez" to "Ruy Lopez",
            )
        for ((name, family) in cases) assertEquals(family, ExplorerRules.family(name), name)
    }

    @Test
    fun `names that say nothing are not openings`() {
        assertNull(ExplorerRules.family("Undefined"))
        assertNull(ExplorerRules.family("?"))
        assertNull(ExplorerRules.family("  "))
    }
}
