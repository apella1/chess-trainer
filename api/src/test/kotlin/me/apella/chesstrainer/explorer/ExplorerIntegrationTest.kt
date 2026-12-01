package me.apella.chesstrainer.explorer

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.JsonNode
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** ADR 0030: only movers rated 1000–1399, opening window, gates, isolation, one count per game. */
class ExplorerIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private val mapper = jacksonObjectMapper()

    private data class M(
        val ply: Int,
        val uci: String,
        val classification: String,
        val loss: Double = 0.0,
        val fen: String = "pos$ply ${if (ply % 2 == 1) "w" else "b"} KQkq -",
    )

    private fun userId(name: String) = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!!

    private fun game(
        player: String,
        externalId: String,
        userColor: String,
        userRating: Int,
        oppRating: Int,
        opening: String,
        moves: List<M>,
        version: String = "7",
        source: String = "chesscom",
        playedAt: Instant = Instant.parse("2026-11-01T10:00:00Z"),
    ) {
        val gameId = UUID.randomUUID()
        val runId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, source, external_id, pgn, user_color, user_rating, opp_rating, opening_name, played_at) VALUES (?, ?, ?, ?, '*', ?, ?, ?, ?, ?)",
            gameId,
            userId(player),
            source,
            externalId,
            userColor,
            userRating,
            oppRating,
            opening,
            Timestamp.from(playedAt),
        )
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'Stockfish 17.1', 14, 3, 'done', ?)",
            runId,
            gameId,
            version,
        )
        jdbc.update("UPDATE games SET current_run_id = ? WHERE id = ?", runId, gameId)
        for (m in moves) {
            val moveId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO moves (id, game_id, ply, color, san, uci, fen_before, fen_after) VALUES (?, ?, ?, ?, ?, ?, ?, 'x')",
                moveId,
                gameId,
                m.ply,
                if (m.ply % 2 == 1) "white" else "black",
                m.uci,
                m.uci,
                m.fen,
            )
            jdbc.update(
                "INSERT INTO move_evals (run_id, move_id, pv_json, classification, best_uci, win_pct_loss) VALUES (?, ?, '[]'::jsonb, ?, 'e2e4', ?)",
                runId,
                moveId,
                m.classification,
                m.loss,
            )
        }
    }

    private fun explore(user: String): JsonNode =
        mapper.readTree(
            mockMvc
                .perform(get("/api/explorer").with(signedIn(user)))
                .andExpect(status().isOk)
                .andReturn()
                .response.contentAsString,
        )

    private fun family(
        r: JsonNode,
        name: String,
    ): JsonNode? = r["families"].firstOrNull { it["name"].asString() == name }

    /** Ten in-band games as White with the same mistake at ply 5 and a non-counted one at ply 30. */
    private fun italianGames(
        player: String,
        tag: String,
    ) = (1..10).forEach { i ->
        game(
            player,
            "$tag-$i",
            "white",
            1200,
            1700,
            "Italian Game: Two Knights Defense",
            listOf(
                M(1, "e2e4", "book"),
                M(2, "e7e5", "blunder", 30.0), // the opponent is rated 1700: never counted
                M(3, "g1f3", "best"),
                M(5, "f3g5", "mistake", 12.0 + i),
                M(30, "a2a3", "blunder", 40.0), // outside the opening window
            ),
            playedAt = Instant.parse("2026-11-01T10:00:00Z").plusSeconds(i * 60L),
        )
    }

    @Test
    fun `only movers in the band count, in the opening window, with common mistakes gated`() {
        val me = "explore-${UUID.randomUUID().toString().take(8)}"
        signedIn(me)
        italianGames(me, "it-$me")

        val r = explore(me)
        assertEquals(1000, r["bandMin"].asInt())
        assertEquals(1400, r["bandMax"].asInt())
        assertEquals(10, r["gameSides"].asInt())
        val italian = family(r, "Italian Game")!!
        assertEquals(10, italian["gameSides"].asInt())
        assertEquals(30, italian["moves"].asInt()) // plies 1, 3, 5 of 10 games; ply 2 is the 1700 opponent's, 30 is past the window
        assertEquals(10, italian["mistakes"].asInt())
        assertEquals(33.3, italian["mistakesPer100"].asDouble())
        assertEquals("Italian Game: Two Knights Defense", italian["variations"][0]["name"].asString())
        val common = italian["commonMistakes"][0]
        assertEquals("f3g5", common["uci"].asString())
        assertEquals(10, common["times"].asInt())
        assertEquals(10, common["reached"].asInt())
        assertEquals(17.5, common["avgWinPctLoss"].asDouble())
        assertEquals("e2e4", common["bestUci"].asString())
        assertEquals(1, italian["commonMistakes"].size())
    }

    @Test
    fun `the opponent's moves count when the opponent is in the band, and a shared game counts once`() {
        val me = "explore-${UUID.randomUUID().toString().take(8)}"
        val friend = "explore-friend-${UUID.randomUUID().toString().take(8)}"
        signedIn(me)
        signedIn(friend)
        val accountId = jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ?", UUID::class.java, userId(me))!!
        jdbc.update("INSERT INTO account_players (account_id, user_id, relation) VALUES (?, ?, 'following')", accountId, userId(friend))

        // I am 1800 and play White against 1100-rated opponents: only their (Black) moves count.
        (1..10).forEach { i ->
            game(me, "sc-$me-$i", "white", 1800, 1100, "Scandinavian Defense: Main Line", listOf(M(1, "e2e4", "book"), M(2, "d7d5", "book"), M(4, "d8d5", "inaccuracy"), M(6, "d5a5", "mistake", 15.0)))
        }
        // The same ten games, imported again as the followed player's (Black) games.
        (1..10).forEach { i ->
            game(friend, "sc-$me-$i", "black", 1100, 1800, "Scandinavian Defense: Main Line", listOf(M(1, "e2e4", "book"), M(2, "d7d5", "book"), M(4, "d8d5", "inaccuracy"), M(6, "d5a5", "mistake", 15.0)))
        }

        val scandi = family(explore(me), "Scandinavian Defense")!!
        assertEquals(10, scandi["gameSides"].asInt())
        assertEquals(30, scandi["moves"].asInt()) // plies 2, 4, 6 once per game, not twice
        assertEquals(10, scandi["mistakes"].asInt()) // an inaccuracy is not a mistake
        assertEquals("d5a5", scandi["commonMistakes"][0]["uci"].asString())
    }

    @Test
    fun `other accounts, older classifiers, other sources, and small samples stay out`() {
        val me = "explore-${UUID.randomUUID().toString().take(8)}"
        val stranger = "explore-stranger-${UUID.randomUUID().toString().take(8)}"
        signedIn(me)
        signedIn(stranger)
        italianGames(stranger, "st-$stranger") // another account's player
        (1..10).forEach { i ->
            game(me, "old-$me-$i", "white", 1200, 1200, "Italian Game: Giuoco Piano", listOf(M(1, "e2e4", "mistake", 20.0)), version = "6")
            game(me, "li-$me-$i", "white", 1200, 1200, "Italian Game: Giuoco Piano", listOf(M(1, "e2e4", "mistake", 20.0)), source = "lichess")
        }
        (1..9).forEach { i -> game(me, "ruy-$me-$i", "white", 1200, 1200, "Ruy Lopez", listOf(M(1, "e2e4", "book"))) }
        // One current-version game makes version 7 the newest.
        game(me, "cur-$me", "white", 1300, 1300, "French Defense", listOf(M(1, "e2e4", "book")))

        val r = explore(me)
        assertEquals("7", r["classifierVersion"].asString())
        assertNull(family(r, "Italian Game"), "older classifier, Lichess, and another account's games are left out")
        assertNull(family(r, "Ruy Lopez"), "9 game-sides are below the gate")
        assertEquals(10, r["otherSourceGames"].asInt())
        assertEquals(10, r["gameSides"].asInt()) // White's side of 9 Ruy Lopez games and 1 French Defense
        assertTrue(r["families"].isEmpty)
    }
}
