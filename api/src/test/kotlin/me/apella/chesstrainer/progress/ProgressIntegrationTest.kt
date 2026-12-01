package me.apella.chesstrainer.progress

import me.apella.chesstrainer.IntegrationTestBase
import org.hamcrest.Matchers.everyItem
import org.hamcrest.Matchers.greaterThan
import org.hamcrest.Matchers.hasItem
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.sql.Timestamp
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * ADR 0026: rates per 100 moves in one classifier version, gates before any direction, priority
 * types that follow both puzzle results and later games, and recommendations that carry their
 * evidence.
 */
class ProgressIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    /** Practice of hanging pieces starts here; games before it form the baseline. */
    private val practiceStart: Instant = Instant.now().minus(40, ChronoUnit.DAYS)

    private fun player(): Pair<UUID, String> {
        val username = "progress-${UUID.randomUUID()}"
        signedIn(username) // creates the player and its account
        return jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, username)!! to username
    }

    /**
     * A game with 20 of the player's moves (white, odd plies), analyzed by classifier [version],
     * with one mistake of each of [types] at plies 5, 7, …
     */
    private fun game(
        userId: UUID,
        playedAt: Instant,
        types: List<String> = emptyList(),
        version: String = "7",
        eco: String? = null,
    ): UUID {
        val gameId = UUID.randomUUID()
        val runId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at, eco, opp_username) VALUES (?, ?, ?, '*', 'white', ?, ?, 'opp')",
            gameId,
            userId,
            "ext-$gameId",
            Timestamp.from(playedAt),
            eco,
        )
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'sf', 5, 3, 'done', ?)",
            runId,
            gameId,
            version,
        )
        jdbc.update("UPDATE games SET current_run_id = ?, analysis_status = 'done' WHERE id = ?", runId, gameId)
        val moveIds = (1..40).associateWith { UUID.randomUUID() }
        jdbc.batchUpdate(
            "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after) VALUES (?, ?, ?, ?, 'e4', 'a', 'b')",
            moveIds.map { (ply, id) -> arrayOf<Any>(id, gameId, ply, if (ply % 2 == 1) "white" else "black") },
        )
        types.forEachIndexed { i, type ->
            val ply = 5 + 2 * i
            val evalId = UUID.randomUUID()
            jdbc.update("INSERT INTO move_evals (id, run_id, move_id) VALUES (?, ?, ?)", evalId, runId, moveIds.getValue(ply))
            jdbc.update(
                "INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, phase) VALUES (?, ?, ?, 'mistake', ?, 'middlegame')",
                gameId,
                userId,
                evalId,
                type,
            )
        }
        return gameId
    }

    /** [n] attempts on new own-game hanging-piece puzzles, [solved] of them solved, from [at] on. */
    private fun attempts(
        userId: UUID,
        username: String,
        n: Int,
        solved: Int,
        at: Instant = practiceStart,
    ) {
        repeat(n) { i ->
            val puzzleId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO puzzles (id, user_id, fen, side_to_move, themes) VALUES (?, ?, ?, 'white', CAST('[\"hanging_piece\"]' AS jsonb))",
                puzzleId,
                userId,
                "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzleId",
            )
            jdbc.update(
                "INSERT INTO puzzle_attempts (puzzle_id, user_id, solved, attempted_at) VALUES (?, ?, ?, ?)",
                puzzleId,
                userId,
                i < solved,
                Timestamp.from(at.plusSeconds(i.toLong())),
            )
        }
        signedIn(username) // attaches the attempts to the account
    }

    /** 30 baseline games before practice, one hanging piece each: 5 per 100 moves. */
    private fun baseline(userId: UUID) {
        repeat(30) { i -> game(userId, practiceStart.minus(30L - i, ChronoUnit.DAYS), listOf("hanging_piece")) }
    }

    private fun after(
        userId: UUID,
        n: Int,
        types: List<String>,
    ) {
        repeat(n) { i -> game(userId, practiceStart.plus(1L + i, ChronoUnit.DAYS), types) }
    }

    @Test
    fun `rates are per 100 moves, use one classifier version, and say when data is not enough`() {
        val (userId, username) = player()
        baseline(userId)
        // An older classifier's game is left out of every rate.
        game(userId, practiceStart.minus(5, ChronoUnit.DAYS), listOf("hanging_piece", "hanging_piece"), version = "6")
        attempts(userId, username, n = 6, solved = 5)
        after(userId, 3, listOf("hanging_piece"))

        mockMvc
            .perform(get("/api/progress").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.classifierVersion").value("7"))
            .andExpect(jsonPath("$.includedGames").value(33))
            .andExpect(jsonPath("$.excludedGames").value(1))
            .andExpect(jsonPath("$.gates.minGames").value(MIN_GAMES))
            .andExpect(jsonPath("$.weaknesses[0].type").value("hanging_piece"))
            .andExpect(jsonPath("$.weaknesses[0].baseline.games").value(30))
            .andExpect(jsonPath("$.weaknesses[0].baseline.moves").value(600))
            .andExpect(jsonPath("$.weaknesses[0].baseline.mistakes").value(30))
            .andExpect(jsonPath("$.weaknesses[0].baseline.ratePerHundred").value(5.0))
            .andExpect(jsonPath("$.weaknesses[0].since.games").value(3))
            .andExpect(jsonPath("$.weaknesses[0].since.enough").value(false))
            .andExpect(jsonPath("$.weaknesses[0].direction").value("not_enough_data"))
            .andExpect(jsonPath("$.weaknesses[0].persistent").value(false))
            .andExpect(jsonPath("$.priorityTypes.length()").value(0))
    }

    @Test
    fun `a weakness that persists after practice becomes a priority, one that drops does not`() {
        val (persistsId, persists) = player()
        baseline(persistsId)
        attempts(persistsId, persists, n = 6, solved = 5)
        after(persistsId, 15, listOf("hanging_piece"))
        mockMvc
            .perform(get("/api/progress").with(signedIn(persists)))
            .andExpect(jsonPath("$.weaknesses[0].direction").value("no_clear_change"))
            .andExpect(jsonPath("$.weaknesses[0].persistent").value(true))
            .andExpect(jsonPath("$.priorityTypes[0]").value("hanging_piece"))
            .andExpect(jsonPath("$.focusOrder[0]").value("hanging_piece"))

        val (dropsId, drops) = player()
        baseline(dropsId)
        attempts(dropsId, drops, n = 6, solved = 5)
        after(dropsId, 15, emptyList())
        mockMvc
            .perform(get("/api/progress").with(signedIn(drops)))
            .andExpect(jsonPath("$.weaknesses[0].direction").value("fewer"))
            .andExpect(jsonPath("$.weaknesses[0].since.ratePerHundred").value(0.0))
            .andExpect(jsonPath("$.weaknesses[0].persistent").value(false))
            .andExpect(jsonPath("$.priorityTypes.length()").value(0))
    }

    @Test
    fun `puzzle accuracy alone moves a type up, and solving it again moves it back`() {
        val (userId, username) = player()
        baseline(userId)
        attempts(userId, username, n = 6, solved = 2) // 2 of 6: struggling
        mockMvc
            .perform(get("/api/progress").with(signedIn(username)))
            .andExpect(jsonPath("$.weaknesses[0].struggling").value(true))
            .andExpect(jsonPath("$.priorityTypes[0]").value("hanging_piece"))
        mockMvc
            .perform(get("/api/progress/recommendations").with(signedIn(username)))
            .andExpect(jsonPath("$.recommendations[0].kind").value("session"))
            .andExpect(jsonPath("$.recommendations[0].evidence.reason").value("struggling"))
            .andExpect(jsonPath("$.recommendations[0].evidence.attempts").value(6))
            .andExpect(jsonPath("$.recommendations[0].evidence.solved").value(2))

        attempts(userId, username, n = 14, solved = 14, at = practiceStart.plus(1, ChronoUnit.DAYS)) // last 20: 16 solved
        mockMvc
            .perform(get("/api/progress").with(signedIn(username)))
            .andExpect(jsonPath("$.weaknesses[0].struggling").value(false))
            .andExpect(jsonPath("$.priorityTypes.length()").value(0))
    }

    @Test
    fun `the daily queue gives priority types extra new puzzles and says so`() {
        val (userId, username) = player()
        baseline(userId)
        attempts(userId, username, n = 6, solved = 2)
        // New puzzles: 6 of another type, 6 hanging pieces.
        for (type in List(6) { "missed_fork" } + List(6) { "hanging_piece" }) {
            val id = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO puzzles (id, user_id, fen, side_to_move, themes, created_at) VALUES (?, ?, ?, 'white', CAST(? AS jsonb), now())",
                id,
                userId,
                "8/8/8/8/8/8/8/K6k w - - 0 1 $id",
                "[\"$type\"]",
            )
        }
        val body =
            mockMvc
                .perform(get("/api/sessions/today").with(signedIn(username)))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.priorityTypes[0]").value("hanging_piece"))
                .andReturn()
                .response.contentAsString
        val hanging = Regex("\"hanging_piece\"").findAll(body).count()
        assertTrue(hanging >= 5, body) // half of the new-puzzle slots, plus the priority list itself

        // A focused queue is left as asked.
        mockMvc
            .perform(get("/api/sessions/today").param("focus", "missed_fork").with(signedIn(username)))
            .andExpect(jsonPath("$.priorityTypes.length()").value(0))
    }

    @Test
    fun `every recommendation carries its evidence`() {
        val (userId, username) = player()
        baseline(userId)
        // Recent games: opening errors and two Ruy Lopez games.
        repeat(4) { i -> game(userId, practiceStart.plus(1L + i, ChronoUnit.DAYS), listOf("opening_error"), eco = if (i < 2) "C65" else "B01") }
        // A followed player with the same mistake.
        val followed = UUID.randomUUID()
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", followed, "followed-$followed", "f")
        val accountId =
            jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)
        jdbc.update("INSERT INTO account_players (account_id, user_id, relation) VALUES (?, ?, 'following')", accountId, followed)
        val followedGame = game(followed, practiceStart, listOf("hanging_piece", "hanging_piece"))
        val olderFollowedGame = game(followed, practiceStart.minus(1, ChronoUnit.DAYS), listOf("hanging_piece"))

        val result =
            mockMvc
                .perform(get("/api/progress/recommendations").with(signedIn(username)))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.recommendations[*].kind", hasItem("theme")))
                .andExpect(jsonPath("$.recommendations[*].kind", hasItem("course")))
                .andExpect(jsonPath("$.recommendations[*].kind", hasItem("master_game")))
                .andExpect(jsonPath("$.recommendations[*].kind", hasItem("followed_position")))
                .andExpect(jsonPath("$.recommendations[*].kind", not(hasItem("session")))) // nothing practised yet
                .andExpect(jsonPath("$.recommendations[*].evidence.count", everyItem(greaterThan(0))))
                .andExpect(jsonPath("$.recommendations[?(@.kind == 'theme')].themeId", hasItem("hanging-piece")))
                .andExpect(jsonPath("$.recommendations[?(@.kind == 'course')].evidence.count", hasItem(2)))
                .andExpect(jsonPath("$.recommendations[?(@.kind == 'master_game')].type", hasItem("opening_error")))
                .andReturn()
                .response.contentAsString
        assertTrue(result.contains(followedGame.toString()), result)
        // One move per followed game, newest game first: the second mistake of a game does not crowd out another game.
        assertEquals(1, Regex(followedGame.toString()).findAll(result).count(), result)
        assertTrue(result.contains(olderFollowedGame.toString()), result)
        // Each recommendation names at least one game.
        val withoutGames = Regex("\"games\":\\[]").findAll(result).count()
        assertEquals(0, withoutGames, result)
    }

    @Test
    fun `a player with no analyzed games gets an empty report and no recommendations`() {
        val (_, username) = player()
        mockMvc
            .perform(get("/api/progress").with(signedIn(username)))
            .andExpect(jsonPath("$.classifierVersion").doesNotExist())
            .andExpect(jsonPath("$.weaknesses.length()").value(0))
        mockMvc
            .perform(get("/api/progress/recommendations").with(signedIn(username)))
            .andExpect(jsonPath("$.recommendations.length()").value(0))
    }
}
