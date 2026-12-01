package me.apella.chesstrainer.sync

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

/** ADR 0028 §4: splitting the Lichess PGN stream and mapping each game. */
class LichessPgnTest {
    private fun fixture(): List<String> {
        val text = javaClass.getResource("/fixtures/lichess/games.pgn")!!.readText()
        val games = mutableListOf<String>()
        LichessPgn.split(text.lineSequence()) { games += it }
        return games
    }

    @Test
    fun `the stream splits into its games`() {
        val games = fixture()
        assertEquals(4, games.size)
        assertTrue(games.all { it.startsWith("[Event ") })
        assertTrue(games[0].endsWith("1-0"))
    }

    @Test
    fun `a game maps to the player's side, result, ratings, and opening`() {
        val (white, black) = fixture().take(2).map { LichessPgn.map(it, "lichess_me")!! }
        assertEquals("AbCdEf12", white.externalId)
        assertEquals("https://lichess.org/AbCdEf12", white.url)
        assertEquals(Instant.parse("2026-11-20T18:04:11Z"), white.playedAt)
        assertEquals("white", white.userColor)
        assertEquals("win", white.result)
        assertEquals(1720, white.userRating)
        assertEquals(1695, white.oppRating)
        assertEquals("rivalone", white.oppUsername)
        assertEquals("C50", white.eco)
        assertEquals("Italian Game", white.openingName)
        assertEquals("300", white.timeControl)
        assertEquals("blitz", white.timeClass)
        assertTrue(white.pgn.contains("[%clk 0:04:58]"))

        assertEquals("black", black.userColor)
        assertEquals("loss", black.result)
        assertEquals("600+5", black.timeControl)
        assertEquals("rapid", black.timeClass)
    }

    @Test
    fun `games from a position, and games without the player, are skipped`() {
        val games = fixture()
        assertNull(LichessPgn.map(games[2], "lichess_me"))
        assertNull(LichessPgn.map(games[0], "someone_else"))
        assertEquals("draw", LichessPgn.map(games[3], "lichess_me")!!.result)
    }

    @Test
    fun `time classes follow Lichess's estimate folded into the app's four`() {
        assertEquals("bullet", LichessPgn.timeClass("15+0")) // ultraBullet
        assertEquals("bullet", LichessPgn.timeClass("60+0"))
        assertEquals("blitz", LichessPgn.timeClass("180+2"))
        assertEquals("rapid", LichessPgn.timeClass("600+0"))
        assertEquals("rapid", LichessPgn.timeClass("1800+20")) // classical
        assertEquals("daily", LichessPgn.timeClass("-"))
        assertEquals("-", LichessPgn.timeControl("-"))
    }
}
