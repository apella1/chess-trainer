package me.apella.chesstrainer.endgames

import me.apella.chesstrainer.IntegrationTestBase
import org.hamcrest.Matchers.hasItem
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyList
import org.mockito.ArgumentMatchers.anyString
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * ADR 0037: the endgame library, Convert it / Save it positions from own games, and play-out
 * against the engine. The engine service is replaced by a mock: these tests check the API's
 * rules, storage and schedule, not Stockfish (the worker's tests do that).
 */
class EndgameIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var endgames: EndgameService

    @MockitoBean
    private lateinit var engine: EngineClient

    private val mapper = jacksonObjectMapper()

    private val queenMate = "lib:mate-queen:box"
    private val queenFen = "8/8/8/4k3/8/8/8/3QK3 w - - 0 1"

    private fun player(): Pair<UUID, String> {
        val name = "endgame-${UUID.randomUUID()}"
        signedIn(name)
        return jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!! to name
    }

    private fun facts(
        pct: Double = 95.0,
        overAfterPlayer: String? = null,
        overAfterEngine: String? = null,
        san: String = "Kd2",
    ) = PlayoutFacts(
        legal = true,
        playerMove = MoveRef("e1d2", san),
        fenAfterPlayer = "after-player",
        gameOverAfterPlayer = overAfterPlayer,
        defenderBareKing = true,
        playerCanMate = true,
        playerScore = if (overAfterPlayer == null) ScoreFacts(800, null) else null,
        playerWinPct = if (overAfterPlayer == null) pct else null,
        engineMove = if (overAfterPlayer == null) MoveRef("e5f5", "Kf5") else null,
        fen = "after-engine",
        gameOverAfterEngine = overAfterEngine,
        engine = EngineInfo("Stockfish 17", 20),
    )

    private fun start(
        name: String,
        key: String,
    ): String {
        val body =
            mockMvc
                .perform(
                    post("/api/endgames/attempts")
                        .with(signedIn(name))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""{"positionKey":"$key"}"""),
                ).andExpect(status().isCreated)
                .andReturn()
                .response.contentAsString
        return mapper.readTree(body)["id"].asString()
    }

    private fun move(
        name: String,
        id: String,
        uci: String = "e1d2",
    ) = mockMvc.perform(
        post("/api/endgames/attempts/$id/moves")
            .with(signedIn(name))
            .contentType(MediaType.APPLICATION_JSON)
            .content("""{"uci":"$uci"}"""),
    )

    /** A game as white: [winPct] is the player's win% before each ply; the last own crossing decides. */
    private fun game(
        userId: UUID,
        result: String,
        winPct: List<Double>,
        timeClass: String = "rapid",
        playedAt: Instant = Instant.now().minus(Duration.ofDays(2)),
    ): UUID {
        val gameId = UUID.randomUUID()
        val runId = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at, result, time_class, time_control, opp_username)
            VALUES (?, ?, ?, '*', 'white', ?, ?, ?, '600', 'opp')
            """,
            gameId,
            userId,
            "ext-$gameId",
            Timestamp.from(playedAt),
            result,
            timeClass,
        )
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'sf', 5, 3, 'done', '7')",
            runId,
            gameId,
        )
        jdbc.update("UPDATE games SET current_run_id = ?, analysis_status = 'done' WHERE id = ?", runId, gameId)
        for (i in 0 until winPct.size - 1) {
            val ply = i + 1
            val own = ply % 2 == 1
            val moveId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO moves (id, game_id, ply, color, san, uci, fen_before, fen_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                moveId,
                gameId,
                ply,
                if (own) "white" else "black",
                "m$ply",
                "a2a3",
                "fen-$gameId-$ply",
                "fen-$gameId-${ply + 1}",
            )
            // Stored from the mover's perspective (ADR 0004).
            val before = if (own) winPct[i] else 100 - winPct[i]
            val after = if (own) winPct[i + 1] else 100 - winPct[i + 1]
            jdbc.update(
                """
                INSERT INTO move_evals (id, run_id, move_id, win_pct_before, win_pct_after, win_pct_loss, classification)
                VALUES (?, ?, ?, ?, ?, ?, 'good')
                """,
                UUID.randomUUID(),
                runId,
                moveId,
                before,
                after,
                (before - after).coerceAtLeast(0.0),
            )
        }
        return gameId
    }

    // Lost from a playable position: ply 3 (own) drops 45 → 15. A save position.
    private val lost = listOf(50.0, 48.0, 45.0, 15.0, 12.0, 10.0)

    // Drawn from a won position: ply 5 (own) drops 85 → 50. A convert position.
    private val drawn = listOf(50.0, 70.0, 80.0, 85.0, 85.0, 50.0, 50.0)

    @Test
    fun `the library lists every lesson and position with keys and no progress yet`() {
        val (_, name) = player()
        mockMvc
            .perform(get("/api/endgames").with(signedIn(name)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.lessons[0].id").value("opposition"))
            .andExpect(jsonPath("$.lessons[*].positions[*].key", hasItem(queenMate)))
            .andExpect(jsonPath("$.total").value(12))
            .andExpect(jsonPath("$.learned").value(0))
            .andExpect(jsonPath("$.due.length()").value(0))
    }

    @Test
    fun `a play-out that mates succeeds and moves the position up a box`() {
        val (_, name) = player()
        val id = start(name, queenMate)
        `when`(engine.move(anyString(), anyList(), anyString()))
            .thenReturn(facts(), facts(overAfterPlayer = "checkmate", san = "Qd5#"))
        move(name, id)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value(STATUS_PLAYING))
            .andExpect(jsonPath("$.moves.length()").value(2))
            .andExpect(jsonPath("$.fen").value("after-engine"))
            .andExpect(jsonPath("$.playerMoves").value(1))
            .andExpect(jsonPath("$.engine").value("Stockfish 17"))

        move(name, id, "d1d5")
            .andExpect(jsonPath("$.status").value(STATUS_SUCCESS))
            .andExpect(jsonPath("$.endReason").value(REASON_GOAL))
            // Ended on the player's move: no engine reply is recorded.
            .andExpect(jsonPath("$.moves.length()").value(3))
            .andExpect(jsonPath("$.progress.box").value(2))
            .andExpect(jsonPath("$.progress.learned").value(true))
            .andExpect(jsonPath("$.progress.due").value(false))

        // The history is sent back to the engine service with the next move.
        verify(engine).move(queenFen, listOf("e1d2", "e5f5"), "d1d5")
        move(name, id).andExpect(status().isConflict)
        mockMvc
            .perform(get("/api/endgames").with(signedIn(name)))
            .andExpect(jsonPath("$.learned").value(1))
    }

    @Test
    fun `a failed play-out returns to box 1 and is due again`() {
        val (_, name) = player()
        val id = start(name, queenMate)
        `when`(engine.move(anyString(), anyList(), anyString())).thenReturn(facts(pct = 40.0))
        move(name, id)
            .andExpect(jsonPath("$.status").value(STATUS_FAILED))
            .andExpect(jsonPath("$.endReason").value(REASON_IMPOSSIBLE))
            .andExpect(jsonPath("$.progress.box").value(1))
            .andExpect(jsonPath("$.progress.due").value(true))
        mockMvc
            .perform(get("/api/endgames").with(signedIn(name)))
            .andExpect(jsonPath("$.due[0].key").value(queenMate))
            .andExpect(jsonPath("$.due[0].source").value(SOURCE_LIBRARY))
    }

    @Test
    fun `the draw-goal play-out holds to the move limit, and resigning fails`() {
        val (_, name) = player()
        // Philidor: 30 moves. The engine never gets more than an equal position.
        val key = "lib:philidor:third-rank"
        val id = start(name, key)
        `when`(engine.move(anyString(), anyList(), anyString())).thenReturn(facts(pct = 50.0))
        repeat(29) { move(name, id).andExpect(jsonPath("$.status").value(STATUS_PLAYING)) }
        move(name, id)
            .andExpect(jsonPath("$.status").value(STATUS_SUCCESS))
            .andExpect(jsonPath("$.endReason").value(REASON_MOVE_LIMIT))

        val again = start(name, key)
        mockMvc
            .perform(post("/api/endgames/attempts/$again/resign").with(signedIn(name)))
            .andExpect(jsonPath("$.status").value(STATUS_FAILED))
            .andExpect(jsonPath("$.endReason").value(REASON_RESIGNED))
            .andExpect(jsonPath("$.progress.attempts").value(2))
            .andExpect(jsonPath("$.progress.successes").value(1))
            .andExpect(jsonPath("$.progress.box").value(1))
    }

    @Test
    fun `starting again abandons the open attempt, so there is one per position`() {
        val (userId, name) = player()
        val first = start(name, queenMate)
        val second = start(name, queenMate)
        val statuses =
            jdbc.queryForList(
                "SELECT status FROM endgame_attempts WHERE user_id = ? ORDER BY created_at",
                String::class.java,
                userId,
            )
        assertEquals(listOf(STATUS_ABANDONED, STATUS_PLAYING), statuses)
        move(name, first).andExpect(status().isConflict)
        mockMvc
            .perform(get("/api/endgames/attempts/$second").with(signedIn(name)))
            .andExpect(jsonPath("$.status").value(STATUS_PLAYING))
            .andExpect(jsonPath("$.playerColor").value("white"))
        // Abandoned attempts do not count in the schedule.
        val scheduled =
            jdbc.queryForObject(
                "SELECT count(*) FROM endgame_schedule es JOIN account_players ap ON ap.account_id = es.account_id WHERE ap.user_id = ?",
                Int::class.java,
                userId,
            )
        assertEquals(0, scheduled)
    }

    @Test
    fun `illegal moves, unknown positions and other accounts' attempts are refused`() {
        val (_, name) = player()
        val (_, other) = player()
        val id = start(name, queenMate)
        `when`(engine.move(anyString(), anyList(), anyString())).thenReturn(PlayoutFacts(legal = false, error = "illegal move: e1e3"))
        move(name, id, "e1e3").andExpect(status().isBadRequest)
        move(name, id, "not-uci").andExpect(status().isBadRequest)
        mockMvc
            .perform(get("/api/endgames/attempts/$id").with(signedIn(name)))
            .andExpect(jsonPath("$.status").value(STATUS_PLAYING))
            .andExpect(jsonPath("$.moves.length()").value(0))
        mockMvc.perform(get("/api/endgames/attempts/$id").with(signedIn(other))).andExpect(status().isNotFound)
        move(other, id).andExpect(status().isNotFound)
        mockMvc
            .perform(
                post("/api/endgames/attempts")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"positionKey":"lib:nope:nothing"}"""),
            ).andExpect(status().isBadRequest)
    }

    @Test
    fun `when the engine service is down a move answers 503 and nothing is stored`() {
        val (_, name) = player()
        val id = start(name, queenMate)
        `when`(engine.move(anyString(), anyList(), anyString())).thenThrow(EngineUnavailableException("The engine service is not running"))
        move(name, id).andExpect(status().isServiceUnavailable)
        mockMvc
            .perform(get("/api/endgames/attempts/$id").with(signedIn(name)))
            .andExpect(jsonPath("$.moves.length()").value(0))
    }

    @Test
    fun `own lost and drawn games give save and convert positions that link back`() {
        val (userId, name) = player()
        val save = game(userId, "loss", lost)
        val convert = game(userId, "draw", drawn, playedAt = Instant.now().minus(Duration.ofDays(1)))
        game(userId, "win", drawn)
        game(userId, "loss", lost, timeClass = "bullet")
        game(userId, "loss", lost, playedAt = Instant.now().minus(Duration.ofDays(CONVERSION_WINDOW_DAYS + 5)))

        mockMvc
            .perform(get("/api/endgames/conversions").with(signedIn(name)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.positions.length()").value(2))
            .andExpect(jsonPath("$.positions[0].gameId").value(convert.toString()))
            .andExpect(jsonPath("$.positions[0].kind").value(KIND_CONVERT))
            .andExpect(jsonPath("$.positions[0].goal").value(GOAL_WIN))
            .andExpect(jsonPath("$.positions[0].ply").value(5))
            .andExpect(jsonPath("$.positions[0].fen").value("fen-$convert-5"))
            .andExpect(jsonPath("$.positions[0].moveLimit").value(GAME_WIN_MOVE_LIMIT))
            .andExpect(jsonPath("$.positions[1].key").value("game:$save:3"))
            .andExpect(jsonPath("$.positions[1].kind").value(KIND_SAVE))
            .andExpect(jsonPath("$.positions[1].goal").value(GOAL_DRAW))

        val id = start(name, "game:$save:3")
        mockMvc
            .perform(get("/api/endgames/attempts/$id").with(signedIn(name)))
            .andExpect(jsonPath("$.source").value(SOURCE_GAME))
            .andExpect(jsonPath("$.gameId").value(save.toString()))
            .andExpect(jsonPath("$.ply").value(3))
            .andExpect(jsonPath("$.startFen").value("fen-$save-3"))
            .andExpect(jsonPath("$.title").value("Save it"))

        // A failed game position is due again and still links to its game.
        `when`(engine.move(anyString(), anyList(), anyString())).thenReturn(facts(pct = 10.0))
        move(name, id).andExpect(jsonPath("$.status").value(STATUS_FAILED))
        mockMvc
            .perform(get("/api/endgames").with(signedIn(name)))
            .andExpect(jsonPath("$.due[0].gameId").value(save.toString()))
            .andExpect(jsonPath("$.due[0].goal").value(GOAL_DRAW))
    }

    @Test
    fun `game positions come only from your own games and their decisive move`() {
        val (userId, name) = player()
        val (otherId, _) = player()
        val mine = game(userId, "loss", lost)
        val theirs = game(otherId, "loss", lost)
        fun startStatus(key: String) =
            mockMvc.perform(
                post("/api/endgames/attempts")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"positionKey":"$key"}"""),
            )
        startStatus("game:$theirs:3").andExpect(status().isBadRequest)
        startStatus("game:$mine:1").andExpect(status().isBadRequest)
        startStatus("game:${UUID.randomUUID()}:3").andExpect(status().isNotFound)
        startStatus("game:$mine:3").andExpect(status().isCreated)
        mockMvc
            .perform(get("/api/endgames/conversions").with(signedIn(name)))
            .andExpect(jsonPath("$.positions[*].gameId", not(hasItem(theirs.toString()))))
    }

    @Test
    fun `finished play-outs count for the plan's endgame item`() {
        val (userId, name) = player()
        val id = start(name, queenMate)
        `when`(engine.move(anyString(), anyList(), anyString())).thenReturn(facts(overAfterPlayer = "checkmate"))
        move(name, id).andExpect(jsonPath("$.status").value(STATUS_SUCCESS))
        start(name, queenMate)
        val accountId =
            jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)!!
        val now = Instant.now()
        assertEquals(1, endgames.finishedBetween(accountId, now.minus(Duration.ofHours(1)), now.plus(Duration.ofHours(1))))
    }
}
