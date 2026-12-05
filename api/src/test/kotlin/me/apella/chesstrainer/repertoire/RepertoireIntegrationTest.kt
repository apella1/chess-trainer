package me.apella.chesstrainer.repertoire

import me.apella.chesstrainer.IntegrationTestBase
import me.apella.chesstrainer.endgames.EngineClient
import me.apella.chesstrainer.endgames.EngineInfo
import me.apella.chesstrainer.endgames.EngineUnavailableException
import me.apella.chesstrainer.endgames.LineFacts
import me.apella.chesstrainer.endgames.LineMoveFacts
import me.apella.chesstrainer.endgames.MoveCheck
import org.hamcrest.Matchers.hasSize
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyList
import org.mockito.ArgumentMatchers.anyString
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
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
 * ADR 0038: the repertoire tree, engine-checked lines, the drill schedule, band depth and
 * deviations. The engine service is a fake that returns one "position" per path of moves, so the
 * tests check the API's rules, not chess.
 */
class RepertoireIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var repertoire: RepertoireService

    @MockitoBean
    private lateinit var engine: EngineClient

    private val mapper = jacksonObjectMapper()

    /** Win-percentage loss the fake engine gives a move (default 1). */
    private val losses = mutableMapOf<String, Double>()

    private val moveNumber = Regex("^\\d+\\.(\\.\\.)?")

    /** A stand-in FEN for the position after [path]: its key is the path itself. */
    private fun fen(path: List<String>) = "${if (path.isEmpty()) "start" else path.joinToString("_")} ${if (path.size % 2 == 0) "w" else "b"} - - 0 1"

    @BeforeEach
    fun fakeEngine() {
        losses.clear()
        `when`(engine.line(anyList(), anyString())).thenAnswer { inv ->
            @Suppress("UNCHECKED_CAST")
            val tokens =
                (inv.arguments[0] as List<String>)
                    .flatMap { it.split(" ") }
                    .map { it.replace(moveNumber, "").trimEnd('?', '!') }
                    .filter { it.isNotBlank() }
            val checkColor = inv.arguments[1] as String?
            val moves =
                tokens.mapIndexed { i, t ->
                    val color = if (i % 2 == 0) "white" else "black"
                    val loss = losses[t] ?: 1.0
                    LineMoveFacts(
                        uci = t,
                        san = t,
                        color = color,
                        fenBefore = fen(tokens.take(i)),
                        fenAfter = fen(tokens.take(i + 1)),
                        check = if (color == checkColor) MoveCheck("best$i", "Best$i", 55.0, 55.0 - loss, loss) else null,
                    )
                }
            LineFacts(legal = true, moves = moves, engine = EngineInfo("Stockfish 17", 16))
        }
    }

    private fun player(): Pair<UUID, String> {
        val name = "rep-${UUID.randomUUID()}"
        signedIn(name)
        return jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!! to name
    }

    private fun json(body: Map<String, Any?>) = mapper.writeValueAsString(body)

    private fun line(
        name: String,
        body: Map<String, Any?>,
        path: String = "/api/repertoire/lines",
    ): ResultActions =
        mockMvc.perform(
            post(path).with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content(json(body)),
        )

    private fun manual(
        name: String,
        color: String,
        moves: String,
        accept: Boolean = false,
    ) = line(name, mapOf("color" to color, "source" to "manual", "moves" to listOf(moves), "acceptFlagged" to accept))

    private fun tree(
        name: String,
        color: String = "white",
    ) = mockMvc.perform(get("/api/repertoire").param("color", color).with(signedIn(name)))

    /** An own analyzed game as [color]: moves with the fake FENs, the player's losses and best moves. */
    private fun game(
        userId: UUID,
        color: String,
        moves: List<String>,
        loss: Map<Int, Double> = emptyMap(),
        best: Map<Int, String> = emptyMap(),
        playedAt: Instant = Instant.now().minus(Duration.ofDays(3)),
    ): UUID {
        val gameId = UUID.randomUUID()
        val runId = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at, result, time_class, time_control, opp_username)
            VALUES (?, ?, ?, '*', ?, ?, 'loss', 'rapid', '600', 'opp')
            """,
            gameId,
            userId,
            "ext-$gameId",
            color,
            Timestamp.from(playedAt),
        )
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'sf', 5, 3, 'done', '7')",
            runId,
            gameId,
        )
        jdbc.update("UPDATE games SET current_run_id = ?, analysis_status = 'done' WHERE id = ?", runId, gameId)
        moves.forEachIndexed { i, uci ->
            val ply = i + 1
            val moveId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO moves (id, game_id, ply, color, san, uci, fen_before, fen_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                moveId,
                gameId,
                ply,
                if (ply % 2 == 1) "white" else "black",
                uci,
                uci,
                fen(moves.take(i)),
                fen(moves.take(i + 1)),
            )
            val l = loss[ply] ?: 0.0
            jdbc.update(
                """
                INSERT INTO move_evals (id, run_id, move_id, win_pct_before, win_pct_after, win_pct_loss, best_uci, classification)
                VALUES (?, ?, ?, 50, ?, ?, ?, 'good')
                """,
                UUID.randomUUID(),
                runId,
                moveId,
                50 - l,
                l,
                best[ply],
            )
        }
        return gameId
    }

    @Test
    fun `a course line becomes player moves and prepared replies, each player position due`() {
        val (_, name) = player()
        line(name, mapOf("color" to "white", "source" to "course", "courseId" to "london-system", "stepId" to "idea", "lineId" to "accelerated"))
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.preview.added").value(3))
            .andExpect(jsonPath("$.repertoire.positions").value(2))
            .andExpect(jsonPath("$.repertoire.due").value(2))
        tree(name)
            .andExpect(jsonPath("$.moves", hasSize<Any>(3)))
            .andExpect(jsonPath("$.moves[0].san").value("d4"))
            .andExpect(jsonPath("$.moves[0].by").value(SIDE_PLAYER))
            .andExpect(jsonPath("$.moves[1].by").value(SIDE_OPPONENT))
            .andExpect(jsonPath("$.moves[2].path", hasSize<Any>(2)))
            .andExpect(jsonPath("$.moves[2].sourceRef").value("course:london-system:idea:accelerated"))
            .andExpect(jsonPath("$.moves[0].check.verdict").value(VERDICT_OK))
        tree(name, "black").andExpect(jsonPath("$.moves", hasSize<Any>(0)))
        // Saving it again adds nothing.
        line(name, mapOf("color" to "white", "source" to "course", "courseId" to "london-system", "stepId" to "idea", "lineId" to "accelerated"))
            .andExpect(status().isBadRequest)
    }

    @Test
    fun `the player keeps one move per position, and removing a move removes what follows it`() {
        val (_, name) = player()
        manual(name, "white", "d4 d5 Bf4 e6 e3").andExpect(status().isCreated)
        line(name, mapOf("color" to "white", "source" to "manual", "moves" to listOf("d4 d5 c4")), "/api/repertoire/lines/preview")
            .andExpect(jsonPath("$.moves[0].status").value("existing"))
            .andExpect(jsonPath("$.moves[2].status").value("conflict"))
            .andExpect(jsonPath("$.moves[2].conflictWith.san").value("Bf4"))
            .andExpect(jsonPath("$.canSave").value(false))
        manual(name, "white", "d4 d5 c4").andExpect(status().isConflict)
        // Another reply is prepared freely.
        manual(name, "white", "d4 Nf6 Bf4").andExpect(status().isCreated)

        val bf4 =
            mapper
                .readTree(tree(name).andReturn().response.contentAsString)["moves"]
                .values()
                .first { it["san"].asString() == "Bf4" && it["path"].size() == 2 && it["path"][1].asString() == "d5" }["id"]
                .asString()
        mockMvc
            .perform(delete("/api/repertoire/moves/$bf4").with(signedIn(name)))
            .andExpect(status().isOk)
            // d4, d5, and the Nf6 line remain; Bf4, e6, e3 after d5 are gone.
            .andExpect(jsonPath("$.moves", hasSize<Any>(4)))
        manual(name, "white", "d4 d5 c4").andExpect(status().isCreated)
        // Removed rows are kept (soft delete): Bf4, e6 and e3.
        val removed =
            jdbc.queryForList(
                """
                SELECT san FROM repertoire_moves WHERE removed_at IS NOT NULL AND account_id =
                  (SELECT ap.account_id FROM account_players ap JOIN users u ON u.id = ap.user_id WHERE u.chesscom_username = ?)
                """,
                String::class.java,
                name,
            )
        assertEquals(setOf("Bf4", "e6", "e3"), removed.toSet())
        val (_, other) = player()
        mockMvc.perform(delete("/api/repertoire/moves/$bf4").with(signedIn(other))).andExpect(status().isNotFound)
    }

    @Test
    fun `a move the engine calls a mistake is flagged before it can be saved`() {
        val (_, name) = player()
        losses["h4"] = REPERTOIRE_MISTAKE_LOSS + 4
        losses["a3"] = REPERTOIRE_INACCURACY_LOSS
        line(name, mapOf("color" to "white", "source" to "manual", "moves" to listOf("e4 e5 h4")), "/api/repertoire/lines/preview")
            .andExpect(jsonPath("$.mistakes").value(1))
            .andExpect(jsonPath("$.moves[2].check.verdict").value(VERDICT_MISTAKE))
            .andExpect(jsonPath("$.moves[2].check.bestSan").value("Best2"))
            .andExpect(jsonPath("$.canSave").value(false))
        manual(name, "white", "e4 e5 h4").andExpect(status().isConflict)
        manual(name, "white", "e4 e5 h4", accept = true).andExpect(status().isCreated)
        tree(name).andExpect(jsonPath("$.moves[2].flagged").value(true))
        // An inaccuracy is saved with its verdict; opponent moves are never judged.
        manual(name, "black", "d4 a3").andExpect(status().isCreated)
        tree(name, "black")
            .andExpect(jsonPath("$.moves[0].check").doesNotExist())
            .andExpect(jsonPath("$.moves[1].check.verdict").value(VERDICT_INACCURACY))
    }

    @Test
    fun `line depth follows the player's band`() {
        val (userId, name) = player()
        val long = "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O"
        line(name, mapOf("color" to "white", "source" to "manual", "moves" to listOf(long)), "/api/repertoire/lines/preview")
            .andExpect(jsonPath("$.maxPlayerMoves").value(REPERTOIRE_PLAYER_MOVES_EARLY))
            .andExpect(jsonPath("$.cutAt").value(12))
            .andExpect(jsonPath("$.moves[12].status").value("cut"))
        manual(name, "white", long).andExpect(status().isCreated)
        tree(name).andExpect(jsonPath("$.positions").value(REPERTOIRE_PLAYER_MOVES_EARLY))

        jdbc.update(
            "INSERT INTO games (user_id, external_id, pgn, user_color, played_at, result, time_class, user_rating) VALUES (?, ?, '*', 'white', now(), 'win', 'rapid', 1700)",
            userId,
            "rated-$userId",
        )
        line(name, mapOf("color" to "white", "source" to "manual", "moves" to listOf(long)), "/api/repertoire/lines/preview")
            .andExpect(jsonPath("$.maxPlayerMoves").value(REPERTOIRE_PLAYER_MOVES_FULL))
            .andExpect(jsonPath("$.cutAt").doesNotExist())
            .andExpect(jsonPath("$.added").value(4))
    }

    @Test
    fun `the drill moves a recalled position up and brings a missed one back the next day`() {
        val (_, name) = player()
        line(name, mapOf("color" to "black", "source" to "course", "courseId" to "scandinavian-defense", "stepId" to "idea", "lineId" to "scandi"))
            .andExpect(status().isCreated)
        mockMvc
            .perform(get("/api/repertoire/drill").with(signedIn(name)))
            .andExpect(jsonPath("$.dueCount").value(2))
            .andExpect(jsonPath("$.items[0].path", hasSize<Any>(1)))
            .andExpect(jsonPath("$.items[0].color").value("black"))
        val first = fen(listOf("e4")).split(" ").take(4).joinToString(" ")
        val second = fen(listOf("e4", "d5", "exd5")).split(" ").take(4).joinToString(" ")

        fun answer(
            key: String,
            uci: String,
        ) = mockMvc.perform(
            post("/api/repertoire/drill/answers")
                .with(signedIn(name))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(mapOf("color" to "black", "positionKey" to key, "uci" to uci))),
        )
        answer(first, "d5")
            .andExpect(jsonPath("$.correct").value(true))
            .andExpect(jsonPath("$.progress.box").value(2))
            .andExpect(jsonPath("$.plan.courseId").value("scandinavian-defense"))
            .andExpect(jsonPath("$.plan.stepId").value("idea"))
        answer(second, "Nf6")
            .andExpect(jsonPath("$.correct").value(false))
            .andExpect(jsonPath("$.expectedSan").value("Qxd5"))
            .andExpect(jsonPath("$.progress.box").value(1))
        mockMvc.perform(get("/api/repertoire/drill").with(signedIn(name))).andExpect(jsonPath("$.dueCount").value(0))

        // A day later the missed position is due again, the recalled one not yet.
        repertoire.clock = java.time.Clock.offset(java.time.Clock.systemUTC(), Duration.ofHours(DRILL_MISSED_RETRY_HOURS + 1))
        try {
            mockMvc
                .perform(get("/api/repertoire/drill").with(signedIn(name)))
                .andExpect(jsonPath("$.dueCount").value(1))
                .andExpect(jsonPath("$.items[0].positionKey").value(second))
        } finally {
            repertoire.clock = java.time.Clock.systemUTC()
        }
        // Drill this: due now again.
        mockMvc
            .perform(
                post("/api/repertoire/drill/due")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json(mapOf("color" to "black", "positionKey" to first))),
            ).andExpect(status().isNoContent)
        mockMvc.perform(get("/api/repertoire/drill").param("color", "black").with(signedIn(name))).andExpect(jsonPath("$.dueCount").value(1))
        answer("nope w - -", "e2e4").andExpect(status().isNotFound)
    }

    @Test
    fun `deviations are the first move off the repertoire, by either side, costliest first`() {
        val (userId, name) = player()
        manual(name, "white", "d4 d5 Bf4").andExpect(status().isCreated)
        manual(name, "white", "d4 Nf6 Bf4").andExpect(status().isCreated)
        val forgot = game(userId, "white", listOf("d4", "d5", "c4", "e6"), loss = mapOf(3 to 8.0))
        val unprepared = game(userId, "white", listOf("d4", "e6", "e4", "d5"), loss = mapOf(3 to 20.0), best = mapOf(3 to "c4"))
        game(userId, "white", listOf("d4", "d5", "Bf4", "e6", "e3"))
        game(userId, "black", listOf("d4", "d5", "c4"))
        game(userId, "white", listOf("e4"), loss = mapOf(1 to 2.0), playedAt = Instant.now().minus(Duration.ofDays(DEVIATION_WINDOW_DAYS + 3)))

        mockMvc
            .perform(get("/api/repertoire/deviations").param("color", "white").with(signedIn(name)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.gamesExamined").value(3))
            .andExpect(jsonPath("$.deviations", hasSize<Any>(2)))
            .andExpect(jsonPath("$.deviations[0].gameId").value(unprepared.toString()))
            .andExpect(jsonPath("$.deviations[0].by").value(SIDE_OPPONENT))
            .andExpect(jsonPath("$.deviations[0].ply").value(2))
            .andExpect(jsonPath("$.deviations[0].playedSan").value("e6"))
            .andExpect(jsonPath("$.deviations[0].expected[*].san", hasSize<Any>(2)))
            .andExpect(jsonPath("$.deviations[0].costPoints").value(0.2))
            .andExpect(jsonPath("$.deviations[0].bestReplyUci").value("c4"))
            .andExpect(jsonPath("$.deviations[1].gameId").value(forgot.toString()))
            .andExpect(jsonPath("$.deviations[1].by").value(SIDE_PLAYER))
            .andExpect(jsonPath("$.deviations[1].expected[0].san").value("Bf4"))
            .andExpect(jsonPath("$.deviations[1].costPoints").value(0.08))

        // Add to repertoire: the opponent's reply and the engine's best answer.
        line(name, mapOf("color" to "white", "source" to "deviation", "gameId" to unprepared, "ply" to 2))
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.preview.added").value(2))
            .andExpect(jsonPath("$.preview.sourceRef").value("deviation:$unprepared:2"))
        mockMvc
            .perform(get("/api/repertoire/deviations").param("color", "white").with(signedIn(name)))
            .andExpect(jsonPath("$.deviations", hasSize<Any>(2)))
            .andExpect(jsonPath("$.deviations[0].by").value(SIDE_PLAYER))
            .andExpect(jsonPath("$.deviations[0].gameId").value(unprepared.toString()))
            .andExpect(jsonPath("$.deviations[0].ply").value(3))

        // A game line, and someone else's game, as sources.
        line(name, mapOf("color" to "white", "source" to "game", "gameId" to forgot, "ply" to 3), "/api/repertoire/lines/preview")
            .andExpect(jsonPath("$.moves[2].status").value("conflict"))
        val (otherId, _) = player()
        val theirs = game(otherId, "white", listOf("d4", "e6", "e4"), best = mapOf(3 to "c4"))
        line(name, mapOf("color" to "white", "source" to "deviation", "gameId" to theirs, "ply" to 2)).andExpect(status().isNotFound)
        // Game sources stop at the opening (ADR 0040 §4): ply 25 was accepted before.
        line(name, mapOf("color" to "white", "source" to "game", "gameId" to forgot, "ply" to 25), "/api/repertoire/lines/preview")
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.message").value("ply must be within the opening (1 to 24)"))
    }

    @Test
    fun `drill answers count for the plan, and lines need the engine service`() {
        val (userId, name) = player()
        manual(name, "white", "e4").andExpect(status().isCreated)
        val accountId =
            jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)!!
        val trainer = me.apella.chesstrainer.accounts.Trainer(accountId, userId)
        assertEquals(1, repertoire.dueCount(trainer))
        mockMvc.perform(
            post("/api/repertoire/drill/answers")
                .with(signedIn(name))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(mapOf("color" to "white", "positionKey" to "start w - -", "uci" to "e4"))),
        )
        val now = Instant.now()
        assertEquals(1, repertoire.answersBetween(accountId, now.minus(Duration.ofHours(1)), now.plus(Duration.ofHours(1))))
        assertEquals(0, repertoire.dueCount(trainer))

        `when`(engine.line(anyList(), anyString())).thenThrow(EngineUnavailableException("The engine service is not running"))
        manual(name, "white", "d4").andExpect(status().isServiceUnavailable)
        line(name, mapOf("color" to "red", "source" to "manual", "moves" to listOf("e4"))).andExpect(status().isBadRequest)
    }
}
