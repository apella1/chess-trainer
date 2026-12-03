package me.apella.chesstrainer.training

import me.apella.chesstrainer.IntegrationTestBase
import org.hamcrest.Matchers.contains
import org.junit.jupiter.api.Assertions.assertEquals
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
import java.util.UUID

/**
 * ADR 0024: the bundled content is imported once with its source and license, course progress
 * and theme mastery come from the account's own attempts, bundled puzzles stay out of the
 * player's own training, and master games are readable by every account.
 */
class TrainingIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var content: TrainingContent

    @Autowired
    private lateinit var importer: TrainingContentImporter

    private fun username() = "trainee-${UUID.randomUUID()}"

    private fun puzzleId(externalId: String): UUID = jdbc.queryForObject("SELECT id FROM puzzles WHERE external_id = ?", UUID::class.java, externalId)!!

    private fun solve(
        username: String,
        puzzleId: UUID,
        right: Boolean = true,
    ) {
        val solution = jdbc.queryForObject("SELECT solution_uci->>0 FROM puzzles WHERE id = ?", String::class.java, puzzleId)!!
        mockMvc
            .perform(
                post("/api/puzzles/$puzzleId/attempts")
                    .with(signedIn(username))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"movesTried": ["${if (right) solution else "a1a1"}"]}"""),
            ).andExpect(status().isOk)
    }

    @Test
    fun `every bundled item is imported once with its source and license`() {
        val practice = content.courses.sumOf { c -> c.steps.sumOf { it.practice.size } }
        val counts =
            jdbc.queryForMap(
                """
                SELECT count(*) FILTER (WHERE source = 'course') AS course,
                       count(*) FILTER (WHERE source = 'lichess') AS lichess,
                       count(*) FILTER (WHERE source IN ('course', 'lichess') AND (license IS NULL OR external_id IS NULL OR user_id IS NOT NULL)) AS unrecorded,
                       count(*) FILTER (WHERE source = 'lichess' AND (source_url IS NULL OR rating IS NULL OR license <> 'CC0-1.0'
                           OR tactics_rating IS NULL OR tactics_rating_version IS NULL)) AS lichess_unrecorded,
                       count(*) FILTER (WHERE source = 'course' AND tactics_rating IS NOT NULL) AS course_rated
                FROM puzzles
                """,
            )
        assertEquals(practice.toLong(), (counts["course"] as Number).toLong())
        assertEquals(content.lichess.puzzles.size.toLong(), (counts["lichess"] as Number).toLong())
        assertEquals(0L, (counts["unrecorded"] as Number).toLong())
        assertEquals(0L, (counts["lichess_unrecorded"] as Number).toLong())
        // ADR 0034 §2: Lichess puzzles are imported with their seed rating; course positions have none.
        assertEquals(0L, (counts["course_rated"] as Number).toLong())

        val games =
            jdbc.queryForList(
                """
                SELECT g.license, g.url, (SELECT count(*) FROM analysis_jobs j WHERE j.game_id = g.id AND j.kind = 'analyze_game') AS jobs
                FROM games g JOIN users u ON u.id = g.user_id WHERE u.kind = 'library'
                """,
            )
        assertEquals(content.masterGames.size, games.size)
        assertTrue(games.all { (it["license"] as String).startsWith("Public domain") && (it["url"] as String).startsWith("https://") })
        assertTrue(games.all { (it["jobs"] as Number).toInt() == 1 })

        // A restart imports nothing new and queues no second analysis.
        assertEquals(0, importer.importCoursePractice())
        assertEquals(0, importer.importLichessPuzzles())
        assertEquals(0, importer.importMasterGames())
    }

    @Test
    fun `a completed course step is resumed at the next step, per account`() {
        val learner = username()
        val other = username()
        mockMvc
            .perform(get("/api/training/courses/ruy-lopez").with(signedIn(learner)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.currentStepId").value("idea"))
            .andExpect(jsonPath("$.steps[0].practice[0].puzzle.source").value("course"))
            .andExpect(jsonPath("$.steps[0].practice[0].solved").value(false))

        solve(learner, puzzleId("course:ruy-lopez:idea:p1"))
        solve(learner, puzzleId("course:ruy-lopez:idea:p2"), right = false)
        mockMvc
            .perform(get("/api/training/courses/ruy-lopez").with(signedIn(learner)))
            .andExpect(jsonPath("$.currentStepId").value("idea")) // one position still unsolved
            .andExpect(jsonPath("$.steps[0].practice[1].attempted").value(true))
            .andExpect(jsonPath("$.steps[0].practice[1].solved").value(false))

        solve(learner, puzzleId("course:ruy-lopez:idea:p2"))
        mockMvc
            .perform(get("/api/training/courses/ruy-lopez").with(signedIn(learner)))
            .andExpect(jsonPath("$.currentStepId").value("main-line"))
            .andExpect(jsonPath("$.steps[0].complete").value(true))
        mockMvc
            .perform(get("/api/training/courses").with(signedIn(learner)))
            .andExpect(jsonPath("$[?(@.id == 'ruy-lopez')].completedSteps", contains(1)))
            .andExpect(jsonPath("$[?(@.id == 'ruy-lopez')].nextStepId", contains("main-line")))
        mockMvc
            .perform(get("/api/training/today").with(signedIn(learner)))
            .andExpect(jsonPath("$.kind").value("course"))
            .andExpect(jsonPath("$.stepId").value("main-line"))
            .andExpect(jsonPath("$.stepNumber").value(2))

        // Another account has its own progress.
        mockMvc
            .perform(get("/api/training/courses/ruy-lopez").with(signedIn(other)))
            .andExpect(jsonPath("$.currentStepId").value("idea"))
        mockMvc
            .perform(get("/api/training/today").with(signedIn(other)))
            .andExpect(jsonPath("$.kind").value("theme"))
            .andExpect(jsonPath("$.themeId").value("hanging-piece"))
    }

    @Test
    fun `themes have a level and a learn-next order that moves on once a theme is mastered`() {
        val learner = username()
        val bundled = content.lichess.puzzles.count { it.theme == "hanging-piece" }
        mockMvc
            .perform(get("/api/training/themes").with(signedIn(learner)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.levels[0].id").value("beginner"))
            .andExpect(jsonPath("$.learnNextId").value("hanging-piece"))
            .andExpect(jsonPath("$.license").value("CC0-1.0"))
            .andExpect(jsonPath("$.themes[0].level").value("beginner"))
            .andExpect(jsonPath("$.themes[0].mastery").value("new"))
            .andExpect(jsonPath("$.themes[0].puzzleCount").value(bundled))

        val first =
            mockMvc
                .perform(get("/api/training/themes/hanging-piece/puzzles").with(signedIn(learner)))
                .andExpect(jsonPath("$.puzzles.length()").value(THEME_PRACTICE_BATCH))
                .andExpect(jsonPath("$.puzzles[0].source").value("lichess"))
                .andExpect(jsonPath("$.puzzles[0].license").value("CC0-1.0"))
                .andExpect(jsonPath("$.total").value(bundled))
                .andReturn()
        assertTrue(first.response.contentAsString.contains("https://lichess.org/training/"))

        val ids =
            jdbc.queryForList(
                "SELECT id FROM puzzles WHERE source = 'lichess' AND themes->>0 = 'hanging-piece' ORDER BY rating, external_id LIMIT 10",
                UUID::class.java,
            ).filterNotNull()
        ids.forEachIndexed { i, id -> solve(learner, id, right = i != 0) } // 9 of 10 solved
        mockMvc
            .perform(get("/api/training/themes").with(signedIn(learner)))
            .andExpect(jsonPath("$.themes[0].mastery").value("mastered"))
            .andExpect(jsonPath("$.themes[0].solvedRecent").value(9))
            .andExpect(jsonPath("$.learnNextId").value("mate-in-one"))
        // Solved puzzles are not handed out again, and the missed one waits until the new ones are done.
        val next =
            mockMvc
                .perform(get("/api/training/themes/hanging-piece/puzzles").with(signedIn(learner)))
                .andExpect(jsonPath("$.solved").value(9))
                .andExpect(jsonPath("$.puzzles.length()").value(THEME_PRACTICE_BATCH))
                .andReturn()
                .response.contentAsString
        assertTrue(ids.none { next.contains(it.toString()) })
    }

    @Test
    fun `bundled puzzles never enter the player's own training or its schedule`() {
        val learner = username()
        solve(learner, puzzleId("course:ruy-lopez:idea:p1"))
        solve(learner, jdbc.queryForObject("SELECT id FROM puzzles WHERE source = 'lichess' LIMIT 1", UUID::class.java)!!)

        // A new player with no puzzles of their own gets nothing on Train or in today's queue.
        mockMvc.perform(get("/api/puzzles/next").with(signedIn(learner))).andExpect(status().isNoContent)
        mockMvc
            .perform(get("/api/sessions/today").with(signedIn(learner)))
            .andExpect(jsonPath("$.puzzles.length()").value(0))
        mockMvc
            .perform(get("/api/puzzles/themes").with(signedIn(learner)))
            .andExpect(jsonPath("$.length()").value(0))
        val scheduled =
            jdbc.queryForObject(
                "SELECT count(*) FROM review_schedule rs JOIN puzzles p ON p.id = rs.puzzle_id WHERE p.source <> 'own_game'",
                Long::class.java,
            )
        assertEquals(0L, scheduled)
    }

    @Test
    fun `master games are readable by every account but cannot be reviewed`() {
        val learner = username()
        val games =
            mockMvc
                .perform(get("/api/training/master-games").with(signedIn(learner)))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.length()").value(content.masterGames.size))
                .andExpect(jsonPath("$[0].white").value("Paul Morphy"))
                .andExpect(jsonPath("$[0].year").value("1858"))
                .andExpect(jsonPath("$[0].license").value("Public domain (game score of 1858)"))
                .andReturn()
        val gameId = Regex("\"gameId\":\"([0-9a-f-]+)\"").find(games.response.contentAsString)!!.groupValues[1]

        mockMvc
            .perform(get("/api/games/$gameId").with(signedIn(learner)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.master.black").value("Duke of Brunswick and Count Isouard"))
        mockMvc.perform(get("/api/games/$gameId/review").with(signedIn(learner))).andExpect(status().isNotFound)
        mockMvc
            .perform(get("/api/coach/thread").param("gameId", gameId).param("ply", "1").with(signedIn(learner)))
            .andExpect(status().isOk)
    }
}
