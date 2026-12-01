package me.apella.chesstrainer.export

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.request
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.JsonNode
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.io.ByteArrayInputStream
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID
import java.util.zip.ZipInputStream

/** ADR 0027: the export is valid PGN and JSON and holds only the signed-in account's own data. */
class ExportIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private val mapper = jacksonObjectMapper()

    private fun pgn(
        white: String,
        black: String,
        moves: String,
    ) = "[Event \"Live Chess\"]\n[White \"$white\"]\n[Black \"$black\"]\n[Result \"1-0\"]\n\n$moves 1-0"

    private fun userId(username: String) = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, username)!!

    private fun accountId(userId: UUID) =
        jdbc.queryForObject("SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'", UUID::class.java, userId)!!

    /** An analyzed game with one move, one eval, and one mistake of the player's. */
    private fun analyzedGame(
        userId: UUID,
        pgn: String,
    ): UUID {
        val gameId = UUID.randomUUID()
        val runId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color, played_at) VALUES (?, ?, ?, ?, 'white', ?)",
            gameId,
            userId,
            "ext-$gameId",
            pgn,
            Timestamp.from(Instant.parse("2026-11-20T10:00:00Z")),
        )
        jdbc.update(
            "INSERT INTO analysis_runs (id, game_id, engine_name, depth, multipv, status, classifier_version) VALUES (?, ?, 'Stockfish 17.1', 14, 3, 'done', '7')",
            runId,
            gameId,
        )
        jdbc.update("UPDATE games SET current_run_id = ? WHERE id = ?", runId, gameId)
        val moveId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO moves (id, game_id, ply, color, san, uci, fen_before, fen_after) VALUES (?, ?, 1, 'white', 'f3', 'f2f3', 'a', 'b')",
            moveId,
            gameId,
        )
        val evalId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO move_evals (id, run_id, move_id, eval_before_cp, eval_after_cp, pv_json, classification) VALUES (?, ?, ?, 20, -40, '[]'::jsonb, 'inaccuracy')",
            evalId,
            runId,
            moveId,
        )
        val mistakeId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO mistakes (id, game_id, user_id, move_eval_id, kind, type, phase, tags) VALUES (?, ?, ?, ?, 'mistake', 'opening_error', 'opening', ARRAY['time_pressure'])",
            mistakeId,
            gameId,
            userId,
            evalId,
        )
        val puzzleId = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO puzzles (id, user_id, source_mistake_id, fen, side_to_move, solution_uci, themes) VALUES (?, ?, ?, ?, 'white', '[\"e2e4\"]'::jsonb, '[\"opening_error\"]'::jsonb)",
            puzzleId,
            userId,
            mistakeId,
            "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzleId",
        )
        jdbc.update(
            "INSERT INTO puzzle_attempts (puzzle_id, user_id, account_id, solved, moves_tried) VALUES (?, ?, ?, true, '[\"e2e4\"]'::jsonb)",
            puzzleId,
            userId,
            accountId(userId),
        )
        jdbc.update(
            "INSERT INTO practice_sessions (user_id, account_id, puzzles_total, puzzles_solved, focus_types) VALUES (?, ?, 1, 1, '[\"opening_error\"]'::jsonb)",
            userId,
            accountId(userId),
        )
        val threadId = UUID.randomUUID()
        jdbc.update("INSERT INTO coach_threads (id, account_id, game_id, ply) VALUES (?, ?, ?, 1)", threadId, accountId(userId), gameId)
        jdbc.update("INSERT INTO coach_messages (thread_id, role, body) VALUES (?, 'user', ?)", threadId, "Why is f3 bad? ${userId}")
        return gameId
    }

    private fun export(username: String): Map<String, ByteArray> {
        val started =
            mockMvc
                .perform(get("/api/export").with(signedIn(username)))
                .andExpect(request().asyncStarted())
                .andReturn()
        val body =
            mockMvc
                .perform(asyncDispatch(started))
                .andExpect(status().isOk)
                .andExpect(header().string("Content-Type", "application/zip"))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("chess-trainer-export-$username-")))
                .andReturn()
                .response.contentAsByteArray
        val files = mutableMapOf<String, ByteArray>()
        ZipInputStream(ByteArrayInputStream(body)).use { zip ->
            while (true) {
                val e = zip.nextEntry ?: break
                files[e.name] = zip.readAllBytes()
            }
        }
        return files
    }

    @Test
    fun `the export is valid PGN and JSON with only the account's own data`() {
        val me = "export-${UUID.randomUUID()}"
        val other = "export-other-${UUID.randomUUID()}"
        signedIn(me)
        signedIn(other)
        val mine = pgn(me, "opp", "1. f3 e5 2. g4 Qh4#")
        val gameId = analyzedGame(userId(me), mine)
        analyzedGame(userId(other), pgn(other, "opp", "1. e4 e5"))

        val files = export(me)
        assertEquals(
            setOf("README.txt", "account.json", "games.pgn", "analysis.json", "attempts.json", "schedule.json", "sessions.json", "reviews.json", "coach.json"),
            files.keys,
        )

        // PGN: exactly the stored game, nobody else's.
        val games = files.getValue("games.pgn").decodeToString()
        assertEquals(mine.trim() + "\n\n", games)

        // Every JSON file parses.
        val json: Map<String, JsonNode> = files.filterKeys { it.endsWith(".json") }.mapValues { mapper.readTree(it.value) }
        val analysis = json.getValue("analysis.json")
        assertEquals(1, analysis.size())
        assertEquals(gameId.toString(), analysis[0]["gameId"].asString())
        assertEquals("7", analysis[0]["run"]["classifierVersion"].asString())
        assertEquals("inaccuracy", analysis[0]["moves"][0]["classification"].asString())
        assertEquals(-40, analysis[0]["moves"][0]["evalAfterCp"].asInt())
        assertEquals("opening_error", analysis[0]["mistakes"][0]["type"].asString())
        assertEquals("time_pressure", analysis[0]["mistakes"][0]["tags"][0].asString())

        val attempts = json.getValue("attempts.json")
        assertEquals(1, attempts.size())
        assertEquals("e2e4", attempts[0]["solutionUci"][0].asString()) // jsonb stays JSON
        assertEquals(gameId.toString(), attempts[0]["gameId"].asString())
        assertEquals(1, json.getValue("sessions.json").size())
        assertEquals(1, json.getValue("coach.json").size())
        assertEquals(me, json.getValue("account.json")["players"][0]["username"].asString())

        // Nothing of the other account, and never the password hash.
        val all = files.values.joinToString("\n") { it.decodeToString() }
        assertFalse(all.contains(other), "another account's data leaked")
        assertFalse(all.contains(userId(other).toString()), "another account's coach message leaked")
        assertFalse(all.contains("passwordHash") || all.contains("password_hash"), "password hash exported")
        assertEquals(setOf("email", "displayName", "createdAt"), json.getValue("account.json")["account"].propertyNames().toSet())
        assertTrue(files.getValue("README.txt").decodeToString().contains("CC0-1.0"))
    }

    @Test
    fun `an account with no games exports empty but valid files`() {
        val files = export("export-empty-${UUID.randomUUID()}")
        assertEquals("", files.getValue("games.pgn").decodeToString())
        for (name in listOf("analysis.json", "attempts.json", "schedule.json", "sessions.json", "reviews.json", "coach.json")) {
            assertEquals(0, mapper.readTree(files.getValue(name)).size(), name)
        }
    }

    @Test
    fun `the export needs a session`() {
        mockMvc.perform(get("/api/export")).andExpect(status().isUnauthorized)
    }
}
