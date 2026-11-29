package me.apella.chesstrainer.games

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

/** F15: paging totals count only the games that match the filters. */
class GameListIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private lateinit var username: String

    @BeforeEach
    fun seed() {
        val userId = UUID.randomUUID()
        username = "list-$userId"
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", userId, username, username)
        for ((i, pair) in listOf("win" to "blitz", "win" to "rapid", "loss" to "rapid").withIndex()) {
            jdbc.update(
                "INSERT INTO games (user_id, external_id, pgn, result, time_class, user_color) VALUES (?, ?, '*', ?, ?, 'white')",
                userId,
                "ext-$userId-$i",
                pair.first,
                pair.second,
            )
        }
    }

    @Test
    fun `filtered totals count only matching games`() {
        mockMvc
            .perform(get("/api/games").param("username", username).param("result", "win").param("size", "1"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.content.length()").value(1))
            .andExpect(jsonPath("$.totalElements").value(2))
            .andExpect(jsonPath("$.totalPages").value(2))

        mockMvc
            .perform(get("/api/games").param("username", username).param("result", "win").param("timeClass", "rapid"))
            .andExpect(jsonPath("$.totalElements").value(1))
    }

    @Test
    fun `unfiltered totals count all games`() {
        mockMvc
            .perform(get("/api/games").param("username", username))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.totalElements").value(3))
            .andExpect(jsonPath("$.totalPages").value(1))
    }

    @Test
    fun `unknown user gets an empty page`() {
        mockMvc
            .perform(get("/api/games").param("username", "nobody-${UUID.randomUUID()}"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.totalElements").value(0))
    }
}
