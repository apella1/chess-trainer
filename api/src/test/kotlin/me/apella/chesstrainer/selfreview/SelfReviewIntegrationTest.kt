package me.apella.chesstrainer.selfreview

import me.apella.chesstrainer.IntegrationTestBase
import me.apella.chesstrainer.puzzles.PuzzleRepository
import me.apella.chesstrainer.puzzles.toDtos
import org.hamcrest.Matchers.hasItem
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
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

/** ADR 0036: turning points, review it yourself, Drill this, and the review queue. */
class SelfReviewIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var puzzles: PuzzleRepository

    private val mapper = jacksonObjectMapper()

    private fun player(): Pair<UUID, String> {
        val name = "selfrev-${UUID.randomUUID()}"
        signedIn(name)
        return jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!! to name
    }

    private fun accountOf(userId: UUID) =
        jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)!!

    /** One ply of the fixture: the player's own win% before/after (on every ply), the move played, and the engine's lines (UCI, cp). */
    private data class Ply(
        val before: Double,
        val after: Double,
        val uci: String,
        val lines: List<Pair<String, Int>> = emptyList(),
        val mistakeType: String? = null,
    )

    /**
     * A lost game as white. Ply 5 is the blunder that lost it (45 → 12 for the player): the only
     * turning point. Own plies carry three engine lines.
     */
    private val lostGame =
        listOf(
            Ply(55.0, 50.0, "d2d4", listOf("e2e4" to 50, "d2d4" to 0, "g1f3" to -20)),
            Ply(50.0, 50.0, "e7e5"),
            Ply(50.0, 45.0, "g1f3", listOf("b1c3" to 0, "g1f3" to -10, "h2h3" to -200)),
            Ply(45.0, 45.0, "b8c6"),
            Ply(45.0, 12.0, "h2h4", listOf("c1g5" to -50, "f1e2" to -80, "a2a3" to -300), "hanging_piece"),
            Ply(12.0, 12.0, "d8h4"),
            Ply(12.0, 10.0, "a2a3", listOf("a2a4" to -500)),
            Ply(10.0, 10.0, "h4f2"),
        )

    private fun game(
        userId: UUID,
        plies: List<Ply> = lostGame,
        timeClass: String = "rapid",
        playedAt: Instant = Instant.now().minus(Duration.ofDays(1)),
        result: String = "loss",
        analyzed: Boolean = true,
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
        if (analyzed) {
            jdbc.update(
                "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'sf', 5, 3, 'done', '7')",
                runId,
                gameId,
            )
            jdbc.update("UPDATE games SET current_run_id = ?, analysis_status = 'done' WHERE id = ?", runId, gameId)
        }
        plies.forEachIndexed { i, p ->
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
                p.uci,
                "fen-$gameId-$ply",
                "fen-$gameId-${ply + 1}",
            )
            if (!analyzed) return@forEachIndexed
            // Stored from the mover's perspective (ADR 0004).
            val before = if (own) p.before else 100 - p.before
            val after = if (own) p.after else 100 - p.after
            val pv = p.lines.map { (uci, cp) -> mapOf("moves" to listOf(uci, "x"), "score_cp" to cp, "mate" to null) }
            val evalId = UUID.randomUUID()
            jdbc.update(
                """
                INSERT INTO move_evals (id, run_id, move_id, win_pct_before, win_pct_after, win_pct_loss, best_uci, pv_json, classification)
                VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?)
                """,
                evalId,
                runId,
                moveId,
                before,
                after,
                (before - after).coerceAtLeast(0.0),
                p.lines.firstOrNull()?.first,
                mapper.writeValueAsString(pv),
                if (p.mistakeType != null) "blunder" else "good",
            )
            if (p.mistakeType != null) {
                jdbc.update(
                    "INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, phase) VALUES (?, ?, ?, 'mistake', ?, 'middlegame')",
                    gameId,
                    userId,
                    evalId,
                    p.mistakeType,
                )
            }
        }
        return gameId
    }

    private fun json(
        name: String,
        path: String,
    ) = mapper.readTree(
        mockMvc
            .perform(get(path).with(signedIn(name)))
            .andExpect(status().isOk)
            .andReturn()
            .response.contentAsString,
    )

    private fun submit(
        name: String,
        gameId: UUID,
        body: String,
    ) = mockMvc.perform(
        post("/api/games/$gameId/self-review").with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content(body),
    )

    private fun drill(
        name: String,
        gameId: UUID,
        ply: Int,
    ) = mockMvc.perform(
        post("/api/games/$gameId/drills").with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content("""{"ply":$ply}"""),
    )

    @Test
    fun `every analyzed game shows its turning points without a review`() {
        val (userId, name) = player()
        val gameId = game(userId)
        val detail = json(name, "/api/games/$gameId")
        val points = detail["turningPoints"]["points"]
        assertEquals(1, points.size())
        assertEquals(5, points[0]["ply"].asInt())
        assertTrue(points[0]["kinds"].values().map { it.asString() }.containsAll(listOf(KIND_SWING, KIND_DECISIVE)))
        assertEquals(TURNING_POINTS_VERSION, detail["turningPoints"]["version"].asString())
        assertTrue(json(name, "/api/games/${game(userId, analyzed = false)}")["turningPoints"].isNull)
    }

    @Test
    fun `a self-review reveals only after submit and scores what was found`() {
        val (userId, name) = player()
        val gameId = game(userId)

        val before = json(name, "/api/games/$gameId/self-review")
        assertTrue(before["canReview"].asBoolean())
        assertTrue(before["attempt"].isNull)

        val revealed =
            mapper.readTree(
                submit(
                    name,
                    gameId,
                    """{"marks":[{"ply":6},{"ply":1,"proposedUci":"g1f3"},{"ply":3,"proposedUci":"e2e3"},
                       {"ply":5,"proposedUci":"c1g5"},{"ply":7,"proposedUci":"e1e2"}]}""",
                ).andExpect(status().isOk)
                    .andReturn()
                    .response.contentAsString,
            )
        assertEquals(1, revealed["found"].asInt())
        assertEquals(1, revealed["total"].asInt())
        val tp = revealed["turningPoints"][0]
        assertTrue(tp["found"].asBoolean())
        assertEquals(5, tp["foundBy"].asInt())

        val marks = revealed["marks"].values().associateBy { it["ply"].asInt() }
        // Third stored line: 54.1 → 48.2 win%, an inaccuracy.
        assertEquals("inaccuracy", marks.getValue(1)["proposal"]["verdict"].asString())
        // The engine's best line.
        assertEquals("best", marks.getValue(5)["proposal"]["verdict"].asString())
        // Outside the stored lines: unchecked, but no better than the third line (50 → 32.4).
        val unchecked = marks.getValue(3)["proposal"]
        assertEquals("unchecked", unchecked["verdict"].asString())
        assertEquals(17.6, unchecked["atLeastLoss"].asDouble(), 0.05)
        // A single stored line gives no bound.
        assertTrue(marks.getValue(7)["proposal"]["atLeastLoss"].isNull)
        assertEquals(6, marks.getValue(6)["ply"].asInt())
        assertFalse(marks.getValue(6)["ownMove"].asBoolean())

        val after = json(name, "/api/games/$gameId/self-review")
        assertFalse(after["canReview"].asBoolean())
        assertEquals(revealed["id"].asString(), after["attempt"]["id"].asString())

        // One attempt per run.
        submit(name, gameId, """{"marks":[]}""").andExpect(status().isConflict)
    }

    @Test
    fun `missed turning points are scored and marks on the opponent cannot propose moves`() {
        val (userId, name) = player()
        val gameId = game(userId)
        submit(name, gameId, """{"marks":[{"ply":2,"proposedUci":"e7e6"}]}""").andExpect(status().isBadRequest)
        val revealed =
            mapper.readTree(
                submit(name, gameId, """{"marks":[{"ply":1}]}""").andExpect(status().isOk).andReturn().response.contentAsString,
            )
        assertEquals(0, revealed["found"].asInt())
        assertFalse(revealed["turningPoints"][0]["found"].asBoolean())
    }

    @Test
    fun `followed players' games cannot be self-reviewed or drilled`() {
        val (_, name) = player()
        val (otherId, _) = player()
        val accountId = accountOf(jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!!)
        jdbc.update("INSERT INTO account_players (account_id, user_id, relation) VALUES (?, ?, 'following')", accountId, otherId)
        val gameId = game(otherId)
        val state = json(name, "/api/games/$gameId/self-review")
        assertFalse(state["canReview"].asBoolean())
        submit(name, gameId, """{"marks":[]}""").andExpect(status().isBadRequest)
        drill(name, gameId, 5).andExpect(status().isBadRequest)
    }

    @Test
    fun `drill this makes one scheduled puzzle per position for own moves only`() {
        val (userId, name) = player()
        val gameId = game(userId)
        val first = mapper.readTree(drill(name, gameId, 5).andExpect(status().isOk).andReturn().response.contentAsString)
        assertTrue(first["created"].asBoolean())
        assertEquals("c1g5", first["solutionUci"].asString())
        assertEquals(listOf("hanging_piece"), first["themes"].values().map { it.asString() })
        val puzzleId = UUID.fromString(first["puzzleId"].asString())

        val again = mapper.readTree(drill(name, gameId, 5).andExpect(status().isOk).andReturn().response.contentAsString)
        assertFalse(again["created"].asBoolean())
        assertEquals(puzzleId.toString(), again["puzzleId"].asString())
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM puzzles WHERE user_id = ? AND fen = ?", Int::class.java, userId, "fen-$gameId-5"))

        val row = jdbc.queryForMap("SELECT source, origin, source_game_id, source_ply, source_mistake_id FROM puzzles WHERE id = ?", puzzleId)
        assertEquals("own_game", row["source"])
        assertEquals("player", row["origin"])
        assertEquals(gameId, row["source_game_id"])
        assertEquals(5, row["source_ply"])
        assertEquals(null, row["source_mistake_id"])
        val due =
            jdbc.queryForObject(
                "SELECT count(*) FROM review_schedule WHERE puzzle_id = ? AND account_id = ? AND due_at <= now()",
                Int::class.java,
                puzzleId,
                accountOf(userId),
            )
        assertEquals(1, due)

        // An unflagged own move is drilled with the `drill` theme, and links back to its game.
        val plain = mapper.readTree(drill(name, gameId, 3).andExpect(status().isOk).andReturn().response.contentAsString)
        assertEquals(listOf(DRILL_THEME), plain["themes"].values().map { it.asString() })
        val puzzle = puzzles.toDtos(puzzles.findAllById(listOf(UUID.fromString(plain["puzzleId"].asString())))).single()
        assertEquals(gameId, puzzle.gameId)
        assertEquals(3, puzzle.ply)
        assertEquals("player", puzzle.origin)

        drill(name, gameId, 4).andExpect(status().isBadRequest)
        drill(name, game(userId, analyzed = false), 5).andExpect(status().isBadRequest)
    }

    @Test
    fun `an existing generated puzzle of the same position is reused`() {
        val (userId, name) = player()
        val gameId = game(userId)
        val existing = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, solution_uci, themes) VALUES (?, ?, ?, 'white', '[\"c1g5\"]', '[\"hanging_piece\"]')",
            existing,
            userId,
            "fen-$gameId-5",
        )
        val res = mapper.readTree(drill(name, gameId, 5).andExpect(status().isOk).andReturn().response.contentAsString)
        assertFalse(res["created"].asBoolean())
        assertEquals(existing.toString(), res["puzzleId"].asString())
    }

    @Test
    fun `player-made puzzles are never rated`() {
        val (userId, name) = player()
        val gameId = game(userId)
        val puzzleId = mapper.readTree(drill(name, gameId, 5).andReturn().response.contentAsString)["puzzleId"].asString()
        mockMvc
            .perform(
                post("/api/puzzles/$puzzleId/attempts")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"movesTried":["c1g5"],"timeMs":5000}"""),
            ).andExpect(status().isOk)
        assertEquals(
            false,
            jdbc.queryForObject("SELECT rated FROM puzzle_attempts WHERE puzzle_id = ?::uuid", Boolean::class.java, puzzleId),
        )
    }

    @Test
    fun `the queue holds recent unreviewed serious games, newest first`() {
        val (userId, name) = player()
        val older = game(userId, playedAt = Instant.now().minus(Duration.ofDays(3)))
        val newer = game(userId, playedAt = Instant.now().minus(Duration.ofHours(2)), timeClass = "daily")
        val reviewed = game(userId)
        game(userId, timeClass = "blitz")
        game(userId, timeClass = "bullet")
        game(userId, playedAt = Instant.now().minus(Duration.ofDays(REVIEW_QUEUE_DAYS + 1)))
        game(userId, analyzed = false)
        submit(name, reviewed, """{"marks":[]}""").andExpect(status().isOk)

        val queue = json(name, "/api/review-queue")
        assertEquals(listOf(newer, older).map { it.toString() }, queue["content"].values().map { it["game"]["id"].asString() })
        assertEquals(2, queue["totalElements"].asInt())
        assertEquals(1, queue["content"][0]["turningPoints"].asInt())

        mockMvc
            .perform(get("/api/plan").with(signedIn(name)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.reviewQueue").value(2))
            .andExpect(jsonPath("$.items[*].kind", hasItem("game_review")))
    }

    @Test
    fun `the plan's game review item is done by a self-review, and the report counts it`() {
        val (userId, name) = player()
        val gameId = game(userId)
        game(userId, timeClass = "blitz")
        submit(name, gameId, """{"marks":[{"ply":5}]}""").andExpect(status().isOk)
        // Nothing left to review: today's plan was made after the review, so it has no item.
        mockMvc
            .perform(get("/api/plan").with(signedIn(name)))
            .andExpect(jsonPath("$.reviewQueue").value(0))
            .andExpect(jsonPath("$.items[*].kind", not(hasItem("game_review"))))

        val report =
            mapper.readTree(
                mockMvc
                    .perform(post("/api/reports/weekly").with(signedIn(name)))
                    .andExpect(status().isCreated)
                    .andReturn()
                    .response.contentAsString,
            )
        val review = report["report"]["review"]
        assertEquals(1, review["seriousGames"].asInt())
        assertEquals(1, review["seriousReviewed"].asInt())
        assertEquals(1, review["selfReviews"].asInt())
        assertEquals(1, review["turningPointsFound"].asInt())
        assertEquals(1, review["turningPointsTotal"].asInt())

        val goal = json(name, "/api/goal")
        val bar = goal["skills"].values().first { it["key"].asString() == "review" }
        assertEquals(100.0, bar["value"].asDouble())
    }
}
