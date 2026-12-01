package me.apella.chesstrainer.sync

import me.apella.chesstrainer.IntegrationTestBase
import org.awaitility.Awaitility
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.TestPropertySource
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.JsonNode
import java.time.Duration

/**
 * Integration tests for the chess.com sync feature.
 *
 * Uses fixture JSON (no live network) by mocking ChesscomClient.
 * Verifies:
 * - Sync imports games from fixture data
 * - Re-sync is idempotent (no duplicates)
 * - Malformed/empty archives are handled gracefully
 * - A first sync gives the newest games a first pass (ADR 0021; one game here, to see which)
 */
@TestPropertySource(properties = ["onboarding.first-pass-games=1"])
class SyncIntegrationTest : IntegrationTestBase() {

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var objectMapper: ObjectMapper

    @MockitoBean
    private lateinit var chesscomClient: ChesscomClient

    @Test
    fun `sync imports games and re-sync is idempotent`() {
        // Setup: mock chess.com API with fixture data
        `when`(chesscomClient.fetchArchives("testuser")).thenReturn(
            listOf("https://api.chess.com/pub/player/testuser/games/2024/01")
        )
        `when`(chesscomClient.fetchArchiveGames("https://api.chess.com/pub/player/testuser/games/2024/01")).thenReturn(
            loadFixtureGames()
        )

        // Act: start sync
        val syncResponse = mockMvc.perform(
            post("/api/sync")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"username": "testuser"}""").with(signedIn("sync-owner"))
        ).andExpect(status().isAccepted()).andReturn().response

        val syncId = objectMapper.readTree(syncResponse.contentAsString)["syncId"].asText()

        // Wait for sync to complete
        Awaitility.await()
            .atMost(Duration.ofSeconds(30))
            .until {
                val result = mockMvc.perform(get("/api/sync/$syncId").with(signedIn("sync-owner")))
                    .andExpect(status().isOk())
                    .andReturn().response.contentAsString
                objectMapper.readTree(result)["status"].asText() == "done"
            }

        // Verify: games list contains 2 games
        val gamesResponse = mockMvc.perform(get("/api/games?player=testuser").with(signedIn("sync-owner")))
            .andExpect(status().isOk())
            .andReturn().response.contentAsString
        val content = objectMapper.readTree(gamesResponse)["content"]
        assertEquals(2, content.size(), "Expected 2 games after sync")

        // Act again: re-sync (should add no new games)
        val syncResponse2 = mockMvc.perform(
            post("/api/sync")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"username": "testuser"}""").with(signedIn("sync-owner"))
        ).andExpect(status().isAccepted()).andReturn().response

        val syncId2 = objectMapper.readTree(syncResponse2.contentAsString)["syncId"].asText()

        Awaitility.await()
            .atMost(Duration.ofSeconds(30))
            .until {
                val result = mockMvc.perform(get("/api/sync/$syncId2").with(signedIn("sync-owner")))
                    .andExpect(status().isOk())
                    .andReturn().response.contentAsString
                objectMapper.readTree(result)["status"].asText() == "done"
            }

        // Verify: still only 2 games (no duplicates)
        val gamesResponse2 = mockMvc.perform(get("/api/games?player=testuser").with(signedIn("sync-owner")))
            .andExpect(status().isOk())
            .andReturn().response.contentAsString
        val content2 = objectMapper.readTree(gamesResponse2)["content"]
        assertEquals(2, content2.size(), "Expected 2 games after re-sync (no duplicates)")
    }

    @Test
    fun `malformed archive is handled gracefully`() {
        `when`(chesscomClient.fetchArchives("baduser")).thenReturn(
            listOf("https://api.chess.com/pub/player/baduser/games/2024/01")
        )
        `when`(chesscomClient.fetchArchiveGames("https://api.chess.com/pub/player/baduser/games/2024/01")).thenReturn(
            emptyList()
        )

        val syncResponse = mockMvc.perform(
            post("/api/sync")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"username": "baduser"}""").with(signedIn("sync-owner"))
        ).andExpect(status().isAccepted()).andReturn().response

        val syncId = objectMapper.readTree(syncResponse.contentAsString)["syncId"].asText()

        Awaitility.await()
            .atMost(Duration.ofSeconds(30))
            .until {
                val result = mockMvc.perform(get("/api/sync/$syncId").with(signedIn("sync-owner")))
                    .andExpect(status().isOk())
                    .andReturn().response.contentAsString
                objectMapper.readTree(result)["status"].asText() == "done"
            }

        // No games should exist for this user
        val gamesResponse = mockMvc.perform(get("/api/games?player=baduser").with(signedIn("sync-owner")))
            .andExpect(status().isOk())
            .andReturn().response.contentAsString
        val content = objectMapper.readTree(gamesResponse)["content"]
        assertTrue(content.isEmpty, "Expected 0 games for baduser")
    }

    private fun syncAndWait(username: String) {
        val response = mockMvc.perform(
            post("/api/sync").contentType(MediaType.APPLICATION_JSON)
                .content("""{"username": "$username"}""").with(signedIn("sync-owner"))
        ).andExpect(status().isAccepted()).andReturn().response
        val syncId = objectMapper.readTree(response.contentAsString)["syncId"].asText()
        Awaitility.await().atMost(Duration.ofSeconds(30)).until {
            val body = mockMvc.perform(get("/api/sync/$syncId").with(signedIn("sync-owner"))).andReturn().response.contentAsString
            objectMapper.readTree(body)["status"].asText() == "done"
        }
    }

    /** external_id → (full-depth jobs, first-pass jobs) for the player's games. */
    private fun analysisJobs(username: String): Map<String, Pair<Int, Int>> =
        jdbc.query(
            """SELECT g.external_id,
                      count(*) FILTER (WHERE j.priority = 0 AND j.payload->>'first_pass' IS NULL) AS full_depth,
                      count(*) FILTER (WHERE j.priority = 1 AND j.payload->>'first_pass' = 'true') AS first_pass
               FROM games g JOIN users u ON u.id = g.user_id
               JOIN analysis_jobs j ON j.game_id = g.id AND j.kind = 'analyze_game'
               WHERE u.chesscom_username = ? GROUP BY g.external_id""",
            { rs, _ -> rs.getString(1) to (rs.getInt(2) to rs.getInt(3)) },
            username,
        ).toMap()

    @Test
    fun `a first sync gives the newest games a first pass and a later sync does not`() {
        val january = "https://api.chess.com/pub/player/fpuser/games/2024/01"
        val february = "https://api.chess.com/pub/player/fpuser/games/2024/02"
        `when`(chesscomClient.fetchArchives("fpuser")).thenReturn(listOf(january))
        `when`(chesscomClient.fetchArchiveGames(january)).thenReturn(loadFixtureGames())

        syncAndWait("fpuser")

        // Both games get the full-depth job; only the newest (game-uuid-2, later end_time) also
        // gets the first pass, since FIRST_PASS_GAMES is 1 here.
        assertEquals(mapOf("game-uuid-1" to (1 to 0), "game-uuid-2" to (1 to 1)), analysisJobs("fpuser"))

        val newer = loadFixtureGames()[1].copy(uuid = "game-uuid-3", endTime = 1707000000)
        `when`(chesscomClient.fetchArchives("fpuser")).thenReturn(listOf(january, february))
        `when`(chesscomClient.fetchArchiveGames(february)).thenReturn(listOf(newer))

        syncAndWait("fpuser")

        assertEquals((1 to 0), analysisJobs("fpuser")["game-uuid-3"], "a later sync queues no first pass")
    }

    private fun loadFixtureGames(): List<ChesscomGame> {
        val json = this::class.java.getResourceAsStream("/fixtures/games_response.json")!!
            .bufferedReader().use { it.readText() }
        return objectMapper.readValue(json, GamesResponse::class.java).games
    }
}
