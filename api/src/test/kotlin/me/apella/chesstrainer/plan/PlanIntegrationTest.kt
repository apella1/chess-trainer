package me.apella.chesstrainer.plan

import me.apella.chesstrainer.IntegrationTestBase
import org.hamcrest.Matchers.hasItem
import org.hamcrest.Matchers.nullValue
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** ADR 0035: the plan follows rating cost and fits the minutes, items get done, closures, and the goal. */
class PlanIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var plans: PlanService

    private val mapper = jacksonObjectMapper()

    @AfterEach
    fun resetClock() {
        plans.clock = Clock.systemUTC()
    }

    private fun player(): Pair<UUID, String> {
        val name = "plan-${UUID.randomUUID()}"
        signedIn(name)
        return jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!! to name
    }

    private fun accountOf(userId: UUID) =
        jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)!!

    /** A rapid white game of 40 plies; [mistakes] maps own plies to (type, win% loss). */
    private fun game(
        userId: UUID,
        playedAt: Instant,
        mistakes: Map<Int, Pair<String, Double>> = emptyMap(),
        rating: Int = 1200,
        timeClass: String = "rapid",
    ) {
        val gameId = UUID.randomUUID()
        val runId = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at, result, time_class, time_control,
                               opening_name, user_rating, opp_username)
            VALUES (?, ?, ?, '*', 'white', ?, 'draw', ?, '600', 'Italian Game', ?, 'opp')
            """,
            gameId,
            userId,
            "ext-$gameId",
            Timestamp.from(playedAt),
            timeClass,
            rating,
        )
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'sf', 5, 3, 'done', '7')",
            runId,
            gameId,
        )
        jdbc.update("UPDATE games SET current_run_id = ?, analysis_status = 'done' WHERE id = ?", runId, gameId)
        for (ply in 1..40) {
            val moveId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after) VALUES (?, ?, ?, ?, 'e4', 'a', 'b')",
                moveId,
                gameId,
                ply,
                if (ply % 2 == 1) "white" else "black",
            )
            if (ply % 2 == 0) continue
            val (type, loss) = mistakes[ply] ?: (null to 0.0)
            val evalId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO move_evals (id, run_id, move_id, win_pct_before, win_pct_after, win_pct_loss) VALUES (?, ?, ?, 50, ?, ?)",
                evalId,
                runId,
                moveId,
                50 - loss,
                loss,
            )
            if (type != null) {
                jdbc.update(
                    "INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, phase) VALUES (?, ?, ?, 'mistake', ?, 'middlegame')",
                    gameId,
                    userId,
                    evalId,
                    type,
                )
            }
        }
    }

    private fun ownPuzzle(
        userId: UUID,
        type: String,
    ) {
        val id = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, solution_uci, themes) VALUES (?, ?, ?, 'white', '[\"e2e4\"]', CAST(? AS jsonb))",
            id,
            userId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $id",
            "[\"$type\"]",
        )
    }

    private val now: Instant = Instant.now()

    private fun daysAgo(days: Long): Instant = now.minus(Duration.ofDays(days))

    private fun plan(name: String) =
        mapper.readTree(
            mockMvc
                .perform(get("/api/plan").with(signedIn(name)))
                .andExpect(status().isOk)
                .andReturn()
                .response.contentAsString,
        )

    @Test
    fun `the costliest area gets the most time, the plan fits the minutes, and a new revision keeps the old`() {
        val (userId, name) = player()
        // Tactics cost 0.30 per game on average, openings 0.10 (halved below 1600).
        repeat(10) { i -> game(userId, daysAgo(1L + i), mapOf(11 to ("hanging_piece" to 30.0), 3 to ("opening_error" to 10.0))) }
        repeat(3) { ownPuzzle(userId, "hanging_piece") }

        val today = plan(name)
        val minutes = today["items"].sumOf { it["minutes"].asInt() }
        assertEquals(30, today["minutes"].asInt())
        assertTrue(minutes <= 30, "$minutes")
        val byArea = today["items"].groupBy { it["area"].asText() }.mapValues { (_, v) -> v.sumOf { it["minutes"].asInt() } }
        assertTrue(byArea.getValue(AREA_TACTICS) > (byArea[AREA_OPENINGS] ?: 0), "$byArea")
        assertEquals("/sessions?focus=hanging_piece", today["items"].first { it["kind"].asText() == "tactics" }["link"].asText())
        assertTrue(today["items"].any { it["kind"].asText() == "theme" && it["link"].asText() == "/training/themes/hanging-piece" })

        mockMvc
            .perform(
                put("/api/plan/settings").with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content("""{"dailyMinutes": 60}"""),
            ).andExpect(status().isOk)
            .andExpect(jsonPath("$.revision").value(2))
            .andExpect(jsonPath("$.minutes").value(60))
        mockMvc
            .perform(
                put("/api/plan/settings").with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content("""{"dailyMinutes": 45}"""),
            ).andExpect(status().isBadRequest)
        assertEquals(
            listOf(1, 2),
            jdbc.queryForList("SELECT revision FROM daily_plans WHERE account_id = ? ORDER BY revision", Int::class.java, accountOf(userId)),
        )
        assertEquals(60, plan(name)["items"].sumOf { it["minutes"].asInt() })
    }

    @Test
    fun `due repertoire positions turn the openings item into the repertoire drill, done by drill answers`() {
        val (userId, name) = player()
        repeat(10) { i -> game(userId, daysAgo(1L + i), mapOf(3 to ("opening_error" to 30.0))) }
        val accountId = accountOf(userId)
        val key = "start w KQkq -"
        jdbc.update(
            """
            INSERT INTO repertoire_moves (account_id, color, position_key, fen_before, fen_after, uci, san, by_side, source)
            VALUES (?, 'white', ?, 'start w KQkq - 0 1', 'after b KQkq - 0 1', 'e2e4', 'e4', 'player', 'manual')
            """,
            accountId,
            key,
        )
        jdbc.update("INSERT INTO repertoire_drill_schedule (account_id, color, position_key) VALUES (?, 'white', ?)", accountId, key)

        val item = plan(name)["items"].first { it["area"].asText() == AREA_OPENINGS }
        assertEquals("repertoire", item["kind"].asText())
        assertEquals("/repertoire?tab=drill", item["link"].asText())
        assertEquals(PlanRules.target(item["minutes"].asInt(), MINUTES_PER_REPERTOIRE_POSITION), item["target"].asInt())
        assertTrue(item["reason"].asText().startsWith("1 position is due"), item["reason"].asText())

        mockMvc
            .perform(
                post("/api/repertoire/drill/answers")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"color": "white", "positionKey": "$key", "uci": "e2e4"}"""),
            ).andExpect(status().isOk)
        assertEquals(1, plan(name)["items"].first { it["area"].asText() == AREA_OPENINGS }["done"].asInt())
        assertEquals(PLAN_MODEL_VERSION, plan(name)["modelVersion"].asText())
    }

    @Test
    fun `an item is done when today's matching attempts reach its target, and the streak counts the day`() {
        val (_, name) = player()
        mockMvc.perform(
            put("/api/plan/settings").with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content("""{"dailyMinutes": 15}"""),
        )
        // No games: everything goes to tactics, from the bundled theme.
        val before = plan(name)
        val item = before["items"].single()
        assertEquals("theme", item["kind"].asText())
        assertEquals(10, item["target"].asInt())
        assertEquals(0, before["planStreak"].asInt())

        val themeId = item["link"].asText().substringAfterLast('/')
        val puzzles =
            jdbc.queryForList(
                "SELECT id, solution_uci->>0 AS first FROM puzzles WHERE source = 'lichess' AND themes->>0 = ? ORDER BY rating LIMIT 10",
                themeId,
            )
        for (p in puzzles) {
            mockMvc.perform(
                post("/api/puzzles/${p["id"]}/attempts")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"movesTried": ["${p["first"]}"]}"""),
            )
        }
        mockMvc
            .perform(get("/api/plan").with(signedIn(name)))
            .andExpect(jsonPath("$.items[0].done").value(10))
            .andExpect(jsonPath("$.items[0].complete").value(true))
            .andExpect(jsonPath("$.complete").value(true))
            .andExpect(jsonPath("$.planStreak").value(1))
            .andExpect(jsonPath("$.week[-1:].complete").value(hasItem(true)))
    }

    @Test
    fun `a weakness closes, is shown until seen, loses its share, and reopens`() {
        val (userId, name) = player()
        // missed_fork happened long ago; the last 20 games have none of it.
        repeat(5) { i -> game(userId, daysAgo(200L + i), mapOf(5 to ("missed_fork" to 30.0), 7 to ("missed_fork" to 30.0))) }
        repeat(20) { i -> game(userId, daysAgo(1L + i)) }

        val first = plan(name)
        val closure = first["closures"].single()
        assertEquals("missed_fork", closure["type"].asText())
        assertTrue(closure["unseen"].asBoolean())
        val tactics = first["weights"].first { it["area"].asText() == AREA_TACTICS }["weight"].asDouble()

        mockMvc.perform(post("/api/plan/closures/${closure["id"].asText()}/seen").with(signedIn(name))).andExpect(status().isNoContent)
        mockMvc.perform(post("/api/plan/closures/${UUID.randomUUID()}/seen").with(signedIn(name))).andExpect(status().isNotFound)

        // It comes back in the recent games: tomorrow's plan reopens it at full weight.
        repeat(20) { i -> game(userId, now.minus(Duration.ofHours(1L + i)), mapOf(9 to ("missed_fork" to 30.0))) }
        plans.clock = Clock.fixed(now.plus(Duration.ofDays(1)), ZoneOffset.UTC)
        val next = plan(name)
        val reopened = next["closures"].single()
        assertTrue(reopened["reopenedAt"].isTextual)
        assertTrue(reopened["unseen"].asBoolean())
        val tacticsAfter = next["weights"].first { it["area"].asText() == AREA_TACTICS }["weight"].asDouble()
        assertTrue(tactics < tacticsAfter, "$tactics $tacticsAfter")
        assertEquals(
            1,
            jdbc.queryForObject("SELECT count(*) FROM weakness_closures WHERE account_id = ?", Int::class.java, accountOf(userId)),
        )
    }

    @Test
    fun `the goal forecast states its minimum and interval, and a new goal keeps the old one`() {
        val (userId, name) = player()
        repeat(5) { i -> game(userId, daysAgo(1L + i), rating = 1250) }
        val target = LocalDate.now(ZoneOffset.UTC).plusDays(90)
        fun setGoal(rating: Int) =
            mockMvc.perform(
                put("/api/goal")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"timeClass": "rapid", "targetRating": $rating, "targetDate": "$target"}"""),
            )
        setGoal(1600)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.goal.targetRating").value(1600))
            .andExpect(jsonPath("$.goal.startRating").value(1250))
            .andExpect(jsonPath("$.forecast.status").value("not_enough_games"))
            .andExpect(jsonPath("$.forecast.games").value(5))
            .andExpect(jsonPath("$.minForecastGames").value(MIN_FORECAST_GAMES))
            .andExpect(jsonPath("$.milestones[1].current").value(true))
            .andExpect(jsonPath("$.skills[?(@.key == 'blunders')].value").value(hasItem(0.0)))
            .andExpect(jsonPath("$.skills[?(@.key == 'tactics')].linkText").value(hasItem("Solve puzzles on Train")))
            // Analyzed games without a won position: the bar says so and links to the practice.
            .andExpect(jsonPath("$.skills[?(@.key == 'conversion')].value").value(hasItem(nullValue())))
            .andExpect(jsonPath("$.skills[?(@.key == 'conversion')].link").value(hasItem("/training?tab=endgames")))

        // 30 games over 60 days climbing a point a day.
        repeat(30) { i -> game(userId, daysAgo(6L + 2 * i), rating = 1240 - 2 * i) }
        setGoal(1300)
            .andExpect(jsonPath("$.forecast.status").value("on_pace"))
            .andExpect(jsonPath("$.forecast.projectedLow").isNumber)
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM training_goals WHERE account_id = ?", Int::class.java, accountOf(userId)))

        mockMvc
            .perform(
                put("/api/goal")
                    .with(signedIn(name))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"timeClass": "rapid", "targetRating": 1600, "targetDate": "2020-01-01"}"""),
            ).andExpect(status().isBadRequest)
        mockMvc.perform(delete("/api/goal").with(signedIn(name))).andExpect(status().isNoContent)
        mockMvc.perform(get("/api/goal").with(signedIn(name))).andExpect(jsonPath("$.goal").doesNotExist())
    }

    private fun practiceGame(
        accountId: UUID,
        finishedAt: Instant,
        status: String = "finished",
    ) {
        jdbc.update(
            """
            INSERT INTO practice_games (account_id, status, start_kind, start_fen, fen, player_color, level, base_seconds, increment_seconds,
                                        player_clock_ms, engine_clock_ms, result, end_reason, finished_at)
            VALUES (?, ?, 'start', 'start', 'end', 'white', 1200, 600, 5, 1000, 1000, ?, ?, ?)
            """,
            accountId,
            status,
            if (status == "finished") "loss" else null,
            if (status == "finished") "resignation" else null,
            Timestamp.from(finishedAt),
        )
    }

    @Test
    fun `long days get a practice game unless one was played yesterday, done when one finishes today`() {
        val (userId, name) = player()
        repeat(10) { i -> game(userId, daysAgo(1L + i), mapOf(11 to ("hanging_piece" to 30.0))) }
        val accountId = accountOf(userId)
        mockMvc
            .perform(put("/api/plan/settings").with(signedIn(name)).contentType(MediaType.APPLICATION_JSON).content("""{"dailyMinutes": 60}"""))
            .andExpect(status().isOk)
        val item = plan(name)["items"].first { it["area"].asText() == AREA_PRACTICE }
        assertEquals("practice_game", item["kind"].asText())
        assertEquals(PRACTICE_GAME_MINUTES, item["minutes"].asInt())
        assertEquals(PRACTICE_GAME_LINK, item["link"].asText())
        assertEquals(1, item["target"].asInt())
        // An abandoned game does not count; a finished one does.
        practiceGame(accountId, Instant.now(), status = "abandoned")
        assertEquals(0, plan(name)["items"].first { it["area"].asText() == AREA_PRACTICE }["done"].asInt())
        practiceGame(accountId, Instant.now())
        assertEquals(1, plan(name)["items"].first { it["area"].asText() == AREA_PRACTICE }["done"].asInt())

        // A player who finished a practice game yesterday gets no practice item today.
        val (otherId, other) = player()
        repeat(10) { i -> game(otherId, daysAgo(1L + i), mapOf(11 to ("hanging_piece" to 30.0))) }
        practiceGame(accountOf(otherId), LocalDate.now(ZoneOffset.UTC).minusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant().plusSeconds(60))
        mockMvc
            .perform(put("/api/plan/settings").with(signedIn(other)).contentType(MediaType.APPLICATION_JSON).content("""{"dailyMinutes": 60}"""))
            .andExpect(status().isOk)
        assertTrue(plan(other)["items"].none { it["area"].asText() == AREA_PRACTICE })
    }
}
