package me.apella.chesstrainer.diagnosis

import me.apella.chesstrainer.IntegrationTestBase
import org.hamcrest.Matchers.hasSize
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID

/** ADR 0033: rating cost, window scope, clock profile, conversion, trends, and weekly reports. */
class DiagnosisIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var reports: WeeklyReportService

    @AfterEach
    fun resetClock() {
        reports.clock = Clock.systemUTC()
    }

    private data class Move(
        val ply: Int,
        /** The mover's win percentage before and after the move. */
        val before: Double = 50.0,
        val after: Double = 50.0,
        val mistake: String? = null,
        val phase: String = "middlegame",
        val clockMs: Long? = null,
    )

    private fun player(): Pair<UUID, String> {
        val username = "diagnosis-${UUID.randomUUID()}"
        signedIn(username)
        return jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, username)!! to username
    }

    /** A white game whose listed moves have evals (and mistakes); other plies are filler. */
    private fun game(
        userId: UUID,
        playedAt: Instant,
        result: String,
        moves: List<Move> = emptyList(),
        timeClass: String = "rapid",
        timeControl: String = "600",
        termination: String = "game over",
        opening: String = "Italian Game: Giuoco Piano",
        rating: Int = 1200,
        plies: Int = 40,
    ): UUID {
        val gameId = UUID.randomUUID()
        val runId = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at, result, time_class, time_control,
                               termination, opening_name, user_rating, opp_username)
            VALUES (?, ?, ?, '*', 'white', ?, ?, ?, ?, ?, ?, ?, 'opp')
            """,
            gameId,
            userId,
            "ext-$gameId",
            Timestamp.from(playedAt),
            result,
            timeClass,
            timeControl,
            termination,
            opening,
            rating,
        )
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'sf', 5, 3, 'done', '7')",
            runId,
            gameId,
        )
        jdbc.update("UPDATE games SET current_run_id = ?, analysis_status = 'done' WHERE id = ?", runId, gameId)
        val byPly = moves.associateBy { it.ply }
        for (ply in 1..plies) {
            val moveId = UUID.randomUUID()
            val m = byPly[ply]
            jdbc.update(
                "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after, clock_ms_remaining) VALUES (?, ?, ?, ?, 'e4', 'a', 'b', ?)",
                moveId,
                gameId,
                ply,
                if (ply % 2 == 1) "white" else "black",
                m?.clockMs,
            )
            if (m == null) continue
            val evalId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO move_evals (id, run_id, move_id, win_pct_before, win_pct_after, win_pct_loss) VALUES (?, ?, ?, ?, ?, ?)",
                evalId,
                runId,
                moveId,
                m.before,
                m.after,
                m.before - m.after,
            )
            if (m.mistake != null) {
                jdbc.update(
                    "INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, phase) VALUES (?, ?, ?, 'mistake', ?, ?)",
                    gameId,
                    userId,
                    evalId,
                    m.mistake,
                    m.phase,
                )
            }
        }
        return gameId
    }

    private val now: Instant = Instant.now()

    private fun daysAgo(days: Long): Instant = now.minus(days, ChronoUnit.DAYS)

    @Test
    fun `a result-turning blunder outranks several small inaccuracies, and only own moves count`() {
        val (userId, username) = player()
        val blunderGame =
            game(userId, daysAgo(1), "loss", listOf(Move(21, 80.0, 20.0, "hanging_piece"), Move(22, 50.0, 10.0, "missed_fork")))
        repeat(4) { i -> game(userId, daysAgo(2L + i), "draw", listOf(Move(15, 55.0, 50.0, "missed_check"))) }
        repeat(6) { i -> game(userId, daysAgo(10L + i), "win", opening = "Sicilian Defense") }

        mockMvc
            .perform(get("/api/diagnosis").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.scope").value("serious"))
            .andExpect(jsonPath("$.games").value(11))
            .andExpect(jsonPath("$.modelVersion").value(COST_MODEL_VERSION))
            .andExpect(jsonPath("$.byType[0].key").value("hanging_piece"))
            .andExpect(jsonPath("$.byType[0].pointsLost").value(0.6))
            .andExpect(jsonPath("$.byType[0].resultTurningGames").value(1))
            .andExpect(jsonPath("$.byType[0].evidence[0].gameId").value(blunderGame.toString()))
            .andExpect(jsonPath("$.byType[0].evidence[0].ply").value(21))
            .andExpect(jsonPath("$.byType[1].key").value("missed_check"))
            .andExpect(jsonPath("$.byType[1].mistakes").value(4))
            .andExpect(jsonPath("$.byType[1].resultTurningGames").value(0))
            // Ply 22 is the opponent's (Black) move: never counted.
            .andExpect(jsonPath("$.byType", hasSize<Any>(2)))
            .andExpect(jsonPath("$.byPhase[0].key").value("middlegame"))
            .andExpect(jsonPath("$.byOpening[0].key").value("Italian Game"))
            // ADR 0035 §7: five own evaluated moves, one losing 15+ points (ply 22's 40 is the opponent's).
            .andExpect(jsonPath("$.blunders.moves").value(5))
            .andExpect(jsonPath("$.blunders.blunders").value(1))
            .andExpect(jsonPath("$.blunders.ratePerHundred").value(20.0))
    }

    @Test
    fun `serious games come first and other time classes fill in when there are too few`() {
        val (userId, username) = player()
        repeat(MIN_SERIOUS_GAMES) { i -> game(userId, daysAgo(1L + i), "win") }
        game(userId, daysAgo(30), "loss", listOf(Move(21, 80.0, 10.0, "hanging_piece")), timeClass = "bullet", timeControl = "60")
        mockMvc
            .perform(get("/api/diagnosis").with(signedIn(username)))
            .andExpect(jsonPath("$.scope").value("serious"))
            .andExpect(jsonPath("$.games").value(MIN_SERIOUS_GAMES))
            .andExpect(jsonPath("$.byType", hasSize<Any>(0)))

        val (blitzId, blitzName) = player()
        repeat(3) { i -> game(blitzId, daysAgo(1L + i), "loss", listOf(Move(21, 80.0, 10.0, "hanging_piece")), timeClass = "blitz") }
        mockMvc
            .perform(get("/api/diagnosis").with(signedIn(blitzName)))
            .andExpect(jsonPath("$.scope").value("all"))
            .andExpect(jsonPath("$.games").value(3))
            .andExpect(jsonPath("$.byType[0].key").value("hanging_piece"))
    }

    @Test
    fun `the clock profile reads own clocks, excludes games without them, and counts losses on time`() {
        val (userId, username) = player()
        // 600s game: own clocks 590, 500 (90s spent), 40 (time trouble: under 60s), lost on time.
        game(
            userId,
            daysAgo(1),
            "loss",
            listOf(
                Move(1, clockMs = 590_000),
                Move(3, clockMs = 500_000),
                Move(31, before = 60.0, after = 30.0, clockMs = 40_000),
            ),
            termination = "opp won on time",
        )
        game(userId, daysAgo(2), "win", listOf(Move(1)), timeControl = "1/86400", timeClass = "daily")
        game(userId, daysAgo(3), "win")
        mockMvc
            .perform(get("/api/diagnosis").with(signedIn(username)))
            .andExpect(jsonPath("$.clock.games").value(1))
            .andExpect(jsonPath("$.clock.excludedGames").value(2))
            .andExpect(jsonPath("$.clock.moves").value(3))
            .andExpect(jsonPath("$.clock.medianSecondsPerMove.opening").value(50.0))
            .andExpect(jsonPath("$.clock.timeTroubleMovesPct").value(33.3))
            .andExpect(jsonPath("$.clock.timeTroublePointsPerGame").value(0.3))
            .andExpect(jsonPath("$.clock.lossesOnTime").value(1))
            .andExpect(jsonPath("$.clock.lossesInTimeTrouble").value(1))
            .andExpect(jsonPath("$.clock.losses").value(1))
    }

    @Test
    fun `conversion counts won positions converted and lost positions saved`() {
        val (userId, username) = player()
        game(userId, daysAgo(1), "win", listOf(Move(21, 60.0, 80.0)))
        game(userId, daysAgo(2), "draw", listOf(Move(21, 60.0, 80.0)))
        game(userId, daysAgo(3), "draw", listOf(Move(21, 40.0, 20.0)))
        game(userId, daysAgo(4), "loss", listOf(Move(21, 40.0, 20.0)))
        game(userId, daysAgo(5), "loss", listOf(Move(21, 50.0, 50.0)))
        mockMvc
            .perform(get("/api/diagnosis").with(signedIn(username)))
            .andExpect(jsonPath("$.conversion.winningGames").value(2))
            .andExpect(jsonPath("$.conversion.converted").value(1))
            .andExpect(jsonPath("$.conversion.conversionPct").value(50.0))
            .andExpect(jsonPath("$.conversion.losingGames").value(2))
            .andExpect(jsonPath("$.conversion.saved").value(1))
        mockMvc
            .perform(get("/api/diagnosis/trends").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.ratings", hasSize<Any>(5)))
            .andExpect(jsonPath("$.ratings[0].timeClass").value("rapid"))
            .andExpect(jsonPath("$.accuracy", hasSize<Any>(5)))
            .andExpect(jsonPath("$.conversionByMonth[*].winningGames").exists())
    }

    @Test
    fun `a player with no analyzed games gets an empty diagnosis`() {
        val (_, username) = player()
        mockMvc
            .perform(get("/api/diagnosis").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.games").value(0))
            .andExpect(jsonPath("$.byType", hasSize<Any>(0)))
        mockMvc
            .perform(get("/api/reports/weekly").with(signedIn(username)))
            .andExpect(jsonPath("$", hasSize<Any>(0)))
    }

    @Test
    fun `last week's report is created once, on-demand reports are kept, movement is shown, and reports are private`() {
        // Wednesday 2026-11-25: last completed week is Monday 2026-11-16 to Monday 2026-11-23.
        val wednesday = Instant.parse("2026-11-25T12:00:00Z")
        reports.clock = Clock.fixed(wednesday, ZoneOffset.UTC)
        val (userId, username) = player()
        game(userId, Instant.parse("2026-11-10T10:00:00Z"), "loss", listOf(Move(21, 80.0, 20.0, "hanging_piece")), rating = 1180)
        game(userId, Instant.parse("2026-11-18T10:00:00Z"), "loss", listOf(Move(21, 80.0, 20.0, "hanging_piece")), rating = 1170)
        game(userId, Instant.parse("2026-11-19T10:00:00Z"), "win", listOf(Move(21, 55.0, 50.0, "missed_check")), rating = 1185)

        repeat(2) {
            mockMvc
                .perform(get("/api/reports/weekly").with(signedIn(username)))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$", hasSize<Any>(1)))
                .andExpect(jsonPath("$[0].kind").value("weekly"))
                .andExpect(jsonPath("$[0].periodStart").value("2026-11-16T00:00:00Z"))
                .andExpect(jsonPath("$[0].games").value(2))
                .andExpect(jsonPath("$[0].topCost").value("hanging_piece"))
                .andExpect(jsonPath("$[0].seen").value(false))
        }
        val weeklyId = jdbc.queryForObject("SELECT id FROM weekly_reports WHERE user_id = ?", UUID::class.java, userId)!!
        mockMvc
            .perform(get("/api/reports/weekly/$weeklyId").with(signedIn(username)))
            .andExpect(jsonPath("$.report.ratings[0].timeClass").value("rapid"))
            .andExpect(jsonPath("$.report.ratings[0].from").value(1180))
            .andExpect(jsonPath("$.report.ratings[0].to").value(1185))
            .andExpect(jsonPath("$.report.ratings[0].change").value(5))
            .andExpect(jsonPath("$.report.topCosts[0].movement").value("new"))
            .andExpect(jsonPath("$.report.priorities[0].type").value("hanging_piece"))
            .andExpect(jsonPath("$.report.priorities[0].themeId").value("hanging-piece"))

        // On demand, twice: both kept; the second compares with the first.
        repeat(2) {
            mockMvc
                .perform(post("/api/reports/weekly").with(signedIn(username)))
                .andExpect(status().isCreated)
                .andExpect(jsonPath("$.kind").value("on_demand"))
        }
        mockMvc
            .perform(get("/api/reports/weekly").with(signedIn(username)))
            .andExpect(jsonPath("$", hasSize<Any>(3)))
        val latest =
            jdbc.queryForObject(
                "SELECT payload->'topCosts'->0->>'movement' FROM weekly_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
                String::class.java,
                userId,
            )
        assertEquals("same", latest)

        mockMvc.perform(post("/api/reports/weekly/$weeklyId/seen").with(signedIn(username))).andExpect(status().isNoContent)
        mockMvc
            .perform(get("/api/reports/weekly/$weeklyId").with(signedIn(username)))
            .andExpect(jsonPath("$.seen").value(true))

        val (_, stranger) = player()
        mockMvc.perform(get("/api/reports/weekly/$weeklyId").with(signedIn(stranger))).andExpect(status().isNotFound)
        mockMvc.perform(post("/api/reports/weekly/$weeklyId/seen").with(signedIn(stranger))).andExpect(status().isNotFound)
    }
}
