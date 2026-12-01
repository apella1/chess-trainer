package me.apella.chesstrainer.coach

import me.apella.chesstrainer.IntegrationTestBase
import org.hamcrest.Matchers.greaterThan
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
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

/** ADR 0022: coach conversations, one open question at a time, status derived from the job. */
class CoachIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private lateinit var userId: UUID
    private lateinit var gameId: UUID

    @BeforeEach
    fun seed() {
        userId = UUID.randomUUID()
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", userId, "co-$userId", "co")
        gameId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color, analysis_status) VALUES (?, ?, ?, '*', 'white', 'done')",
            gameId,
            userId,
            "ext-$gameId",
        )
        val run = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status) VALUES (?, ?, 'Stockfish', 14, 3, 'done')",
            run,
            gameId,
        )
        jdbc.update("UPDATE games SET current_run_id = ? WHERE id = ?", run, gameId)
        val move = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO moves (id, game_id, ply, color, san, fen_before, fen_after) VALUES (?, ?, 1, 'white', 'a3', 'x', 'y')",
            move,
            gameId,
        )
        jdbc.update(
            """INSERT INTO move_evals (run_id, move_id, classification, best_uci, pv_json)
               VALUES (?, ?, 'inaccuracy', 'e2e4', '[{"moves": ["e2e4", "e7e5", "g1f3"]}]'::jsonb)""",
            run,
            move,
        )
    }

    private fun me() = signedIn("co-$userId")

    private fun ask(
        body: String,
        auth: org.springframework.test.web.servlet.request.RequestPostProcessor = me(),
    ) = mockMvc.perform(
        post("/api/coach/questions").with(auth).contentType(MediaType.APPLICATION_JSON).content(body),
    )

    private fun askMove(
        ply: Int = 1,
        question: String = "Why is a3 slow?",
    ) = ask("""{"gameId": "$gameId", "ply": $ply, "question": "$question"}""")

    private fun questionJob(): Pair<UUID, String> =
        jdbc
            .queryForMap(
                "SELECT m.id, j.payload->>'message_id' AS mid FROM coach_messages m JOIN analysis_jobs j ON j.id = m.job_id " +
                    "WHERE m.role = 'user' AND j.kind = 'coach_answer' ORDER BY m.created_at DESC LIMIT 1",
            ).let { it["id"] as UUID to it["mid"] as String }

    private fun answer(
        questionId: UUID,
        status: String,
    ) {
        jdbc.update(
            """INSERT INTO coach_messages (thread_id, role, body, reply_to, validation_status)
               SELECT thread_id, 'coach', 'e4 takes the centre.', id, ? FROM coach_messages WHERE id = ?""",
            status,
            questionId,
        )
        jdbc.update(
            "UPDATE analysis_jobs SET status = 'done' WHERE id = (SELECT job_id FROM coach_messages WHERE id = ?)",
            questionId,
        )
    }

    @Test
    fun `a move with no conversation yet is an empty thread`() {
        mockMvc
            .perform(get("/api/coach/thread").param("gameId", "$gameId").param("ply", "1").with(me()))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").doesNotExist())
            .andExpect(jsonPath("$.messages.length()").value(0))
            .andExpect(jsonPath("$.pending").value(false))
    }

    @Test
    fun `asking queues one coach job for the question, and a second ask waits`() {
        askMove()
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.pending").value(true))
            .andExpect(jsonPath("$.messages[0].role").value("user"))
            .andExpect(jsonPath("$.messages[0].body").value("Why is a3 slow?"))
            .andExpect(jsonPath("$.messages[0].status").value("QUEUED"))
            .andExpect(jsonPath("$.messages[0].estimateSeconds", greaterThan(0)))

        val (questionId, payloadId) = questionJob()
        assertEquals(questionId.toString(), payloadId)

        askMove(question = "And now?").andExpect(status().isConflict)
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM analysis_jobs WHERE kind = 'coach_answer' AND user_id = ?", Int::class.java, userId))
    }

    @Test
    fun `an answer closes the question, and the conversation continues`() {
        askMove()
        val (q1, _) = questionJob()
        answer(q1, "ok")

        mockMvc
            .perform(get("/api/coach/thread").param("gameId", "$gameId").param("ply", "1").with(me()))
            .andExpect(jsonPath("$.pending").value(false))
            .andExpect(jsonPath("$.messages[0].status").value("ANSWERED"))
            .andExpect(jsonPath("$.messages[1].role").value("coach"))
            .andExpect(jsonPath("$.messages[1].validationStatus").value("ok"))

        askMove(question = "What about Nf3?").andExpect(status().isCreated).andExpect(jsonPath("$.messages.length()").value(3))
        val (q2, _) = questionJob()
        answer(q2, "flagged")
        mockMvc
            .perform(get("/api/coach/thread").param("gameId", "$gameId").param("ply", "1").with(me()))
            .andExpect(jsonPath("$.messages[2].status").value("FLAGGED"))
            .andExpect(jsonPath("$.messages[3].validationStatus").value("flagged"))
    }

    @Test
    fun `a failed job fails the question, and the player can ask again`() {
        askMove()
        jdbc.update("UPDATE analysis_jobs SET status = 'failed' WHERE kind = 'coach_answer' AND user_id = ?", userId)

        mockMvc
            .perform(get("/api/coach/thread").param("gameId", "$gameId").param("ply", "1").with(me()))
            .andExpect(jsonPath("$.messages[0].status").value("FAILED"))
            .andExpect(jsonPath("$.pending").value(false))
        askMove().andExpect(status().isCreated)
    }

    @Test
    fun `a move without analysis, a bad context, or a bad question is refused`() {
        askMove(ply = 2).andExpect(status().isConflict)
        ask("""{"gameId": "$gameId", "question": "Why?"}""").andExpect(status().isBadRequest)
        askMove(question = "   ").andExpect(status().isBadRequest)
        askMove(question = "x".repeat(CoachService.MAX_QUESTION_CHARS + 1)).andExpect(status().isBadRequest)
    }

    @Test
    fun `another account cannot read or ask about the game`() {
        askMove()
        ask("""{"gameId": "$gameId", "ply": 1, "question": "Why?"}""", signedIn("co-other-$userId"))
            .andExpect(status().isNotFound)
        mockMvc
            .perform(get("/api/coach/thread").param("gameId", "$gameId").param("ply", "1").with(signedIn("co-other-$userId")))
            .andExpect(status().isNotFound)
    }

    @Test
    fun `a puzzle can be discussed only after it has been attempted`() {
        val puzzle = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, solution_uci) VALUES (?, ?, ?, 'white', '[\"e2e4\"]')",
            puzzle,
            userId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzle",
        )
        val body = """{"puzzleId": "$puzzle", "question": "Why e4?"}"""

        ask(body).andExpect(status().isConflict)
        mockMvc.perform(
            post("/api/puzzles/$puzzle/attempts").with(me()).contentType(MediaType.APPLICATION_JSON).content("""{"movesTried": ["a2a3"]}"""),
        )
        ask(body).andExpect(status().isCreated).andExpect(jsonPath("$.puzzleId").value("$puzzle"))
    }

    @Test
    fun `the game's moves carry the engine's best line`() {
        mockMvc
            .perform(get("/api/games/$gameId").with(me()))
            .andExpect(jsonPath("$.moves[0].pvUci[0]").value("e2e4"))
            .andExpect(jsonPath("$.moves[0].pvUci.length()").value(3))
    }
}
