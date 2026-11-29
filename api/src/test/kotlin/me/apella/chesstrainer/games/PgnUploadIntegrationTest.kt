package me.apella.chesstrainer.games

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockMultipartFile
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

/**
 * Phase 1: a PGN with clock comments loads (fixtures/pgn/clock_game.pgn, read from the repo root;
 * Gradle runs with the api/ directory as working directory). Re-uploading skips the duplicate.
 */
class PgnUploadIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private val clockPgn: ByteArray = Files.readAllBytes(Path.of("../fixtures/pgn/clock_game.pgn"))

    private fun upload(username: String) =
        mockMvc.perform(
            multipart("/api/games/upload")
                .file(MockMultipartFile("file", "clock_game.pgn", "application/x-chess-pgn", clockPgn))
                .param("username", username),
        )

    @Test
    fun `clock game uploads with headers and clocks intact, and re-upload is skipped`() {
        // The username must match the fixture's Black player. No other test uses it, and the
        // Testcontainers database is fresh for every test run.
        val username = "player_black"

        upload(username)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.imported").value(1))
            .andExpect(jsonPath("$.skipped").value(0))

        val row =
            jdbc.queryForMap(
                """SELECT g.id, g.source, g.user_color, g.result, g.time_control, g.pgn
                   FROM games g JOIN users u ON u.id = g.user_id WHERE u.chesscom_username = ?""",
                username,
            )
        assertEquals("pgn_upload", row["source"])
        assertEquals("black", row["user_color"])
        assertEquals("win", row["result"])
        assertEquals("600", row["time_control"])
        assertTrue((row["pgn"] as String).contains("[%clk 0:09:50]"), "clock comments must be stored")

        val jobs =
            jdbc.queryForObject(
                "SELECT count(*) FROM analysis_jobs WHERE game_id = ? AND kind = 'analyze_game'",
                Int::class.java,
                row["id"] as UUID,
            )
        assertEquals(1, jobs)

        upload(username)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.imported").value(0))
            .andExpect(jsonPath("$.skipped").value(1))
    }
}
