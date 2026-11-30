package me.apella.chesstrainer.stats

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/**
 * Readers of analysis data use only each game's current run (F9/F20, V12) and only the user's
 * own moves (F23).
 *
 * Seed: the user plays White in one game with four plies and two runs.
 * - Old run R1: a user mistake at ply 1 (hanging_piece). History only.
 * - Current run R2: a user blunder at ply 3 (missed_fork) and an opponent mistake at ply 2
 *   (hanging_piece, a legacy row from before F14).
 * Expected: one weakness (missed_fork, 1 of 2 user moves), and four moves with R2's evals.
 */
class AnalysisRunReadersIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private lateinit var username: String
    private lateinit var gameId: UUID

    @BeforeEach
    fun seed() {
        val userId = UUID.randomUUID()
        username = "runs-$userId"
        gameId = UUID.randomUUID()
        val r1 = UUID.randomUUID()
        val r2 = UUID.randomUUID()
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", userId, username, username)
        jdbc.update(
            """INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at, analysis_status)
               VALUES (?, ?, ?, '*', 'white', '2026-10-15T12:00:00Z', 'done')""",
            gameId,
            userId,
            "ext-$gameId",
        )
        for ((run, at) in listOf(r1 to "2026-10-16T00:00:00Z", r2 to "2026-10-17T00:00:00Z")) {
            jdbc.update(
                """INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, created_at)
                   VALUES (?, ?, 'Stockfish', 14, 3, 'done', ?::timestamptz)""",
                run,
                gameId,
                at,
            )
        }
        jdbc.update("UPDATE games SET current_run_id = ? WHERE id = ?", r2, gameId)

        val evals = mutableMapOf<Pair<UUID, Int>, UUID>()
        for (ply in 1..4) {
            val moveId = UUID.randomUUID()
            jdbc.update(
                "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after) VALUES (?, ?, ?, ?, 'a3', 'x', 'y')",
                moveId,
                gameId,
                ply,
                if (ply % 2 == 1) "white" else "black",
            )
            for (run in listOf(r1, r2)) {
                val evalId = UUID.randomUUID()
                val classification =
                    when {
                        run == r1 && ply == 1 -> "mistake"
                        run == r2 && ply == 3 -> "blunder"
                        run == r2 && ply == 2 -> "mistake"
                        else -> "good"
                    }
                jdbc.update(
                    "INSERT INTO move_evals (id, run_id, move_id, classification) VALUES (?, ?, ?, ?)",
                    evalId,
                    run,
                    moveId,
                    classification,
                )
                evals[run to ply] = evalId
            }
        }
        fun mistake(
            run: UUID,
            ply: Int,
            type: String,
        ) = jdbc.update(
            "INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, phase) VALUES (?, ?, ?, 'mistake', ?, 'middlegame')",
            gameId,
            userId,
            evals[run to ply],
            type,
        )
        mistake(r1, 1, "hanging_piece")
        mistake(r2, 3, "missed_fork")
        mistake(r2, 2, "hanging_piece")
    }

    @Test
    fun `weaknesses count only the user's mistakes from the current run`() {
        mockMvc
            .perform(get("/api/stats/weaknesses").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.totalUserMoves").value(2))
            .andExpect(jsonPath("$.analyzedGames").value(1))
            .andExpect(jsonPath("$.weaknesses.length()").value(1))
            .andExpect(jsonPath("$.weaknesses[0].type").value("missed_fork"))
            .andExpect(jsonPath("$.weaknesses[0].count").value(1))
            .andExpect(jsonPath("$.weaknesses[0].ratePerHundred").value(50.0))
            .andExpect(jsonPath("$.weaknesses[0].severity.blunders").value(1))
    }

    @Test
    fun `trends are not multiplied by moves and use the current run`() {
        mockMvc
            .perform(get("/api/stats/trends").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.trends.length()").value(1))
            .andExpect(jsonPath("$.trends[0].period").value("2026-10"))
            .andExpect(jsonPath("$.trends[0].type").value("missed_fork"))
            .andExpect(jsonPath("$.trends[0].count").value(1))
            .andExpect(jsonPath("$.trends[0].totalMoves").value(2))
            .andExpect(jsonPath("$.trends[0].ratePerHundred").value(50.0))
    }

    @Test
    fun `game detail shows each move once with the current run's evals`() {
        mockMvc
            .perform(get("/api/games/$gameId").with(signedIn(username)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.moves.length()").value(4))
            .andExpect(jsonPath("$.moves[0].classification").value("good"))
            .andExpect(jsonPath("$.moves[2].classification").value("blunder"))
    }
}
