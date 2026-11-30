package me.apella.chesstrainer.accounts

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.mock.web.MockMultipartFile
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

/**
 * ADR 0017 tenant isolation: an account sees a player's games, reviews, puzzles, stats, and jobs
 * only when it links that player, and training (attempts, boxes, sessions) never crosses accounts.
 */
class IsolationIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private data class Seeded(
        val alice: String,
        val bob: String,
        val aliceId: UUID,
        val game: UUID,
        val puzzle: UUID,
        val job: UUID,
    )

    private fun seed(): Seeded {
        val tag = UUID.randomUUID().toString().take(8)
        val alice = "alice$tag"
        val bob = "bob$tag"
        val aliceId = UUID.randomUUID()
        jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", aliceId, alice, alice)
        val game = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO games (id, user_id, external_id, pgn, user_color, analysis_status) VALUES (?, ?, ?, '*', 'white', 'done')",
            game,
            aliceId,
            "ext-$game",
        )
        val puzzle = UUID.randomUUID()
        jdbc.update("INSERT INTO puzzles (id, user_id, fen, side_to_move) VALUES (?, ?, ?, 'white')", puzzle, aliceId, "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzle")
        val job = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO analysis_jobs (id, user_id, game_id, kind, status, attempts) VALUES (?, ?, ?, 'analyze_game', 'failed', 3)",
            job,
            aliceId,
            game,
        )
        // Both accounts exist.
        signedIn(alice)
        signedIn(bob)
        return Seeded(alice, bob, aliceId, game, puzzle, job)
    }

    private fun attempt(
        puzzle: UUID,
        who: String,
    ) = mockMvc.perform(
        post("/api/puzzles/$puzzle/attempts")
            .with(signedIn(who))
            .contentType(MediaType.APPLICATION_JSON)
            .content("""{"solved": true, "movesTried": ["e2e4"], "hintsUsed": 0}"""),
    )

    @Test
    fun `an account cannot see an unlinked player's data, and every miss is a 404`() {
        val s = seed()
        val bob = signedIn(s.bob)
        mockMvc.perform(get("/api/games/${s.game}").with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(get("/api/games/${s.game}/review").with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(post("/api/games/${s.game}/review").with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(get("/api/games").param("player", s.alice).with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(get("/api/stats/weaknesses").param("player", s.alice).with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(get("/api/puzzles/next").param("player", s.alice).with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(get("/api/puzzles/${s.puzzle}/solution").with(bob)).andExpect(status().isNotFound)
        attempt(s.puzzle, s.bob).andExpect(status().isNotFound)
        mockMvc.perform(get("/api/sessions/today").param("gameId", s.game.toString()).with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(post("/api/jobs/${s.job}/retry").with(bob)).andExpect(status().isNotFound)
        mockMvc
            .perform(get("/api/jobs/failed").with(bob))
            .andExpect(jsonPath("$.content[?(@.id == '${s.job}')]").isEmpty)

        // The owner sees it all.
        val alice = signedIn(s.alice)
        mockMvc.perform(get("/api/games/${s.game}").with(alice)).andExpect(status().isOk)
        mockMvc.perform(get("/api/games").with(alice)).andExpect(jsonPath("$.totalElements").value(1))
    }

    @Test
    fun `following a player allows scouting and training on them, with training kept per account`() {
        val s = seed()
        val bob = signedIn(s.bob)
        mockMvc
            .perform(post("/api/players").with(bob).contentType(MediaType.APPLICATION_JSON).content("""{"username":"${s.alice.uppercase()}"}"""))
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.username").value(s.alice))
            .andExpect(jsonPath("$.relation").value("following"))
        mockMvc
            .perform(get("/api/players").with(bob))
            .andExpect(jsonPath("$[0].relation").value("self"))
            .andExpect(jsonPath("$[1].username").value(s.alice))
            .andExpect(jsonPath("$[1].gameCount").value(1))

        mockMvc.perform(get("/api/games/${s.game}").with(bob)).andExpect(status().isOk)
        mockMvc.perform(get("/api/games").param("player", s.alice).with(bob)).andExpect(jsonPath("$.totalElements").value(1))

        // Bob trains on Alice's puzzle. Alice's own training is untouched.
        attempt(s.puzzle, s.bob).andExpect(status().isOk)
        val count = { who: String ->
            jdbc.queryForObject(
                "SELECT count(*) FROM puzzle_attempts a JOIN account_players ap ON ap.account_id = a.account_id " +
                    "JOIN users u ON u.id = ap.user_id WHERE ap.relation = 'self' AND u.chesscom_username = ? AND a.puzzle_id = ?",
                Int::class.java,
                who,
                s.puzzle,
            )
        }
        assertEquals(1, count(s.bob))
        assertEquals(0, count(s.alice))
        // Alice still gets the puzzle as new; for Bob it is now a scheduled review.
        mockMvc.perform(get("/api/puzzles/next").with(signedIn(s.alice))).andExpect(jsonPath("$.id").value(s.puzzle.toString()))
        mockMvc
            .perform(get("/api/sessions/today").param("player", s.alice).with(bob))
            .andExpect(jsonPath("$.newPuzzles").value(0))
        mockMvc.perform(get("/api/sessions").with(signedIn(s.alice))).andExpect(jsonPath("$.length()").value(0))

        // PGN upload never adds games to a followed (shared) player: they go to your own.
        mockMvc
            .perform(
                multipart("/api/games/upload")
                    .file(MockMultipartFile("file", "g.pgn", "application/x-chess-pgn", Files.readAllBytes(Path.of("../fixtures/pgn/clock_game.pgn"))))
                    .param("player", s.alice)
                    .with(bob),
            ).andExpect(status().isOk)
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM games WHERE user_id = ?", Int::class.java, s.aliceId))

        // Unfollowing removes access again; the own player cannot be unfollowed.
        mockMvc.perform(delete("/api/players/${s.alice}").with(bob)).andExpect(status().isNoContent)
        mockMvc.perform(get("/api/games/${s.game}").with(bob)).andExpect(status().isNotFound)
        mockMvc.perform(delete("/api/players/${s.bob}").with(bob)).andExpect(status().isConflict)
        mockMvc
            .perform(post("/api/players").with(bob).contentType(MediaType.APPLICATION_JSON).content("""{"username":"no spaces!"}"""))
            .andExpect(status().isBadRequest)
    }
}
