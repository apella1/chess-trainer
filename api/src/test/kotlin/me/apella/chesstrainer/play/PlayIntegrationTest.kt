package me.apella.chesstrainer.play

import me.apella.chesstrainer.IntegrationTestBase
import me.apella.chesstrainer.endgames.EngineClient
import me.apella.chesstrainer.endgames.EngineUnavailableException
import me.apella.chesstrainer.endgames.LineFacts
import me.apella.chesstrainer.endgames.LineMoveFacts
import me.apella.chesstrainer.endgames.MoveRef
import me.apella.chesstrainer.endgames.PracticeFacts
import me.apella.chesstrainer.endgames.ThreatFacts
import org.hamcrest.Matchers.hasSize
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyBoolean
import org.mockito.ArgumentMatchers.anyInt
import org.mockito.ArgumentMatchers.anyList
import org.mockito.ArgumentMatchers.anyString
import org.mockito.ArgumentMatchers.nullable
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * ADR 0039: practice games keep server clocks, start where asked, run the blunder check, and are
 * stored under the account's practice player, out of rated statistics. The engine service is a
 * fake: its "FEN" carries the move count and the side to move, so the tests check the API's rules.
 */
class PlayIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var play: PlayService

    @MockitoBean
    private lateinit var engine: EngineClient

    private val mapper = jacksonObjectMapper()

    /** Player moves that end the game (by the reason), and the next engine moves' threats. */
    private val endsGame = mutableMapOf<String, String>()
    private val engineEnds = mutableMapOf<Int, String>()
    private val threats = ArrayDeque<ThreatFacts?>()
    private val calls = mutableListOf<String?>()

    private fun side(
        startFen: String,
        plies: Int,
    ): String {
        val whiteFirst = startFen.split(" ")[1] == "w"
        return if ((plies % 2 == 0) == whiteFirst) "w" else "b"
    }

    private fun fen(
        startFen: String,
        plies: Int,
    ) = "f$plies ${side(startFen, plies)} - - 0 1"

    @BeforeEach
    fun fakeEngine() {
        endsGame.clear()
        engineEnds.clear()
        threats.clear()
        calls.clear()
        `when`(engine.practiceMove(anyString(), anyList(), nullable(String::class.java), anyInt(), anyBoolean())).thenAnswer { inv ->
            val startFen = inv.arguments[0] as String

            @Suppress("UNCHECKED_CAST")
            val moves = inv.arguments[1] as List<String>
            val move = inv.arguments[2] as String?
            val wantThreat = inv.arguments[4] as Boolean
            calls += move
            if (move == "e2e5") return@thenAnswer PracticeFacts(legal = false, error = "illegal move: e2e5")
            var plies = moves.size
            if (move != null) {
                plies++
                endsGame[move]?.let {
                    return@thenAnswer PracticeFacts(true, playerMove = MoveRef(move, "P$move"), gameOverAfterPlayer = it, fen = fen(startFen, plies))
                }
            }
            plies++
            val over = engineEnds[plies]
            val threat = if (wantThreat && over == null) threats.removeFirstOrNull() else null
            PracticeFacts(
                legal = true,
                playerMove = move?.let { MoveRef(it, "P$it") },
                engineMove = MoveRef("a7a6", "E$plies"),
                engineKind = "stockfish_sampled",
                engineName = "Stockfish 17.1 at 1200",
                thinkMs = 400,
                fen = fen(startFen, plies),
                gameOverAfterEngine = over,
                threat = threat,
                threatChecked = wantThreat && over == null,
            )
        }
        `when`(engine.line(anyList(), nullable(String::class.java))).thenAnswer { inv ->
            @Suppress("UNCHECKED_CAST")
            val tokens = (inv.arguments[0] as List<String>).flatMap { it.split(" ") }.filter { !it.endsWith(".") && it.isNotBlank() }
            LineFacts(
                legal = true,
                moves =
                    tokens.mapIndexed { i, t ->
                        LineMoveFacts(t, t, if (i % 2 == 0) "white" else "black", fen(INITIAL_FEN, i), fen(INITIAL_FEN, i + 1))
                    },
            )
        }
    }

    @AfterEach
    fun resetClock() {
        play.clock = Clock.systemUTC()
    }

    private fun player(): Pair<UUID, String> {
        val name = "play-${UUID.randomUUID()}"
        signedIn(name)
        return jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!! to name
    }

    private fun accountOf(userId: UUID) =
        jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)!!

    private fun send(
        name: String,
        path: String,
        body: Map<String, Any?> = emptyMap(),
    ): ResultActions =
        mockMvc.perform(post(path).with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)))

    private fun start(
        name: String,
        body: Map<String, Any?> = emptyMap(),
    ): String {
        val response = send(name, "/api/practice/games", mapOf("level" to 1200) + body).andExpect(status().isCreated).andReturn()
        return mapper.readTree(response.response.contentAsString)["id"].asString()
    }

    private fun move(
        name: String,
        id: String,
        uci: String,
    ) = send(name, "/api/practice/games/$id/moves", mapOf("uci" to uci))

    @Test
    fun `a game keeps server clocks, refuses moves out of turn, and ends stored under the practice player`() {
        val (userId, name) = player()
        jdbc.update(
            "INSERT INTO games (user_id, external_id, pgn, user_color, played_at, result, time_class, user_rating) VALUES (?, ?, '*', 'white', now(), 'win', 'rapid', 1262)",
            userId,
            "rated-$userId",
        )
        mockMvc
            .perform(get("/api/practice").with(signedIn(name)))
            .andExpect(jsonPath("$.defaultLevel").value(1300))
            .andExpect(jsonPath("$.timeControls", hasSize<Any>(TIME_CONTROLS.size)))
            .andExpect(jsonPath("$.current").doesNotExist())
            .andExpect(jsonPath("$.clock").doesNotExist())

        val id = start(name)
        mockMvc
            .perform(get("/api/practice/games/$id").with(signedIn(name)))
            .andExpect(jsonPath("$.turn").value(BY_PLAYER))
            .andExpect(jsonPath("$.playerClockMs").value(900_000))
            .andExpect(jsonPath("$.timeControl.label").value("15+10"))
        move(name, id, "e2e5").andExpect(status().isBadRequest)

        play.clock = Clock.offset(Clock.systemUTC(), Duration.ofSeconds(30))
        move(name, id, "e2e4")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.moves", hasSize<Any>(2)))
            .andExpect(jsonPath("$.moves[1].by").value(BY_ENGINE))
            .andExpect(jsonPath("$.opponent").value("Stockfish 17.1 at 1200"))
            .andExpect(jsonPath("$.turn").value(BY_PLAYER))
            // About 30 s used, 10 s back; the engine was charged its 0.4 s.
            .andExpect(jsonPath("$.engineClockMs").value(900_000 - 400 + 10_000))
        val clockMs = mapper.readTree(mockMvc.perform(get("/api/practice/games/$id").with(signedIn(name))).andReturn().response.contentAsString)["playerClockMs"].asLong()
        assertTrue(clockMs in 879_000..881_000, "$clockMs")

        endsGame["d1h5"] = "checkmate"
        move(name, id, "d1h5")
            .andExpect(jsonPath("$.status").value(GAME_FINISHED))
            .andExpect(jsonPath("$.result").value("win"))
            .andExpect(jsonPath("$.endReason").value("checkmate"))
            .andExpect(jsonPath("$.turn").doesNotExist())
        move(name, id, "a2a3").andExpect(status().isConflict)

        val accountId = accountOf(userId)
        val practiceId =
            jdbc.queryForObject("SELECT user_id FROM account_players WHERE account_id = ? AND relation = 'practice'", UUID::class.java, accountId)!!
        val game = jdbc.queryForMap("SELECT id, user_id, source, pgn, result, time_control, user_rating, opp_rating, termination FROM games WHERE external_id = ?", id)
        assertEquals(practiceId, game["user_id"])
        assertEquals(PRACTICE_SOURCE, game["source"])
        assertEquals("900+10", game["time_control"])
        assertEquals(1262, game["user_rating"])
        assertEquals(1200, game["opp_rating"])
        assertEquals("Won by checkmate", game["termination"])
        val pgn = game["pgn"] as String
        assertTrue(pgn.contains("[Result \"1-0\"]") && pgn.contains("1. Pe2e4 {[%clk 0:14:"), pgn)
        // A full analysis and a first pass, under the practice player.
        assertEquals(
            listOf(practiceId, practiceId),
            jdbc.queryForList("SELECT user_id FROM analysis_jobs WHERE game_id = ? AND kind = 'analyze_game'", UUID::class.java, game["id"]),
        )

        // Out of rated statistics: the own player's games are unchanged; the players list hides it.
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM games WHERE user_id = ?", Int::class.java, userId))
        mockMvc.perform(get("/api/players").with(signedIn(name))).andExpect(jsonPath("$", hasSize<Any>(1)))
        // The game view labels it; another account cannot see it.
        mockMvc.perform(get("/api/games/${game["id"]}").with(signedIn(name))).andExpect(jsonPath("$.practice").value(true))
        mockMvc
            .perform(get("/api/games/${game["id"]}/self-review").with(signedIn(name)))
            .andExpect(jsonPath("$.reason").value("This game has not been analyzed yet."))
        val (_, other) = player()
        mockMvc.perform(get("/api/games/${game["id"]}").with(signedIn(other))).andExpect(status().isNotFound)
        mockMvc.perform(get("/api/practice/games/$id").with(signedIn(other))).andExpect(status().isNotFound)
        mockMvc
            .perform(get("/api/practice").with(signedIn(name)))
            .andExpect(jsonPath("$.recent", hasSize<Any>(1)))
            .andExpect(jsonPath("$.recent[0].result").value("win"))
    }

    @Test
    fun `the sweep ends a game when the flag falls, dated at the flag, and a late resignation is a time loss`() {
        val (_, name) = player()
        val flagged = start(name, mapOf("timeControl" to "600+0"))
        val (_, other) = player()
        val running = start(other, mapOf("timeControl" to "1800+0"))
        fun flagTime(id: String) =
            jdbc.queryForObject(
                "SELECT turn_started_at + player_clock_ms * INTERVAL '1 millisecond' FROM practice_games WHERE id = ?::uuid",
                java.sql.Timestamp::class.java,
                id,
            )!!.toInstant()
        val flagAt = flagTime(flagged)
        // 15 minutes later, nobody has looked at the 10-minute game (ADR 0040 §2); the 30-minute one has time left.
        play.clock = Clock.offset(Clock.systemUTC(), Duration.ofMinutes(15))
        play.sweepFlags()
        val stored =
            jdbc.queryForMap(
                "SELECT p.status, p.end_reason, p.finished_at, g.played_at FROM practice_games p JOIN games g ON g.id = p.game_id WHERE p.id = ?::uuid",
                flagged,
            )
        assertEquals("finished", stored["status"])
        assertEquals("time", stored["end_reason"])
        assertEquals(flagAt, (stored["finished_at"] as java.sql.Timestamp).toInstant())
        assertEquals(flagAt, (stored["played_at"] as java.sql.Timestamp).toInstant())
        // A game with time left is untouched; a finished game is not ended twice.
        assertEquals("playing", jdbc.queryForObject("SELECT status FROM practice_games WHERE id = ?::uuid", String::class.java, running))
        play.sweepFlags()
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM games WHERE external_id = ?", Int::class.java, flagged))

        // Resigning after the flag fell: the game was already lost on time.
        val runningFlag = flagTime(running)
        play.clock = Clock.offset(Clock.systemUTC(), Duration.ofHours(2))
        send(other, "/api/practice/games/$running/resign").andExpect(jsonPath("$.endReason").value("time"))
        assertEquals(
            runningFlag,
            jdbc.queryForObject("SELECT finished_at FROM practice_games WHERE id = ?::uuid", java.sql.Timestamp::class.java, running)!!.toInstant(),
        )
    }

    @Test
    fun `the flag falls on a read after the time is up, resigning loses, and a new game abandons the old`() {
        val (_, name) = player()
        val id = start(name, mapOf("timeControl" to "600+0"))
        play.clock = Clock.offset(Clock.systemUTC(), Duration.ofSeconds(601))
        mockMvc
            .perform(get("/api/practice/games/$id").with(signedIn(name)))
            .andExpect(jsonPath("$.result").value("loss"))
            .andExpect(jsonPath("$.endReason").value("time"))
        assertEquals("Lost on time", jdbc.queryForObject("SELECT termination FROM games WHERE external_id = ?", String::class.java, id))
        play.clock = Clock.systemUTC()

        val second = start(name)
        val third = start(name, mapOf("timeControl" to "1800+0"))
        assertEquals("abandoned", jdbc.queryForObject("SELECT status FROM practice_games WHERE id = ?::uuid", String::class.java, second))
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM games WHERE external_id = ?", Int::class.java, second))
        send(name, "/api/practice/games/$third/resign").andExpect(jsonPath("$.result").value("loss")).andExpect(jsonPath("$.endReason").value("resignation"))
        send(name, "/api/practice/games", mapOf("timeControl" to "180+2")).andExpect(status().isBadRequest)
        send(name, "/api/practice/games", mapOf("level" to 700)).andExpect(status().isBadRequest)
    }

    @Test
    fun `games start from a repertoire line, an endgame position, or an own game, with the engine first when it is its turn`() {
        val (userId, name) = player()
        val accountId = accountOf(userId)
        // A repertoire move as Black: 1.e4 e5, so after the book it is White's (the engine's) move.
        val moveId = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO repertoire_moves (id, account_id, color, position_key, fen_before, fen_after, uci, san, by_side, path_uci, source)
            VALUES (?, ?, 'black', 'k', 'b', 'a', 'e7e5', 'e5', 'player', '["e2e4"]', 'manual')
            """,
            moveId,
            accountId,
        )
        val rep = start(name, mapOf("kind" to "repertoire", "repertoireMoveId" to moveId))
        mockMvc
            .perform(get("/api/practice/games/$rep").with(signedIn(name)))
            .andExpect(jsonPath("$.playerColor").value("black"))
            .andExpect(jsonPath("$.moves[0].by").value(BY_BOOK))
            .andExpect(jsonPath("$.moves[1].by").value(BY_BOOK))
            .andExpect(jsonPath("$.moves[2].by").value(BY_ENGINE))
            .andExpect(jsonPath("$.turn").value(BY_PLAYER))
            .andExpect(jsonPath("$.startFen").value(INITIAL_FEN))
            .andExpect(jsonPath("$.startRef").value("repertoire:$moveId"))
        assertNull(calls.last())

        mockMvc
            .perform(get("/api/practice/games/${start(name, mapOf("kind" to "endgame", "endgameKey" to "lib:opposition:win"))}").with(signedIn(name)))
            .andExpect(jsonPath("$.startFen").value("4k3/8/4K3/4P3/8/8/8/8 w - - 0 1"))
            .andExpect(jsonPath("$.playerColor").value("white"))
            .andExpect(jsonPath("$.moves", hasSize<Any>(0)))
        send(name, "/api/practice/games", mapOf("kind" to "endgame", "endgameKey" to "lib:nope:x")).andExpect(status().isBadRequest)

        val gameId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at, result, time_class) VALUES (?, ?, ?, '*', 'black', now(), 'loss', 'rapid')",
            gameId,
            userId,
            "own-$gameId",
        )
        jdbc.update(
            "INSERT INTO moves (game_id, ply, color, san, uci, fen_before, fen_after) VALUES (?, 3, 'white', 'Nf3', 'g1f3', ?, 'x')",
            gameId,
            "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
        )
        val fromGame = start(name, mapOf("kind" to "game", "gameId" to gameId, "ply" to 3))
        mockMvc
            .perform(get("/api/practice/games/$fromGame").with(signedIn(name)))
            .andExpect(jsonPath("$.playerColor").value("black"))
            .andExpect(jsonPath("$.moves[0].by").value(BY_ENGINE))
            .andExpect(jsonPath("$.turn").value(BY_PLAYER))
        val (_, other) = player()
        send(other, "/api/practice/games", mapOf("kind" to "game", "gameId" to gameId, "ply" to 3)).andExpect(status().isNotFound)
        send(other, "/api/practice/games", mapOf("kind" to "repertoire", "repertoireMoveId" to moveId)).andExpect(status().isNotFound)
    }

    @Test
    fun `the blunder check asks at threats and quiet moves, holds moves until answered, and is scored`() {
        val (_, name) = player()
        val id = start(name, mapOf("blunderCheck" to true))
        threats.addAll(listOf(ThreatFacts("h5f7", "Qxf7#", 80.0), null, null, null, null))
        move(name, id, "e2e4").andExpect(jsonPath("$.question").value(true))
        move(name, id, "d2d4").andExpect(status().isConflict)
        send(name, "/api/practice/games/$id/threat", mapOf("uci" to null))
            .andExpect(jsonPath("$.correct").value(false))
            .andExpect(jsonPath("$.expectedSan").value("Qxf7#"))
            .andExpect(jsonPath("$.game.question").value(false))
        // Three quiet engine moves, then the fourth asks (expecting "no threat").
        move(name, id, "d2d4").andExpect(jsonPath("$.question").value(false))
        move(name, id, "c2c4").andExpect(jsonPath("$.question").value(false))
        move(name, id, "b2b4").andExpect(jsonPath("$.question").value(false))
        move(name, id, "a2a4").andExpect(jsonPath("$.question").value(true))
        send(name, "/api/practice/games/$id/threat", mapOf("uci" to null))
            .andExpect(jsonPath("$.correct").value(true))
            .andExpect(jsonPath("$.game.score.asked").value(2))
            .andExpect(jsonPath("$.game.score.correct").value(1))
        send(name, "/api/practice/games/$id/threat", mapOf("uci" to null)).andExpect(status().isConflict)
        // Without the blunder check the engine is not asked for threats.
        val plain = start(name)
        move(name, plain, "e2e4").andExpect(jsonPath("$.question").value(false)).andExpect(jsonPath("$.checks", hasSize<Any>(0)))
    }

    @Test
    fun `an engine mate ends the game lost, and the engine service being down answers 503`() {
        val (_, name) = player()
        val id = start(name)
        engineEnds[2] = "checkmate"
        move(name, id, "f2f3").andExpect(jsonPath("$.result").value("loss")).andExpect(jsonPath("$.moves", hasSize<Any>(2)))
        doThrow(EngineUnavailableException("The engine service is not running"))
            .`when`(engine)
            .practiceMove(anyString(), anyList(), nullable(String::class.java), anyInt(), anyBoolean())
        val next = start(name)
        move(name, next, "e2e4").andExpect(status().isServiceUnavailable)
        mockMvc.perform(get("/api/practice/games/$next").with(signedIn(name))).andExpect(jsonPath("$.moves", not(hasSize<Any>(1))))
    }
}
