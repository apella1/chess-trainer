package me.apella.chesstrainer.practice

import me.apella.chesstrainer.IntegrationTestBase
import org.hamcrest.Matchers.containsInAnyOrder
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

/**
 * Phase 7 bridges: puzzles carry their source game and ply ("open the original game"), and the
 * queue can be limited to one game's mistakes ("train this game's mistakes").
 */
class GameQueueIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private fun newUser(): Pair<UUID, String> {
        val id = UUID.randomUUID()
        val username = "gameq-$id"
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", id, username, username)
        return id to username
    }

    private fun game(userId: UUID): Pair<UUID, UUID> {
        val gameId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color) VALUES (?, ?, ?, '*', 'white')",
            gameId,
            userId,
            "ext-$gameId",
        )
        val runId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status) VALUES (?, ?, 'sf', 5, 3, 'done')",
            runId,
            gameId,
        )
        return gameId to runId
    }

    /** A puzzle from a mistake at [ply] of the game. */
    private fun puzzleAt(
        userId: UUID,
        game: Pair<UUID, UUID>,
        ply: Int,
    ): UUID {
        val (gameId, runId) = game
        val moveId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after) VALUES (?, ?, ?, 'white', 'e4', 'a', 'b')",
            moveId,
            gameId,
            ply,
        )
        val evalId = UUID.randomUUID()
        jdbc.update("INSERT INTO move_evals (id, run_id, move_id) VALUES (?, ?, ?)", evalId, runId, moveId)
        val mistakeId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO mistakes (id, game_id, user_id, move_eval_id, kind, type) VALUES (?, ?, ?, ?, 'mistake', 'hanging_piece')",
            mistakeId,
            gameId,
            userId,
            evalId,
        )
        val puzzleId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, source_mistake_id, fen, side_to_move, themes) " +
                "VALUES (?, ?, ?, ?, 'white', CAST('[\"hanging_piece\"]' AS jsonb))",
            puzzleId,
            userId,
            mistakeId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzleId",
        )
        return puzzleId
    }

    @Test
    fun `queue puzzles carry their source game and ply`() {
        val (userId, username) = newUser()
        val g = game(userId)
        val puzzle = puzzleAt(userId, g, 24)

        mockMvc
            .perform(get("/api/sessions/today").param("username", username))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.puzzles[0].id").value(puzzle.toString()))
            .andExpect(jsonPath("$.puzzles[0].gameId").value(g.first.toString()))
            .andExpect(jsonPath("$.puzzles[0].ply").value(24))
    }

    @Test
    fun `next puzzle carries its source game and ply`() {
        val (userId, username) = newUser()
        val g = game(userId)
        puzzleAt(userId, g, 7)

        mockMvc
            .perform(get("/api/puzzles/next").param("username", username))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.gameId").value(g.first.toString()))
            .andExpect(jsonPath("$.ply").value(7))
    }

    @Test
    fun `gameId limits the queue to that game's puzzles`() {
        val (userId, username) = newUser()
        val g1 = game(userId)
        val g2 = game(userId)
        val a = puzzleAt(userId, g1, 10)
        val b = puzzleAt(userId, g1, 20)
        puzzleAt(userId, g2, 10)

        mockMvc
            .perform(get("/api/sessions/today").param("username", username).param("gameId", g1.first.toString()))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.gameId").value(g1.first.toString()))
            .andExpect(jsonPath("$.puzzleIds", containsInAnyOrder(a.toString(), b.toString())))
    }

    @Test
    fun `an invalid gameId is a bad request`() {
        val (_, username) = newUser()
        mockMvc
            .perform(get("/api/sessions/today").param("username", username).param("gameId", "not-a-uuid"))
            .andExpect(status().isBadRequest)
    }
}
