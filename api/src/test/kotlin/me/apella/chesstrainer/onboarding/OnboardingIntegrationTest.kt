package me.apella.chesstrainer.onboarding

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/** ADR 0021: onboarding state and progress derived from the account's own games and jobs. */
class OnboardingIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private lateinit var username: String
    private lateinit var userId: UUID

    @BeforeEach
    fun newPlayer() {
        username = "ob-${UUID.randomUUID()}"
        mockMvc.perform(get("/api/auth/me").with(me())) // creates the account and its player
        userId = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, username)!!
    }

    private fun me() = signedIn(username)

    private fun game(
        status: String = "done",
        playedAt: String = "2026-11-01T12:00:00Z",
    ): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            """INSERT INTO games (id, user_id, external_id, pgn, user_color, opp_username, played_at, analysis_status)
               VALUES (?, ?, ?, '*', 'white', 'carol', ?::timestamptz, ?)""",
            id,
            userId,
            "ext-$id",
            playedAt,
            status,
        )
        return id
    }

    /** A current run for [gameId] with one user (white) mistake at [ply] of [severity]; its id. */
    private fun mistake(
        gameId: UUID,
        ply: Int,
        severity: Double,
    ): UUID {
        val run = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status) VALUES (?, ?, 'Stockfish', 10, 3, 'done')",
            run,
            gameId,
        )
        jdbc.update("UPDATE games SET current_run_id = ? WHERE id = ?", run, gameId)
        val move = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after) VALUES (?, ?, ?, 'white', 'a3', 'x', 'y')",
            move,
            gameId,
            ply,
        )
        val eval = UUID.randomUUID()
        jdbc.update("INSERT INTO move_evals (id, run_id, move_id, classification) VALUES (?, ?, ?, 'blunder')", eval, run, move)
        val id = UUID.randomUUID()
        jdbc.update(
            """INSERT INTO mistakes (id, game_id, user_id, move_eval_id, kind, type, phase, severity)
               VALUES (?, ?, ?, ?, 'mistake', 'hanging_piece', 'middlegame', ?)""",
            id,
            gameId,
            userId,
            eval,
            severity,
        )
        return id
    }

    private fun puzzle(mistakeId: UUID) {
        jdbc.update(
            """INSERT INTO puzzles (user_id, source_mistake_id, fen, side_to_move, solution_uci)
               VALUES (?, ?, ?, 'white', '["a2a3"]'::jsonb)""",
            userId,
            mistakeId,
            "fen-$mistakeId",
        )
    }

    private fun firstPassJob(
        gameId: UUID,
        status: String,
    ) {
        jdbc.update(
            """INSERT INTO analysis_jobs (user_id, game_id, kind, status, payload, priority, started_at, finished_at)
               VALUES (?, ?, 'analyze_game', ?, '{"first_pass": true}'::jsonb, 1,
                       CASE WHEN ? <> 'pending' THEN now() - interval '4 seconds' END,
                       CASE WHEN ? IN ('done', 'failed') THEN now() END)""",
            userId,
            gameId,
            status,
            status,
            status,
        )
    }

    @Test
    fun `a new account is not onboarded until it finishes or skips, and completing is idempotent`() {
        mockMvc.perform(get("/api/auth/me").with(me())).andExpect(jsonPath("$.onboarded").value(false))

        mockMvc.perform(post("/api/onboarding/complete").with(me())).andExpect(status().isNoContent)
        val first = jdbc.queryForObject(
            "SELECT a.onboarded_at::text FROM accounts a JOIN account_players p ON p.account_id = a.id WHERE p.user_id = ?",
            String::class.java,
            userId,
        )
        mockMvc.perform(post("/api/onboarding/complete").with(me())).andExpect(status().isNoContent)

        mockMvc.perform(get("/api/auth/me").with(me())).andExpect(jsonPath("$.onboarded").value(true))
        mockMvc.perform(get("/api/onboarding").with(me())).andExpect(jsonPath("$.onboarded").value(true))
        val second = jdbc.queryForObject(
            "SELECT a.onboarded_at::text FROM accounts a JOIN account_players p ON p.account_id = a.id WHERE p.user_id = ?",
            String::class.java,
            userId,
        )
        assert(first == second) { "the first completion time is kept" }
    }

    @Test
    fun `no games and no sync is NO_GAMES`() {
        mockMvc
            .perform(get("/api/onboarding").with(me()))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.stage").value("NO_GAMES"))
            .andExpect(jsonPath("$.username").value(username))
            .andExpect(jsonPath("$.games").value(0))
            .andExpect(jsonPath("$.game").doesNotExist())
    }

    @Test
    fun `open first-pass jobs are ANALYZING with progress and an estimate`() {
        val a = game("done")
        mistake(a, 12, 30.0)
        firstPassJob(a, "done")
        firstPassJob(game("pending"), "running")
        firstPassJob(game("pending"), "pending")

        mockMvc
            .perform(get("/api/onboarding").with(me()))
            .andExpect(jsonPath("$.stage").value("ANALYZING"))
            .andExpect(jsonPath("$.games").value(3))
            .andExpect(jsonPath("$.firstPass.total").value(3))
            .andExpect(jsonPath("$.firstPass.done").value(1))
            // typical = the one finished job (4 s): 1 pending × 4 + the running one's remaining time
            .andExpect(jsonPath("$.firstPass.estimateSeconds").value(5))
    }

    @Test
    fun `when the first pass is done the most instructive game is READY, preferring one with a puzzle`() {
        val worst = game(playedAt = "2026-11-02T12:00:00Z")
        mistake(worst, 20, 45.0)
        val withPuzzle = game(playedAt = "2026-11-01T12:00:00Z")
        puzzle(mistake(withPuzzle, 23, 30.0))
        firstPassJob(worst, "done")
        firstPassJob(withPuzzle, "done")

        mockMvc
            .perform(get("/api/onboarding").with(me()))
            .andExpect(jsonPath("$.stage").value("READY"))
            .andExpect(jsonPath("$.firstPass.estimateSeconds").doesNotExist())
            .andExpect(jsonPath("$.game.id").value(withPuzzle.toString()))
            .andExpect(jsonPath("$.game.ply").value(23))
            .andExpect(jsonPath("$.game.hasPuzzle").value(true))
            .andExpect(jsonPath("$.game.opponent").value("carol"))

        // Without any puzzle, the worst mistake wins.
        jdbc.update("DELETE FROM puzzles WHERE user_id = ?", userId)
        mockMvc
            .perform(get("/api/onboarding").with(me()))
            .andExpect(jsonPath("$.game.id").value(worst.toString()))
            .andExpect(jsonPath("$.game.hasPuzzle").value(false))
    }

    @Test
    fun `mistakes from an older run or the opponent's moves do not count`() {
        val g = game()
        mistake(g, 12, 40.0)
        // A newer current run with no mistakes: the old run's mistake is history.
        val run = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status) VALUES (?, ?, 'Stockfish', 14, 3, 'done')",
            run,
            g,
        )
        jdbc.update("UPDATE games SET current_run_id = ? WHERE id = ?", run, g)
        firstPassJob(g, "done")

        mockMvc.perform(get("/api/onboarding").with(me())).andExpect(jsonPath("$.stage").value("NO_MISTAKES"))
    }

    @Test
    fun `another account's games are never chosen`() {
        val other = "ob-other-${UUID.randomUUID()}"
        mockMvc.perform(get("/api/auth/me").with(signedIn(other)))
        val otherId = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, other)!!
        val saved = userId
        userId = otherId
        mistake(game(), 9, 50.0)
        userId = saved

        mockMvc
            .perform(get("/api/onboarding").with(me()))
            .andExpect(jsonPath("$.stage").value("NO_GAMES"))
            .andExpect(jsonPath("$.game").doesNotExist())
    }
}
