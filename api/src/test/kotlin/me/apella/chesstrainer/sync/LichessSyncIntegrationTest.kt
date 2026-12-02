package me.apella.chesstrainer.sync

import me.apella.chesstrainer.IntegrationTestBase
import org.awaitility.Awaitility
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.TestPropertySource
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Lichess stands in for the network: a fixture stream, recorded calls, and scripted failures. */
class FakeLichessClient : LichessClient("http://lichess.invalid", "test") {
    data class Call(
        val username: String,
        val sinceMs: Long?,
    )

    val calls = mutableListOf<Call>()
    val failures = ArrayDeque<RuntimeException>()
    var games: List<String> = emptyList()

    override fun streamGames(
        username: String,
        sinceMs: Long?,
        onGame: (String) -> Unit,
    ) {
        calls += Call(username, sinceMs)
        failures.removeFirstOrNull()?.let { throw it }
        games.forEach(onGame)
    }
}

/** ADR 0028: linking, idempotent incremental sync, 429 handling, and standard games only. */
@TestPropertySource(properties = ["lichess.rate-limit-wait-ms=0"])
class LichessSyncIntegrationTest : IntegrationTestBase() {
    @TestConfiguration
    class FakeLichess {
        @Bean
        @Primary
        fun fakeLichessClient() = FakeLichessClient()
    }

    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var lichess: FakeLichessClient

    @MockitoBean
    private lateinit var chesscomClient: ChesscomClient

    private val mapper = jacksonObjectMapper()

    private lateinit var me: String
    private lateinit var lichessName: String

    @BeforeEach
    fun setUp() {
        me = "lsync-${UUID.randomUUID().toString().take(8)}"
        lichessName = "lm-${UUID.randomUUID().toString().take(8)}"
        `when`(chesscomClient.fetchArchives(me)).thenReturn(emptyList())
        lichess.calls.clear()
        lichess.failures.clear()
        val text = javaClass.getResource("/fixtures/lichess/games.pgn")!!.readText().replace("Lichess_Me", lichessName)
        val games = mutableListOf<String>()
        LichessPgn.split(text.lineSequence()) { games += it.replace("AbCdEf12", "A-$lichessName").replace("GhIjKl34", "G-$lichessName").replace("MnOpQr78", "M-$lichessName") }
        lichess.games = games
    }

    private fun link(name: String) =
        mockMvc.perform(
            put("/api/players/me/lichess").contentType(MediaType.APPLICATION_JSON).content("""{"username":"$name"}""").with(signedIn(me)),
        )

    private fun sync(player: String = me): Map<String, Any?> {
        val body =
            mockMvc
                .perform(post("/api/sync").contentType(MediaType.APPLICATION_JSON).content("""{"username":"$player"}""").with(signedIn(me)))
                .andExpect(status().isAccepted)
                .andReturn()
                .response.contentAsString
        val id = mapper.readTree(body)["syncId"].asString()
        var progress: Map<String, Any?> = emptyMap()
        Awaitility.await().atMost(Duration.ofSeconds(30)).until {
            val p = mockMvc.perform(get("/api/sync/$id").with(signedIn(me))).andReturn().response.contentAsString
            @Suppress("UNCHECKED_CAST")
            progress = mapper.readValue(p, Map::class.java) as Map<String, Any?>
            progress["status"] != "running"
        }
        return progress
    }

    private fun lichessGames(player: String = me): List<Map<String, Any?>> =
        jdbc.queryForList(
            "SELECT g.external_id, g.user_color, g.result, g.time_class, g.time_control, g.analysis_status FROM games g JOIN users u ON u.id = g.user_id " +
                "WHERE u.chesscom_username = ? AND g.source = 'lichess' ORDER BY g.played_at",
            player,
        )

    private fun linkPlayer(
        player: String,
        name: String,
    ) = mockMvc.perform(
        put("/api/players/$player/lichess").contentType(MediaType.APPLICATION_JSON).content("""{"username":"$name"}""").with(signedIn(me)),
    )

    private fun follow(player: String) {
        `when`(chesscomClient.fetchArchives(player)).thenReturn(emptyList())
        mockMvc
            .perform(post("/api/players").contentType(MediaType.APPLICATION_JSON).content("""{"username":"$player"}""").with(signedIn(me)))
            .andExpect(status().isCreated)
    }

    @Test
    fun `a followed player's Lichess account is linked and synced with them (ADR 0032)`() {
        val rival = "lrival-${UUID.randomUUID().toString().take(8)}"
        follow(rival)
        linkPlayer(rival, lichessName).andExpect(status().isOk).andExpect(jsonPath("$.username").value(rival))
            .andExpect(jsonPath("$.lichessUsername").value(lichessName))
            .andExpect(jsonPath("$.relation").value("following"))

        val progress = sync(rival)
        assertEquals(3, progress["lichessNewGames"])
        assertEquals(3, lichessGames(rival).size)
        assertTrue(lichessGames().isEmpty(), "the games belong to the followed player, not to me")

        mockMvc
            .perform(delete("/api/players/$rival/lichess").with(signedIn(me)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.lichessUsername").doesNotExist())
        assertEquals(3, lichessGames(rival).size, "unlinking keeps the imported games")
    }

    @Test
    fun `another account's own player, unknown players, and bad names are refused (ADR 0032)`() {
        val owner = "lowner-${UUID.randomUUID().toString().take(8)}"
        signedIn(owner) // owner has an account whose own player is owner
        follow(owner)
        linkPlayer(owner, lichessName).andExpect(status().isConflict)
        mockMvc.perform(delete("/api/players/$owner/lichess").with(signedIn(me))).andExpect(status().isConflict)
        assertNull(jdbc.queryForObject("SELECT lichess_username FROM users WHERE chesscom_username = ?", String::class.java, owner))

        linkPlayer("lnobody-${UUID.randomUUID().toString().take(8)}", lichessName).andExpect(status().isNotFound)

        val rival = "lrival-${UUID.randomUUID().toString().take(8)}"
        follow(rival)
        linkPlayer(rival, "not a name!").andExpect(status().isBadRequest)
        link(lichessName).andExpect(status().isOk) // my own player holds it now
        linkPlayer(rival, lichessName).andExpect(status().isConflict)
        linkPlayer(me, "${lichessName}x").andExpect(status().isOk).andExpect(jsonPath("$.relation").value("self"))
    }

    @Test
    fun `a linked account's standard games are imported once and queued for analysis`() {
        link(lichessName.uppercase()).andExpect(status().isOk).andExpect(jsonPath("$.lichessUsername").value(lichessName))
        mockMvc
            .perform(get("/api/auth/me").with(signedIn(me)))
            .andExpect(jsonPath("$.players[0].lichessUsername").value(lichessName))

        val first = sync()
        assertEquals("done", first["status"])
        assertEquals(3, first["lichessNewGames"]) // the game from a position is skipped
        assertNull(first["lichessError"])
        val games = lichessGames()
        assertEquals(listOf("white", "black", "white"), games.map { it["user_color"] })
        assertEquals(listOf("win", "loss", "draw"), games.map { it["result"] })
        assertEquals(listOf("blitz", "rapid", "bullet"), games.map { it["time_class"] })
        assertEquals(FakeLichessClient.Call(lichessName, null), lichess.calls.single())

        val userId = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, me)!!
        val jobs = jdbc.queryForObject("SELECT count(DISTINCT game_id) FROM analysis_jobs WHERE user_id = ? AND kind = 'analyze_game'", Int::class.java, userId)
        assertEquals(3, jobs)
        mockMvc
            .perform(get("/api/games?player=$me").with(signedIn(me)))
            .andExpect(jsonPath("$.content[0].source").value("lichess"))

        // Re-sync: from just after the newest stored game; a repeated stream adds nothing.
        val second = sync()
        assertEquals(0, second["lichessNewGames"])
        assertEquals(3, lichessGames().size)
        assertEquals(Instant.parse("2026-11-23T21:15:42Z").toEpochMilli() + 1, lichess.calls.last().sinceMs)
    }

    @Test
    fun `a 429 waits and retries once, and a second one is reported, not thrown`() {
        link(lichessName).andExpect(status().isOk)
        lichess.failures += LichessRateLimitedException()
        assertEquals(3, sync()["lichessNewGames"])
        assertEquals(2, lichess.calls.size)

        lichess.failures += LichessRateLimitedException()
        lichess.failures += LichessRateLimitedException()
        val limited = sync()
        assertEquals("done", limited["status"])
        assertTrue((limited["lichessError"] as String).contains("limiting"))
    }

    @Test
    fun `an unknown Lichess user is reported and the chess com sync still finishes`() {
        link(lichessName).andExpect(status().isOk)
        lichess.failures += LichessUserNotFoundException(lichessName)
        val progress = sync()
        assertEquals("done", progress["status"])
        assertEquals("Lichess has no user named $lichessName.", progress["lichessError"])
    }

    @Test
    fun `linking checks the name and who holds it, and unlinking keeps the games`() {
        link("x").andExpect(status().isBadRequest)
        link("bad name!").andExpect(status().isBadRequest)
        link(lichessName).andExpect(status().isOk)
        sync()

        val other = "lsync-other-${UUID.randomUUID().toString().take(8)}"
        mockMvc
            .perform(
                put("/api/players/me/lichess")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"username":"$lichessName"}""")
                    .with(signedIn(other)),
            ).andExpect(status().isConflict)

        mockMvc
            .perform(delete("/api/players/me/lichess").with(signedIn(me)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.lichessUsername").doesNotExist())
        assertEquals(3, lichessGames().size)
        lichess.calls.clear()
        sync()
        assertTrue(lichess.calls.isEmpty(), "an unlinked player is not synced from Lichess")
    }
}
